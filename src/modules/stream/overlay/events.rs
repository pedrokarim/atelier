//! Les Server-Sent Events de `/events` : la vue Live pour toutes les pages
//! d'OBS, les ordres pour le lecteur qui commande.
//!
//! Chaque page ouverte garde sa connexion ; l'hôte y écrit depuis n'importe
//! quel fil. Une page fermée est oubliée à la première écriture qui échoue
//! (au plus tard au battement de 15 s).

use std::io::Write;
use std::net::TcpStream;
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;

use crate::modules::stream::playback::PlayerCommand;

/// Délai d'écriture vers une page : une page figée ne bloque pas les autres
/// plus longtemps.
const WRITE_TIMEOUT: Duration = Duration::from_secs(2);

struct Client {
    stream: TcpStream,
    /// Identifiant du lecteur, pour la page `/player` ; `None` pour les
    /// autres pages et pour un lecteur mis en veille.
    player: Option<String>,
}

#[derive(Default)]
pub struct Events {
    clients: Mutex<Vec<Client>>,
}

/// Une trame SSE. Le JSON compact tient sur une ligne.
fn frame(event: &str, payload: &impl Serialize) -> Vec<u8> {
    let data = serde_json::to_string(payload).unwrap_or_else(|_| "null".into());
    format!("event: {event}\ndata: {data}\n\n").into_bytes()
}

impl Events {
    /// Ouvre le flux d'une page et lui envoie les trames d'ouverture
    /// (l'habillage, la vue du moment).
    pub fn add(&self, mut stream: TcpStream, player: Option<String>, opening: &[(&str, Value)]) {
        let _ = stream.set_write_timeout(Some(WRITE_TIMEOUT));
        let head = "HTTP/1.1 200 OK\r\n\
                    Content-Type: text/event-stream; charset=utf-8\r\n\
                    Cache-Control: no-store\r\n\
                    Connection: keep-alive\r\n\r\n\
                    retry: 2000\n\n";
        let mut bytes = head.as_bytes().to_vec();
        for (event, payload) in opening {
            bytes.extend(frame(event, payload));
        }
        if stream.write_all(&bytes).is_ok() {
            self.clients.lock().unwrap().push(Client { stream, player });
        }
    }

    /// Écrit aux pages choisies par `to` ; oublie celles qui ne répondent
    /// plus.
    fn send(&self, bytes: &[u8], to: impl Fn(&Client) -> bool) {
        self.clients
            .lock()
            .unwrap()
            .retain_mut(|client| !to(client) || client.stream.write_all(bytes).is_ok());
    }

    /// `event: <event>` à toutes les pages.
    pub fn broadcast(&self, event: &str, payload: &impl Serialize) {
        self.send(&frame(event, payload), |_| true);
    }

    /// Un ordre au lecteur qui commande.
    pub fn command(&self, player: &str, command: &PlayerCommand) {
        self.send(&frame("command", command), |client| {
            client.player.as_deref() == Some(player)
        });
    }

    /// Le lecteur `active` prend la main : les autres lecteurs se taisent
    /// et ne reçoivent plus d'ordres.
    pub fn standby_others(&self, active: &str) {
        let bytes = frame("command", &PlayerCommand::Standby);
        self.clients
            .lock()
            .unwrap()
            .retain_mut(|client| match client.player.as_deref() {
                Some(player) if player != active => {
                    client.player = None;
                    client.stream.write_all(&bytes).is_ok()
                }
                _ => true,
            });
    }

    /// Commentaire SSE : garde les connexions ouvertes et repère les pages
    /// fermées.
    pub fn keepalive(&self) {
        self.send(b": ping\n\n", |_| true);
    }

    pub fn close_all(&self) {
        for client in self.clients.lock().unwrap().drain(..) {
            let _ = client.stream.shutdown(std::net::Shutdown::Both);
        }
    }

    /// Nombre de pages ouvertes.
    #[cfg(test)]
    pub fn len(&self) -> usize {
        self.clients.lock().unwrap().len()
    }
}
