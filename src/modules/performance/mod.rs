//! Module « Performances » : ce qui freine l'ordinateur pendant un jeu, et
//! de quoi le voir en direct.
//!
//! - **La carte graphique** : la puissance que le pilote lui accorde, sa
//!   fréquence, sa température, et la raison quand elle ralentit.
//! - **Les puces graphiques** : quel programme dessine sur quelle puce, et
//!   laquelle est saturée.
//! - **Le processeur, les disques, le réseau** (débit et ping).
//! - **Les écrans et l'alimentation** : un écran réglé sous sa fréquence, le
//!   mode économie, un pilote installé sans redémarrage.
//!
//! Les mesures ne tournent qu'à la demande : une fois par seconde tant
//! qu'une page ou un widget regarde, et toutes les 30 secondes sinon, pour
//! prévenir quand la carte est bridée. La carte NVIDIA n'est interrogée que si
//! un programme s'en sert déjà, ou que la page est ouverte : l'interroger la
//! réveillerait, et viderait la batterie d'un portable.

mod analysis;
mod config;
mod hardware;
mod network;
mod nvml;
mod pdh;
mod sampler;

use std::collections::{HashSet, VecDeque};
use std::net::Ipv4Addr;
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use anyhow::{Result, anyhow};
use serde::Deserialize;
use serde_json::{Value, json};

use self::analysis::{AMD, INTEL, NVIDIA, PingStats, Point, Snapshot};
use self::config::Config;
use self::network::Pinger;
use self::sampler::Sampler;
use super::{Module, ModuleContext};
use crate::ipc::{HostSender, Notice, NoticeAction, Responder};
use crate::logging::log_line;

pub const ID: &str = "performance";

/// Intervalle des mesures quand quelqu'un regarde.
const TICK: Duration = Duration::from_secs(1);
/// Une page ou un widget qui ne redemande plus rien depuis ce délai ne
/// regarde plus.
const ACTIVE_FOR: Duration = Duration::from_secs(20);
/// Surveillance de fond, quand personne ne regarde.
const WATCH_EVERY: Duration = Duration::from_secs(30);
/// Points gardés pour les courbes : deux minutes.
const HISTORY: usize = 120;
/// Réponses de ping prises en compte : les 30 dernières secondes.
const PING_WINDOW: usize = 30;
const PING_TIMEOUT_MS: u32 = 1000;
/// L'adresse visée est recherchée de nouveau à ce rythme : la box change
/// avec le réseau Wi-Fi.
const RESOLVE_EVERY: Duration = Duration::from_secs(30);

fn data_dir() -> Result<PathBuf> {
    crate::paths::module_dir(ID)
}

/// Relevé et courbes fixes du mode démonstration (`demo.json`), pour l'audit
/// de mise en page.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct Demo {
    snapshot: Snapshot,
    history: Vec<Point>,
}

fn load_demo() -> Option<Demo> {
    let path = data_dir().ok()?.join("demo.json");
    let text = std::fs::read_to_string(&path).ok()?;
    match serde_json::from_str(&text) {
        Ok(demo) => {
            log_line!(
                "module Performances en mode démonstration : {}",
                path.display()
            );
            Some(demo)
        }
        Err(error) => {
            log_line!("relevé de démonstration illisible : {error}");
            None
        }
    }
}

struct Shared {
    snapshot: Option<Snapshot>,
    history: VecDeque<Point>,
    /// Dernière requête d'une page ou d'un widget.
    seen: Option<Instant>,
    /// Dernière requête d'une page : la carte NVIDIA peut alors être réveillée.
    page_seen: Option<Instant>,
    pings: VecDeque<Option<f64>>,
    /// Adresse visée par le ping, telle qu'affichée, et s'il s'agit de la box.
    ping_target: Option<(String, bool)>,
    config: Config,
    /// Notifications déjà montrées, pour ne pas répéter la même.
    notified: HashSet<String>,
}

impl Shared {
    fn active(&self) -> bool {
        self.seen.is_some_and(|at| at.elapsed() < ACTIVE_FOR)
    }

    fn page_open(&self) -> bool {
        self.page_seen.is_some_and(|at| at.elapsed() < ACTIVE_FOR)
    }

    fn ping_stats(&self) -> Option<PingStats> {
        let (target, gateway) = self.ping_target.clone()?;
        let results: Vec<Option<f64>> = self.pings.iter().copied().collect();
        Some(PingStats::from_results(target, gateway, &results))
    }

    fn settings(&self) -> Value {
        json!({ "pingHost": self.config.ping_host, "notify": self.config.notify })
    }
}

fn vendor_name(vendor: u32) -> &'static str {
    match vendor {
        NVIDIA => "NVIDIA",
        INTEL => "Intel",
        AMD => "AMD",
        _ => "graphique",
    }
}

/// « 13 h 03 » : l'heure locale d'un instant.
fn local_time(ms: i64) -> String {
    use chrono::{Local, TimeZone};
    Local
        .timestamp_millis_opt(ms)
        .single()
        .map(|time| time.format("%H h %M").to_string())
        .unwrap_or_default()
}

fn notice(id: String, title: &str, body: String, tone: &'static str) -> Notice {
    Notice {
        id,
        module: ID.to_string(),
        title: title.to_string(),
        body,
        icon: None,
        glyph: Some("alert"),
        tone,
        countdown: None,
        timeout: None,
        actions: vec![
            NoticeAction::new("dismiss", "Plus tard", false),
            NoticeAction::new("open", "Voir les performances", true),
        ],
    }
}

/// Prévient, une seule fois par occurrence, quand la carte est bridée ou
/// qu'un pilote graphique attend un redémarrage.
fn check_notices(shared: &Mutex<Shared>, host: &HostSender, snapshot: &Snapshot) {
    let mut shared = shared.lock().unwrap();
    let mut current: HashSet<String> = HashSet::new();
    let mut notices = Vec::new();

    let driver = analysis::driver_since_boot(snapshot);
    if let Some((limit, default)) = analysis::power_capped(snapshot) {
        let id = format!("{ID}:power-cap");
        current.insert(id.clone());
        let advice = if driver.is_some() {
            "Le pilote graphique a été mis à jour sans redémarrage : redémarrez l’ordinateur."
        } else {
            "Vérifiez le mode de performances du constructeur et le chargeur."
        };
        notices.push(notice(
            id,
            "La carte graphique est bridée",
            format!(
                "Elle n’a droit qu’à {limit:.0}\u{a0}W au lieu de {default:.0}\u{a0}W : les jeux ralentissent. {advice}"
            ),
            "critical",
        ));
    }
    if let Some(adapter) = driver {
        let id = format!(
            "{ID}:driver:{}:{}",
            adapter.vendor,
            adapter.driver_installed.unwrap_or(0)
        );
        current.insert(id.clone());
        notices.push(notice(
            id,
            "Un pilote graphique attend un redémarrage",
            format!(
                "Le pilote {} a été installé à {} sans redémarrage de l’ordinateur. Tant qu’il n’a pas redémarré, la carte peut rester bridée.",
                vendor_name(adapter.vendor),
                local_time(adapter.driver_installed.unwrap_or(0)),
            ),
            "warning",
        ));
    }

    // Une situation réglée puis revenue sera signalée de nouveau.
    shared.notified.retain(|id| current.contains(id));
    if !shared.config.notify {
        return;
    }
    for notice in notices {
        if shared.notified.insert(notice.id.clone()) {
            log_line!("performances : {}", notice.title);
            host.notify(notice);
        }
    }
}

/// Fil des mesures.
fn run_sampler(shared: Arc<Mutex<Shared>>, host: HostSender, wake: Receiver<()>) {
    let mut sampler = Sampler::new();
    let mut last_watch: Option<Instant> = None;
    let mut was_active = false;

    // Un réveil ou la fin du délai relance une mesure ; la fermeture du canal
    // arrête le fil.
    while let Ok(()) | Err(RecvTimeoutError::Timeout) = wake.recv_timeout(TICK) {
        let (active, page) = {
            let shared = shared.lock().unwrap();
            (shared.active(), shared.page_open())
        };

        if active {
            let mut snapshot = sampler.sample(page);
            {
                let mut shared = shared.lock().unwrap();
                snapshot.ping = shared.ping_stats();
                shared.history.push_back(Point::of(&snapshot));
                while shared.history.len() > HISTORY {
                    shared.history.pop_front();
                }
                shared.snapshot = Some(snapshot.clone());
            }
            check_notices(&shared, &host, &snapshot);
            was_active = true;
            continue;
        }

        if was_active {
            // Les courbes reprennent à zéro : un trou de plusieurs minutes
            // les rendrait trompeuses.
            was_active = false;
            sampler.pause();
            let mut shared = shared.lock().unwrap();
            shared.history.clear();
            shared.snapshot = None;
        }
        if last_watch.is_none_or(|at| at.elapsed() >= WATCH_EVERY) {
            last_watch = Some(Instant::now());
            let snapshot = sampler.watch();
            check_notices(&shared, &host, &snapshot);
        }
    }
}

/// Fil du ping : une demande par seconde tant que quelqu'un regarde.
fn run_pinger(shared: Arc<Mutex<Shared>>, stop: Receiver<()>) {
    let Some(pinger) = Pinger::new() else {
        log_line!("ping indisponible : IcmpCreateFile a échoué");
        return;
    };
    let mut target: Option<(Ipv4Addr, String, bool)> = None;
    let mut resolved: Option<(Instant, Option<String>)> = None;

    loop {
        let (active, host) = {
            let shared = shared.lock().unwrap();
            (shared.active(), shared.config.ping_host.clone())
        };

        let started = Instant::now();
        if active {
            let stale = resolved
                .as_ref()
                .is_none_or(|(at, previous)| at.elapsed() >= RESOLVE_EVERY || *previous != host);
            if stale {
                let changed = resolved
                    .as_ref()
                    .is_some_and(|(_, previous)| *previous != host);
                target = match &host {
                    Some(name) => network::resolve(name).map(|ip| (ip, name.clone(), false)),
                    None => network::gateway().map(|ip| (ip, ip.to_string(), true)),
                };
                resolved = Some((Instant::now(), host.clone()));
                let mut shared = shared.lock().unwrap();
                if changed {
                    shared.pings.clear();
                }
                shared.ping_target = match (&target, &host) {
                    (Some((_, label, gateway)), _) => Some((label.clone(), *gateway)),
                    // Un nom qui ne se résout pas : chaque essai compte comme
                    // une perte.
                    (None, Some(name)) => Some((name.clone(), false)),
                    (None, None) => None,
                };
            }

            let result = target
                .as_ref()
                .and_then(|(ip, _, _)| pinger.ping(*ip, PING_TIMEOUT_MS));
            let mut shared = shared.lock().unwrap();
            if shared.ping_target.is_some() {
                shared.pings.push_back(result);
                while shared.pings.len() > PING_WINDOW {
                    shared.pings.pop_front();
                }
            }
        } else if resolved.is_some() {
            resolved = None;
            target = None;
            let mut shared = shared.lock().unwrap();
            shared.pings.clear();
            shared.ping_target = None;
        }

        let wait = TICK.saturating_sub(started.elapsed());
        match stop.recv_timeout(wait.max(Duration::from_millis(50))) {
            Err(RecvTimeoutError::Timeout) => {}
            _ => break,
        }
    }
}

fn dispatch(module: &Performance, method: &str, params: &Value) -> Result<Value> {
    match method {
        "live" => {
            let page = params.get("page").and_then(Value::as_bool).unwrap_or(false);
            let mut shared = module.shared.lock().unwrap();
            let was_active = shared.active();
            shared.seen = Some(Instant::now());
            if page {
                shared.page_seen = Some(Instant::now());
            }
            if !was_active && let Some(wake) = module.wake.lock().unwrap().as_ref() {
                let _ = wake.send(());
            }

            if let Some(demo) = &module.demo {
                return Ok(json!({
                    "snapshot": demo.snapshot,
                    "history": demo.history,
                    "brakes": analysis::brakes(&demo.snapshot, &demo.history),
                    "settings": shared.settings(),
                    "demo": true,
                }));
            }

            let history: Vec<Point> = shared.history.iter().cloned().collect();
            let brakes = shared
                .snapshot
                .as_ref()
                .map(|snapshot| analysis::brakes(snapshot, &history))
                .unwrap_or_default();
            Ok(json!({
                "snapshot": shared.snapshot,
                "history": history,
                "brakes": brakes,
                "settings": shared.settings(),
                "demo": false,
            }))
        }

        "settings.save" => {
            let mut shared = module.shared.lock().unwrap();
            if let Some(host) = params.get("pingHost") {
                shared.config.ping_host = config::clean_host(host.as_str().unwrap_or(""))?;
            }
            if let Some(notify) = params.get("notify").and_then(Value::as_bool) {
                shared.config.notify = notify;
            }
            shared.config.save()?;
            Ok(shared.settings())
        }

        other => Err(anyhow!("méthode inconnue : {other}")),
    }
}

pub struct Performance {
    shared: Arc<Mutex<Shared>>,
    demo: Option<Demo>,
    host: Mutex<Option<HostSender>>,
    /// Réveille le fil des mesures ; le fermer l'arrête.
    wake: Mutex<Option<Sender<()>>>,
    /// Le fermer arrête le fil du ping.
    stop_ping: Mutex<Option<Sender<()>>>,
    threads: Mutex<Vec<JoinHandle<()>>>,
}

impl Performance {
    pub fn new() -> Self {
        Self {
            shared: Arc::new(Mutex::new(Shared {
                snapshot: None,
                history: VecDeque::new(),
                seen: None,
                page_seen: None,
                pings: VecDeque::new(),
                ping_target: None,
                config: Config::load(),
                notified: HashSet::new(),
            })),
            demo: load_demo(),
            host: Mutex::new(None),
            wake: Mutex::new(None),
            stop_ping: Mutex::new(None),
            threads: Mutex::new(Vec::new()),
        }
    }
}

impl Module for Performance {
    fn id(&self) -> &'static str {
        ID
    }

    // Utile pendant un live : il fait aussi partie du set Streamer.
    fn sets(&self) -> &'static [crate::module_switch::ModuleSet] {
        crate::module_switch::STANDARD_AND_STREAMER
    }

    fn script(&self) -> &'static str {
        crate::ui_files!(
            "modules/performance/setup.js",
            "modules/performance/format.js",
            "modules/performance/brakes.js",
            "modules/performance/motion.js",
            "modules/performance/charts/stream.js",
            "modules/performance/charts/gauge.js",
            "modules/performance/charts/ring.js",
            "modules/performance/templates.js",
            "modules/performance/pages/live.js",
            "modules/performance/pages/hardware.js",
            "modules/performance/module.js",
            "modules/performance/widgets/shared.js",
            "modules/performance/widgets/brakes.js",
            "modules/performance/widgets/gpu.js",
            "modules/performance/widgets/cpu.js",
            "modules/performance/widgets/ping.js",
            "modules/performance/widgets/disks.js",
            "modules/performance/widgets/overlay.js",
        )
    }

    fn style(&self) -> &'static str {
        crate::ui_files!("modules/performance/style.css")
    }

    fn start(&self, context: ModuleContext) {
        *self.host.lock().unwrap() = Some(context.host.clone());
        if self.demo.is_some() {
            return;
        }

        let (wake, wake_receiver) = channel::<()>();
        let (stop_ping, stop_receiver) = channel::<()>();
        *self.wake.lock().unwrap() = Some(wake);
        *self.stop_ping.lock().unwrap() = Some(stop_ping);

        let mut threads = self.threads.lock().unwrap();
        let shared = self.shared.clone();
        let host = context.host;
        match std::thread::Builder::new()
            .name("performance".into())
            .spawn(move || run_sampler(shared, host, wake_receiver))
        {
            Ok(handle) => threads.push(handle),
            Err(error) => log_line!("mesures des performances non démarrées : {error}"),
        }
        let shared = self.shared.clone();
        match std::thread::Builder::new()
            .name("performance-ping".into())
            .spawn(move || run_pinger(shared, stop_receiver))
        {
            Ok(handle) => threads.push(handle),
            Err(error) => log_line!("ping non démarré : {error}"),
        }
    }

    fn handle(&self, method: &str, params: Value, reply: Responder) {
        // Tout est déjà mesuré par le fil du module : la réponse est
        // immédiate, sauf l'enregistrement des réglages.
        reply.result(dispatch(self, method, &params));
    }

    fn notice_action(&self, _notice: &str, action: &str) {
        if action == "open"
            && let Some(host) = self.host.lock().unwrap().as_ref()
        {
            host.open("performance/live");
        }
    }

    fn stop(&self) {
        self.wake.lock().unwrap().take();
        self.stop_ping.lock().unwrap().take();
        for handle in self.threads.lock().unwrap().drain(..) {
            let _ = handle.join();
        }
        nvml::shutdown();
    }
}
