//! Module « Twitch » (id `stream`) : le song request du chat Twitch, joué
//! dans OBS, sans serveur distant.
//!
//! ```text
//! connect → code d'appareil → twitch.tv/activate → jetons (DPAPI)
//!         → session : validation, profil, WebSocket EventSub
//!         → channel.chat.message → commande reconnue → droits → exécution
//!         → !sr : fil de travail (recherche) → règles → file
//!         → serveur local → page /player dans OBS → lecteur YouTube
//! ```
//!
//! | Fichier | Rôle |
//! |---|---|
//! | `session.rs`, `chat.rs`, `twitch/` | connexion au compte, EventSub, Helix |
//! | `commands/` | reconnaissance et exécution des commandes du chat |
//! | `rules/` | règles de la page Règles, dans `config.json` |
//! | `queue/` | file, playlists, historique, enregistrement |
//! | `playback.rs` | ce que fait l'hôte quand le lecteur parle ; « jouer le suivant » |
//! | `effects.rs` | suites d'un changement : enregistrer, diffuser, commander |
//! | `worker.rs`, `outbox.rs` | recherches et messages du chat, chacun sur son fil |
//! | `overlay/` | serveur local pour OBS |
//! | `page.rs`, `views.rs` | requêtes et vues des pages |
//!
//! Requêtes de la page de l'étape 2 : `status`, `connect`, `cancel`,
//! `disconnect`, `openActivation`, `recent` ; les autres sont dans
//! `page.rs`. Événements diffusés : `stream.status`, `stream.command`,
//! `stream.live`, `stream.playlists`, `stream.history`, `stream.import`.

mod chat;
mod commands;
mod effects;
mod outbox;
mod overlay;
mod page;
mod playback;
mod queue;
mod rules;
mod session;
mod skins;
mod sources;
mod state;
mod text;
mod track;
mod twitch;
mod views;
mod worker;

use std::sync::Arc;
use std::sync::atomic::Ordering;

use serde_json::Value;

use self::rules::Rules;
use self::state::{Shared, sentence};
use super::{Module, ModuleContext};
use crate::ipc::Responder;
use crate::module_switch::ModuleSet;

pub const ID: &str = "stream";

/// Page ouverte par les notifications de connexion du module.
const MAIN_PAGE: &str = "stream/live";

pub struct Stream {
    shared: Arc<Shared>,
}

impl Stream {
    pub fn new() -> Self {
        Self {
            shared: Arc::new(Shared::new()),
        }
    }
}

impl Module for Stream {
    fn id(&self) -> &'static str {
        ID
    }

    fn sets(&self) -> &'static [ModuleSet] {
        &[ModuleSet::Streamer]
    }

    fn script(&self) -> &'static str {
        crate::ui_files!(
            "modules/stream/setup.js",
            "modules/stream/format.js",
            "modules/stream/pages/now.js",
            "modules/stream/pages/playlists.js",
            "modules/stream/pages/history.js",
            "modules/stream/pages/rules.js",
            "modules/stream/skin-prompt.js",
            "modules/stream/pages/skins.js",
            "modules/stream/pages/live.js",
            "modules/stream/widgets/now-playing.js",
            "modules/stream/widgets/queue.js",
            "modules/stream/module.js",
        )
    }

    fn style(&self) -> &'static str {
        crate::ui_files!(
            "modules/stream/style.css",
            "modules/stream/library.css",
            "modules/stream/skins.css"
        )
    }

    fn start(&self, context: ModuleContext) {
        let shared = &self.shared;
        *shared.host.lock().unwrap() = Some(context.host);
        let rules = Rules::load();
        let port = rules.overlay_port;
        *shared.rules.lock().unwrap() = rules;
        *shared.skins.lock().unwrap() = skins::Skins::load();
        *shared.music.lock().unwrap() = queue::store::load();
        shared.credentials.load();
        worker::start(shared);
        outbox::start(shared);
        overlay::start(shared, port);
        overlay::watch(shared);
        worker::complete_upcoming(shared);
        // Des jetons enregistrés : on se reconnecte seul.
        if shared.credentials.tokens().is_some() {
            session::start_session(shared);
        }
    }

    fn handle(&self, method: &str, params: Value, reply: Responder) {
        let shared = &self.shared;
        match method {
            "status" => reply.ok(shared.status()),
            "connect" => session::connect(shared, reply),
            "cancel" => {
                session::cancel(shared);
                reply.ok(shared.status());
            }
            "disconnect" => session::disconnect(shared, reply),
            "openActivation" => match session::open_activation(shared) {
                Ok(()) => reply.ok(shared.status()),
                Err(error) => reply.err(sentence(&format!("{error:#}"))),
            },
            "recent" => reply.ok(shared.recent()),
            other => page::handle(shared, other, &params, reply),
        }
    }

    fn notice_action(&self, _notice: &str, action: &str) {
        if action == "open" {
            session::open_page(&self.shared);
        }
    }

    fn tray_status(&self) -> Option<String> {
        let waiting = self.shared.music.lock().unwrap().requests.len();
        let account = match self.shared.credentials.account() {
            Some(_) => "connecté",
            None => "non connecté",
        };
        Some(match waiting {
            0 => format!("Twitch\u{a0}: {account}"),
            1 => format!("Twitch\u{a0}: {account}, 1 titre en attente"),
            _ => format!("Twitch\u{a0}: {account}, {waiting} titres en attente"),
        })
    }

    fn flush(&self) {
        effects::apply(
            &self.shared,
            effects::Effects {
                save_queue: true,
                save_playlists: true,
                ..effects::Effects::default()
            },
        );
    }

    fn stop(&self) {
        self.flush();
        let shared = &self.shared;
        shared.stopping.store(true, Ordering::SeqCst);
        overlay::stop(shared, shared.overlay_info().port);
        // Les fils de la session s'arrêtent, la WebSocket se ferme.
        shared.next_session();
        shared.next_link();
    }
}
