//! Module « Jeux » : la bibliothèque de tous les jeux du PC, et leur lancement.
//!
//! - **Détection** (`detect.rs`, `stores.rs`, `engines.rs`) : les
//!   boutiques et launchers, ce que Windows a reconnu, et les jeux trouvés
//!   à leur moteur sur tous les disques, externes compris.
//! - **Bibliothèque** (`library.rs`) : ce que l'utilisateur a corrigé ou
//!   ajouté, gardé à part et réappliqué après chaque détection.
//! - **Lancement** (`launch.rs`) : le launcher d'abord, qui fait les mises
//!   à jour ; le jeu direct sur demande.
//! - **Images** (`art.rs`) : jaquettes, bannières, logos, icônes.
//! - **Invocations** (`pulls/`) : l'historique des tirages, jeu par jeu.
//! - **Temps de jeu** : lu dans le module Temps d'écran, séparé entre le
//!   launcher et le jeu.
//!
//! La détection tourne au démarrage, sur demande et quand un disque est
//! branché ou débranché. Un jeu d'un disque débranché reste dans la
//! bibliothèque, marqué hors ligne.

mod art;
mod art_stores;
mod audio;
mod config;
mod detect;
mod engines;
mod launch;
mod library;
mod media;
mod previews;
mod pulls;
mod shortcuts;
mod stores;
mod system;

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context as _, Result, anyhow};
use serde_json::{Value, json};

use self::art::ArtIndex;
use self::config::{Config, Settings};
use self::library::{Entry, Kind, Overrides};
use super::{Module, ModuleContext};
use crate::ipc::{HostSender, Responder};
use crate::logging::log_line;

pub const ID: &str = "games";

/// Intervalle de surveillance des disques branchés.
const DRIVE_POLL: Duration = Duration::from_secs(10);
/// Intervalle entre deux vérifications de l'âge des images.
const ART_CHECK: Duration = Duration::from_secs(3600);
/// Délai avant la première détection : laisser l'application démarrer.
const FIRST_SCAN_DELAY: Duration = Duration::from_secs(4);
/// Attente maximale d'une réponse du module Temps d'écran.
const SCREEN_TIME_TIMEOUT: Duration = Duration::from_secs(5);

fn data_dir() -> Result<PathBuf> {
    crate::paths::module_dir(ID)
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

struct State {
    config: Config,
    overrides: Overrides,
    /// Dernière détection, gardée sur le disque.
    detected: Vec<Entry>,
    reports: Vec<Value>,
    art: ArtIndex,
    /// Dernier lancement par Atelier, par fiche.
    played: BTreeMap<String, i64>,
    scanned_at: Option<i64>,
}

struct Shared {
    state: Mutex<State>,
    host: Mutex<Option<HostSender>>,
    scanning: AtomicBool,
    stopping: AtomicBool,
    /// Fiches dont les images ont déjà été cherchées depuis le démarrage.
    art_tried: Mutex<HashSet<String>>,
    /// Fiches dont l'utilisateur a demandé une nouvelle recherche ; `*` pour toutes.
    art_forced: Mutex<HashSet<String>>,
    /// Une recherche d'images est en cours : une demande de plus la rejoint.
    art_running: AtomicBool,
    /// Bibliothèque fictive de l'audit, à la place de la détection.
    demo: Option<Demo>,
    shortcuts: Mutex<shortcuts::Shortcuts>,
    /// Icône de chaque launcher, lue une fois dans son exécutable.
    launcher_icons: Mutex<BTreeMap<String, Option<String>>>,
    pulls: pulls::Pulls,
}

/// Relevé fictif de l'audit de mise en page (`demo.json`) : des fiches, les
/// sources et les temps de jeu, lus à la place de la détection et du module
/// Temps d'écran. Rien n'est lancé ni téléchargé.
#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(default)]
struct Demo {
    games: Vec<Entry>,
    sources: Vec<Value>,
    time: Value,
    played: BTreeMap<String, i64>,
    /// Lecture en cours et mélangeur fictifs, pour les widgets du bureau.
    media: Option<Value>,
    audio: Option<Value>,
}

fn load_demo() -> Option<Demo> {
    let demo: Demo = read_json("demo.json")?;
    log_line!("module Jeux en mode démonstration");
    Some(demo)
}

pub struct Games {
    shared: Arc<Shared>,
}

impl Games {
    pub fn new() -> Self {
        let mut overrides = Overrides::load();
        let mut index = art::load_index();
        if art::migrate(&mut overrides, &mut index)
            && let Err(error) = art::save_index(&index).and_then(|()| overrides.save())
        {
            log_line!("images choisies à la main non migrées : {error:#}");
        }
        Self {
            shared: Arc::new(Shared {
                state: Mutex::new(State {
                    config: Config::load(),
                    overrides,
                    detected: read_json("detected.json").unwrap_or_default(),
                    reports: Vec::new(),
                    art: index,
                    played: read_json("played.json").unwrap_or_default(),
                    scanned_at: None,
                }),
                host: Mutex::new(None),
                scanning: AtomicBool::new(false),
                stopping: AtomicBool::new(false),
                art_tried: Mutex::new(HashSet::new()),
                art_forced: Mutex::new(HashSet::new()),
                art_running: AtomicBool::new(false),
                demo: load_demo(),
                shortcuts: Mutex::new(shortcuts::Shortcuts::default()),
                launcher_icons: Mutex::new(BTreeMap::new()),
                pulls: pulls::Pulls::default(),
            }),
        }
    }
}

impl Default for Games {
    fn default() -> Self {
        Self::new()
    }
}

fn read_json<T: serde::de::DeserializeOwned>(file: &str) -> Option<T> {
    let text = std::fs::read_to_string(data_dir().ok()?.join(file)).ok()?;
    serde_json::from_str(&text).ok()
}

fn write_json<T: serde::Serialize>(file: &str, value: &T) -> Result<()> {
    crate::paths::write_atomic(&data_dir()?.join(file), &serde_json::to_vec_pretty(value)?)
}

impl Shared {
    fn broadcast(&self, event: &str, payload: Value) {
        if let Some(host) = self.host.lock().unwrap().as_ref() {
            host.broadcast(event, payload);
        }
    }

    /// La liste affichée : détection, images, corrections de l'utilisateur.
    fn library(&self) -> Vec<Entry> {
        let state = self.state.lock().unwrap();
        let detected: Vec<Entry> = state
            .detected
            .iter()
            .cloned()
            .map(|mut entry| {
                if let Some(found) = state.art.get(&entry.id) {
                    entry.art = found.clone();
                }
                entry
            })
            .collect();
        let mut list = library::merge(detected, &state.overrides);
        // L'index des images fait foi, images choisies à la main comprises.
        for entry in &mut list {
            if let Some(found) = state.art.get(&entry.id) {
                entry.art = found.clone();
            }
        }
        list
    }
}

/// Lance une détection sur son propre fil, sauf s'il y en a déjà une.
fn start_scan(shared: &Arc<Shared>) -> bool {
    if shared.scanning.swap(true, Ordering::SeqCst) {
        return false;
    }
    if let Some(demo) = &shared.demo {
        let mut state = shared.state.lock().unwrap();
        state.detected = demo.games.clone();
        state.reports = demo.sources.clone();
        state.played = demo.played.clone();
        state.scanned_at = Some(now_ms());
        drop(state);
        shared.scanning.store(false, Ordering::SeqCst);
        shared.broadcast("games.changed", json!({ "reason": "scan" }));
        return true;
    }
    shared.broadcast("games.scanning", json!({ "scanning": true }));
    let shared = shared.clone();
    std::thread::spawn(move || {
        let started = std::time::Instant::now();
        let settings = shared.state.lock().unwrap().config.settings.clone();
        let (found, reports) = detect::scan(&settings);
        let count = found.len();
        {
            let mut state = shared.state.lock().unwrap();
            let kept = keep_offline(&state.detected, found);
            state.detected = kept;
            state.reports = reports.iter().map(|report| json!(report)).collect();
            state.scanned_at = Some(now_ms());
            if let Err(error) = write_json("detected.json", &state.detected) {
                log_line!("jeux détectés non enregistrés : {error:#}");
            }
        }
        log_line!(
            "jeux : {count} trouvés en {} ms",
            started.elapsed().as_millis()
        );
        shared.scanning.store(false, Ordering::SeqCst);
        shared.broadcast("games.changed", json!({ "reason": "scan" }));
        fetch_art(&shared);
    });
    true
}

/// Garde les jeux de la détection précédente dont le disque est débranché.
fn keep_offline(previous: &[Entry], mut found: Vec<Entry>) -> Vec<Entry> {
    let present: Vec<String> = detect::drives()
        .iter()
        .map(|drive| drive.to_string_lossy().to_lowercase())
        .collect();
    for old in previous {
        if found.iter().any(|entry| entry.id == old.id) {
            continue;
        }
        let Some(folder) = detect::game_folder(old) else {
            continue;
        };
        let drive: String = folder.chars().take(3).collect();
        if drive.ends_with(":\\") && !present.contains(&drive) {
            let mut kept = old.clone();
            kept.offline = true;
            kept.installed = false;
            found.push(kept);
        }
    }
    found
}

/// Cherche les images des fiches qui n'en ont pas, une fois par démarrage.
/// Cherche les images qui manquent, qui ont expiré ou qu'on a demandées.
/// Une seule recherche à la fois : une demande arrivée pendant celle-ci est
/// traitée par un passage de plus.
fn fetch_art(shared: &Arc<Shared>) {
    if shared.art_running.swap(true, Ordering::SeqCst) {
        return;
    }
    shared.broadcast("games.art", json!({ "running": true }));
    loop {
        fetch_art_pass(shared);
        if shared.art_forced.lock().unwrap().is_empty() || shared.stopping.load(Ordering::Relaxed) {
            break;
        }
    }
    shared.art_running.store(false, Ordering::SeqCst);
    shared.broadcast("games.art", json!({ "running": false }));
    // Une demande arrivée entre la dernière vérification et la fin.
    if !shared.art_forced.lock().unwrap().is_empty() && !shared.stopping.load(Ordering::Relaxed) {
        fetch_art(shared);
    }
}

fn fetch_art_pass(shared: &Arc<Shared>) {
    let entries = shared.library();
    let settings = shared.state.lock().unwrap().config.settings.clone();
    let mut hoyo = None;
    let mut changed = 0;
    let now = art::now_secs();
    let all = shared.art_forced.lock().unwrap().remove("*");
    for entry in entries {
        if shared.stopping.load(Ordering::Relaxed) {
            return;
        }
        let known = shared.state.lock().unwrap().art.get(&entry.id).cloned();
        let forced = all || shared.art_forced.lock().unwrap().remove(&entry.id);
        // Une fiche incomplète n'est retentée qu'une fois par démarrage.
        let retry = art::incomplete(known.as_ref())
            && shared.art_tried.lock().unwrap().insert(entry.id.clone());
        if !forced && !retry && !art::expired(known.as_ref(), now) {
            continue;
        }
        let found = art::fetch(&entry, known.as_ref(), &settings, &mut hoyo);
        if Some(&found) == known.as_ref() {
            continue;
        }
        {
            let mut state = shared.state.lock().unwrap();
            state.art.insert(entry.id.clone(), found);
            if let Err(error) = art::save_index(&state.art) {
                log_line!("index des images non enregistré : {error:#}");
            }
        }
        changed += 1;
        if changed % 4 == 0 {
            shared.broadcast("games.changed", json!({ "reason": "art" }));
        }
    }
    if changed % 4 != 0 {
        shared.broadcast("games.changed", json!({ "reason": "art" }));
    }
}

/// Surveille les disques : un disque branché ou débranché relance la
/// détection.
fn watch_drives(shared: Arc<Shared>) {
    if shared.demo.is_some() {
        start_scan(&shared);
        return;
    }
    std::thread::sleep(FIRST_SCAN_DELAY);
    start_scan(&shared);
    let mut known = detect::drives();
    let mut art_checked = std::time::Instant::now();
    while !shared.stopping.load(Ordering::Relaxed) {
        std::thread::sleep(DRIVE_POLL);
        let now = detect::drives();
        if now != known {
            log_line!("jeux : disques modifiés, nouvelle détection");
            known = now;
            start_scan(&shared);
        }
        // Atelier peut tourner des semaines : les images expirées sont
        // cherchées à nouveau sans attendre le prochain démarrage.
        if art_checked.elapsed() >= ART_CHECK {
            art_checked = std::time::Instant::now();
            let shared = shared.clone();
            std::thread::spawn(move || fetch_art(&shared));
        }
    }
}

fn string_param(params: &Value, key: &str) -> Result<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| anyhow!("paramètre {key} manquant"))
}

/// L'icône de chaque launcher de la bibliothèque, en URL de données : celle
/// de son exécutable, trouvé dans ce qu'il ouvre ou dans ses processus
/// suivis. Un launcher ouvert par une adresse (`uplay://`) sans processus
/// connu n'en a pas.
fn launcher_icons(shared: &Shared) -> BTreeMap<String, String> {
    let library = shared.library();
    let mut icons = shared.launcher_icons.lock().unwrap();
    for entry in &library {
        let Some(id) = &entry.launcher else { continue };
        if icons.contains_key(id) {
            continue;
        }
        let program = entry
            .launcher_path
            .iter()
            .chain(entry.track_launcher.iter())
            .find(|path| path.to_ascii_lowercase().ends_with(".exe") && Path::new(path).is_file())
            .cloned();
        let icon =
            program.and_then(|path| crate::modules::screen_time::probe::executable_icon(&path));
        icons.insert(id.clone(), icon);
    }
    icons
        .iter()
        .filter_map(|(id, icon)| Some((id.clone(), icon.clone()?)))
        .collect()
}

/// Lance une fiche : son launcher d'abord, le jeu seul si `direct`. Rend
/// par quoi elle est passée.
fn launch_entry(shared: &Shared, id: &str, direct: bool, alt: Option<usize>) -> Result<String> {
    let entry = find(shared, id)?;
    if entry.offline {
        return Err(anyhow!("{} est sur un disque débranché", entry.name));
    }
    let target = launch::target(&entry, direct, alt)?;
    if shared.demo.is_none() {
        launch::run(&target)?;
    }
    log_line!("jeux : {} lancé ({})", entry.name, target.via);
    let mut state = shared.state.lock().unwrap();
    state.played.insert(id.to_string(), now_ms());
    write_json("played.json", &state.played)?;
    drop(state);
    shared.broadcast("games.launched", json!({ "id": id, "via": target.via }));
    Ok(target.via.to_string())
}

fn find(shared: &Shared, id: &str) -> Result<Entry> {
    shared
        .library()
        .into_iter()
        .find(|entry| entry.id == id)
        .ok_or_else(|| anyhow!("jeu inconnu : {id}"))
}

fn dispatch(shared: &Arc<Shared>, method: &str, params: Value) -> Result<Value> {
    match method {
        "library" => {
            let games = shared.library();
            let state = shared.state.lock().unwrap();
            Ok(json!({
                "games": games,
                "played": state.played,
                "sources": state.reports,
                "artSources": art::ART_SOURCES.iter().map(|(id, name)| json!({
                    "id": id,
                    "name": name,
                    "enabled": state.config.settings.art_on(id),
                })).collect::<Vec<_>>(),
                "scanning": shared.scanning.load(Ordering::SeqCst),
                "scannedAt": state.scanned_at,
                "drives": detect::drives(),
                "cache": art::cache_summary(),
                "artRunning": shared.art_running.load(Ordering::SeqCst),
                // Dernière recherche d'images, en millisecondes ; null : jamais.
                "artUpdated": state.art.values().map(|art| art.fetched).max()
                    .filter(|&secs| secs > 0).map(|secs| secs * 1000),
                "demo": shared.demo.is_some(),
            }))
        }

        "scan" => Ok(json!({ "started": start_scan(shared) })),

        "launch" => {
            let id = string_param(&params, "id")?;
            let direct = params
                .get("direct")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let alt = params
                .get("alt")
                .and_then(Value::as_u64)
                .map(|index| index as usize);
            let via = launch_entry(shared, &id, direct, alt)?;
            Ok(json!({ "via": via }))
        }

        "shortcuts" => Ok(shortcuts::status(shared)),
        "launcher.icons" => Ok(json!(launcher_icons(shared))),
        // En démonstration, les widgets du bureau lisent des données fictives
        // et leurs boutons (son, capture, alimentation) n'agissent pas.
        "media" | "audio" | "audio.set" | "capture" | "power" | "media.control"
            if shared.demo.is_some() =>
        {
            let demo = shared.demo.as_ref().unwrap();
            Ok(match method {
                "media" => demo.media.clone().unwrap_or_else(|| json!([])),
                "audio" => demo
                    .audio
                    .clone()
                    .ok_or_else(|| anyhow!("pas de son en démonstration"))?,
                _ => Value::Null,
            })
        }
        "media" => Ok(json!(media::sources()?)),
        "audio" => Ok(json!(audio::mixer()?)),
        "audio.set" => {
            let value = params
                .get("value")
                .and_then(Value::as_f64)
                .ok_or_else(|| anyhow!("volume manquant"))?;
            audio::set_volume(&string_param(&params, "key")?, value as f32)?;
            Ok(Value::Null)
        }
        "capture" => {
            system::capture(&string_param(&params, "mode")?)?;
            Ok(Value::Null)
        }
        "power" => {
            system::power(&string_param(&params, "action")?)?;
            Ok(Value::Null)
        }
        "media.control" => {
            media::control(
                &string_param(&params, "id")?,
                &string_param(&params, "action")?,
            )?;
            Ok(Value::Null)
        }
        "look.preview" => Ok(json!(previews::data_url(&string_param(&params, "id")?))),
        "hotkey.suspend" => {
            shortcuts::suspend(shared, true);
            Ok(Value::Null)
        }
        "hotkey.resume" => {
            shortcuts::suspend(shared, false);
            Ok(Value::Null)
        }

        "entry.save" => {
            let mut entry: Entry =
                serde_json::from_value(params.get("entry").cloned().unwrap_or(Value::Null))
                    .context("fiche invalide")?;
            entry.name = entry.name.trim().to_string();
            // Les images vivent dans l'index, choisies à la main comprises.
            entry.art = library::Art::default();
            if entry.name.is_empty() {
                return Err(anyhow!("la fiche n’a pas de nom"));
            }
            entry.hotkey = entry
                .hotkey
                .map(|spec| spec.trim().to_string())
                .filter(|spec| !spec.is_empty());
            if let Some(spec) = &entry.hotkey {
                shortcuts::check_free(shared, spec, Some(&entry.id))?;
            }
            let mut state = shared.state.lock().unwrap();
            if entry.id.is_empty() {
                entry.source = "custom".into();
                entry.installed = true;
                let base = format!("custom-{}", library::slug(&entry.name));
                let mut id = base.clone();
                let mut index = 2;
                while state.overrides.entries.contains_key(&id)
                    || state.detected.iter().any(|found| found.id == id)
                {
                    id = format!("{base}-{index}");
                    index += 1;
                }
                entry.id = id;
            }
            if entry.source == "custom"
                && entry.kind == Kind::Link
                && entry
                    .direct
                    .as_deref()
                    .is_none_or(|link| link.trim().is_empty())
            {
                return Err(anyhow!("le lien est vide"));
            }
            state
                .overrides
                .removed
                .retain(|removed| removed != &entry.id);
            state
                .overrides
                .entries
                .insert(entry.id.clone(), entry.clone());
            state.overrides.save()?;
            drop(state);
            shortcuts::sync_games(shared);
            shared.broadcast("games.changed", json!({ "reason": "edit" }));
            Ok(json!(entry))
        }

        "entry.remove" => {
            let id = string_param(&params, "id")?;
            let mut state = shared.state.lock().unwrap();
            let custom = state
                .overrides
                .entries
                .get(&id)
                .is_some_and(|entry| entry.source == "custom");
            state.overrides.entries.remove(&id);
            if !custom && !state.overrides.removed.contains(&id) {
                state.overrides.removed.push(id);
            }
            state.overrides.save()?;
            drop(state);
            shared.broadcast("games.changed", json!({ "reason": "edit" }));
            Ok(json!({ "removed": true }))
        }

        // Annule les corrections d'une fiche détectée, ou fait revenir une
        // fiche retirée.
        "entry.reset" => {
            let id = string_param(&params, "id")?;
            let mut state = shared.state.lock().unwrap();
            if state
                .overrides
                .entries
                .get(&id)
                .is_some_and(|entry| entry.source == "custom")
            {
                return Err(anyhow!(
                    "une entrée ajoutée se retire, elle ne se rétablit pas"
                ));
            }
            state.overrides.entries.remove(&id);
            state.overrides.removed.retain(|removed| removed != &id);
            state.overrides.save()?;
            drop(state);
            shared.broadcast("games.changed", json!({ "reason": "edit" }));
            Ok(json!({ "reset": true }))
        }

        "removed" => {
            let state = shared.state.lock().unwrap();
            let list: Vec<Value> = state
                .detected
                .iter()
                .filter(|entry| state.overrides.removed.contains(&entry.id))
                .map(|entry| json!({ "id": entry.id, "name": entry.name, "source": entry.source }))
                .collect();
            Ok(json!(list))
        }

        "art.image" => Ok(json!(art::data_url(&string_param(&params, "file")?)?)),

        "art.import" => {
            let id = string_param(&params, "id")?;
            let slot = string_param(&params, "slot")?;
            let path = string_param(&params, "path")?;
            let mut entry = find(shared, &id)?;
            let file = art::import(Path::new(&path), &id, &slot)?;
            let place = entry
                .art
                .slot_mut(&slot)
                .ok_or_else(|| anyhow!("emplacement inconnu : {slot}"))?;
            *place = Some(file);
            // Choisie à la main : verrouillée, une recherche ne la remplace pas.
            entry.art.set_locked(&slot, true);
            entry.art.sources.insert(slot.clone(), art::CHOSEN.into());
            entry.art.source = art::CHOSEN.into();
            let mut state = shared.state.lock().unwrap();
            state.art.insert(id.clone(), entry.art.clone());
            art::save_index(&state.art)?;
            drop(state);
            shared.broadcast("games.changed", json!({ "reason": "art" }));
            Ok(json!(entry.art))
        }

        // Verrouille ou libère une image : libérée, elle suit les recherches.
        "art.lock" => {
            let id = string_param(&params, "id")?;
            let slot = string_param(&params, "slot")?;
            if !library::SLOTS.contains(&slot.as_str()) {
                return Err(anyhow!("emplacement inconnu : {slot}"));
            }
            let locked = params
                .get("locked")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            let art = {
                let mut state = shared.state.lock().unwrap();
                let art = state.art.entry(id).or_default();
                art.set_locked(&slot, locked);
                let art = art.clone();
                art::save_index(&state.art)?;
                art
            };
            shared.broadcast("games.changed", json!({ "reason": "art" }));
            Ok(json!(art))
        }

        // Nouvelle recherche des images non verrouillées d'une fiche, ou de
        // toutes (`id` absent). Les anciennes restent tant qu'il n'y a pas mieux.
        "art.refresh" | "art.refresh.all" => {
            let id = params
                .get("id")
                .and_then(Value::as_str)
                .filter(|_| method == "art.refresh")
                .unwrap_or("*")
                .to_string();
            shared.art_forced.lock().unwrap().insert(id);
            let shared = shared.clone();
            std::thread::spawn(move || fetch_art(&shared));
            Ok(json!({ "started": true }))
        }

        "art.folder" => {
            crate::shell::open(&art::images_dir()?)?;
            Ok(json!({ "opened": true }))
        }

        // Sélecteurs de Windows : un programme, une image ou un dossier.
        "pick.file" => {
            let kind = params
                .get("kind")
                .and_then(Value::as_str)
                .unwrap_or("program");
            let (title, filter) = if kind == "image" {
                (
                    "Choisir une image",
                    crate::dialogs::Filter {
                        label: "Images",
                        patterns: "*.png;*.jpg;*.jpeg;*.webp;*.gif;*.ico",
                    },
                )
            } else {
                (
                    "Choisir un programme",
                    crate::dialogs::Filter {
                        label: "Programmes et raccourcis",
                        patterns: "*.exe;*.lnk;*.url;*.bat;*.cmd",
                    },
                )
            };
            Ok(json!(crate::dialogs::open_file(title, &[filter])))
        }

        "pick.folder" => Ok(json!(crate::dialogs::pick_folder(
            "Choisir un dossier où chercher des jeux"
        ))),

        "time" => match &shared.demo {
            Some(demo) => Ok(demo.time.clone()),
            None => time(shared, &params),
        },

        "settings" => Ok(json!(shared.state.lock().unwrap().config.settings)),

        "settings.save" => {
            let settings: Settings =
                serde_json::from_value(params.get("settings").cloned().unwrap_or(Value::Null))
                    .context("réglages invalides")?;
            let previous = shared.state.lock().unwrap().config.settings.hotkey.clone();
            if settings.hotkey.trim() != previous {
                shortcuts::set_launcher(shared, settings.hotkey.trim())?;
            }
            let mut state = shared.state.lock().unwrap();
            let rescan = settings.sources_off != state.config.settings.sources_off
                || settings.folders != state.config.settings.folders;
            state.config.settings = settings.clamp();
            state.config.save()?;
            let saved = state.config.settings.clone();
            drop(state);
            if rescan {
                start_scan(shared);
            }
            shared.broadcast("games.settings", json!(saved));
            Ok(json!(saved))
        }

        _ if method.starts_with("pulls.") => pulls::dispatch(shared, method, &params),
        _ => Err(anyhow!("méthode inconnue : {method}")),
    }
}

/// Temps de jeu par fiche, aujourd'hui et sur les `days` derniers jours,
/// séparé entre le jeu et son launcher. Lu dans le module Temps d'écran ;
/// sans lui, tout vaut zéro.
fn time(shared: &Shared, params: &Value) -> Result<Value> {
    let days = params
        .get("days")
        .and_then(Value::as_i64)
        .unwrap_or(7)
        .clamp(1, 366);
    let today = screen_time_apps(1);
    let period = screen_time_apps(days);
    let available = today.is_some();
    let (today, period) = (today.unwrap_or_default(), period.unwrap_or_default());
    let count_launcher = shared.state.lock().unwrap().config.settings.count_launcher;

    let mut result = serde_json::Map::new();
    for entry in shared.library() {
        let sum = |apps: &[(String, u64)], rules: &[String]| -> u64 {
            apps.iter()
                .filter(|(key, _)| rules.iter().any(|rule| library::track_matches(rule, key)))
                .map(|(_, active)| active)
                .sum()
        };
        let game_today = sum(&today, &entry.track_game);
        let launcher_today = sum(&today, &entry.track_launcher);
        let game_period = sum(&period, &entry.track_game);
        let launcher_period = sum(&period, &entry.track_launcher);
        if game_period + launcher_period == 0 {
            continue;
        }
        let total = |game: u64, launcher: u64| {
            if count_launcher {
                game + launcher
            } else {
                game
            }
        };
        result.insert(
            entry.id.clone(),
            json!({
                "today": { "game": game_today, "launcher": launcher_today, "total": total(game_today, launcher_today) },
                "period": { "game": game_period, "launcher": launcher_period, "total": total(game_period, launcher_period) },
            }),
        );
    }
    Ok(json!({ "available": available, "days": days, "games": result }))
}

/// (clé, secondes au premier plan) de chaque application sur la période.
fn screen_time_apps(days: i64) -> Option<Vec<(String, u64)>> {
    let module = crate::app::modules()
        .iter()
        .find(|module| module.id() == super::screen_time::ID)?
        .clone();
    let (responder, answer) = Responder::channel();
    module.handle("range", json!({ "days": days }), responder);
    let range = answer.recv_timeout(SCREEN_TIME_TIMEOUT).ok()?.ok()?;
    Some(
        range["apps"]
            .as_array()?
            .iter()
            .filter_map(|app| {
                Some((
                    app["key"].as_str()?.to_string(),
                    app["active"].as_u64().unwrap_or(0),
                ))
            })
            .collect(),
    )
}

impl Module for Games {
    fn id(&self) -> &'static str {
        ID
    }

    // Utile pendant un live : il fait aussi partie du set Streamer.
    fn sets(&self) -> &'static [crate::module_switch::ModuleSet] {
        crate::module_switch::STANDARD_AND_STREAMER
    }

    fn script(&self) -> &'static str {
        crate::ui_files!(
            "modules/games/setup.js",
            "modules/games/covers.js",
            "modules/games/format.js",
            "modules/games/drawer-extras.js",
            "modules/games/library.js",
            "modules/games/drawer.js",
            "modules/games/launcher/data.js",
            "modules/games/launcher/views.js",
            "modules/games/launcher/overlay.js",
            "modules/games/desk/views.js",
            "modules/games/desk/widget.js",
            "modules/games/desk/media.js",
            "modules/games/desk/panels.js",
            "modules/games/desk/island.js",
            "modules/games/settings/sources.js",
            "modules/games/settings/looks.js",
            "modules/games/settings/page.js",
            "modules/games/pulls/parts.js",
            "modules/games/pulls/stage.js",
            "modules/games/pulls/history.js",
            "modules/games/pulls/requests.js",
            "modules/games/pulls/page.js",
            "modules/games/module.js",
        )
    }

    fn style(&self) -> &'static str {
        crate::ui_files!(
            "modules/games/style.css",
            "modules/games/launcher/style.css",
            "modules/games/desk/style.css",
            "modules/games/desk/media.css",
            "modules/games/desk/island.css",
            "modules/games/pulls/style.css",
        )
    }

    fn start(&self, context: ModuleContext) {
        *self.shared.host.lock().unwrap() = Some(context.host);
        shortcuts::start(&self.shared);
        let shared = self.shared.clone();
        std::thread::spawn(move || watch_drives(shared));
    }

    fn handle(&self, method: &str, params: Value, reply: Responder) {
        // Une détection ou un téléchargement peut durer : hors du fil de
        // l'interface.
        let shared = self.shared.clone();
        let method = method.to_string();
        std::thread::spawn(move || reply.result(dispatch(&shared, &method, params)));
    }

    fn stop(&self) {
        self.shared.stopping.store(true, Ordering::Relaxed);
        shortcuts::stop(&self.shared);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn games_on_an_unplugged_drive_stay_in_the_library() {
        let unplugged = Entry {
            id: "folder-x".into(),
            name: "X".into(),
            installed: true,
            track_game: vec![r"Q:\Jeux\X\*".into()],
            ..Entry::default()
        };
        let plugged = Entry {
            id: "folder-y".into(),
            track_game: vec![r"C:\Jeux\Y\*".into()],
            ..Entry::default()
        };
        let kept = keep_offline(&[unplugged, plugged], Vec::new());
        assert_eq!(kept.len(), 1, "un jeu disparu d'un disque présent part");
        assert!(kept[0].offline);
        assert!(!kept[0].installed);
    }
}
