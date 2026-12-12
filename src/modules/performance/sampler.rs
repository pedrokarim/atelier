//! Le relevé : compteurs de Windows, pilote NVIDIA, matériel. Vit sur le fil
//! du module, qui l'appelle une fois par seconde quand une page ou un widget
//! regarde, et toutes les 30 secondes sinon (puces graphiques seules).

use std::collections::HashMap;
use std::time::{Duration, Instant};

use super::analysis::{Adapter, Cpu, Disk, GpuProcess, NVIDIA, Power, Snapshot, Traffic};
use super::hardware::{self, AdapterInfo};
use super::{network, nvml, pdh};
use crate::modules::system::probe;

/// Le matériel (écrans, pilotes, alimentation) est relu à ce rythme.
const HARDWARE_EVERY: Duration = Duration::from_secs(10);
/// La liste des puces graphiques, plus rarement : elle ne change qu'au
/// branchement d'une carte externe.
const ADAPTERS_EVERY: Duration = Duration::from_secs(60);
/// Charge à partir de laquelle un programme « se sert » de la carte NVIDIA.
const NVIDIA_IN_USE: f64 = 0.5;

const GPU_ENGINE: usize = 0;
const GPU_DEDICATED: usize = 1;
const GPU_SHARED: usize = 2;

const CPU_TIME: usize = 0;
const CPU_PERFORMANCE: usize = 1;
const CPU_FREQUENCY: usize = 2;
const DISK_IDLE: usize = 3;
const DISK_READ: usize = 4;
const DISK_WRITE: usize = 5;

struct Hardware {
    at: Instant,
    displays: Vec<super::analysis::Display>,
    power: Power,
    drivers: HashMap<u32, Option<i64>>,
    boot: i64,
}

pub struct Sampler {
    gpu: Option<pdh::Query>,
    host: Option<pdh::Query>,
    adapters: Option<(Instant, Vec<AdapterInfo>)>,
    hardware: Option<Hardware>,
    octets: Option<(Instant, u64, u64)>,
    /// Chemins d'exécutables déjà lus, par processus.
    paths: HashMap<u32, Option<String>>,
}

/// Instance d'un compteur `GPU Engine` :
/// `pid_1234_luid_0x00000000_0x00010772_phys_0_eng_3_engtype_3D`.
struct Engine<'a> {
    pid: u32,
    luid: &'a str,
    engine: &'a str,
}

fn parse_engine(instance: &str) -> Option<Engine<'_>> {
    let rest = instance.strip_prefix("pid_")?;
    let (pid, rest) = rest.split_once("_luid_")?;
    let (luid, rest) = rest.split_once("_phys_")?;
    let engine = rest.split_once("_eng_").map(|(_, engine)| engine)?;
    let engine = engine.split("_engtype_").next()?;
    Some(Engine {
        pid: pid.parse().ok()?,
        luid,
        engine,
    })
}

/// `luid_0x00000000_0x00010772_phys_0` → `0x00000000_0x00010772`.
fn memory_luid(instance: &str) -> Option<&str> {
    instance
        .strip_prefix("luid_")?
        .split_once("_phys_")
        .map(|(luid, _)| luid)
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

impl Sampler {
    pub fn new() -> Sampler {
        Sampler {
            gpu: None,
            host: None,
            adapters: None,
            hardware: None,
            octets: None,
            paths: HashMap::new(),
        }
    }

    fn adapter_list(&mut self) -> Vec<AdapterInfo> {
        match &self.adapters {
            Some((at, list)) if at.elapsed() < ADAPTERS_EVERY => list.clone(),
            _ => {
                let list = hardware::adapters();
                self.adapters = Some((Instant::now(), list.clone()));
                list
            }
        }
    }

    fn hardware(&mut self, vendors: &[u32]) -> &Hardware {
        let stale = self
            .hardware
            .as_ref()
            .is_none_or(|hardware| hardware.at.elapsed() >= HARDWARE_EVERY);
        if stale {
            self.hardware = Some(Hardware {
                at: Instant::now(),
                displays: hardware::displays(),
                power: hardware::power(),
                drivers: vendors
                    .iter()
                    .map(|vendor| (*vendor, hardware::driver_installed(*vendor)))
                    .collect(),
                boot: hardware::boot_time(),
            });
        }
        self.hardware.as_ref().unwrap()
    }

    /// Charge de chaque puce et des programmes qui s'en servent. La charge
    /// d'une puce est celle de son moteur le plus occupé, tous programmes
    /// confondus, comme dans le Gestionnaire des tâches.
    fn graphics(&mut self) -> Vec<Adapter> {
        let infos = self.adapter_list();
        if self.gpu.is_none() {
            self.gpu = pdh::Query::open(&[
                r"\GPU Engine(*)\Utilization Percentage",
                r"\GPU Adapter Memory(*)\Dedicated Usage",
                r"\GPU Adapter Memory(*)\Shared Usage",
            ]);
        }
        let (samples, dedicated, shared) = match self.gpu.as_mut() {
            Some(query) => {
                query.collect();
                (
                    query.array(GPU_ENGINE),
                    query.array(GPU_DEDICATED),
                    query.array(GPU_SHARED),
                )
            }
            None => Default::default(),
        };

        let mut engines: HashMap<(String, String), f64> = HashMap::new();
        let mut per_process: HashMap<(String, u32), f64> = HashMap::new();
        for (instance, value) in &samples {
            let Some(engine) = parse_engine(instance) else {
                continue;
            };
            let luid = engine.luid.to_string();
            *engines
                .entry((luid.clone(), engine.engine.to_string()))
                .or_default() += value;
            let slot = per_process.entry((luid, engine.pid)).or_default();
            *slot = slot.max(*value);
        }

        let names = if per_process.values().any(|load| *load >= 1.0) {
            probe::process_names()
        } else {
            HashMap::new()
        };

        let memory_of = |list: &[(String, f64)], luid: &str| {
            list.iter()
                .filter(|(instance, _)| {
                    memory_luid(instance).is_some_and(|id| id.eq_ignore_ascii_case(luid))
                })
                .map(|(_, value)| *value)
                .sum::<f64>() as u64
        };

        let mut adapters = Vec::with_capacity(infos.len());
        for info in infos {
            let load = engines
                .iter()
                .filter(|((luid, _), _)| luid.eq_ignore_ascii_case(&info.luid))
                .map(|(_, value)| *value)
                .fold(0.0, f64::max)
                .min(100.0);

            let mut processes: Vec<GpuProcess> = per_process
                .iter()
                .filter(|((luid, pid), load)| {
                    luid.eq_ignore_ascii_case(&info.luid) && **load >= 1.0 && *pid != 0
                })
                .map(|((_, pid), load)| {
                    let path = self
                        .paths
                        .entry(*pid)
                        .or_insert_with(|| probe::process_path(*pid))
                        .clone();
                    let name = names.get(pid).cloned().unwrap_or_else(|| {
                        path.as_deref()
                            .and_then(|path| path.rsplit('\\').next())
                            .unwrap_or("Processus inconnu")
                            .to_string()
                    });
                    GpuProcess {
                        pid: *pid,
                        name,
                        key: path.map(|path| path.to_lowercase()),
                        load: load.min(100.0),
                    }
                })
                .collect();
            processes.sort_by(|a, b| b.load.total_cmp(&a.load));

            let memory_used = if info.integrated {
                memory_of(&shared, &info.luid)
            } else {
                memory_of(&dedicated, &info.luid)
            };

            adapters.push(Adapter {
                luid: info.luid,
                name: info.name,
                vendor: info.vendor,
                integrated: info.integrated,
                dedicated: info.dedicated,
                memory_used,
                load,
                processes,
                driver_installed: None,
            });
        }

        // Les processus terminés libèrent leur entrée.
        let alive: std::collections::HashSet<u32> =
            per_process.keys().map(|(_, pid)| *pid).collect();
        self.paths.retain(|pid, _| alive.contains(pid));
        adapters
    }

    /// Un programme se sert de la carte NVIDIA : elle est éveillée, et la
    /// lire ne coûte rien de plus.
    pub fn nvidia_in_use(adapters: &[Adapter]) -> bool {
        adapters
            .iter()
            .any(|adapter| adapter.vendor == NVIDIA && adapter.load >= NVIDIA_IN_USE)
    }

    /// Relevé léger, pour la surveillance de fond : les puces graphiques, le
    /// pilote NVIDIA s'il est déjà éveillé, l'alimentation et les pilotes.
    pub fn watch(&mut self) -> Snapshot {
        let mut adapters = self.graphics();
        let nvidia = Self::nvidia_in_use(&adapters).then(nvml::reading).flatten();
        let vendors: Vec<u32> = adapters.iter().map(|adapter| adapter.vendor).collect();
        let hardware = self.hardware(&vendors);
        for adapter in &mut adapters {
            adapter.driver_installed = hardware.drivers.get(&adapter.vendor).copied().flatten();
        }
        Snapshot {
            at: now_ms(),
            nvidia_resting: nvidia.is_none() && adapters.iter().any(|a| a.vendor == NVIDIA),
            adapters,
            nvidia,
            power: hardware.power.clone(),
            boot: hardware.boot,
            ..Default::default()
        }
    }

    /// Relevé complet. `wake_nvidia` : la page est ouverte, la carte peut être
    /// interrogée même si personne ne s'en sert.
    pub fn sample(&mut self, wake_nvidia: bool) -> Snapshot {
        let mut snapshot = self.watch();
        if snapshot.nvidia.is_none() && wake_nvidia {
            snapshot.nvidia = nvml::reading();
            snapshot.nvidia_resting = false;
        }
        snapshot.displays = self
            .hardware
            .as_ref()
            .map(|hardware| hardware.displays.clone())
            .unwrap_or_default();

        if self.host.is_none() {
            self.host = pdh::Query::open(&[
                r"\Processor Information(_Total)\% Processor Time",
                r"\Processor Information(_Total)\% Processor Performance",
                r"\Processor Information(_Total)\Processor Frequency",
                r"\PhysicalDisk(*)\% Idle Time",
                r"\PhysicalDisk(*)\Disk Read Bytes/sec",
                r"\PhysicalDisk(*)\Disk Write Bytes/sec",
            ]);
        }
        if let Some(host) = self.host.as_mut()
            && host.collect()
        {
            snapshot.cpu = Some(Cpu {
                usage: host.value(CPU_TIME).unwrap_or(0.0).clamp(0.0, 100.0),
                performance: host.value(CPU_PERFORMANCE).unwrap_or(0.0),
                base_mhz: host.value(CPU_FREQUENCY).unwrap_or(0.0) as u32,
            });
            let reads: HashMap<String, f64> = host.array(DISK_READ).into_iter().collect();
            let writes: HashMap<String, f64> = host.array(DISK_WRITE).into_iter().collect();
            snapshot.disks = host
                .array(DISK_IDLE)
                .into_iter()
                .filter(|(name, _)| name != "_Total")
                .map(|(name, idle)| Disk {
                    active: (100.0 - idle).clamp(0.0, 100.0),
                    read: reads.get(&name).copied().unwrap_or(0.0),
                    write: writes.get(&name).copied().unwrap_or(0.0),
                    name,
                })
                .collect();
            snapshot.disks.sort_by(|a, b| a.name.cmp(&b.name));
        }

        let now = Instant::now();
        if let Some((received, sent)) = network::octets() {
            if let Some((at, previous_received, previous_sent)) = self.octets {
                let seconds = now.duration_since(at).as_secs_f64();
                if seconds > 0.0 {
                    snapshot.network = Some(Traffic {
                        received: received.saturating_sub(previous_received) as f64 / seconds,
                        sent: sent.saturating_sub(previous_sent) as f64 / seconds,
                    });
                }
            }
            self.octets = Some((now, received, sent));
        }

        snapshot
    }

    /// Les débits se recalculent à neuf après une pause : l'écart couvrirait
    /// toute la pause.
    pub fn pause(&mut self) {
        self.octets = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_instances() {
        let engine =
            parse_engine("pid_7200_luid_0x00000000_0x0AEF91DC_phys_0_eng_4_engtype_Copy").unwrap();
        assert_eq!(engine.pid, 7200);
        assert_eq!(engine.luid, "0x00000000_0x0AEF91DC");
        assert_eq!(engine.engine, "4");
        assert!(parse_engine("_Total").is_none());
    }

    /// Relevé réel de la machine, pour vérifier les mesures à la main :
    /// `cargo test live_sample -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn live_sample() {
        let mut sampler = Sampler::new();
        sampler.sample(true);
        std::thread::sleep(Duration::from_secs(1));
        let snapshot = sampler.sample(true);
        println!("{}", serde_json::to_string_pretty(&snapshot).unwrap());
        println!("passerelle : {:?}", network::gateway());
    }

    #[test]
    fn memory_instances() {
        assert_eq!(
            memory_luid("luid_0x00000000_0x00010772_phys_0"),
            Some("0x00000000_0x00010772")
        );
    }
}
