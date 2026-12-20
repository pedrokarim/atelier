//! Le serveur local pour OBS : `http://localhost:<port>` (47823 par
//! défaut), à coller comme source navigateur. YouTube refuse le lecteur
//! servi depuis `127.0.0.1` (erreur 150) : les adresses données sont en
//! `localhost`.
//!
//! | Chemin | Contenu |
//! |---|---|
//! | `/player` | lecteur YouTube, sans visuel |
//! | `/now-playing`, `/queue` | cartes « en cours » et « à suivre » |
//! | `/obs/<fichier>` | fichiers communs de `ui/modules/stream/obs/`, police Geist |
//! | `/obs/themes/<thème>.css` | feuilles du catalogue des habillages |
//! | `/covers/<fichier>` | pochettes en cache |
//! | `/events` | Server-Sent Events ; `?player=<id>` pour le lecteur |
//! | `POST /player/state`, `/player/ended`, `/player/error` | ce que dit le lecteur |
//!
//! N'écoute que sur la boucle locale (127.0.0.1 et ::1). Une connexion par
//! requête, chacune sur son fil.

mod events;
mod http;

#[cfg(test)]
mod tests;

use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Deserialize;

pub use self::events::Events;
use self::http::Request;
use super::effects::{change, live_view, publish_live};
use super::playback::{self, Beat};
use super::session::now_ms;
use super::state::Shared;
use crate::logging::log_line;

/// Pages et fichiers servis, embarqués dans le binaire.
const PLAYER: &str = include_str!("../../../../ui/modules/stream/obs/player.html");
const NOW_PLAYING: &str = include_str!("../../../../ui/modules/stream/obs/now-playing.html");
const QUEUE: &str = include_str!("../../../../ui/modules/stream/obs/queue.html");

/// Les fichiers communs de `ui/modules/stream/obs/`, servis sous
/// `/obs/<nom>`. Un fichier ajouté au dossier s'ajoute ici (un test le
/// vérifie).
/// La carte d'origine, sous les thèmes et le CSS de l'utilisateur.
pub const OBS_CSS: &str = include_str!("../../../../ui/modules/stream/obs/obs.css");

const SHARED_FILES: &[(&str, &str)] = &[
    ("obs.css", OBS_CSS),
    (
        "obs.js",
        include_str!("../../../../ui/modules/stream/obs/obs.js"),
    ),
];

/// Les pages servies à la racine, d'après leur chemin.
const PAGES: &[(&str, &str)] = &[
    ("/player", PLAYER),
    ("/now-playing", NOW_PLAYING),
    ("/queue", QUEUE),
];

/// Le serveur en cours : chaque démarrage change de génération, et les fils
/// d'une génération périmée s'arrêtent.
#[derive(Default)]
pub struct Server {
    generation: AtomicU64,
}

/// Ouvre (ou rouvre sur un autre port) le serveur local.
pub fn start(shared: &Arc<Shared>, port: u16) {
    let previous = shared.overlay_info().port;
    let generation = stop(shared, previous);
    let listeners: Vec<TcpListener> = ["127.0.0.1", "::1"]
        .into_iter()
        .filter_map(|address| TcpListener::bind((address, port)).ok())
        .collect();
    let error = listeners.is_empty().then(|| {
        log_line!("Twitch\u{a0}: port {port} déjà pris, serveur OBS fermé");
        format!("Le port {port} est déjà pris\u{a0}: choisissez-en un autre dans les règles.")
    });
    {
        let mut info = shared.overlay.lock().unwrap();
        info.port = port;
        info.error = error;
    }
    for listener in listeners {
        let shared = shared.clone();
        let spawned = std::thread::Builder::new()
            .name("stream-overlay".into())
            .spawn(move || accept(&shared, listener, port, generation));
        if let Err(error) = spawned {
            log_line!("Twitch\u{a0}: serveur OBS non démarré\u{a0}: {error}");
        }
    }
    publish_live(shared);
}

/// Arrête le serveur qui écoute sur `port` et ferme les flux ouverts. Rend
/// la nouvelle génération.
pub fn stop(shared: &Shared, port: u16) -> u64 {
    let generation = shared.server.generation.fetch_add(1, Ordering::SeqCst) + 1;
    if port != 0 {
        // Débloque `accept` : le fil voit la nouvelle génération et s'arrête.
        for address in ["127.0.0.1", "::1"] {
            if let Ok(ip) = address.parse::<std::net::IpAddr>() {
                let _ = TcpStream::connect_timeout(&(ip, port).into(), Duration::from_millis(300));
            }
        }
    }
    shared.events.close_all();
    generation
}

fn accept(shared: &Arc<Shared>, listener: TcpListener, port: u16, generation: u64) {
    for stream in listener.incoming() {
        if shared.server.generation.load(Ordering::SeqCst) != generation {
            return;
        }
        let Ok(stream) = stream else { continue };
        let shared = shared.clone();
        let _ = std::thread::Builder::new()
            .name("stream-overlay-request".into())
            .spawn(move || serve(&shared, stream, port));
    }
}

fn serve(shared: &Shared, stream: TcpStream, port: u16) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let Ok(request) = http::read(&stream) else {
        let _ = http::status(&stream, 400);
        return;
    };
    if !http::local(&request, port) {
        let _ = http::status(&stream, 403);
        return;
    }
    let result = match (request.method.as_str(), request.path.as_str()) {
        ("GET", "/events") => return open_events(shared, stream, &request),
        ("GET", path) => get(&stream, path),
        ("POST", path) => post(shared, &stream, path, &request),
        _ => http::status(&stream, 405),
    };
    if let Err(error) = result {
        log_line!("Twitch\u{a0}: réponse OBS interrompue\u{a0}: {error}");
    }
}

/// Un nom de fichier sans dossier ni chemin relatif.
fn plain_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && name
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.'))
}

fn get(stream: &TcpStream, path: &str) -> std::io::Result<()> {
    if let Some((_, page)) = PAGES.iter().find(|(known, _)| *known == path) {
        return http::respond(
            stream,
            200,
            http::content_type(".html"),
            "no-store",
            page.as_bytes(),
        );
    }
    if let Some(name) = path.strip_prefix("/obs/") {
        if name == "geist.woff2" {
            let cache = "max-age=604800";
            return http::respond(stream, 200, "font/woff2", cache, crate::ui::GEIST_SANS);
        }
        if let Some(theme) = name
            .strip_prefix("themes/")
            .and_then(|file| file.strip_suffix(".css"))
            .and_then(super::skins::theme)
        {
            let kind = http::content_type(".css");
            return http::respond(stream, 200, kind, "no-store", theme.css.as_bytes());
        }
        if let Some((_, file)) = SHARED_FILES.iter().find(|(known, _)| *known == name) {
            return http::respond(
                stream,
                200,
                http::content_type(name),
                "no-store",
                file.as_bytes(),
            );
        }
    }
    if let Some(name) = path.strip_prefix("/covers/")
        && plain_name(name)
        && let Some(bytes) =
            super::sources::covers_dir().and_then(|dir| std::fs::read(dir.join(name)).ok())
    {
        return http::respond(
            stream,
            200,
            http::content_type(name),
            "max-age=86400",
            &bytes,
        );
    }
    http::status(stream, 404)
}

/// `/events` : la page reçoit la vue Live, puis chaque changement. Avec
/// `?player=<id>`, c'est le lecteur : il prend la main.
fn open_events(shared: &Shared, stream: TcpStream, request: &Request) {
    let player = request
        .param("player")
        .filter(|id| plain_name(id) && id.len() <= 64)
        .map(str::to_string);
    // L'habillage d'abord : la page s'habille avant de montrer la carte.
    let skins = serde_json::json!(shared.skins());
    let opening = [("skin", skins), ("live", live_view(shared))];
    shared.events.add(stream, player.clone(), &opening);
    if let Some(player) = player {
        shared.events.standby_others(&player);
        change(shared, |library, rules, fx| {
            playback::connect(library, rules, &player, now_ms(), fx)
        });
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlayerReport {
    player_id: String,
    #[serde(default)]
    video_id: String,
    #[serde(default)]
    code: u16,
}

fn post(shared: &Shared, stream: &TcpStream, path: &str, request: &Request) -> std::io::Result<()> {
    let now = now_ms();
    match path {
        "/player/state" => {
            let Ok(beat) = serde_json::from_slice::<Beat>(&request.body) else {
                return http::status(stream, 400);
            };
            change(shared, |library, rules, fx| {
                playback::beat(library, rules, &beat, now, fx)
            });
        }
        "/player/ended" | "/player/error" => {
            let Ok(report) = serde_json::from_slice::<PlayerReport>(&request.body) else {
                return http::status(stream, 400);
            };
            let (player, video) = (report.player_id.as_str(), report.video_id.as_str());
            change(shared, |library, rules, fx| {
                if path == "/player/ended" {
                    playback::ended(library, rules, player, video, now, fx);
                } else {
                    playback::failed(library, rules, player, video, report.code, now, fx);
                }
            });
        }
        _ => return http::status(stream, 404),
    }
    http::status(stream, 204)
}

/// Le fil de garde : lecteur absent depuis 6 s, flux à garder ouverts.
pub fn watch(shared: &Arc<Shared>) {
    let shared = shared.clone();
    let spawned = std::thread::Builder::new()
        .name("stream-watch".into())
        .spawn(move || {
            let mut tick: u64 = 0;
            let mut was_connected = false;
            while !shared.stopping() {
                std::thread::sleep(Duration::from_secs(1));
                tick += 1;
                let connected = shared.music.lock().unwrap().link.connected(now_ms());
                if connected != was_connected {
                    was_connected = connected;
                    publish_live(&shared);
                }
                if tick.is_multiple_of(15) {
                    shared.events.keepalive();
                }
            }
        });
    if let Err(error) = spawned {
        log_line!("Twitch\u{a0}: fil de garde non démarré\u{a0}: {error}");
    }
}
