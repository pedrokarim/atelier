//! Le relevé des performances, et ce qui freine l'ordinateur d'après lui.
//!
//! Rien ici n'interroge Windows : les mesures arrivent toutes faites
//! (`sampler.rs`, ou `demo.json` pour l'audit), et le diagnostic se teste sur
//! des relevés écrits à la main.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

/// Identifiants PCI des fabricants de cartes graphiques.
pub const NVIDIA: u32 = 0x10de;
pub const INTEL: u32 = 0x8086;
pub const AMD: u32 = 0x1002;

/// Raisons de ralentissement que donne NVML (masque de bits). La page les
/// nomme toutes ; le diagnostic retient celles-ci.
pub const REASON_HW_SLOWDOWN: u64 = 0x8;
pub const REASON_SW_THERMAL: u64 = 0x20;
pub const REASON_HW_THERMAL: u64 = 0x40;
pub const REASON_HW_POWER_BRAKE: u64 = 0x80;

/// La carte a droit à moins de cette part de sa puissance normale : elle est
/// bridée. Ce matin-là, 25 W sur 80.
const POWER_CAP_SHARE: f64 = 0.5;
/// Charge à partir de laquelle un ralentissement de la carte se ressent.
const GPU_BUSY: f64 = 30.0;
/// Puce intégrée saturée : les images d'un jeu qui passent par elle pour
/// atteindre l'écran attendent leur tour.
const INTEGRATED_BUSY: f64 = 75.0;
/// Processeur occupé, mais tenu sous sa fréquence de base.
const CPU_BUSY: f64 = 50.0;
const CPU_SLOW: f64 = 70.0;
/// Disque occupé sans relâche.
const DISK_BUSY: f64 = 90.0;
/// Ping vers la box : au-delà, le Wi-Fi ou le câble est en cause.
const GATEWAY_PING: f64 = 30.0;
/// Ping vers un serveur sur Internet.
const REMOTE_PING: f64 = 100.0;
const PING_JITTER: f64 = 30.0;
const PING_LOSS: f64 = 0.05;
/// Mesures récentes moyennées pour juger une valeur qui varie vite.
const RECENT: usize = 5;
const RECENT_DISK: usize = 10;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GpuProcess {
    pub pid: u32,
    pub name: String,
    /// Chemin de l'exécutable en minuscules : la clé du module Temps d'écran.
    pub key: Option<String>,
    /// Part du moteur le plus occupé par ce processus, en %.
    pub load: f64,
}

/// Une puce graphique, intégrée ou dédiée.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Adapter {
    /// `0x00000000_0x00010772` : l'identifiant que reprennent les compteurs.
    pub luid: String,
    pub name: String,
    pub vendor: u32,
    pub integrated: bool,
    /// Mémoire vidéo propre à la carte.
    pub dedicated: u64,
    /// Mémoire occupée : vidéo pour une carte dédiée, partagée pour une puce
    /// intégrée.
    pub memory_used: u64,
    /// Charge du moteur le plus occupé, comme le Gestionnaire des tâches.
    pub load: f64,
    pub processes: Vec<GpuProcess>,
    /// Installation du pilote (ms depuis 1970).
    pub driver_installed: Option<i64>,
}

/// Ce que le pilote NVIDIA dit de sa carte.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Nvidia {
    pub name: String,
    pub driver: String,
    /// Puissance consommée, en watts.
    pub power: Option<f64>,
    /// Puissance autorisée en ce moment.
    pub limit: Option<f64>,
    /// Puissance prévue par le fabricant.
    pub default_limit: Option<f64>,
    pub max_limit: Option<f64>,
    pub temperature: Option<u32>,
    /// Fréquence du cœur, en MHz.
    pub clock: Option<u32>,
    pub max_clock: Option<u32>,
    pub load: Option<u32>,
    pub memory_used: Option<u64>,
    pub memory_total: Option<u64>,
    pub reasons: Option<u64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Cpu {
    /// Occupation, en %.
    pub usage: f64,
    /// Fréquence réelle rapportée à la fréquence de base, en % : 125 quand il
    /// accélère, 60 quand il est freiné.
    pub performance: f64,
    pub base_mhz: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Disk {
    /// `0 C: D:` : numéro du disque et ses lecteurs.
    pub name: String,
    /// Part du temps où le disque travaille, en %.
    pub active: f64,
    /// Octets par seconde.
    pub read: f64,
    pub write: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Traffic {
    /// Octets par seconde.
    pub received: f64,
    pub sent: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PingStats {
    /// L'adresse visée, telle qu'affichée.
    pub target: String,
    /// La box (passerelle) plutôt qu'un serveur choisi.
    pub gateway: bool,
    pub last: Option<f64>,
    pub average: Option<f64>,
    /// Écart moyen entre deux réponses successives, en ms.
    pub jitter: Option<f64>,
    /// Part des paquets restés sans réponse.
    pub loss: f64,
    pub samples: u32,
}

impl PingStats {
    /// Statistiques des dernières réponses (`None` : pas de réponse).
    pub fn from_results(target: String, gateway: bool, results: &[Option<f64>]) -> PingStats {
        let answered: Vec<f64> = results.iter().flatten().copied().collect();
        let average =
            (!answered.is_empty()).then(|| answered.iter().sum::<f64>() / answered.len() as f64);
        let jitter = (answered.len() >= 2).then(|| {
            let total: f64 = answered
                .windows(2)
                .map(|pair| (pair[1] - pair[0]).abs())
                .sum();
            total / (answered.len() - 1) as f64
        });
        PingStats {
            target,
            gateway,
            last: results.last().copied().flatten(),
            average,
            jitter,
            loss: if results.is_empty() {
                0.0
            } else {
                (results.len() - answered.len()) as f64 / results.len() as f64
            },
            samples: results.len() as u32,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Display {
    /// Nom du moniteur : `VG249Q3R`. Vide pour l'écran d'un portable.
    pub name: String,
    pub internal: bool,
    /// Puce graphique qui l'alimente.
    pub adapter: String,
    pub width: u32,
    pub height: u32,
    /// Fréquence actuelle, en Hz.
    pub refresh: f64,
    /// La plus haute que l'écran accepte à cette définition.
    pub max_refresh: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Power {
    /// Branché sur secteur ; `None` quand Windows ne sait pas.
    pub on_ac: Option<bool>,
    pub battery: Option<u8>,
    /// L'économiseur de batterie est actif.
    pub saver: bool,
    /// Nom du mode d'alimentation : « Haute performance ».
    pub scheme: Option<String>,
    /// `saver`, `balanced`, `performance` ou `other`.
    pub scheme_kind: String,
}

/// Un relevé complet.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Snapshot {
    pub at: i64,
    pub adapters: Vec<Adapter>,
    pub nvidia: Option<Nvidia>,
    /// La carte NVIDIA n'a pas été interrogée : aucun programme ne s'en sert,
    /// et l'interroger la tirerait de son sommeil.
    pub nvidia_resting: bool,
    pub cpu: Option<Cpu>,
    pub disks: Vec<Disk>,
    pub network: Option<Traffic>,
    pub ping: Option<PingStats>,
    pub displays: Vec<Display>,
    pub power: Power,
    /// Démarrage de Windows (ms depuis 1970).
    pub boot: i64,
}

impl Snapshot {
    pub fn discrete(&self) -> Option<&Adapter> {
        self.adapters.iter().find(|adapter| !adapter.integrated)
    }

    pub fn integrated(&self) -> Option<&Adapter> {
        self.adapters.iter().find(|adapter| adapter.integrated)
    }
}

/// Un point des courbes : quelques valeurs par seconde.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Point {
    pub at: i64,
    pub gpu_clock: Option<u32>,
    pub gpu_power: Option<f64>,
    pub gpu_limit: Option<f64>,
    pub gpu_temp: Option<u32>,
    pub gpu_load: Option<f64>,
    pub integrated_load: Option<f64>,
    pub cpu_usage: Option<f64>,
    pub cpu_performance: Option<f64>,
    pub ping: Option<f64>,
    pub received: Option<f64>,
    pub sent: Option<f64>,
    /// Le disque le plus occupé, en %.
    pub disk: Option<f64>,
    /// L'occupation de chaque disque, en %, par nom : la bande d'activité
    /// de chacun sur la page En direct.
    pub disks: BTreeMap<String, f64>,
}

impl Point {
    pub fn of(snapshot: &Snapshot) -> Point {
        let nvidia = snapshot.nvidia.as_ref();
        Point {
            at: snapshot.at,
            gpu_clock: nvidia.and_then(|gpu| gpu.clock),
            gpu_power: nvidia.and_then(|gpu| gpu.power),
            gpu_limit: nvidia.and_then(|gpu| gpu.limit),
            gpu_temp: nvidia.and_then(|gpu| gpu.temperature),
            gpu_load: snapshot.discrete().map(|adapter| adapter.load),
            integrated_load: snapshot.integrated().map(|adapter| adapter.load),
            cpu_usage: snapshot.cpu.as_ref().map(|cpu| cpu.usage),
            cpu_performance: snapshot.cpu.as_ref().map(|cpu| cpu.performance),
            ping: snapshot.ping.as_ref().and_then(|ping| ping.last),
            received: snapshot.network.as_ref().map(|traffic| traffic.received),
            sent: snapshot.network.as_ref().map(|traffic| traffic.sent),
            disk: snapshot
                .disks
                .iter()
                .map(|disk| disk.active)
                .reduce(f64::max),
            disks: snapshot
                .disks
                .iter()
                .map(|disk| (disk.name.clone(), disk.active))
                .collect(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Tone {
    Info,
    Warning,
    Critical,
}

/// Une chose qui freine l'ordinateur en ce moment. Le texte est écrit par la
/// page, à partir de `kind` et des valeurs de `data`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Brake {
    pub kind: &'static str,
    pub tone: Tone,
    pub data: Value,
}

impl Brake {
    fn new(kind: &'static str, tone: Tone, data: Value) -> Brake {
        Brake { kind, tone, data }
    }
}

/// Moyenne des dernières valeurs présentes.
fn recent<F>(history: &[Point], count: usize, value: F) -> Option<f64>
where
    F: Fn(&Point) -> Option<f64>,
{
    let values: Vec<f64> = history.iter().rev().take(count).filter_map(value).collect();
    (!values.is_empty()).then(|| values.iter().sum::<f64>() / values.len() as f64)
}

/// Un pilote installé après le démarrage de Windows : il n'est pas encore
/// pleinement en place.
pub fn driver_since_boot(snapshot: &Snapshot) -> Option<&Adapter> {
    snapshot.adapters.iter().find(|adapter| {
        snapshot.boot > 0
            && adapter
                .driver_installed
                .is_some_and(|installed| installed > snapshot.boot)
    })
}

/// La carte NVIDIA a droit à moins de la moitié de sa puissance normale, sur
/// secteur. Sur batterie, c'est voulu.
pub fn power_capped(snapshot: &Snapshot) -> Option<(f64, f64)> {
    if snapshot.power.on_ac == Some(false) {
        return None;
    }
    let nvidia = snapshot.nvidia.as_ref()?;
    let (limit, default) = (nvidia.limit?, nvidia.default_limit?);
    (default > 0.0 && limit < default * POWER_CAP_SHARE).then_some((limit, default))
}

/// Tout ce qui freine, du plus grave au moins grave.
pub fn brakes(snapshot: &Snapshot, history: &[Point]) -> Vec<Brake> {
    let mut list = Vec::new();
    let driver = driver_since_boot(snapshot);

    if let Some((limit, default)) = power_capped(snapshot) {
        list.push(Brake::new(
            "power-cap",
            Tone::Critical,
            json!({ "limit": limit, "default": default, "driverSinceBoot": driver.is_some() }),
        ));
    }

    if let Some(adapter) = driver {
        list.push(Brake::new(
            "driver",
            Tone::Warning,
            json!({ "name": adapter.name, "vendor": adapter.vendor, "installed": adapter.driver_installed }),
        ));
    }

    if let Some(nvidia) = &snapshot.nvidia {
        let reasons = nvidia.reasons.unwrap_or(0);
        let busy = recent(history, RECENT, |point| point.gpu_load)
            .or(nvidia.load.map(f64::from))
            .unwrap_or(0.0)
            >= GPU_BUSY;
        if reasons & REASON_HW_POWER_BRAKE != 0 {
            list.push(Brake::new("power-brake", Tone::Critical, json!({})));
        }
        if busy && reasons & (REASON_SW_THERMAL | REASON_HW_THERMAL) != 0 {
            let tone = if reasons & REASON_HW_THERMAL != 0 {
                Tone::Critical
            } else {
                Tone::Warning
            };
            list.push(Brake::new(
                "thermal",
                tone,
                json!({ "temperature": nvidia.temperature }),
            ));
        } else if busy && reasons & REASON_HW_SLOWDOWN != 0 {
            list.push(Brake::new("hw-slowdown", Tone::Warning, json!({})));
        }
    }

    if snapshot.discrete().is_some()
        && let Some(integrated) = snapshot.integrated()
    {
        let load =
            recent(history, RECENT, |point| point.integrated_load).unwrap_or(integrated.load);
        if load >= INTEGRATED_BUSY {
            let mut processes = integrated.processes.clone();
            processes.sort_by(|a, b| b.load.total_cmp(&a.load));
            processes.truncate(3);
            list.push(Brake::new(
                "integrated-busy",
                Tone::Warning,
                json!({ "name": integrated.name, "load": load, "processes": processes }),
            ));
        }
    }

    if let Some(cpu) = &snapshot.cpu {
        let usage = recent(history, RECENT, |point| point.cpu_usage).unwrap_or(cpu.usage);
        let performance =
            recent(history, RECENT, |point| point.cpu_performance).unwrap_or(cpu.performance);
        if usage >= CPU_BUSY && performance > 0.0 && performance < CPU_SLOW {
            list.push(Brake::new(
                "cpu-slow",
                Tone::Warning,
                json!({ "usage": usage, "performance": performance, "baseMhz": cpu.base_mhz }),
            ));
        }
    }

    if snapshot.power.on_ac == Some(false) {
        list.push(Brake::new(
            "battery",
            Tone::Warning,
            json!({ "battery": snapshot.power.battery }),
        ));
    }
    if snapshot.power.saver {
        list.push(Brake::new("battery-saver", Tone::Warning, json!({})));
    }
    if snapshot.power.scheme_kind == "saver" {
        list.push(Brake::new(
            "power-scheme",
            Tone::Warning,
            json!({ "scheme": snapshot.power.scheme }),
        ));
    }

    if let Some(ping) = &snapshot.ping
        && ping.samples >= 10
    {
        let limit = if ping.gateway {
            GATEWAY_PING
        } else {
            REMOTE_PING
        };
        let slow = ping.average.is_some_and(|average| average > limit);
        let unstable = ping.jitter.is_some_and(|jitter| jitter > PING_JITTER);
        let lossy = ping.loss >= PING_LOSS;
        if slow || unstable || lossy {
            list.push(Brake::new(
                "ping",
                if lossy { Tone::Critical } else { Tone::Warning },
                json!({
                    "target": ping.target, "gateway": ping.gateway, "average": ping.average,
                    "jitter": ping.jitter, "loss": ping.loss, "slow": slow, "unstable": unstable,
                }),
            ));
        }
    }

    if let Some(disk) = recent(history, RECENT_DISK, |point| point.disk)
        && disk >= DISK_BUSY
    {
        let busiest = snapshot
            .disks
            .iter()
            .max_by(|a, b| a.active.total_cmp(&b.active))
            .map(|disk| disk.name.clone());
        list.push(Brake::new(
            "disk",
            Tone::Warning,
            json!({ "active": disk, "name": busiest }),
        ));
    }

    for display in &snapshot.displays {
        let max = f64::from(display.max_refresh);
        if display.refresh > 0.0 && max >= display.refresh + 2.0 {
            let tone = if max >= 100.0 && display.refresh <= 61.0 {
                Tone::Warning
            } else {
                Tone::Info
            };
            list.push(Brake::new(
                "refresh",
                tone,
                json!({
                    "name": display.name, "internal": display.internal,
                    "refresh": display.refresh, "max": display.max_refresh,
                }),
            ));
        }
    }

    // Du plus grave au moins grave, l'ordre d'ajout départageant.
    list.sort_by_key(|brake| match brake.tone {
        Tone::Critical => 0,
        Tone::Warning => 1,
        Tone::Info => 2,
    });
    list
}

#[cfg(test)]
mod tests {
    use super::*;

    fn adapter(name: &str, vendor: u32, integrated: bool, load: f64) -> Adapter {
        Adapter {
            luid: name.to_string(),
            name: name.to_string(),
            vendor,
            integrated,
            load,
            ..Default::default()
        }
    }

    fn gaming_laptop() -> Snapshot {
        Snapshot {
            at: 1_000,
            adapters: vec![
                adapter("Intel(R) UHD Graphics", INTEL, true, 20.0),
                adapter("NVIDIA GeForce RTX 4070 Laptop GPU", NVIDIA, false, 45.0),
            ],
            nvidia: Some(Nvidia {
                limit: Some(94.0),
                default_limit: Some(80.0),
                load: Some(45),
                reasons: Some(0),
                ..Default::default()
            }),
            power: Power {
                on_ac: Some(true),
                scheme_kind: "performance".into(),
                ..Default::default()
            },
            boot: 500,
            ..Default::default()
        }
    }

    fn kinds(snapshot: &Snapshot, history: &[Point]) -> Vec<&'static str> {
        brakes(snapshot, history)
            .into_iter()
            .map(|brake| brake.kind)
            .collect()
    }

    #[test]
    fn a_healthy_machine_has_no_brake() {
        assert!(kinds(&gaming_laptop(), &[]).is_empty());
    }

    #[test]
    fn a_capped_card_is_critical_and_comes_first() {
        let mut snapshot = gaming_laptop();
        snapshot.nvidia.as_mut().unwrap().limit = Some(25.0);
        snapshot.displays.push(Display {
            refresh: 60.0,
            max_refresh: 180,
            ..Default::default()
        });
        let list = brakes(&snapshot, &[]);
        assert_eq!(list[0].kind, "power-cap");
        assert_eq!(list[0].tone, Tone::Critical);
        assert_eq!(list[1].kind, "refresh");
    }

    #[test]
    fn a_low_limit_on_battery_is_expected() {
        let mut snapshot = gaming_laptop();
        snapshot.nvidia.as_mut().unwrap().limit = Some(25.0);
        snapshot.power.on_ac = Some(false);
        assert_eq!(kinds(&snapshot, &[]), vec!["battery"]);
    }

    #[test]
    fn a_driver_installed_after_boot_is_flagged() {
        let mut snapshot = gaming_laptop();
        snapshot.adapters[1].driver_installed = Some(900);
        snapshot.nvidia.as_mut().unwrap().limit = Some(25.0);
        let list = brakes(&snapshot, &[]);
        assert_eq!(list[0].data["driverSinceBoot"], true);
        assert!(list.iter().any(|brake| brake.kind == "driver"));

        snapshot.adapters[1].driver_installed = Some(400);
        assert!(driver_since_boot(&snapshot).is_none());
    }

    #[test]
    fn heat_only_counts_when_the_card_works() {
        let mut snapshot = gaming_laptop();
        snapshot.nvidia.as_mut().unwrap().reasons = Some(REASON_SW_THERMAL);
        assert_eq!(kinds(&snapshot, &[]), vec!["thermal"]);

        let idle = vec![
            Point {
                gpu_load: Some(2.0),
                ..Default::default()
            };
            5
        ];
        assert!(kinds(&snapshot, &idle).is_empty());
    }

    #[test]
    fn a_saturated_integrated_chip_names_its_users() {
        let mut snapshot = gaming_laptop();
        snapshot.adapters[0].processes = vec![
            GpuProcess {
                name: "warp.exe".into(),
                load: 60.0,
                ..Default::default()
            },
            GpuProcess {
                name: "dwm.exe".into(),
                load: 25.0,
                ..Default::default()
            },
        ];
        let history = vec![
            Point {
                integrated_load: Some(90.0),
                ..Default::default()
            };
            5
        ];
        let list = brakes(&snapshot, &history);
        assert_eq!(list[0].kind, "integrated-busy");
        assert_eq!(list[0].data["processes"][0]["name"], "warp.exe");
    }

    #[test]
    fn a_busy_but_slow_processor_is_flagged() {
        let mut snapshot = gaming_laptop();
        snapshot.cpu = Some(Cpu {
            usage: 80.0,
            performance: 55.0,
            base_mhz: 2400,
        });
        assert_eq!(kinds(&snapshot, &[]), vec!["cpu-slow"]);

        snapshot.cpu.as_mut().unwrap().usage = 10.0;
        assert!(kinds(&snapshot, &[]).is_empty());
    }

    #[test]
    fn ping_statistics() {
        let stats = PingStats::from_results(
            "192.168.1.1".into(),
            true,
            &[Some(10.0), None, Some(30.0), Some(20.0)],
        );
        assert_eq!(stats.samples, 4);
        assert_eq!(stats.loss, 0.25);
        assert_eq!(stats.average, Some(20.0));
        assert_eq!(stats.jitter, Some(15.0));
        assert_eq!(stats.last, Some(20.0));
    }

    #[test]
    fn a_lossy_connection_is_critical() {
        let mut snapshot = gaming_laptop();
        let results: Vec<Option<f64>> = (0..20)
            .map(|index| (index % 4 != 0).then_some(12.0))
            .collect();
        snapshot.ping = Some(PingStats::from_results("box".into(), true, &results));
        let list = brakes(&snapshot, &[]);
        assert_eq!(list[0].kind, "ping");
        assert_eq!(list[0].tone, Tone::Critical);
    }

    #[test]
    fn a_short_ping_window_says_nothing() {
        let mut snapshot = gaming_laptop();
        snapshot.ping = Some(PingStats::from_results(
            "box".into(),
            true,
            &[None, None, None],
        ));
        assert!(kinds(&snapshot, &[]).is_empty());
    }

    #[test]
    fn a_disk_busy_for_ten_seconds_is_flagged() {
        let snapshot = gaming_laptop();
        let busy = vec![
            Point {
                disk: Some(97.0),
                ..Default::default()
            };
            10
        ];
        assert_eq!(kinds(&snapshot, &busy), vec!["disk"]);
    }

    #[test]
    fn the_point_takes_the_busiest_disk() {
        let mut snapshot = gaming_laptop();
        snapshot.disks = vec![
            Disk {
                active: 12.0,
                ..Default::default()
            },
            Disk {
                active: 64.0,
                ..Default::default()
            },
        ];
        assert_eq!(Point::of(&snapshot).disk, Some(64.0));
    }

    #[test]
    fn the_point_keeps_each_disk_by_name() {
        let mut snapshot = gaming_laptop();
        snapshot.disks = vec![
            Disk {
                name: "0 C:".into(),
                active: 12.0,
                ..Default::default()
            },
            Disk {
                name: "1 D:".into(),
                active: 64.0,
                ..Default::default()
            },
        ];
        let point = Point::of(&snapshot);
        assert_eq!(point.disks.get("0 C:"), Some(&12.0));
        assert_eq!(point.disks.get("1 D:"), Some(&64.0));
    }
}
