//! La boucle EventSub d'une session : état de la WebSocket, messages du
//! chat, réponses aux commandes.

use std::sync::Arc;
use std::time::Instant;

use anyhow::Result;

use super::commands;
use super::session::{lose_access, now_ms, phrase};
use super::state::{Exchange, Shared, sentence};
use super::twitch::eventsub::{ChatMessage, Listener, SocketState};
use super::twitch::{AccessLost, helix, is_access_lost};
use crate::logging::log_line;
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
        // Déconnecté entre-temps : `next_session` n'a pas vu cette WebSocket.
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
            // La WebSocket perdue est déjà fermée : sa poignée n'a plus à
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
        on_chat(&self.shared, self.session, message);
    }
}

/// Un message du chat : une commande reconnue reçoit sa réponse, au plus une
/// fois toutes les 5 s par commande.
fn on_chat(shared: &Shared, session: u64, message: ChatMessage) {
    shared.update(|state| state.last_message_at = Some(now_ms()));
    if message.shared {
        return;
    }
    let names = shared.config.lock().unwrap().commands.clone();
    let Some(invocation) = commands::recognize(&names, &message.text) else {
        return;
    };
    let command = invocation.command;
    let answer = commands::answer(command, &shared.queue.lock().unwrap()).filter(|_| {
        shared
            .cooldowns
            .lock()
            .unwrap()
            .try_use(command, Instant::now())
    });

    let reply = answer.and_then(|text| {
        let account = shared.credentials.account()?;
        match helix::reply(&shared.credentials, &account.id, &message.id, &text) {
            Ok(()) => Some(text),
            Err(error) if is_access_lost(&error) => {
                lose_access(shared, session);
                None
            }
            Err(error) => {
                log_line!("Twitch\u{a0}: réponse non envoyée\u{a0}: {error:#}");
                shared.set_error(Some(phrase("Réponse non envoyée dans le chat", &error)));
                None
            }
        }
    });

    shared.record(Exchange {
        at: now_ms(),
        user: message.user_name,
        text: message.text,
        command: Some(command),
        reply,
    });
}
