//! La boucle EventSub d'une session : état de la WebSocket, messages du
//! chat, commandes.
//!
//! Rien ici n'attend le réseau : les réponses partent par `outbox`, les
//! recherches de `!sr` par `worker`.

use std::sync::Arc;
use std::time::Instant;

use anyhow::Result;

use super::commands::run::{self, Answer, Chatter};
use super::commands::{self, Command};
use super::outbox;
use super::queue::model::Requester;
use super::rules::Rank;
use super::session::now_ms;
use super::state::{Exchange, Shared, sentence};
use super::twitch::eventsub::{ChatMessage, Listener, SocketState};
use super::twitch::{AccessLost, helix};
use crate::websocket::Stopper;

/// La boucle EventSub d'une session.
pub struct Chat {
    shared: Arc<Shared>,
    session: u64,
}

impl Chat {
    pub fn new(shared: Arc<Shared>, session: u64) -> Self {
        Self { shared, session }
    }

    pub fn shared(&self) -> &Shared {
        &self.shared
    }
}

impl Listener for Chat {
    fn stopped(&self) -> bool {
        self.shared.current_session() != self.session
    }

    fn opened(&self, stopper: Stopper) {
        *self.shared.socket.lock().unwrap() = Some(stopper.clone());
        // Déconnecté entre-temps : `next_session` n'a pas vu cette WebSocket.
        if self.stopped() {
            stopper.abort();
        }
    }

    fn subscribe(&self, session: &str) -> Result<()> {
        let account = self.shared.credentials.account().ok_or(AccessLost)?;
        helix::subscribe_chat(&self.shared.credentials, session, &account.id)
    }

    fn state(&self, socket: SocketState, error: Option<String>) {
        if self.stopped() {
            return;
        }
        if socket == SocketState::Retrying {
            // La WebSocket perdue est déjà fermée : sa poignée n'a plus à
            // rester ouverte jusqu'à la suivante.
            self.shared.socket.lock().unwrap().take();
        }
        self.shared.update(|state| {
            state.socket = socket;
            match &error {
                Some(error) => {
                    state.error = Some(sentence(&format!("Chat Twitch perdu\u{a0}: {error}")))
                }
                None if socket == SocketState::Live => state.error = None,
                None => {}
            }
        });
    }

    fn chat(&self, message: ChatMessage) {
        on_chat(&self.shared, message);
    }
}

/// Un message du chat : une commande reconnue et permise est exécutée ; sa
/// réponse part au plus une fois toutes les 5 s (par commande, ou par
/// viewer pour les actions).
fn on_chat(shared: &Shared, message: ChatMessage) {
    let now = now_ms();
    shared.update(|state| state.last_message_at = Some(now));
    if message.shared {
        return;
    }
    let rules = shared.rules();
    let Some(invocation) = commands::recognize(&rules.commands, &message.text) else {
        return;
    };
    let command: Command = invocation.command;
    let chatter = Chatter {
        requester: Requester {
            user_id: message.user_id,
            login: message.user_login,
            display_name: message.user_name.clone(),
            rank: Rank::from_badges(&message.badges),
        },
        message_id: message.id,
    };
    let exchange = Exchange {
        at: now,
        user: message.user_name,
        text: message.text,
        command: Some(command),
        reply: None,
    };
    let speak = shared.cooldowns.lock().unwrap().try_use(
        command,
        &chatter.requester.user_id,
        Instant::now(),
    );

    let rule = rules.commands.get(command);
    let answer = if chatter.requester.rank < rule.min_rank {
        Answer::Now(format!(
            "Cette commande est réservée {}.",
            rule.min_rank.audience()
        ))
    } else {
        run::execute(shared, &chatter, &invocation, &exchange, speak, now)
    };
    match answer {
        Answer::Now(text) if speak => outbox::reply(shared, &chatter.message_id, text, exchange),
        Answer::Now(_) => shared.record(exchange),
        Answer::Later => {}
    }
}
