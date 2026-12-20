//! Imports de playlists et préparation des titres de playlist qui
//! approchent : vidéo d'un titre Spotify à chercher, pochette à mettre en
//! cache. Une recherche à la fois, espacées de 3 s, suspendues 10 min quand
//! YouTube ne répond pas.

use std::collections::HashSet;
use std::time::{Duration, Instant};

use serde_json::json;

use super::cache_cover;
use crate::logging::log_line;
use crate::modules::stream::effects::change;
use crate::modules::stream::queue::model::{ItemSource, PlaylistItem, same_track};
use crate::modules::stream::session::now_ms;
use crate::modules::stream::sources::{self, Input, Refusal};
use crate::modules::stream::state::Shared;
use crate::modules::stream::track::Lookup;

/// Écart au moins entre deux recherches de titres importés.
const COMPLETE_SPACING: Duration = Duration::from_secs(3);
/// Pause des recherches de titres importés quand YouTube ne répond pas ou
/// limite le débit.
const COMPLETE_PAUSE_MS: i64 = 10 * 60 * 1000;
/// Nouvel essai d'un titre importé introuvable.
const NOT_FOUND_RETRY_MS: i64 = 24 * 3600 * 1000;

/// Ce que le fil garde d'une recherche à l'autre.
#[derive(Default)]
pub struct Pace {
    last_search: Option<Instant>,
    paused_until: i64,
    covers_tried: HashSet<String>,
}

pub fn import(shared: &Shared, playlist_id: u32, created: bool, text: &str) {
    let name = || {
        shared
            .music
            .lock()
            .unwrap()
            .playlists
            .get(playlist_id)
            .map(|playlist| playlist.name.clone())
            .unwrap_or_default()
    };
    let report =
        |done: u32, total: u32, added: u32, failed: u32, finished: bool, error: Option<String>| {
            shared.broadcast(
                "stream.import",
                json!({
                    "playlistId": playlist_id, "name": name(), "done": done, "total": total,
                    "added": added, "failed": failed, "finished": finished, "error": error,
                }),
            );
        };
    let input = sources::parse(text);
    let kind = match input {
        Input::YouTubePlaylist { .. } => ItemSource::YouTubeImport,
        Input::SpotifyPlaylist { .. } | Input::SpotifyAlbum { .. } => ItemSource::SpotifyImport,
        Input::Rejected(refusal) => {
            return fail(shared, playlist_id, created, &report, &refusal.message());
        }
        _ => {
            return fail(
                shared,
                playlist_id,
                created,
                &report,
                "Ce lien n’est ni une playlist ni un album.",
            );
        }
    };
    let progress = |step: sources::Progress| report(step.done, step.total, 0, 0, false, None);
    let imported = match sources::import(&input, &progress) {
        Ok(imported) => imported,
        Err(refusal) => return fail(shared, playlist_id, created, &report, &refusal.message()),
    };
    let now = now_ms();
    let read = imported.tracks.len() as u32;
    let added = change(shared, |library, _, fx| {
        let mut added = 0;
        for track in imported.tracks {
            let item_id = library.playlists.next_item_id();
            let list = library.playlists.get_mut(playlist_id)?;
            if created && added == 0 {
                list.name = imported.name.clone();
            }
            if list
                .items
                .iter()
                .any(|item| same_track(&item.track, &track))
            {
                continue;
            }
            let item = PlaylistItem {
                id: item_id,
                track,
                added_at: now,
                source: kind.clone(),
            };
            list.add(item, &mut library.rng);
            added += 1;
        }
        fx.save_playlists = true;
        fx.playlists = true;
        fx.live = true;
        fx.complete = true;
        Some(added)
    });
    match added {
        Some(added) => {
            let total = imported.total.max(read);
            report(total, total, added, total - read, true, None);
        }
        None => report(
            0,
            0,
            0,
            0,
            true,
            Some("Playlist supprimée pendant l’import.".into()),
        ),
    }
}

/// Un import qui n'a rien donné : la playlist créée pour lui disparaît.
fn fail(
    shared: &Shared,
    playlist_id: u32,
    created: bool,
    report: &dyn Fn(u32, u32, u32, u32, bool, Option<String>),
    message: &str,
) {
    report(0, 0, 0, 0, true, Some(message.to_string()));
    if created {
        change(shared, |library, _, fx| {
            if library
                .playlists
                .get(playlist_id)
                .is_some_and(|playlist| playlist.items.is_empty())
            {
                library.playlists.delete(playlist_id);
                fx.save_playlists = true;
                fx.playlists = true;
            }
        });
    }
}

/// Cherche la vidéo d'un titre importé, et met sa pochette en cache.
pub fn prepare(shared: &Shared, pace: &mut Pace, playlist_id: u32, item_id: u64) {
    let Some(mut track) = shared
        .music
        .lock()
        .unwrap()
        .playlists
        .get(playlist_id)
        .and_then(|playlist| playlist.item(item_id))
        .map(|item| item.track.clone())
    else {
        return;
    };
    let now = now_ms();
    if matches!(track.lookup, Lookup::Pending | Lookup::NotFound { .. }) {
        if now < pace.paused_until {
            return;
        }
        if let Some(last) = pace.last_search {
            std::thread::sleep(COMPLETE_SPACING.saturating_sub(last.elapsed()));
        }
        pace.last_search = Some(Instant::now());
        match sources::complete(&track) {
            Ok(found) => track = found,
            Err(Refusal::Unavailable(why)) => {
                log_line!("Twitch\u{a0}: recherche suspendue 10 min\u{a0}: {why}");
                pace.paused_until = now + COMPLETE_PAUSE_MS;
                return;
            }
            Err(_) => {
                track.lookup = Lookup::NotFound {
                    retry_after: now + NOT_FOUND_RETRY_MS,
                }
            }
        }
    }
    if let Some(url) = track
        .cover
        .as_ref()
        .filter(|cover| cover.file.is_none())
        .map(|cover| cover.url.clone())
        && pace.covers_tried.insert(url)
    {
        cache_cover(&mut track);
    }
    change(shared, |library, _, fx| {
        if let Some(item) = library
            .playlists
            .get_mut(playlist_id)
            .and_then(|playlist| playlist.item_mut(item_id))
            && item.track != track
        {
            item.track = track;
            fx.save_playlists = true;
            fx.playlists = true;
            fx.live = true;
        }
    });
}
