//! Enregistrement de la file et des playlists dans le dossier du module :
//! `queue.json` (file, titre en cours, volume, demandes ouvertes) et
//! `playlists.json`, réécrits en entier à chaque changement, par écriture
//! atomique. L'historique a son propre fichier (`history.rs`).

use anyhow::Result;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use super::history::History;
use super::model::{NowPlaying, Request};
use super::playlist::Playlists;
use super::{DEFAULT_VOLUME, Library};
use crate::logging::log_line;
use crate::paths;

#[derive(Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct QueueFile {
    open: bool,
    requests: Vec<Request>,
    now_playing: Option<NowPlaying>,
    volume: u8,
    next_request_id: u64,
}

impl Default for QueueFile {
    fn default() -> Self {
        Self {
            open: false,
            requests: Vec::new(),
            now_playing: None,
            volume: DEFAULT_VOLUME,
            next_request_id: 1,
        }
    }
}

fn path(name: &str) -> Result<std::path::PathBuf> {
    Ok(paths::module_dir(crate::modules::stream::ID)?.join(name))
}

/// Relit un fichier ; illisible, il est mis de côté plutôt que perdu.
fn read<T: DeserializeOwned + Default>(name: &str) -> T {
    let Ok(path) = path(name) else {
        return T::default();
    };
    let Ok(text) = std::fs::read_to_string(&path) else {
        return T::default();
    };
    serde_json::from_str(&text).unwrap_or_else(|error| {
        log_line!("Twitch\u{a0}: {name} illisible, mis de côté\u{a0}: {error}");
        let _ = std::fs::rename(&path, path.with_extension("json.illisible"));
        T::default()
    })
}

/// La file, les playlists et l'historique enregistrés.
pub fn load() -> Library {
    let queue: QueueFile = read("queue.json");
    let mut library = Library {
        open: queue.open,
        requests: queue.requests,
        now: queue.now_playing,
        volume: queue.volume.min(100),
        playlists: read::<Playlists>("playlists.json"),
        history: History::load(),
        ..Library::default()
    };
    // Un numéro jamais réutilisé, même si le fichier a été modifié à la main.
    let highest = library
        .requests
        .iter()
        .map(|request| request.id)
        .chain(
            library
                .now
                .as_ref()
                .and_then(|now| now.request())
                .map(|request| request.id),
        )
        .max()
        .unwrap_or(0);
    library.next_request_id = queue.next_request_id.max(highest + 1);
    let Library { playlists, rng, .. } = &mut library;
    for playlist in &mut playlists.playlists {
        playlist.repair(rng);
    }
    library
}

pub fn save_queue(library: &Library) -> Result<()> {
    let file = QueueFile {
        open: library.open,
        requests: library.requests.clone(),
        now_playing: library.now.clone(),
        volume: library.volume,
        next_request_id: library.next_request_id,
    };
    paths::write_atomic(&path("queue.json")?, &serde_json::to_vec_pretty(&file)?)
}

pub fn save_playlists(library: &Library) -> Result<()> {
    paths::write_atomic(
        &path("playlists.json")?,
        &serde_json::to_vec_pretty(&library.playlists)?,
    )
}
