//! WebSocket EventSub : les messages du chat arrivent par
//! `wss://eventsub.wss.twitch.tv/ws`.
//!
//! - `session_welcome` donne l'id de session : on s'y abonne par Helix tout
//!   de suite, sinon Twitch ferme au bout de 10 s (4003).
//! - `session_keepalive` dit que la connexion vit. Au-delà du délai annoncé
//!   plus 5 s sans rien recevoir, le fil de garde de la WebSocket la ferme.
//! - `session_reconnect` donne une nouvelle adresse : on la rejoint, puis on
//!   ferme l'ancienne ; les abonnements suivent.
//! - Toute autre perte de connexion : nouvelle WebSocket après une attente
//!   croissante, plafonnée, et nouvel abonnement.

use std::time::{Duration, Instant};

use anyhow::{Result, anyhow};
use serde::Serialize;
use serde_json::Value;

use super::is_access_lost;
use crate::websocket::{Message, Stopper, Timeout, WebSocket};

pub const URL: &str = "wss://eventsub.wss.twitch.tv/ws";

/// Délai d'attente du message de bienvenue.
const WELCOME_TIMEOUT: Duration = Duration::from_secs(10);

/// Marge ajoutée au `keepalive_timeout_seconds` annoncé.
const KEEPALIVE_MARGIN: Duration = Duration::from_secs(5);

/// Attente avant une nouvelle connexion : doublée à chaque échec, de 1 s à
/// une minute.
const RETRY_FIRST: Duration = Duration::from_secs(1);
const RETRY_LAST: Duration = Duration::from_secs(60);

/// État de la WebSocket, tel que la page le montre.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SocketState {
    Off,
    Connecting,
    Live,
    Retrying,
}

/// Les badges du chat qui donnent des droits sur les commandes.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
// Lus par les droits des commandes à l'étape 3.
#[allow(dead_code)]
pub struct Badges {
    pub broadcaster: bool,
    pub moderator: bool,
    pub vip: bool,
    /// Abonné, fondateur compris.
    pub subscriber: bool,
}

/// Un message du chat (`channel.chat.message`).
#[derive(Debug, Clone, PartialEq)]
// `user_id`, `user_login` et `badges` serviront aux droits de l'étape 3.
#[allow(dead_code)]
pub struct ChatMessage {
    pub id: String,
    pub user_id: String,
    pub user_login: String,
    pub user_name: String,
    pub text: String,
    pub badges: Badges,
    /// Message venu d'une autre chaîne pendant une session de chat partagé.
    pub shared: bool,
}

/// Ce que porte un message EventSub.
#[derive(Debug, PartialEq)]
pub enum Event {
    Welcome {
        session: String,
        keepalive: u64,
    },
    Keepalive,
    Chat(ChatMessage),
    Reconnect {
        url: String,
    },
    /// Twitch a retiré l'abonnement : `authorization_revoked`,
    /// `user_removed`…
    Revocation {
        status: String,
    },
    Other,
}

fn read_badges(list: &Value) -> Badges {
    let mut badges = Badges::default();
    for badge in list.as_array().into_iter().flatten() {
        match badge["set_id"].as_str().unwrap_or_default() {
            "broadcaster" => badges.broadcaster = true,
            "moderator" => badges.moderator = true,
            "vip" => badges.vip = true,
            "subscriber" | "founder" => badges.subscriber = true,
            _ => {}
        }
    }
    badges
}

fn read_chat(event: &Value) -> ChatMessage {
    let text = |name: &str| event[name].as_str().unwrap_or_default().to_string();
    let source = event["source_broadcaster_user_id"].as_str();
    ChatMessage {
        id: text("message_id"),
        user_id: text("chatter_user_id"),
        user_login: text("chatter_user_login"),
        user_name: text("chatter_user_name"),
        text: event["message"]["text"]
            .as_str()
            .unwrap_or_default()
            .to_string(),
        badges: read_badges(&event["badges"]),
        shared: source.is_some_and(|id| id != event["broadcaster_user_id"]),
    }
}

/// Lit un message de la WebSocket.
pub fn parse(text: &str) -> Result<Event> {
    let value: Value = serde_json::from_str(text)?;
    let metadata = &value["metadata"];
    let payload = &value["payload"];
    Ok(
        match metadata["message_type"].as_str().unwrap_or_default() {
            "session_welcome" => Event::Welcome {
                session: payload["session"]["id"]
                    .as_str()
                    .ok_or_else(|| anyhow!("bienvenue sans id de session"))?
                    .to_string(),
                keepalive: payload["session"]["keepalive_timeout_seconds"]
                    .as_u64()
                    .unwrap_or(10),
            },
            "session_keepalive" => Event::Keepalive,
            "session_reconnect" => Event::Reconnect {
                url: payload["session"]["reconnect_url"]
                    .as_str()
                    .ok_or_else(|| anyhow!("reconnexion sans adresse"))?
                    .to_string(),
            },
            "notification" if metadata["subscription_type"] == "channel.chat.message" => {
                Event::Chat(read_chat(&payload["event"]))
            }
            "revocation" => Event::Revocation {
                status: payload["subscription"]["status"]
                    .as_str()
                    .unwrap_or_default()
                    .to_string(),
            },
            _ => Event::Other,
        },
    )
}

/// Ce que la boucle EventSub demande au module.
pub trait Listener {
    /// La connexion a été coupée (déconnexion, compte changé) : on s'arrête.
    fn stopped(&self) -> bool;
    /// Une WebSocket vient de s'ouvrir : de quoi la fermer depuis un autre
    /// fil.
    fn opened(&self, stopper: Stopper);
    /// Abonne la session aux événements voulus.
    fn subscribe(&self, session: &str) -> Result<()>;
    /// L'état de la connexion a changé ; `error` dit pourquoi elle est
    /// perdue.
    fn state(&self, state: SocketState, error: Option<String>);
    fn chat(&self, message: ChatMessage);
}

/// Ouvre une WebSocket et attend sa bienvenue. Rend la WebSocket, réglée sur
/// le keepalive annoncé, et l'id de session.
fn open(url: &str, listener: &impl Listener) -> Result<(WebSocket, String)> {
    let socket = WebSocket::connect(url)?;
    listener.opened(socket.stopper());
    socket.set_receive_timeout(Some(WELCOME_TIMEOUT));
    let text = match socket.receive()? {
        Message::Text(text) => text,
        Message::Close { code, reason } => {
            return Err(anyhow!("fermée avant la bienvenue ({code} {reason})"));
        }
    };
    let Event::Welcome { session, keepalive } = parse(&text)? else {
        return Err(anyhow!("premier message inattendu"));
    };
    socket.set_receive_timeout(Some(Duration::from_secs(keepalive) + KEEPALIVE_MARGIN));
    Ok((socket, session))
}

/// Écoute une connexion jusqu'à sa perte ou l'arrêt. `lived` passe à vrai au
/// premier message reçu après l'abonnement : l'attente repart alors de zéro.
fn listen(listener: &impl Listener, lived: &mut bool) -> Result<()> {
    listener.state(SocketState::Connecting, None);
    let (mut socket, session) = open(URL, listener)?;
    if listener.stopped() {
        return Ok(());
    }
    listener.subscribe(&session)?;
    listener.state(SocketState::Live, None);

    loop {
        let text = match socket.receive() {
            Ok(Message::Text(text)) => text,
            Ok(Message::Close { code, reason }) => {
                return Err(anyhow!("Twitch a fermé la connexion ({code} {reason})"));
            }
            Err(error) if error.is::<Timeout>() => {
                return Err(anyhow!("Twitch ne répond plus"));
            }
            Err(error) => return Err(error),
        };
        *lived = true;
        match parse(&text) {
            Ok(Event::Chat(message)) => listener.chat(message),
            Ok(Event::Reconnect { url }) => {
                // La nouvelle connexion d'abord ; l'ancienne se ferme une fois
                // la bienvenue reçue, sans perdre l'abonnement.
                let (next, _) = open(&url, listener)?;
                let previous = std::mem::replace(&mut socket, next);
                let _ = previous.close();
            }
            Ok(Event::Revocation { status }) => {
                return Err(anyhow!("abonnement retiré par Twitch ({status})"));
            }
            Ok(_) => {}
            Err(error) => {
                crate::logging::log_line!("message EventSub illisible\u{a0}: {error:#}");
            }
        }
        if listener.stopped() {
            return Ok(());
        }
    }
}

/// Attend `delay`, en rendant la main tout de suite si la connexion est
/// coupée entre-temps.
fn pause(delay: Duration, listener: &impl Listener) {
    let until = Instant::now() + delay;
    while !listener.stopped() && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(200));
    }
}

/// Garde la WebSocket ouverte tant que la connexion n'est pas coupée. Rend
/// `AccessLost` si Twitch n'accepte plus le compte.
pub fn run(listener: &impl Listener) -> Result<()> {
    let mut delay = RETRY_FIRST;
    while !listener.stopped() {
        let mut lived = false;
        let Err(error) = listen(listener, &mut lived) else {
            continue;
        };
        if listener.stopped() {
            break;
        }
        if is_access_lost(&error) {
            return Err(error);
        }
        if lived {
            delay = RETRY_FIRST;
        }
        crate::logging::log_line!("EventSub\u{a0}: {error:#}, nouvel essai dans {delay:?}");
        listener.state(SocketState::Retrying, Some(format!("{error:#}")));
        pause(delay, listener);
        delay = (delay * 2).min(RETRY_LAST);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_chat_message() {
        let text = r##"{
            "metadata": {
                "message_id": "befa7b53-d79d-478f-86b9-120f112b044e",
                "message_type": "notification",
                "message_timestamp": "2023-11-06T18:11:47.492253549Z",
                "subscription_type": "channel.chat.message",
                "subscription_version": "1"
            },
            "payload": {
                "subscription": { "type": "channel.chat.message", "version": "1" },
                "event": {
                    "broadcaster_user_id": "1971641",
                    "broadcaster_user_login": "streamer",
                    "broadcaster_user_name": "streamer",
                    "chatter_user_id": "4145994",
                    "chatter_user_login": "viewer32",
                    "chatter_user_name": "Viewer32",
                    "message_id": "cc106a89-1814-919d-454c-f4f2f970aae7",
                    "message": { "text": "!song", "fragments": [] },
                    "color": "#00FF7F",
                    "badges": [
                        { "set_id": "moderator", "id": "1", "info": "" },
                        { "set_id": "founder", "id": "0", "info": "16" },
                        { "set_id": "sub-gifter", "id": "1", "info": "" }
                    ],
                    "message_type": "text",
                    "source_broadcaster_user_id": null
                }
            }
        }"##;
        let Event::Chat(message) = parse(text).unwrap() else {
            panic!("message du chat attendu");
        };
        assert_eq!(message.id, "cc106a89-1814-919d-454c-f4f2f970aae7");
        assert_eq!(message.user_id, "4145994");
        assert_eq!(message.user_login, "viewer32");
        assert_eq!(message.user_name, "Viewer32");
        assert_eq!(message.text, "!song");
        assert_eq!(
            message.badges,
            Badges {
                broadcaster: false,
                moderator: true,
                vip: false,
                subscriber: true,
            }
        );
        assert!(!message.shared);
    }

    #[test]
    fn a_message_from_a_shared_chat_is_marked() {
        let text = r#"{
            "metadata": { "message_type": "notification", "subscription_type": "channel.chat.message" },
            "payload": { "event": {
                "broadcaster_user_id": "1", "source_broadcaster_user_id": "2",
                "message_id": "m", "message": { "text": "!queue" },
                "badges": [{ "set_id": "broadcaster" }, { "set_id": "vip" }]
            } }
        }"#;
        let Event::Chat(message) = parse(text).unwrap() else {
            panic!("message du chat attendu");
        };
        assert!(message.shared);
        assert!(message.badges.broadcaster && message.badges.vip);
    }

    #[test]
    fn reads_session_messages() {
        let welcome = r#"{
            "metadata": { "message_type": "session_welcome" },
            "payload": { "session": {
                "id": "AQoQexAWVYKSTIu4ec_2VAxyuhAB", "status": "connected",
                "keepalive_timeout_seconds": 10, "reconnect_url": null
            } }
        }"#;
        assert_eq!(
            parse(welcome).unwrap(),
            Event::Welcome {
                session: "AQoQexAWVYKSTIu4ec_2VAxyuhAB".into(),
                keepalive: 10,
            }
        );

        let reconnect = r#"{
            "metadata": { "message_type": "session_reconnect" },
            "payload": { "session": {
                "id": "AQoQexAWVYKSTIu4ec_2VAxyuhAB", "status": "reconnecting",
                "keepalive_timeout_seconds": null,
                "reconnect_url": "wss://eventsub.wss.twitch.tv?reconnect=true&id=AQoQ"
            } }
        }"#;
        assert_eq!(
            parse(reconnect).unwrap(),
            Event::Reconnect {
                url: "wss://eventsub.wss.twitch.tv?reconnect=true&id=AQoQ".into(),
            }
        );

        let keepalive = r#"{ "metadata": { "message_type": "session_keepalive" }, "payload": {} }"#;
        assert_eq!(parse(keepalive).unwrap(), Event::Keepalive);

        let broken = r#"{ "metadata": { "message_type": "session_reconnect" }, "payload": {} }"#;
        assert!(parse(broken).is_err());
    }
}
