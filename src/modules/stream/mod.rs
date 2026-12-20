//! Module « Twitch » (id `stream`) : la connexion au compte Twitch du
//! streamer, le chat par EventSub et les commandes du song request.
//!
//! ```text
//! connect → code d'appareil → twitch.tv/activate → jetons (DPAPI)
//!         → session : validation, profil, WebSocket EventSub
//!         → channel.chat.message → commande reconnue → réponse par Helix
//! ```
//!
//! Étape 2 : connexion, chat, réponses à `!song` et `!queue` sur une file
//! vide. La file, les règles et le lecteur dans OBS viennent ensuite.
//!
//! Requêtes de la page : `status`, `connect`, `cancel`, `disconnect`,
//! `openActivation`, `recent`. Événements diffusés : `stream.status` (même
//! charge que `status`) et `stream.command` (un échange de `recent`).

mod chat;
mod commands;
mod config;
mod queue;
mod session;
mod sources;
mod state;
mod track;
mod twitch;

use std::sync::Arc;

use serde_json::Value;

use self::config::Config;
use self::state::{Shared, sentence};
use super::{Module, ModuleContext};
use crate::ipc::Responder;
use crate::module_switch::ModuleSet;

pub const ID: &str = "stream";

/// Page ouverte par les notifications du module.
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
            "modules/stream/pages/live.js",
            "modules/stream/module.js",
        )
    }

    fn style(&self) -> &'static str {
        crate::ui_files!("modules/stream/style.css")
    }

    fn start(&self, context: ModuleContext) {
        *self.shared.host.lock().unwrap() = Some(context.host);
        *self.shared.config.lock().unwrap() = Config::load();
        self.shared.credentials.load();
        // Des jetons enregistrés : on se reconnecte seul.
        if self.shared.credentials.tokens().is_some() {
            session::start_session(&self.shared);
        }
    }

    fn handle(&self, method: &str, _params: Value, reply: Responder) {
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
            other => reply.err(format!("méthode inconnue\u{a0}: {other}")),
        }
    }

    fn notice_action(&self, _notice: &str, action: &str) {
        if action == "open" {
            session::open_page(&self.shared);
        }
    }

    fn tray_status(&self) -> Option<String> {
        Some(match self.shared.credentials.account() {
            Some(account) => format!("Twitch\u{a0}: connecté ({})", account.login),
            None => "Twitch\u{a0}: non connecté".to_string(),
        })
    }

    fn stop(&self) {
        // Les fils de la session s'arrêtent, la WebSocket se ferme.
        self.shared.next_session();
        self.shared.next_link();
    }
}
