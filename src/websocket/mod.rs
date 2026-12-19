//! WebSocket sécurisée (`wss://`) par WinHTTP, en mode synchrone : un fil
//! dédié appelle `receive` en boucle. Même pile que `http.rs` (certificats et
//! proxy de Windows), sans dépendance de plus.
//!
//! WinHTTP n'applique aucun délai de réception à `WinHttpWebSocketReceive` :
//! ni celui de `WinHttpSetTimeouts`, ni `WINHTTP_OPTION_RECEIVE_TIMEOUT` posé
//! sur la requête, et la poignée de la WebSocket refuse cette option
//! (`ERROR_WINHTTP_INCORRECT_HANDLE_TYPE`). Le délai est donc tenu par un fil
//! de garde qui ferme la poignée quand il expire.

mod connect;
mod guard;

use std::ffi::c_void;
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use anyhow::{Result, anyhow};
use windows::Win32::Networking::WinHttp::{
    ERROR_WINHTTP_CONNECTION_ERROR, ERROR_WINHTTP_OPERATION_CANCELLED,
    WINHTTP_WEB_SOCKET_BINARY_FRAGMENT_BUFFER_TYPE, WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE,
    WINHTTP_WEB_SOCKET_BUFFER_TYPE, WINHTTP_WEB_SOCKET_CLOSE_BUFFER_TYPE,
    WINHTTP_WEB_SOCKET_UTF8_FRAGMENT_BUFFER_TYPE, WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE,
    WinHttpWebSocketClose, WinHttpWebSocketQueryCloseStatus, WinHttpWebSocketReceive,
};

use guard::Shared;
pub use guard::{Stopper, Timeout};

/// Taille lue à chaque appel de `WinHttpWebSocketReceive`.
const CHUNK: usize = 16 * 1024;

/// Au-delà, un message est refusé. Un message EventSub fait quelques Ko.
const MESSAGE_LIMIT: usize = 1024 * 1024;

/// La raison d'une trame de fermeture tient en 123 octets (RFC 6455).
const REASON_LIMIT: usize = 123;

/// `ERROR_INVALID_HANDLE` et `ERROR_INVALID_OPERATION` de Win32, que rend
/// WinHTTP sur une WebSocket déjà fermée.
const ERROR_INVALID_HANDLE: u32 = 6;
const ERROR_INVALID_OPERATION: u32 = 4317;

/// Code de fermeture normale.
const NORMAL_CLOSURE: u16 = 1000;

/// Un message reçu.
#[derive(Debug, PartialEq)]
pub enum Message {
    Text(String),
    /// Le serveur a fermé la connexion. 1005 si sa trame ne portait pas de code.
    Close {
        code: u16,
        reason: String,
    },
}

pub struct WebSocket {
    shared: Arc<Shared>,
    watcher: Option<JoinHandle<()>>,
}

impl WebSocket {
    /// Borne chaque `receive` à venir ; `None` attend sans limite.
    pub fn set_receive_timeout(&self, timeout: Option<Duration>) {
        self.shared.guard.lock().unwrap().timeout = timeout;
    }

    pub fn stopper(&self) -> Stopper {
        Stopper {
            shared: self.shared.clone(),
        }
    }

    /// Arme le fil de garde pour un `receive`, ou le désarme.
    fn arm(&self, armed: bool) -> bool {
        let mut guard = self.shared.guard.lock().unwrap();
        guard.until = match (armed, guard.timeout) {
            (true, Some(timeout)) => Some(Instant::now() + timeout),
            _ => None,
        };
        self.shared.wake.notify_one();
        guard.expired
    }

    /// Attend le prochain message et recolle ses fragments. Une erreur
    /// `Timeout` (à tester par `error.is::<Timeout>()`) signale un silence
    /// plus long que le délai ; toute autre erreur, une connexion perdue.
    pub fn receive(&self) -> Result<Message> {
        self.arm(true);
        let outcome = self.receive_message();
        if self.arm(false) && outcome.is_err() {
            return Err(Timeout.into());
        }
        outcome
    }

    fn receive_message(&self) -> Result<Message> {
        let mut message = Vec::new();
        loop {
            let start = message.len();
            if start >= MESSAGE_LIMIT {
                return Err(anyhow!("message trop volumineux"));
            }
            message.resize(start + CHUNK, 0);
            let mut read = 0u32;
            let mut kind = WINHTTP_WEB_SOCKET_BUFFER_TYPE::default();
            let status = unsafe {
                WinHttpWebSocketReceive(
                    self.shared.raw(),
                    message[start..].as_mut_ptr() as *mut c_void,
                    CHUNK as u32,
                    &mut read,
                    &mut kind,
                )
            };
            message.truncate(start + read as usize);
            if status != 0 {
                return Err(anyhow!("réception interrompue ({})", describe(status)));
            }
            match kind {
                WINHTTP_WEB_SOCKET_UTF8_FRAGMENT_BUFFER_TYPE
                | WINHTTP_WEB_SOCKET_BINARY_FRAGMENT_BUFFER_TYPE => continue,
                WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE => {
                    return Ok(Message::Text(String::from_utf8(message)?));
                }
                WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE => {
                    return Err(anyhow!("message binaire inattendu"));
                }
                WINHTTP_WEB_SOCKET_CLOSE_BUFFER_TYPE => return Ok(self.close_status()),
                other => return Err(anyhow!("trame inconnue ({})", other.0)),
            }
        }
    }

    /// Lit le code et la raison de la trame de fermeture reçue, puis y
    /// répond : sans cette réponse, le serveur voit une fermeture anormale
    /// (1006).
    fn close_status(&self) -> Message {
        let mut code = 0u16;
        let mut reason = [0u8; REASON_LIMIT];
        let mut length = 0u32;
        let status = unsafe {
            WinHttpWebSocketQueryCloseStatus(
                self.shared.raw(),
                &mut code,
                Some(reason.as_mut_ptr() as *mut c_void),
                REASON_LIMIT as u32,
                &mut length,
            )
        };
        if status != 0 {
            code = 1005;
            length = 0;
        }
        unsafe {
            let _ = WinHttpWebSocketClose(self.shared.raw(), NORMAL_CLOSURE, None, 0);
        }
        Message::Close {
            code,
            reason: String::from_utf8_lossy(&reason[..length as usize]).into_owned(),
        }
    }

    /// Ferme proprement : envoie la trame de fermeture (ou répond à celle du
    /// serveur) et attend la fin de l'échange.
    pub fn close(self) -> Result<()> {
        let status = unsafe { WinHttpWebSocketClose(self.shared.raw(), NORMAL_CLOSURE, None, 0) };
        match status {
            0 => Ok(()),
            code => Err(anyhow!("fermeture incomplète ({})", describe(code))),
        }
    }
}

impl Drop for WebSocket {
    fn drop(&mut self) {
        self.shared.guard.lock().unwrap().finished = true;
        self.shared.wake.notify_one();
        if let Some(watcher) = self.watcher.take() {
            let _ = watcher.join();
        }
    }
}

/// Code d'erreur WinHTTP, avec son sens pour les plus courants.
fn describe(code: u32) -> String {
    let meaning = match code {
        ERROR_WINHTTP_OPERATION_CANCELLED => "\u{a0}: opération annulée",
        ERROR_WINHTTP_CONNECTION_ERROR => "\u{a0}: connexion interrompue",
        ERROR_INVALID_HANDLE | ERROR_INVALID_OPERATION => "\u{a0}: WebSocket déjà fermée",
        _ => "",
    };
    format!("erreur {code}{meaning}")
}
