//! Débit vers YouTube et Spotify : une recherche à la fois, des requêtes
//! espacées, et 10 min de pause au premier 429 ou à la première page de
//! consentement. Google bloque l'adresse IP pendant 10 min après un
//! balayage (vu pendant les essais) : ce module est le seul passage vers
//! ces deux services.

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::Value;

use super::Refusal;
use crate::http::{self, Response};

/// Navigateur annoncé à YouTube et à la page embed de Spotify : les essais
/// ont été faits avec lui.
pub const BROWSER: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
                           (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const PAUSE: Duration = Duration::from_secs(10 * 60);
const LIMIT: usize = 4 * 1024 * 1024;
const TIMEOUT_MS: i32 = 15_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Service {
    YouTube,
    Spotify,
}

impl Service {
    fn index(self) -> usize {
        self as usize
    }

    fn name(self) -> &'static str {
        match self {
            Service::YouTube => "YouTube",
            Service::Spotify => "Spotify",
        }
    }
}

/// Rythme d'une recherche : une demande du chat attend peu, un import ou la
/// recherche d'un titre importé laisse 3 s entre deux requêtes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pace {
    Live,
    Batch,
}

impl Pace {
    fn gap(self) -> Duration {
        // Les essais réels (tests ignorés) espacent tout de 4 s.
        match self {
            _ if cfg!(test) => Duration::from_secs(4),
            Pace::Live => Duration::from_secs(1),
            Pace::Batch => Duration::from_secs(3),
        }
    }
}

struct Clock {
    pace: Pace,
    last: [Option<Instant>; 2],
    paused_until: [Option<Instant>; 2],
}

static TURN: Mutex<()> = Mutex::new(());
static CLOCK: Mutex<Clock> = Mutex::new(Clock {
    pace: Pace::Live,
    last: [None, None],
    paused_until: [None, None],
});

/// Requêtes envoyées depuis le lancement, comptées pour les essais réels.
#[cfg(test)]
static SENT: [std::sync::atomic::AtomicU32; 2] = [
    std::sync::atomic::AtomicU32::new(0),
    std::sync::atomic::AtomicU32::new(0),
];

fn clock() -> MutexGuard<'static, Clock> {
    CLOCK.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Le tour d'une recherche : tant qu'il est tenu, aucune autre ne part.
pub struct Turn {
    _guard: MutexGuard<'static, ()>,
}

pub fn turn(pace: Pace) -> Turn {
    let guard = TURN.lock().unwrap_or_else(PoisonError::into_inner);
    clock().pace = pace;
    Turn { _guard: guard }
}

/// Refus immédiat si le service est en pause.
pub fn check(service: Service) -> Result<(), Refusal> {
    let clock = clock();
    match clock.paused_until[service.index()] {
        Some(until) if until > Instant::now() => {
            let minutes = (until - Instant::now()).as_secs().div_ceil(60);
            Err(Refusal::Unavailable(format!(
                "{} limite les requêtes, nouvel essai dans {minutes}\u{a0}min",
                service.name()
            )))
        }
        _ => Ok(()),
    }
}

fn pause(service: Service, why: &str) -> Refusal {
    clock().paused_until[service.index()] = Some(Instant::now() + PAUSE);
    crate::logging::log_line!(
        "{}\u{a0}: {why}, recherches arrêtées 10\u{a0}min",
        service.name()
    );
    Refusal::Unavailable(format!("{} {why}", service.name()))
}

/// Envoie une requête vers `service`, au rythme du tour en cours. Un 429
/// met le service en pause ; une erreur réseau rend `Unavailable`.
pub fn send(
    service: Service,
    verb: &str,
    url: &str,
    headers: &str,
    body: Option<&[u8]>,
) -> Result<Response, Refusal> {
    check(service)?;
    let wait = {
        let clock = clock();
        clock.last[service.index()]
            .map(|last| (last + clock.pace.gap()).saturating_duration_since(Instant::now()))
            .unwrap_or_default()
    };
    thread::sleep(wait);

    let result = http::send(verb, url, headers, body, LIMIT, TIMEOUT_MS);
    clock().last[service.index()] = Some(Instant::now());
    #[cfg(test)]
    {
        SENT[service.index()].fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let status = result.as_ref().map_or(0, |response| response.status);
        eprintln!("{} {verb} {url} → {status}", service.name());
    }

    let response = result.map_err(|error| Refusal::Unavailable(format!("{error:#}")))?;
    if response.status == 429 {
        return Err(pause(service, "a répondu 429"));
    }
    Ok(response)
}

/// Le corps JSON d'une réponse 200. Une page HTML à la place (consentement,
/// contrôle anti-robot) met le service en pause.
pub fn json(service: Service, response: &Response) -> Result<Value, Refusal> {
    if response.status != 200 {
        return Err(Refusal::Unavailable(format!(
            "{} a répondu {}",
            service.name(),
            response.status
        )));
    }
    match serde_json::from_slice(&response.body) {
        Ok(value) => Ok(value),
        Err(_) if response.body.trim_ascii_start().starts_with(b"<") => {
            Err(pause(service, "a renvoyé une page au lieu des données"))
        }
        Err(error) => Err(Refusal::Unavailable(format!("réponse illisible ({error})"))),
    }
}

#[cfg(test)]
pub fn sent(service: Service) -> u32 {
    SENT[service.index()].load(std::sync::atomic::Ordering::Relaxed)
}
