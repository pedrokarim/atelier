//! Cache des concordances Spotify → YouTube, `spotify-matches.json` dans le
//! dossier du module : un titre Spotify déjà cherché ne repart pas chez
//! YouTube. Un échec est gardé 24 h, puis la recherche est retentée.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::matching::Candidate;

const FILE: &str = "spotify-matches.json";
const MISS_MS: i64 = 24 * 60 * 60 * 1000;
/// Au-delà, les entrées les plus anciennes partent.
const MAX_ENTRIES: usize = 5_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    /// `None` : rien trouvé.
    found: Option<Candidate>,
    /// Date de la recherche, en ms depuis l'époque.
    at: i64,
}

type Entries = HashMap<String, Entry>;

#[derive(Debug, PartialEq)]
pub enum Cached {
    Found(Box<Candidate>),
    /// Rien trouvé il y a moins de 24 h.
    Missed,
    Unknown,
}

fn path() -> Option<PathBuf> {
    // Les essais réels n'écrivent pas dans les données de l'utilisateur.
    if cfg!(test) {
        return Some(std::env::temp_dir().join("atelier-tests").join(FILE));
    }
    crate::paths::module_dir(super::super::ID)
        .ok()
        .map(|dir| dir.join(FILE))
}

fn load(path: &Path) -> Entries {
    std::fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn lookup(entries: &Entries, spotify_id: &str, now: i64) -> Cached {
    match entries.get(spotify_id) {
        Some(Entry {
            found: Some(found), ..
        }) => Cached::Found(Box::new(found.clone())),
        Some(Entry { found: None, at }) if now - at < MISS_MS => Cached::Missed,
        _ => Cached::Unknown,
    }
}

fn insert(entries: &mut Entries, spotify_id: &str, found: Option<&Candidate>, now: i64) {
    entries.insert(
        spotify_id.to_string(),
        Entry {
            found: found.cloned(),
            at: now,
        },
    );
    if entries.len() > MAX_ENTRIES {
        let mut dates: Vec<i64> = entries.values().map(|entry| entry.at).collect();
        dates.sort_unstable();
        let cutoff = dates[entries.len() - MAX_ENTRIES * 9 / 10];
        entries.retain(|_, entry| entry.at >= cutoff);
    }
}

pub fn get(spotify_id: &str) -> Cached {
    path().map_or(Cached::Unknown, |path| {
        lookup(&load(&path), spotify_id, now_ms())
    })
}

/// Retient le résultat d'une recherche (`None` : rien trouvé). Appelé sous
/// le tour de recherche : aucune écriture concurrente.
pub fn put(spotify_id: &str, found: Option<&Candidate>) {
    let Some(path) = path() else { return };
    let mut entries = load(&path);
    insert(&mut entries, spotify_id, found, now_ms());
    if let Ok(bytes) = serde_json::to_vec(&entries)
        && let Err(error) = crate::paths::write_atomic(&path, &bytes)
    {
        crate::logging::log_line!("cache des titres Spotify non écrit\u{a0}: {error:#}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::stream::sources::covers;

    fn found(id: &str) -> Candidate {
        Candidate {
            video_id: id.into(),
            title: "Never Gonna Give You Up".into(),
            artists: vec!["Rick Astley".into()],
            album: None,
            channel_id: None,
            channel_name: Some("Rick Astley - Topic".into()),
            duration_ms: Some(214_000),
            audio_track: true,
            official_artist: false,
            cover: Some(covers::youtube(id)),
        }
    }

    #[test]
    fn misses_expire_after_a_day() {
        let mut entries = Entries::new();
        insert(&mut entries, "hit", Some(&found("dQw4w9WgXcQ")), 0);
        insert(&mut entries, "miss", None, 0);
        assert_eq!(
            lookup(&entries, "hit", MISS_MS * 10),
            Cached::Found(Box::new(found("dQw4w9WgXcQ")))
        );
        assert_eq!(lookup(&entries, "miss", MISS_MS - 1), Cached::Missed);
        assert_eq!(lookup(&entries, "miss", MISS_MS), Cached::Unknown);
        assert_eq!(lookup(&entries, "other", 0), Cached::Unknown);
    }

    #[test]
    fn survives_a_round_trip_and_stays_bounded() {
        let mut entries = Entries::new();
        for index in 0..MAX_ENTRIES + 1 {
            insert(&mut entries, &format!("id{index}"), None, index as i64);
        }
        assert!(entries.len() <= MAX_ENTRIES * 9 / 10 + 1);
        assert!(entries.contains_key(&format!("id{MAX_ENTRIES}")));
        assert!(!entries.contains_key("id0"));

        let file =
            std::env::temp_dir().join(format!("atelier-matches-{}.json", std::process::id()));
        insert(&mut entries, "hit", Some(&found("dQw4w9WgXcQ")), 0);
        std::fs::write(&file, serde_json::to_vec(&entries).unwrap()).unwrap();
        assert_eq!(
            lookup(&load(&file), "hit", 1),
            Cached::Found(Box::new(found("dQw4w9WgXcQ")))
        );
        let _ = std::fs::remove_file(&file);
    }
}
