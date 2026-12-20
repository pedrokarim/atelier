//! Les vues envoyées aux pages et aux pages d'OBS, selon le contrat de
//! l'étape 3 : `LiveView`, `PlaylistSummary`, `PlaylistView`.

use serde_json::{Value, json};

use super::queue::Library;
use super::queue::model::{Request, Source};
use super::queue::playlist::Playlist;
use super::rules::Rules;
use super::track::{Lookup, Track};

/// Ce que la page Live montre du serveur local.
#[derive(Debug, Clone, Default)]
pub struct OverlayInfo {
    pub port: u16,
    /// Le port n'a pas pu être ouvert (déjà pris…).
    pub error: Option<String>,
}

/// Une demande et sa position (1 = la prochaine ; 0 = en cours).
pub fn request(request: &Request, position: usize) -> Value {
    let mut view = json!(request);
    view["position"] = json!(position);
    view
}

pub fn live(library: &Library, rules: &Rules, overlay: &OverlayInfo, now: i64) -> Value {
    let base = format!("http://localhost:{}", overlay.port);
    let now_playing = library.now.as_ref().map(|current| {
        let (from, playlist_id) = match &current.source {
            Source::Request { .. } => ("request", None),
            Source::Playlist { playlist_id, .. } => ("playlist", Some(*playlist_id)),
        };
        json!({
            "from": from,
            "request": current.request().map(|request| self::request(request, 0)),
            "playlistId": playlist_id,
            "track": current.track,
            "startedAt": current.started_at,
        })
    });
    let link = &library.link;
    let connected = link.connected(now);
    json!({
        "open": library.open,
        "nowPlaying": now_playing,
        "requests": library
            .requests
            .iter()
            .enumerate()
            .map(|(index, item)| request(item, index + 1))
            .collect::<Vec<_>>(),
        "upNext": library.up_next(rules),
        "player": {
            "connected": connected,
            "state": if connected { json!(link.state) } else { json!("idle") },
            "volume": library.volume,
            "positionMs": link.position_ms,
            "durationMs": link.duration_ms,
            "updatedAt": link.updated_at,
            "lastError": link.last_error,
        },
        "overlay": {
            "port": overlay.port,
            "playerUrl": format!("{base}/player"),
            "nowPlayingUrl": format!("{base}/now-playing"),
            "queueUrl": format!("{base}/queue"),
            "error": overlay.error,
        },
    })
}

fn pending(track: &Track) -> bool {
    matches!(track.lookup, Lookup::Pending | Lookup::NotFound { .. })
}

pub fn playlist_summary(library: &Library, playlist: &Playlist) -> Value {
    json!({
        "id": playlist.id,
        "name": playlist.name,
        "shuffle": playlist.shuffle,
        "count": playlist.items.len(),
        "durationMs": playlist
            .items
            .iter()
            .filter_map(|item| item.track.duration_ms)
            .map(u64::from)
            .sum::<u64>(),
        "cover": playlist.items.iter().find_map(|item| item.track.cover.as_ref()),
        "active": library.playlists.active == Some(playlist.id),
        "pending": playlist.items.iter().filter(|item| pending(&item.track)).count(),
    })
}

pub fn playlists(library: &Library) -> Value {
    json!(
        library
            .playlists
            .playlists
            .iter()
            .map(|playlist| playlist_summary(library, playlist))
            .collect::<Vec<_>>()
    )
}

/// Une playlist ; `cursor` est l'index dans `items` du prochain titre du
/// tour.
pub fn playlist(library: &Library, id: u32) -> Option<Value> {
    let playlist = library.playlists.get(id)?;
    Some(json!({
        "id": playlist.id,
        "name": playlist.name,
        "shuffle": playlist.shuffle,
        "active": library.playlists.active == Some(playlist.id),
        "items": playlist.items,
        "cursor": playlist.next_index(),
    }))
}
