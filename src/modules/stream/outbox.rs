//! Les messages postés dans le chat, un par un, sur leur propre fil : ni le
//! fil EventSub, ni le serveur d'OBS, ni l'interface n'attendent Twitch.

use std::sync::Arc;
use std::sync::mpsc::{Receiver, Sender, channel};

use super::session::{lose_access, phrase};
use super::state::{Exchange, Shared};
use super::text;
use super::twitch::{helix, is_access_lost};
use crate::logging::log_line;

pub struct Outgoing {
    pub text: String,
    /// Message auquel répondre ; `None` pour un message seul (annonce).
    pub parent: Option<String>,
    /// L'échange à noter une fois la réponse partie.
    pub exchange: Option<Exchange>,
}

/// Démarre le fil des messages.
pub fn start(shared: &Arc<Shared>) {
    let (sender, receiver) = channel();
    *shared.outbox.lock().unwrap() = Some(sender);
    let shared = shared.clone();
    let spawned = std::thread::Builder::new()
        .name("stream-outbox".into())
        .spawn(move || run(&shared, receiver));
    if let Err(error) = spawned {
        log_line!("Twitch\u{a0}: fil des messages non démarré\u{a0}: {error}");
    }
}

fn queue(shared: &Shared, message: Outgoing) {
    let sender: Option<Sender<Outgoing>> = shared.outbox.lock().unwrap().clone();
    match sender {
        Some(sender) => {
            let _ = sender.send(message);
        }
        // Sans fil (tests), l'échange est noté sans réponse.
        None => {
            if let Some(exchange) = message.exchange {
                shared.record(exchange);
            }
        }
    }
}

/// Un message seul dans le chat.
pub fn say(shared: &Shared, text: String) {
    queue(
        shared,
        Outgoing {
            text,
            parent: None,
            exchange: None,
        },
    );
}

/// Une réponse au message `parent`, notée avec son échange.
pub fn reply(shared: &Shared, parent: &str, text: String, exchange: Exchange) {
    queue(
        shared,
        Outgoing {
            text,
            parent: Some(parent.to_string()),
            exchange: Some(exchange),
        },
    );
}

fn run(shared: &Shared, receiver: Receiver<Outgoing>) {
    for message in receiver {
        let sent = send(shared, &message);
        if let Some(mut exchange) = message.exchange {
            exchange.reply = sent.then_some(message.text);
            shared.record(exchange);
        }
    }
}

fn send(shared: &Shared, message: &Outgoing) -> bool {
    let Some(account) = shared.credentials.account() else {
        return false;
    };
    let line = text::chat_line(&message.text);
    let session = shared.current_session();
    match helix::send_message(
        &shared.credentials,
        &account.id,
        &line,
        message.parent.as_deref(),
    ) {
        Ok(()) => true,
        Err(error) if is_access_lost(&error) => {
            lose_access(shared, session);
            false
        }
        Err(error) => {
            log_line!("Twitch\u{a0}: message non envoyé\u{a0}: {error:#}");
            shared.set_error(Some(phrase("Message non envoyé dans le chat", &error)));
            false
        }
    }
}
