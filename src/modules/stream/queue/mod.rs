//! Ce qui joue et va jouer : la file des demandes, le titre en cours, les
//! playlists du streamer et l'historique.
//!
//! La file des demandes passe toujours avant la playlist active, qui ne
//! joue que quand la file est vide et boucle sans fin. Tout est tenu par un
//! seul `Library`, derrière un seul verrou (`Shared::music`) : les
//! positions sont des index, jamais enregistrées, et deux `!sr` simultanés
//! ne peuvent pas se croiser.
//!
//! Rien ici ne touche au disque ni au réseau : `store.rs` enregistre,
//! `playback.rs` commande le lecteur.

mod admit;
pub mod history;
pub mod model;
pub mod playlist;
pub mod requests;
pub mod store;

#[cfg(test)]
pub mod tests;

use std::collections::HashMap;

use self::history::History;
use self::model::{
    Channel, HistoryEntry, ItemSource, NowPlaying, Outcome, PlayedFrom, PlaylistItem, Request,
    Requester, Source, same_track,
};
use self::playlist::{Playlists, Rng};
use super::playback::PlayerLink;
use super::rules::{AfterPlay, Blocklist, InsertAt, Rules};
use super::track::Track;

/// Durée comptée pour un titre dont la durée n'est pas connue, dans les
/// estimations d'attente.
// shortcut: 3 min 30 par titre de durée inconnue (liens YouTube avant
// lecture), à remplacer par la durée lue chez YouTube quand la recherche la
// donnera.
const UNKNOWN_DURATION_MS: u64 = 210_000;

/// Volume du lecteur au premier lancement.
pub const DEFAULT_VOLUME: u8 = 50;

#[derive(Debug)]
pub struct Library {
    /// Demandes ouvertes (`!sr on`) ; la lecture continue même fermé.
    pub open: bool,
    pub requests: Vec<Request>,
    pub now: Option<NowPlaying>,
    pub volume: u8,
    pub next_request_id: u64,
    pub playlists: Playlists,
    pub history: History,
    pub link: PlayerLink,
    pub rng: Rng,
    /// Dernier `!sr` accepté de chaque viewer (identifiant Twitch), pour le
    /// délai entre deux demandes. En mémoire seulement.
    pub last_request_at: HashMap<String, i64>,
}

impl Default for Library {
    fn default() -> Self {
        Self {
            open: false,
            requests: Vec::new(),
            now: None,
            volume: DEFAULT_VOLUME,
            next_request_id: 1,
            playlists: Playlists::default(),
            history: History::default(),
            link: PlayerLink::default(),
            rng: Rng::new(),
            last_request_at: HashMap::new(),
        }
    }
}

/// Un élément de playlist peut-il passer au lecteur ?
pub fn usable(item: &PlaylistItem, blocklist: &Blocklist) -> bool {
    item.track.playable()
        && !item
            .track
            .video_id
            .as_deref()
            .is_some_and(|id| blocklist.blocks_video(id))
}

fn known_duration(track: &Track) -> u64 {
    track
        .duration_ms
        .map(u64::from)
        .unwrap_or(UNKNOWN_DURATION_MS)
}

impl Library {
    /// Range une demande, sans contrôle (fait par `admit`). Rend son index.
    pub fn enqueue(
        &mut self,
        rules: &Rules,
        track: Track,
        requester: Requester,
        channel: Channel,
        now: i64,
    ) -> usize {
        let id = self.next_request_id;
        self.next_request_id += 1;
        if channel == Channel::Chat {
            self.last_request_at.insert(requester.user_id.clone(), now);
        }
        let request = Request {
            id,
            track,
            requester,
            requested_at: now,
            channel,
            priority: rules.insert_at == InsertAt::Front,
            persist: rules.persist_requests,
        };
        requests::insert(&mut self.requests, request)
    }

    /// Attente estimée avant la demande d'index `index` : la fin du titre
    /// en cours, puis les demandes qui la précèdent.
    pub fn wait_before(&self, index: usize) -> u64 {
        let current = self.now.as_ref().map_or(0, |now| {
            known_duration(&now.track).saturating_sub(now.position_ms)
        });
        current
            + self
                .requests
                .iter()
                .take(index)
                .map(|request| known_duration(&request.track))
                .sum::<u64>()
    }

    /// Termine le titre en cours (s'il y en a un) par `outcome`, puis prend
    /// le suivant : la première demande, sinon la playlist active. Rend la
    /// ligne d'historique du titre terminé.
    pub fn advance(&mut self, rules: &Rules, outcome: Outcome, now: i64) -> Option<HistoryEntry> {
        let ended = self
            .now
            .take()
            .map(|current| self.close(rules, current, outcome, now));
        self.now = self.pick(rules, now);
        ended
    }

    fn close(
        &mut self,
        rules: &Rules,
        current: NowPlaying,
        outcome: Outcome,
        now: i64,
    ) -> HistoryEntry {
        let completed = outcome == Outcome::Completed;
        let (requester, from, channel) = match &current.source {
            Source::Request { request } => (
                Some(request.requester.clone()),
                PlayedFrom::Request,
                Some(request.channel),
            ),
            Source::Playlist {
                playlist_id,
                item_id,
            } => {
                // La durée relue par le lecteur reste dans la playlist.
                if let Some(item) = self
                    .playlists
                    .get_mut(*playlist_id)
                    .and_then(|playlist| playlist.item_mut(*item_id))
                    && current.track.duration_ms.is_some()
                {
                    item.track.duration_ms = current.track.duration_ms;
                }
                (None, PlayedFrom::Playlist, None)
            }
        };
        if completed && let Source::Request { request } = &current.source {
            if request.persist {
                let _ = self.keep(&current.track, requester.clone(), None, now);
            }
            if rules.after_play == AfterPlay::Requeue {
                let mut again = request.as_ref().clone();
                again.priority = false;
                again.track = current.track.clone();
                requests::insert(&mut self.requests, again);
            }
        }
        let duration = current.track.duration_ms.map_or(0, u64::from);
        let played_ms = if completed {
            current.position_ms.max(duration)
        } else {
            current.position_ms
        };
        self.history.push(HistoryEntry {
            id: 0,
            session_id: 0,
            track: current.track,
            requester,
            from,
            channel,
            started_at: current.started_at,
            ended_at: now,
            played_ms,
            outcome,
        })
    }

    fn pick(&mut self, rules: &Rules, now: i64) -> Option<NowPlaying> {
        let start = |source: Source, track: Track| NowPlaying {
            source,
            track,
            started_at: now,
            position_ms: 0,
            duration_checked: false,
        };
        if !self.requests.is_empty() {
            let request = self.requests.remove(0);
            let track = request.track.clone();
            let request = Box::new(request);
            return Some(start(Source::Request { request }, track));
        }
        let active = self.playlists.active?;
        let blocklist = &rules.blocklist;
        let playlist = self.playlists.get_mut(active)?;
        let item_id = playlist.take(&mut self.rng, |item| usable(item, blocklist))?;
        let track = playlist.item(item_id)?.track.clone();
        Some(start(
            Source::Playlist {
                playlist_id: active,
                item_id,
            },
            track,
        ))
    }

    /// Le prochain titre de la playlist active, quand la file est vide.
    pub fn up_next(&self, rules: &Rules) -> Option<&Track> {
        if !self.requests.is_empty() {
            return None;
        }
        let playlist = self.playlists.active()?;
        playlist
            .upcoming(playlist.cycle.len())
            .into_iter()
            .filter_map(|id| playlist.item(id))
            .find(|item| usable(item, &rules.blocklist))
            .map(|item| &item.track)
    }

    /// Les deux prochains éléments de la playlist active, s'il reste à
    /// chercher leur vidéo ou à mettre leur pochette en cache : (playlist,
    /// élément).
    pub fn to_prepare(&self, now: i64) -> Vec<(u32, u64)> {
        use super::track::Lookup;
        let Some(playlist) = self.playlists.active() else {
            return Vec::new();
        };
        playlist
            .upcoming(2)
            .into_iter()
            .filter_map(|id| playlist.item(id))
            .filter(|item| {
                let search = match item.track.lookup {
                    Lookup::Pending => true,
                    Lookup::NotFound { retry_after } => retry_after <= now,
                    Lookup::Resolved | Lookup::Unplayable { .. } => false,
                };
                let cover = item
                    .track
                    .cover
                    .as_ref()
                    .is_some_and(|cover| cover.file.is_none());
                search || (cover && item.track.playable())
            })
            .map(|item| (playlist.id, item.id))
            .collect()
    }

    /// Ajoute un titre à une playlist (la playlist active par défaut). Rend
    /// la playlist, ou la phrase du refus.
    pub fn keep(
        &mut self,
        track: &Track,
        requester: Option<Requester>,
        playlist: Option<u32>,
        now: i64,
    ) -> Result<u32, String> {
        let id = playlist
            .or(self.playlists.active)
            .ok_or("Aucune playlist active.")?;
        let item_id = self.playlists.next_item_id();
        let list = self
            .playlists
            .get_mut(id)
            .ok_or("Cette playlist n’existe plus.")?;
        if list.items.iter().any(|item| same_track(&item.track, track)) {
            return Err(format!(
                "Ce titre est déjà dans la playlist «\u{a0}{}\u{a0}».",
                list.name
            ));
        }
        let source = requester.map_or(ItemSource::Streamer, |requester| ItemSource::Request {
            requester,
        });
        list.add(
            PlaylistItem {
                id: item_id,
                track: track.clone(),
                added_at: now,
                source,
            },
            &mut self.rng,
        );
        Ok(id)
    }
}
