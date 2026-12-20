//! L'état du module, partagé entre ses fils : compte, connexion en attente,
//! WebSocket, derniers échanges du chat, règles, file et lecteur. Chaque
//! changement du compte est diffusé aux pages (`stream.status`,
//! `stream.command`) ; ceux de la file passent par `effects.rs`.

use std::collections::{HashSet, VecDeque};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::Sender;

use serde::Serialize;
use serde_json::{Value, json};

use super::commands::{Command, Cooldowns};
use super::outbox::Outgoing;
use super::overlay::{Events, Server};
use super::queue::Library;
use super::rules::Rules;
use super::skins::Skins;
use super::twitch::auth::Credentials;
use super::twitch::eventsub::SocketState;
use super::views::OverlayInfo;
use super::worker::Job;
use crate::ipc::HostSender;
use crate::websocket::Stopper;

/// Nombre d'échanges gardés en mémoire pour la page.
const RECENT_LIMIT: usize = 30;

/// Une connexion en attente : le code à saisir sur Twitch.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub user_code: String,
    pub verification_uri: String,
    /// Échéance du code, en millisecondes depuis l'époque.
    pub expires_at: i64,
}

/// Une commande reçue et la réponse donnée. Rien n'est écrit sur le disque.
#[derive(Debug, Clone, Serialize)]
pub struct Exchange {
    pub at: i64,
    pub user: String,
    pub text: String,
    pub command: Option<Command>,
    /// `None` quand rien n'a été répondu : commande sans réponse à cette
    /// étape, délai de 5 s pas écoulé, envoi refusé.
    pub reply: Option<String>,
}

/// Ce que montre la page, hors compte (porté par `Credentials`).
#[derive(Debug, Clone)]
pub struct State {
    pub link: Option<Link>,
    pub socket: SocketState,
    pub error: Option<String>,
    pub last_message_at: Option<i64>,
}

impl Default for State {
    fn default() -> Self {
        Self {
            link: None,
            socket: SocketState::Off,
            error: None,
            last_message_at: None,
        }
    }
}

pub struct Shared {
    pub host: Mutex<Option<HostSender>>,
    /// Les règles : copiées par `rules()` avant de prendre le verrou de la
    /// file, jamais l'inverse.
    pub rules: Mutex<Rules>,
    /// L'habillage des cartes d'OBS.
    pub skins: Mutex<Skins>,
    pub credentials: Credentials,
    pub state: Mutex<State>,
    pub recent: Mutex<VecDeque<Exchange>>,
    pub cooldowns: Mutex<Cooldowns>,
    /// La file, les playlists, l'historique et le lecteur.
    pub music: Mutex<Library>,
    /// Un enregistrement de la file à la fois.
    pub store_lock: Mutex<()>,
    /// Les flux `/events` des pages d'OBS.
    pub events: Events,
    pub server: Server,
    pub overlay: Mutex<OverlayInfo>,
    /// Le fil de travail (recherches) et celui des messages du chat.
    pub worker: Mutex<Option<Sender<Job>>>,
    pub outbox: Mutex<Option<Sender<Outgoing>>>,
    /// Titres de playlist en cours de préparation par le fil de travail.
    pub inflight: Mutex<HashSet<(u32, u64)>>,
    /// Le programme s'arrête : les fils du module aussi.
    pub stopping: AtomicBool,
    /// Numéro de la session du compte : chaque connexion ou déconnexion le
    /// change, et les fils d'une session périmée s'arrêtent d'eux-mêmes.
    pub session: AtomicU64,
    /// Numéro de la demande de connexion en cours : `cancel` le change.
    pub linking: AtomicU64,
    /// De quoi fermer la WebSocket ouverte, depuis un autre fil.
    pub socket: Mutex<Option<Stopper>>,
}

impl Shared {
    pub fn new() -> Self {
        Self {
            host: Mutex::new(None),
            rules: Mutex::new(Rules::default()),
            skins: Mutex::new(Skins::default()),
            credentials: Credentials::default(),
            state: Mutex::new(State::default()),
            recent: Mutex::new(VecDeque::new()),
            cooldowns: Mutex::new(Cooldowns::default()),
            music: Mutex::new(Library::default()),
            store_lock: Mutex::new(()),
            events: Events::default(),
            server: Server::default(),
            overlay: Mutex::new(OverlayInfo::default()),
            worker: Mutex::new(None),
            outbox: Mutex::new(None),
            inflight: Mutex::new(HashSet::new()),
            stopping: AtomicBool::new(false),
            session: AtomicU64::new(0),
            linking: AtomicU64::new(0),
            socket: Mutex::new(None),
        }
    }

    fn host(&self) -> Option<HostSender> {
        self.host.lock().unwrap().clone()
    }

    /// Diffuse un événement à toutes les pages d'Atelier.
    pub fn broadcast(&self, event: &str, payload: Value) {
        if let Some(host) = self.host() {
            host.broadcast(event, payload);
        }
    }

    /// Une copie des règles du moment.
    pub fn rules(&self) -> Rules {
        self.rules.lock().unwrap().clone()
    }

    pub fn skins(&self) -> Skins {
        self.skins.lock().unwrap().clone()
    }

    pub fn overlay_info(&self) -> OverlayInfo {
        self.overlay.lock().unwrap().clone()
    }

    pub fn stopping(&self) -> bool {
        self.stopping.load(Ordering::SeqCst)
    }

    pub fn status(&self) -> Value {
        let state = self.state.lock().unwrap().clone();
        json!({
            "account": self.credentials.account(),
            "link": state.link,
            "socket": state.socket,
            "error": state.error,
            "lastMessageAt": state.last_message_at,
        })
    }

    /// Modifie l'état et le diffuse s'il a changé.
    pub fn update(&self, change: impl FnOnce(&mut State)) {
        let before = self.status();
        change(&mut self.state.lock().unwrap());
        self.publish_if_changed(before);
    }

    /// Diffuse l'état s'il diffère de `before`.
    pub fn publish_if_changed(&self, before: Value) {
        let after = self.status();
        if after != before
            && let Some(host) = self.host()
        {
            host.broadcast("stream.status", after);
        }
    }

    pub fn set_error(&self, error: Option<String>) {
        self.update(|state| state.error = error);
    }

    /// Note un échange et le diffuse.
    pub fn record(&self, exchange: Exchange) {
        {
            let mut recent = self.recent.lock().unwrap();
            recent.push_back(exchange.clone());
            while recent.len() > RECENT_LIMIT {
                recent.pop_front();
            }
        }
        if let Some(host) = self.host() {
            host.broadcast("stream.command", json!(exchange));
        }
    }

    pub fn recent(&self) -> Vec<Exchange> {
        self.recent.lock().unwrap().iter().cloned().collect()
    }

    pub fn current_session(&self) -> u64 {
        self.session.load(Ordering::SeqCst)
    }

    /// Ouvre une nouvelle session et rend son numéro : les fils de la
    /// précédente s'arrêtent, sa WebSocket est fermée.
    pub fn next_session(&self) -> u64 {
        let session = self.session.fetch_add(1, Ordering::SeqCst) + 1;
        if let Some(stopper) = self.socket.lock().unwrap().take() {
            stopper.abort();
        }
        session
    }

    pub fn current_link(&self) -> u64 {
        self.linking.load(Ordering::SeqCst)
    }

    pub fn next_link(&self) -> u64 {
        self.linking.fetch_add(1, Ordering::SeqCst) + 1
    }
}

/// Erreur mise en phrase pour la page : majuscule initiale, point final.
pub fn sentence(text: &str) -> String {
    let text = text.trim().trim_end_matches('.');
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => format!("{}{}.", first.to_uppercase(), chars.as_str()),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_status_follows_the_page_contract() {
        let shared = Shared::new();
        shared.update(|state| {
            state.link = Some(Link {
                user_code: "ABCDEFGH".into(),
                verification_uri: "https://www.twitch.tv/activate".into(),
                expires_at: 42,
            });
            state.socket = SocketState::Retrying;
        });
        let status = shared.status();
        assert_eq!(status["account"], Value::Null);
        assert_eq!(status["link"]["userCode"], "ABCDEFGH");
        assert_eq!(status["link"]["expiresAt"], 42);
        assert_eq!(status["socket"], "retrying");
        assert_eq!(status["lastMessageAt"], Value::Null);
    }

    #[test]
    fn only_the_last_thirty_exchanges_are_kept() {
        let shared = Shared::new();
        for at in 0..35 {
            shared.record(Exchange {
                at,
                user: "viewer".into(),
                text: "!song".into(),
                command: Some(Command::Song),
                reply: None,
            });
        }
        let recent = shared.recent();
        assert_eq!(recent.len(), RECENT_LIMIT);
        assert_eq!(recent[0].at, 5);
        assert_eq!(json!(recent[0])["command"], "song");
    }

    #[test]
    fn errors_read_as_sentences() {
        assert_eq!(sentence("twitch injoignable"), "Twitch injoignable.");
        assert_eq!(sentence("déjà une phrase."), "Déjà une phrase.");
    }
}
