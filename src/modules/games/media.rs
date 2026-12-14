//! Sources audio en cours, lues dans les contrôles multimédias de Windows
//! (GlobalSystemMediaTransportControls) : chaque programme qui joue un son
//! et se déclare (navigateur, Spotify, lecteur vidéo) donne son titre, son
//! artiste, sa pochette, son état et sa position. Le widget Média les montre
//! et les pilote.

use std::collections::HashMap;
use std::sync::Mutex;

use anyhow::{Context, Result, anyhow};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde::Serialize;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;

use super::now_ms;
use crate::modules::screen_time::probe;

/// Une source, telle que le widget la reçoit.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    pub id: String,
    /// Nom du programme (« Brave », « Spotify »).
    pub app: String,
    pub icon: Option<String>,
    pub title: String,
    pub artist: String,
    /// Pochette en URL de données.
    pub art: Option<String>,
    pub playing: bool,
    /// Secondes ; `duration` vaut 0 pour un direct.
    pub position: f64,
    pub duration: f64,
    /// Première fois vue, et dernière fois qu'elle s'est mise à jouer
    /// (millisecondes depuis 1970).
    pub arrived: i64,
    pub started: i64,
}

#[derive(Default)]
struct Seen {
    arrived: i64,
    started: i64,
    playing: bool,
}

/// Ce qui survit d'une lecture à l'autre : l'arrivée de chaque source, les
/// pochettes déjà lues, le nom et l'icône de chaque programme.
#[derive(Default)]
pub struct MediaState {
    seen: HashMap<String, Seen>,
    art: HashMap<String, Option<String>>,
    apps: HashMap<String, (String, Option<String>)>,
}

static STATE: Mutex<Option<MediaState>> = Mutex::new(None);

fn manager() -> Result<Manager> {
    Manager::RequestAsync()
        .and_then(|operation| operation.join())
        .context("contrôles multimédias de Windows indisponibles")
}

/// Toutes les sources en cours, dans l'ordre où Windows les donne.
pub fn sources() -> Result<Vec<Source>> {
    let sessions = manager()?.GetSessions()?;
    let now = now_ms();
    let mut guard = STATE.lock().unwrap();
    let state = guard.get_or_insert_with(MediaState::default);
    let mut out = Vec::new();
    let mut counts: HashMap<String, usize> = HashMap::new();

    for session in sessions {
        let Ok(aumid) = session
            .SourceAppUserModelId()
            .map(|id| id.to_string_lossy())
        else {
            continue;
        };
        // Deux sessions d'un même programme (deux onglets) : la seconde
        // porte un numéro.
        let count = counts.entry(aumid.clone()).or_default();
        let id = if *count == 0 {
            aumid.clone()
        } else {
            format!("{aumid}#{count}")
        };
        *count += 1;

        let playing = session
            .GetPlaybackInfo()
            .and_then(|info| info.PlaybackStatus())
            .is_ok_and(|status| status == Status::Playing);
        let (title, artist, thumbnail) = match session
            .TryGetMediaPropertiesAsync()
            .and_then(|op| op.join())
        {
            Ok(properties) => (
                properties
                    .Title()
                    .map(|text| text.to_string_lossy())
                    .unwrap_or_default(),
                properties
                    .Artist()
                    .map(|text| text.to_string_lossy())
                    .unwrap_or_default(),
                properties.Thumbnail().ok(),
            ),
            Err(_) => (String::new(), String::new(), None),
        };
        if title.is_empty() && !playing {
            continue;
        }

        let (position, duration) = timeline(&session, playing);
        let seen = state.seen.entry(id.clone()).or_insert_with(|| Seen {
            arrived: now,
            started: now,
            playing,
        });
        if playing && !seen.playing {
            seen.started = now;
        }
        seen.playing = playing;

        let art_key = format!("{id}\u{1f}{title}\u{1f}{artist}");
        let art = state
            .art
            .entry(art_key)
            .or_insert_with(|| thumbnail.and_then(|reference| read_thumbnail(&reference).ok()))
            .clone();
        let (app, icon) = state
            .apps
            .entry(aumid.clone())
            .or_insert_with(|| app_of(&aumid))
            .clone();

        out.push(Source {
            id,
            app,
            icon,
            title,
            artist,
            art,
            playing,
            position,
            duration,
            arrived: seen.arrived,
            started: seen.started,
        });
    }

    // Les sources parties sont oubliées : revenues, elles arrivent à nouveau.
    state
        .seen
        .retain(|id, _| out.iter().any(|source| &source.id == id));
    if state.art.len() > 64 {
        state.art.clear();
    }
    Ok(out)
}

/// Position et durée en secondes. Windows ne met la position à jour que de
/// temps en temps : en lecture, on ajoute le temps écoulé depuis.
fn timeline(session: &Session, playing: bool) -> (f64, f64) {
    let Ok(timeline) = session.GetTimelineProperties() else {
        return (0.0, 0.0);
    };
    let ticks = |span: windows::Foundation::TimeSpan| span.duration as f64 / 10_000_000.0;
    let mut position = timeline.Position().map(ticks).unwrap_or(0.0);
    let duration = timeline.EndTime().map(ticks).unwrap_or(0.0);
    if playing && let Ok(updated) = timeline.LastUpdatedTime() {
        // DateTime : intervalles de 100 ns depuis 1601.
        let updated_ms = updated.universal_time / 10_000 - 11_644_473_600_000;
        let elapsed = (now_ms() - updated_ms).max(0) as f64 / 1000.0;
        if elapsed < 6.0 * 3600.0 {
            position += elapsed;
        }
    }
    if duration > 0.0 {
        position = position.min(duration);
    }
    (position.max(0.0), duration.max(0.0))
}

fn read_thumbnail(
    reference: &windows::Storage::Streams::IRandomAccessStreamReference,
) -> Result<String> {
    let stream = reference.OpenReadAsync()?.join()?;
    let size = stream.Size()? as u32;
    if size == 0 || size > 4 * 1024 * 1024 {
        return Err(anyhow!("pochette vide ou trop lourde"));
    }
    let kind = stream
        .ContentType()
        .map(|text| text.to_string_lossy())
        .unwrap_or_default();
    let reader = DataReader::CreateDataReader(&stream)?;
    reader.LoadAsync(size)?.join()?;
    let mut bytes = vec![0u8; size as usize];
    reader.ReadBytes(&mut bytes)?;
    let kind = if kind.starts_with("image/") {
        kind
    } else {
        "image/png".to_string()
    };
    Ok(format!("data:{kind};base64,{}", STANDARD.encode(bytes)))
}

/// Nom et icône du programme derrière une source. L'identifiant est un nom
/// d'exécutable (`brave.exe`) ou celui d'une application empaquetée
/// (`SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify`) : on cherche le
/// processus en cours qui correspond.
fn app_of(aumid: &str) -> (String, Option<String>) {
    let lower = aumid.to_lowercase();
    let (package, publisher) = match lower.split_once('!') {
        Some((family, _)) => match family.rsplit_once('_') {
            Some((name, hash)) => (Some(name.to_string()), Some(hash.to_string())),
            None => (Some(family.to_string()), None),
        },
        None => (None, None),
    };
    let path = probe::running_processes().into_iter().find_map(|pid| {
        let path = probe::process_path(pid)?;
        let low = path.to_lowercase();
        let matches = match (&package, &publisher) {
            (Some(name), Some(hash)) => {
                low.contains(&format!("\\{name}_")) && low.contains(hash.as_str())
            }
            (Some(name), None) => low.contains(&format!("\\{name}_")),
            // `brave.exe`, ou `Brave` tout court.
            _ => low.rsplit('\\').next().is_some_and(|file| {
                file == lower || file.strip_suffix(".exe") == Some(lower.as_str())
            }),
        };
        matches.then_some(path)
    });
    let fallback = || {
        let tail = aumid.rsplit('!').next().unwrap_or(aumid);
        let stem = tail
            .strip_suffix(".exe")
            .or_else(|| tail.strip_suffix(".EXE"))
            .unwrap_or(tail);
        let mut chars = stem.chars();
        chars
            .next()
            .map(|first| first.to_uppercase().collect::<String>() + chars.as_str())
            .unwrap_or_default()
    };
    match path {
        Some(path) => (
            probe::executable_name(&path).unwrap_or_else(fallback),
            probe::executable_icon(&path),
        ),
        None => (fallback(), None),
    }
}

/// Lecture ou pause, piste suivante ou précédente.
pub fn control(id: &str, action: &str) -> Result<()> {
    let aumid = id.split('#').next().unwrap_or(id);
    let index: usize = id
        .split('#')
        .nth(1)
        .and_then(|n| n.parse().ok())
        .unwrap_or(0);
    let session = manager()?
        .GetSessions()?
        .into_iter()
        .filter(|session| {
            session
                .SourceAppUserModelId()
                .is_ok_and(|candidate| candidate == aumid)
        })
        .nth(index)
        .ok_or_else(|| anyhow!("cette source ne joue plus"))?;
    let operation = match action {
        "toggle" => session.TryTogglePlayPauseAsync()?,
        "next" => session.TrySkipNextAsync()?,
        "previous" => session.TrySkipPreviousAsync()?,
        _ => return Err(anyhow!("commande inconnue : {action}")),
    };
    if !operation.join()? {
        return Err(anyhow!("le programme a refusé la commande"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    /// Lit les sources de la machine : `cargo test media_live -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn media_live() {
        for source in super::sources().unwrap() {
            println!(
                "{} | {} | {} – {} | joue {} | {:.0}/{:.0} s | pochette {} | icône {}",
                source.id,
                source.app,
                source.title,
                source.artist,
                source.playing,
                source.position,
                source.duration,
                source.art.as_ref().map_or(0, String::len),
                source.icon.is_some()
            );
        }
    }
}
