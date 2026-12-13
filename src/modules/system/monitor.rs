//! Relevés successifs. Le processeur se mesure entre deux relevés, et un
//! processus n'est signalé pour lui qu'après un effort soutenu : il faut donc
//! se souvenir du relevé précédent.

use std::collections::{HashMap, VecDeque};
use std::time::{Duration, Instant};

use super::analysis::{CPU_PERCENT, CPU_SECONDS, Snapshot};
use super::probe;

/// Un relevé plus récent que cela est réutilisé : plusieurs widgets qui se
/// rafraîchissent ensemble ne relancent pas chacun le leur.
const FRESH: Duration = Duration::from_millis(1500);

/// Durée couverte par la courbe du processeur de la page Processus.
const CPU_WINDOW_MS: i64 = 90_000;

/// Écart entre deux points de la courbe en mode démonstration, où le relevé
/// ne change jamais.
const DEMO_CPU_STEP_MS: i64 = 2_000;

/// Un processus, distingué de ses successeurs au même numéro.
type Identity = (u32, i64);

pub struct Monitor {
    /// Relevé fixe du mode démonstration (`demo.json`), pour l'audit de mise
    /// en page : rien de réel n'y est mesuré ni arrêté.
    demo: Option<Snapshot>,
    last: Option<(Instant, Snapshot)>,
    stale: bool,
    cpu_times: HashMap<Identity, u64>,
    busy_since: HashMap<Identity, Instant>,
    cores: f64,
    /// Charge totale du processeur (somme des processus, en %), un point par
    /// relevé neuf : `(instant en ms, valeur)`. La surveillance de fond en
    /// ajoute un toutes les 10 s, la page un toutes les 2 s.
    cpu_history: VecDeque<(i64, f64)>,
}

/// Charge totale des processus d'un relevé, bornée à 100 %.
fn total_cpu(processes: &[super::analysis::Process]) -> f64 {
    processes
        .iter()
        .map(|process| process.cpu)
        .sum::<f64>()
        .clamp(0.0, 100.0)
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

impl Monitor {
    pub fn new(demo: Option<Snapshot>) -> Self {
        let demo = demo.map(|mut snapshot| {
            // Un processus qui apparaît occupé dans le relevé l'est depuis
            // assez longtemps pour être signalé.
            snapshot.busy = snapshot
                .processes
                .iter()
                .filter(|process| process.cpu >= CPU_PERCENT)
                .map(|process| (process.pid, CPU_SECONDS))
                .collect();
            snapshot
        });

        let mut monitor = Self {
            demo,
            last: None,
            stale: false,
            cpu_times: HashMap::new(),
            busy_since: HashMap::new(),
            cores: std::thread::available_parallelism().map_or(1, |count| count.get()) as f64,
            cpu_history: VecDeque::new(),
        };
        // Le relevé fictif est le même depuis toujours : sa courbe est plate
        // sur toute la fenêtre.
        if let Some(total) = monitor
            .demo
            .as_ref()
            .map(|snapshot| total_cpu(&snapshot.processes))
        {
            let now = now_ms();
            let mut at = now - CPU_WINDOW_MS;
            while at <= now {
                monitor.cpu_history.push_back((at, total));
                at += DEMO_CPU_STEP_MS;
            }
        }
        monitor
    }

    /// Ajoute un point à la courbe du processeur et oublie ceux qui sortent
    /// de la fenêtre.
    fn record_cpu(&mut self, at: i64, total: f64) {
        self.cpu_history.push_back((at, total));
        while self
            .cpu_history
            .front()
            .is_some_and(|(first, _)| *first < at - CPU_WINDOW_MS)
        {
            self.cpu_history.pop_front();
        }
    }

    /// La courbe du processeur, du plus ancien point au plus récent.
    pub fn cpu_history(&self) -> Vec<(i64, f64)> {
        self.cpu_history.iter().copied().collect()
    }

    pub fn is_demo(&self) -> bool {
        self.demo.is_some()
    }

    /// Le prochain relevé sera neuf : après une action, la page doit en voir
    /// l'effet.
    pub fn invalidate(&mut self) {
        self.stale = true;
    }

    pub fn snapshot(&mut self) -> Snapshot {
        if let Some(demo) = &self.demo {
            let snapshot = demo.clone();
            let now = now_ms();
            let due = self
                .cpu_history
                .back()
                .is_none_or(|(last, _)| now - last >= DEMO_CPU_STEP_MS);
            if due {
                self.record_cpu(now, total_cpu(&snapshot.processes));
            }
            return snapshot;
        }
        if let Some((at, snapshot)) = &self.last
            && !self.stale
            && at.elapsed() < FRESH
        {
            return snapshot.clone();
        }

        let now = Instant::now();
        let elapsed = self
            .last
            .as_ref()
            .map(|(at, _)| now.duration_since(*at).as_secs_f64());
        let mut processes = probe::processes();
        let mut cpu_times = HashMap::with_capacity(processes.len());
        let mut busy_since = HashMap::new();
        let mut busy = HashMap::new();

        for process in &mut processes {
            let identity = (process.pid, process.started.unwrap_or(0));
            if let (Some(elapsed), Some(previous)) = (elapsed, self.cpu_times.get(&identity))
                && elapsed > 0.0
            {
                let seconds = process.cpu_time.saturating_sub(*previous) as f64 / 10_000_000.0;
                process.cpu = (seconds / elapsed / self.cores * 100.0).clamp(0.0, 100.0);
            }
            cpu_times.insert(identity, process.cpu_time);

            if process.cpu >= CPU_PERCENT {
                let since = self.busy_since.get(&identity).copied().unwrap_or(now);
                busy_since.insert(identity, since);
                busy.insert(process.pid, now.duration_since(since).as_secs());
            }
        }

        self.cpu_times = cpu_times;
        self.busy_since = busy_since;
        // Le tout premier relevé n'a pas de précédent : sa charge vaut zéro
        // partout et ne dit rien.
        if elapsed.is_some() {
            self.record_cpu(now_ms(), total_cpu(&processes));
        }
        let snapshot = Snapshot {
            memory: probe::memory(),
            processes,
            busy,
        };
        self.last = Some((now, snapshot.clone()));
        self.stale = false;
        snapshot
    }
}

#[cfg(test)]
mod tests {
    use super::super::analysis::{Process, Snapshot};
    use super::*;

    fn busy(cpu: f64) -> Process {
        Process {
            cpu,
            ..Process::default()
        }
    }

    #[test]
    fn history_keeps_only_the_window() {
        let mut monitor = Monitor::new(None);
        monitor.record_cpu(0, 10.0);
        monitor.record_cpu(CPU_WINDOW_MS / 2, 20.0);
        monitor.record_cpu(CPU_WINDOW_MS + 1, 30.0);
        assert_eq!(
            monitor.cpu_history(),
            vec![(CPU_WINDOW_MS / 2, 20.0), (CPU_WINDOW_MS + 1, 30.0)]
        );
    }

    #[test]
    fn total_is_bounded() {
        assert_eq!(total_cpu(&[busy(70.0), busy(60.0)]), 100.0);
        assert_eq!(total_cpu(&[busy(1.5), busy(2.0)]), 3.5);
    }

    #[test]
    fn demo_history_is_flat_over_the_window() {
        let demo = Snapshot {
            processes: vec![busy(14.0), busy(31.0)],
            ..Snapshot::default()
        };
        let mut monitor = Monitor::new(Some(demo));
        let history = monitor.cpu_history();
        assert!(history.len() as i64 >= CPU_WINDOW_MS / DEMO_CPU_STEP_MS);
        assert!(history.iter().all(|(_, value)| *value == 45.0));
        // Deux relevés rapprochés n'ajoutent pas deux points.
        let before = monitor.cpu_history().len();
        monitor.snapshot();
        monitor.snapshot();
        assert!(monitor.cpu_history().len() <= before + 1);
    }
}
