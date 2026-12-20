//! Les suites d'un changement de la file : enregistrer, diffuser aux pages
//! et aux pages d'OBS, commander le lecteur, parler dans le chat, chercher
//! les titres de playlist qui approchent.
//!
//! Le travail sur `Library` se fait sous son verrou et note ses suites dans
//! `Effects` ; `change` les exécute une fois le verrou rendu. Les règles
//! sont copiées avant : on ne prend jamais leur verrou en tenant celui de
//! la file.

use serde_json::Value;

use super::outbox;
use super::playback::PlayerCommand;
use super::queue::model::HistoryEntry;
use super::queue::{Library, history::History, store};
use super::rules::Rules;
use super::session::now_ms;
use super::state::Shared;
use super::views;
use super::worker;
use crate::logging::log_line;

#[derive(Debug, Default)]
pub struct Effects {
    /// Diffuser `stream.live` (pages) et `live` (pages d'OBS).
    pub live: bool,
    /// Diffuser `stream.playlists`.
    pub playlists: bool,
    pub save_queue: bool,
    pub save_playlists: bool,
    /// Lignes d'historique à écrire et à diffuser.
    pub history: Vec<HistoryEntry>,
    /// Ordres pour le lecteur qui commande.
    pub player: Vec<PlayerCommand>,
    /// Messages à poster dans le chat.
    pub chat: Vec<String>,
    /// Chercher les titres de playlist qui approchent.
    pub complete: bool,
}

/// Change la file sous son verrou, puis exécute les suites.
pub fn change<R>(shared: &Shared, work: impl FnOnce(&mut Library, &Rules, &mut Effects) -> R) -> R {
    let rules = shared.rules();
    let mut fx = Effects::default();
    let result = {
        let mut library = shared.music.lock().unwrap();
        work(&mut library, &rules, &mut fx)
    };
    apply(shared, fx);
    result
}

pub fn apply(shared: &Shared, fx: Effects) {
    if fx.save_queue || fx.save_playlists {
        // Un seul enregistrement à la fois : le dernier écrit est le plus
        // récent.
        let _turn = shared.store_lock.lock().unwrap();
        let library = shared.music.lock().unwrap();
        if fx.save_queue
            && let Err(error) = store::save_queue(&library)
        {
            log_line!("Twitch\u{a0}: file non enregistrée\u{a0}: {error:#}");
        }
        if fx.save_playlists
            && let Err(error) = store::save_playlists(&library)
        {
            log_line!("Twitch\u{a0}: playlists non enregistrées\u{a0}: {error:#}");
        }
    }
    for entry in &fx.history {
        if let Err(error) = History::append_to_file(entry) {
            log_line!("Twitch\u{a0}: historique non enregistré\u{a0}: {error:#}");
        }
        shared.broadcast("stream.history", serde_json::json!(entry));
    }
    if !fx.player.is_empty() {
        let active = shared.music.lock().unwrap().link.active.clone();
        if let Some(active) = active {
            for command in &fx.player {
                shared.events.command(&active, command);
            }
        }
    }
    if fx.live {
        publish_live(shared);
    }
    if fx.playlists {
        publish_playlists(shared);
    }
    for line in fx.chat {
        outbox::say(shared, line);
    }
    if fx.complete {
        worker::complete_upcoming(shared);
    }
}

/// La vue Live du moment.
pub fn live_view(shared: &Shared) -> Value {
    let rules = shared.rules();
    let overlay = shared.overlay_info();
    let library = shared.music.lock().unwrap();
    views::live(&library, &rules, &overlay, now_ms())
}

/// Diffuse la vue Live aux pages et aux pages d'OBS.
pub fn publish_live(shared: &Shared) {
    let view = live_view(shared);
    shared.music.lock().unwrap().link.last_published = now_ms();
    shared.events.broadcast("live", &view);
    shared.broadcast("stream.live", view);
}

pub fn playlists_view(shared: &Shared) -> Value {
    views::playlists(&shared.music.lock().unwrap())
}

pub fn publish_playlists(shared: &Shared) {
    shared.broadcast("stream.playlists", playlists_view(shared));
}
