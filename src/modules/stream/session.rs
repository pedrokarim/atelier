//! La vie de la connexion au compte Twitch : demande de code et attente de
//! l'accord, reprise au démarrage, validation toutes les heures, chat,
//! déconnexion.
//!
//! Chaque session porte un numéro (`Shared::session`). Se connecter ou se
//! déconnecter en change : les fils de l'ancienne session le voient et
//! s'arrêtent, sa WebSocket est fermée.

use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::{Result, anyhow};

use super::chat::Chat;
use super::state::{Link, Shared, State, sentence};
use super::twitch::auth::{self, Poll};
use super::twitch::eventsub::{self, SocketState};
use super::twitch::{AccessLost, helix, is_access_lost};
use super::{ID, MAIN_PAGE};
use crate::ipc::{Notice, NoticeAction, Responder};
use crate::logging::log_line;

/// Validation du jeton exigée par Twitch : au démarrage, puis toutes les
/// heures.
const VALIDATE_EVERY: Duration = Duration::from_secs(3600);

/// Le jeton d'accès est renouvelé quand il lui reste moins que cela.
const RENEW_BEFORE_MS: i64 = 10 * 60 * 1000;

/// Battement de l'entretien des jetons.
const TICK: Duration = Duration::from_secs(30);

pub(super) fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Une erreur précédée de son contexte, en phrase.
pub(super) fn phrase(context: &str, error: &anyhow::Error) -> String {
    sentence(&format!("{context}\u{a0}: {error:#}"))
}

fn spawn(name: &str, work: impl FnOnce() + Send + 'static) {
    if let Err(error) = std::thread::Builder::new().name(name.into()).spawn(work) {
        log_line!("fil {name} non démarré\u{a0}: {error}");
    }
}

/// Attend `delay` tant que `keep` reste vrai ; rend `keep` à la fin.
fn wait_while(delay: Duration, keep: impl Fn() -> bool) -> bool {
    let until = Instant::now() + delay;
    while keep() && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(200));
    }
    keep()
}

/// Lance la connexion d'un compte : code d'appareil, page d'activation
/// ouverte dans le navigateur, puis attente de l'accord sur un fil. La
/// réponse part dès que le code est connu.
pub fn connect(shared: &Arc<Shared>, reply: Responder) {
    let pending = shared.state.lock().unwrap().link.is_some();
    if pending || shared.credentials.tokens().is_some() {
        return reply.ok(shared.status());
    }
    let link = shared.next_link();
    let shared = shared.clone();
    spawn("stream-link", move || link_account(&shared, link, reply));
}

fn link_account(shared: &Arc<Shared>, link: u64, reply: Responder) {
    let device = match auth::request_device() {
        Ok(device) => device,
        Err(error) => {
            log_line!("Twitch\u{a0}: demande de code refusée\u{a0}: {error:#}");
            shared.set_error(Some(phrase("Connexion à Twitch impossible", &error)));
            return reply.ok(shared.status());
        }
    };
    if shared.current_link() != link {
        return reply.ok(shared.status());
    }
    let expires_at = now_ms() + device.expires_in as i64 * 1000;
    shared.update(|state| {
        state.link = Some(Link {
            user_code: device.user_code.clone(),
            verification_uri: device.verification_uri.clone(),
            expires_at,
        });
        state.error = None;
    });
    if let Err(error) = crate::shell::open_target(&device.verification_uri) {
        log_line!("Twitch\u{a0}: page d'activation non ouverte\u{a0}: {error:#}");
    }
    reply.ok(shared.status());

    let mut interval = Duration::from_secs(device.interval);
    let active = || shared.current_link() == link;
    while wait_while(interval, active) {
        if now_ms() >= expires_at {
            return end_link(shared, link, Some(EXPIRED.into()));
        }
        match auth::poll(&device.device_code, now_ms()) {
            Ok(Poll::Pending) => {}
            Ok(Poll::SlowDown) => interval += Duration::from_secs(5),
            Ok(Poll::Granted(tokens)) => {
                if !active() {
                    return;
                }
                if let Err(error) = shared.credentials.store(tokens) {
                    log_line!("jetons Twitch non enregistrés\u{a0}: {error:#}");
                }
                log_line!("Twitch\u{a0}: compte connecté");
                end_link(shared, link, None);
                return start_session(shared);
            }
            Ok(Poll::Expired) => return end_link(shared, link, Some(EXPIRED.into())),
            Ok(Poll::Failed(message)) => {
                let error = sentence(&format!("Twitch a refusé la connexion\u{a0}: {message}"));
                return end_link(shared, link, Some(error));
            }
            // Réseau coupé un instant : on réessaie au battement suivant.
            Err(error) => log_line!("Twitch\u{a0}: interrogation du jeton\u{a0}: {error:#}"),
        }
    }
}

const EXPIRED: &str = "Le code a expiré avant d’être validé\u{a0}: relancez la connexion.";

/// Referme la demande de connexion `link`, si c'est encore celle en cours.
fn end_link(shared: &Shared, link: u64, error: Option<String>) {
    if shared.current_link() == link {
        shared.update(|state| {
            state.link = None;
            state.error = error;
        });
    }
}

/// Annule la demande de connexion en cours.
pub fn cancel(shared: &Shared) {
    shared.next_link();
    shared.update(|state| {
        state.link = None;
        state.error = None;
    });
}

/// Rouvre la page d'activation de la demande en cours.
pub fn open_activation(shared: &Shared) -> Result<()> {
    let link = shared.state.lock().unwrap().link.clone();
    let link = link.ok_or_else(|| anyhow!("Aucune connexion en attente."))?;
    crate::shell::open_target(&link.verification_uri)
}

/// Révoque les jetons, les efface et coupe le chat.
pub fn disconnect(shared: &Arc<Shared>, reply: Responder) {
    shared.next_link();
    shared.next_session();
    let shared = shared.clone();
    spawn("stream-disconnect", move || {
        if let Some(access) = shared.credentials.access()
            && let Err(error) = auth::revoke(&access)
        {
            log_line!("Twitch\u{a0}: révocation du jeton\u{a0}: {error:#}");
        }
        reset(&shared, None);
        log_line!("Twitch\u{a0}: compte déconnecté");
        reply.ok(shared.status());
    });
}

/// Oublie le compte et remet l'état à zéro.
fn reset(shared: &Shared, error: Option<String>) {
    let before = shared.status();
    shared.credentials.clear();
    *shared.state.lock().unwrap() = State {
        error,
        ..State::default()
    };
    shared.publish_if_changed(before);
}

/// Twitch n'accepte plus les jetons : on oublie le compte et on prévient.
pub(super) fn lose_access(shared: &Shared, session: u64) {
    if shared.current_session() != session {
        return;
    }
    shared.next_session();
    let message = "Twitch n’accepte plus la connexion de ce compte\u{a0}: reconnectez-le.";
    log_line!("Twitch\u{a0}: accès retiré, compte oublié");
    reset(shared, Some(message.into()));
    if let Some(host) = shared.host.lock().unwrap().clone() {
        host.notify(Notice {
            id: format!("{ID}:access"),
            module: ID.to_string(),
            title: "Twitch déconnecté".to_string(),
            body: message.to_string(),
            icon: None,
            glyph: Some("alert"),
            tone: "warning",
            countdown: None,
            timeout: None,
            actions: vec![NoticeAction::new("open", "Reconnecter Twitch", true)],
        });
    }
}

/// Démarre une session pour les jetons enregistrés.
pub fn start_session(shared: &Arc<Shared>) {
    let session = shared.next_session();
    let shared = shared.clone();
    spawn("stream-session", move || run_session(&shared, session));
}

/// Jeton validé (renouvelé s'il le faut) et profil du compte à jour.
fn prepare(shared: &Shared) -> Result<()> {
    let access = shared.credentials.access().ok_or(AccessLost)?;
    if !auth::validate(&access)? {
        shared.credentials.renew(&access, now_ms())?;
    }
    let user = helix::current_user(&shared.credentials)?;
    let before = shared.status();
    if let Err(error) = shared.credentials.set_account(user) {
        log_line!("profil Twitch non enregistré\u{a0}: {error:#}");
    }
    shared.publish_if_changed(before);
    Ok(())
}

fn run_session(shared: &Arc<Shared>, session: u64) {
    let current = || shared.current_session() == session;
    shared.update(|state| state.socket = SocketState::Connecting);

    // Sans réseau au démarrage, on réessaie avec une attente croissante.
    let mut delay = Duration::from_secs(2);
    loop {
        if !current() {
            return;
        }
        match prepare(shared) {
            Ok(()) => break,
            Err(error) if is_access_lost(&error) => return lose_access(shared, session),
            Err(error) => {
                log_line!("Twitch\u{a0}: reprise de la connexion\u{a0}: {error:#}");
                shared.update(|state| {
                    state.socket = SocketState::Retrying;
                    state.error = Some(phrase("Twitch injoignable", &error));
                });
                wait_while(delay, current);
                delay = (delay * 2).min(Duration::from_secs(60));
            }
        }
    }

    let chat = Chat::new(shared.clone(), session);
    spawn("stream-chat", move || {
        if let Err(error) = eventsub::run(&chat)
            && is_access_lost(&error)
        {
            lose_access(chat.shared(), session);
        }
    });
    maintain(shared, session);
}

/// Validation toutes les heures, renouvellement avant l'échéance, tant que
/// la session dure.
fn maintain(shared: &Shared, session: u64) {
    let current = || shared.current_session() == session;
    let mut next_check = Instant::now() + VALIDATE_EVERY;
    while wait_while(TICK, current) {
        let Some(tokens) = shared.credentials.tokens() else {
            return;
        };
        let result = if tokens.expires_at - now_ms() < RENEW_BEFORE_MS {
            shared.credentials.renew(&tokens.access, now_ms()).map(drop)
        } else if Instant::now() >= next_check {
            auth::validate(&tokens.access).and_then(|valid| {
                if !valid {
                    shared.credentials.renew(&tokens.access, now_ms())?;
                }
                Ok(())
            })
        } else {
            continue;
        };
        match result {
            Ok(()) => next_check = Instant::now() + VALIDATE_EVERY,
            Err(error) if is_access_lost(&error) => return lose_access(shared, session),
            // Réseau coupé : nouvel essai dans cinq minutes.
            Err(error) => {
                log_line!("Twitch\u{a0}: entretien du jeton\u{a0}: {error:#}");
                next_check = Instant::now() + Duration::from_secs(300);
            }
        }
    }
}

/// Page ouverte par la notification « Twitch déconnecté ».
pub fn open_page(shared: &Shared) {
    if let Some(host) = shared.host.lock().unwrap().clone() {
        host.open(MAIN_PAGE);
    }
}
