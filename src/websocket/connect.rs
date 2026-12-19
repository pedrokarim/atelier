//! Ouverture d'une WebSocket : requête HTTPS, passage en WebSocket, fil de
//! garde.

use std::borrow::Cow;
use std::sync::atomic::AtomicPtr;
use std::sync::{Arc, Condvar, Mutex};

use anyhow::{Result, anyhow};
use windows::Win32::Networking::WinHttp::{
    INTERNET_DEFAULT_HTTPS_PORT, WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET, WinHttpReceiveResponse,
    WinHttpSendRequest, WinHttpSetOption, WinHttpWebSocketCompleteUpgrade,
};

use super::WebSocket;
use super::guard::{Guard, Shared, watch};
use crate::http::{Opened, TIMEOUT_MS};

/// Ce que donne une adresse `wss://hôte[:port]/chemin?requête`.
#[derive(Debug, PartialEq)]
struct Target<'a> {
    host: &'a str,
    port: u16,
    path: Cow<'a, str>,
}

/// Seul `wss://` est accepté : rien ne part en clair.
fn split_url(url: &str) -> Result<Target<'_>> {
    let rest = url
        .strip_prefix("wss://")
        .ok_or_else(|| anyhow!("adresse WebSocket non sécurisée refusée\u{a0}: {url}"))?;
    // L'adresse de reconnexion d'EventSub peut porter sa requête sans `/`
    // (`wss://hôte?reconnect=true`) : WinHTTP veut alors `/?reconnect=true`.
    let (authority, path) = match rest.find(['/', '?']) {
        Some(index) if rest[index..].starts_with('?') => {
            (&rest[..index], Cow::Owned(format!("/{}", &rest[index..])))
        }
        Some(index) => (&rest[..index], Cow::Borrowed(&rest[index..])),
        None => (rest, Cow::Borrowed("/")),
    };
    let (host, port) = match authority.rsplit_once(':') {
        Some((host, port)) => (
            host,
            port.parse()
                .map_err(|_| anyhow!("port invalide dans {url}"))?,
        ),
        None => (authority, INTERNET_DEFAULT_HTTPS_PORT),
    };
    Ok(Target { host, port, path })
}

impl WebSocket {
    /// Ouvre la WebSocket. `receive` attend sans limite tant que
    /// `set_receive_timeout` n'a pas été appelé.
    pub fn connect(url: &str) -> Result<WebSocket> {
        let target = split_url(url)?;
        let host = target.host;
        let opened = Opened::new("GET", host, target.port, &target.path, TIMEOUT_MS)?;
        let Opened {
            request,
            connection,
            session,
        } = opened;

        let socket = unsafe {
            WinHttpSetOption(Some(request.0), WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET, None)?;
            WinHttpSendRequest(request.0, None, None, 0, 0, 0)
                .map_err(|error| anyhow!("{host} injoignable ({error})"))?;
            WinHttpReceiveResponse(request.0, std::ptr::null_mut())
                .map_err(|error| anyhow!("{host} n’a pas répondu ({error})"))?;

            let status = crate::http::status(&request)?;
            if status != 101 {
                return Err(anyhow!("{host} a refusé la WebSocket ({status})"));
            }

            let socket = WinHttpWebSocketCompleteUpgrade(request.0, None);
            if socket.is_null() {
                return Err(anyhow!(
                    "passage en WebSocket impossible ({})",
                    windows::core::Error::from_thread()
                ));
            }
            socket
        };
        // La poignée de la requête ne sert plus une fois la WebSocket obtenue.
        drop(request);

        let shared = Arc::new(Shared {
            socket: AtomicPtr::new(socket),
            guard: Mutex::new(Guard::default()),
            wake: Condvar::new(),
            _connection: connection,
            _session: session,
        });
        let watched = shared.clone();
        let watcher = std::thread::Builder::new()
            .name("websocket-guard".into())
            .spawn(move || watch(watched))?;
        Ok(WebSocket {
            shared,
            watcher: Some(watcher),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_secure_websocket_urls_only() {
        assert_eq!(
            split_url("wss://eventsub.wss.twitch.tv/ws?keepalive_timeout_seconds=30").unwrap(),
            Target {
                host: "eventsub.wss.twitch.tv",
                port: 443,
                path: "/ws?keepalive_timeout_seconds=30".into(),
            }
        );
        assert_eq!(
            split_url("wss://exemple.fr:8443").unwrap(),
            Target {
                host: "exemple.fr",
                port: 8443,
                path: "/".into(),
            }
        );
        assert_eq!(
            split_url("wss://eventsub.wss.twitch.tv?reconnect=true&id=AQoQ").unwrap(),
            Target {
                host: "eventsub.wss.twitch.tv",
                port: 443,
                path: "/?reconnect=true&id=AQoQ".into(),
            }
        );
        assert!(split_url("ws://127.0.0.1:8080/ws").is_err());
        assert!(split_url("https://exemple.fr/").is_err());
    }
}
