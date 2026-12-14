//! Module « Stockage » : ce qui remplit le disque, et ce qui peut partir.
//!
//! - **Les volumes** : place libre et occupée.
//! - **Ce qui se vide sans perte** : caches de shaders et de paquets,
//!   fichiers temporaires, corbeille (`spots`).
//! - **Les dossiers de build** des projets de développement (`projects`).
//! - **Les dossiers lourds** : un volume ou un dossier analysé en entier,
//!   parcouru de dossier en dossier (`walk`).
//! - **Les disques virtuels** et fichiers du système qu'on ne soupçonne pas
//!   (`disks`).
//!
//! Les analyses longues tournent sur leur propre fil ; la page suit leur
//! avancement par les événements `storage.progress`, et `storage.changed` à
//! la fin. Une taille est toujours la place réellement occupée sur le disque.

mod config;
pub(crate) mod disks;
mod projects;
mod spots;
mod walk;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context as _, Result, anyhow};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use self::config::Config;
use self::disks::{Image, Volume};
use self::projects::Project;
use self::spots::SpotReport;
use self::walk::{Progress, Tree};
use super::{Module, ModuleContext};
use crate::ipc::{HostSender, Responder};
use crate::logging::log_line;

pub const ID: &str = "storage";

/// Un dossier n'est gardé dans l'arbre d'une analyse qu'à partir de cette
/// taille ; les plus petits sont regroupés.
const KEEP_IN_TREE: u64 = 16 * 1024 * 1024;

/// Fichiers montrés un à un dans un dossier ; les autres sont regroupés.
const FILES_SHOWN: usize = 12;

/// Durée de validité de la liste des disques virtuels.
const IMAGES_TTL_MS: i64 = 60_000;

fn data_dir() -> Result<PathBuf> {
    crate::paths::module_dir(ID)
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Ce qu'on voit d'un dossier analysé.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderView {
    pub path: String,
    pub bytes: u64,
    pub files: u64,
    /// Dossier parent, sauf à la racine de l'analyse.
    pub parent: Option<String>,
    pub entries: Vec<Entry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub path: String,
    /// `dir`, `file`, ou `rest` : les petits éléments regroupés.
    pub kind: String,
    pub bytes: u64,
    /// Nombre de fichiers, ou d'éléments regroupés pour `rest`.
    pub count: u64,
}

/// Relevé fixe pour l'audit de mise en page : `demo.json`. Aucune action ne
/// touche alors au disque.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Demo {
    volumes: Vec<Volume>,
    images: Vec<Image>,
    spots: Vec<SpotReport>,
    projects: Vec<Project>,
    roots: Vec<String>,
    excluded: Vec<String>,
    folders: Vec<FolderView>,
}

fn load_demo() -> Option<Demo> {
    let path = data_dir().ok()?.join("demo.json");
    let text = fs::read_to_string(&path).ok()?;
    match serde_json::from_str(&text) {
        Ok(demo) => {
            log_line!("module Stockage en mode démonstration : {}", path.display());
            Some(demo)
        }
        Err(error) => {
            log_line!("relevé de démonstration illisible : {error}");
            None
        }
    }
}

/// Une analyse de fond et son dernier résultat.
struct Job<T> {
    running: bool,
    /// Ce qui est analysé : un dossier, ou rien.
    subject: String,
    started: i64,
    finished: i64,
    result: Option<T>,
    progress: Arc<Progress>,
}

impl<T> Default for Job<T> {
    fn default() -> Self {
        Self {
            running: false,
            subject: String::new(),
            started: 0,
            finished: 0,
            result: None,
            progress: Arc::new(Progress::default()),
        }
    }
}

impl<T> Job<T> {
    fn state(&self) -> Value {
        json!({
            "running": self.running,
            "subject": self.subject,
            "started": self.started,
            "finished": self.finished,
            "files": self.progress.files.load(Ordering::Relaxed),
            "bytes": self.progress.bytes.load(Ordering::Relaxed),
        })
    }
}

struct Shared {
    demo: Option<Demo>,
    config: Mutex<Config>,
    spots: Mutex<Job<Vec<SpotReport>>>,
    projects: Mutex<Job<Vec<Project>>>,
    explore: Mutex<Job<Tree>>,
    images: Mutex<Option<(i64, Vec<Image>)>>,
    host: Mutex<Option<HostSender>>,
}

impl Shared {
    fn ensure_real(&self) -> Result<()> {
        if self.demo.is_some() {
            Err(anyhow!(
                "mode démonstration\u{a0}: rien n’est supprimé du disque"
            ))
        } else {
            Ok(())
        }
    }

    fn broadcast(&self, event: &str, payload: Value) {
        if let Some(host) = self.host.lock().unwrap().as_ref() {
            host.broadcast(event, payload);
        }
    }

    fn volumes(&self) -> Vec<Volume> {
        match &self.demo {
            Some(demo) => demo.volumes.clone(),
            None => disks::volumes(),
        }
    }

    fn images(&self) -> Vec<Image> {
        if let Some(demo) = &self.demo {
            return demo.images.clone();
        }
        let mut cache = self.images.lock().unwrap();
        if let Some((at, images)) = cache.as_ref()
            && now_ms() - at < IMAGES_TTL_MS
        {
            return images.clone();
        }
        let images = disks::images();
        *cache = Some((now_ms(), images.clone()));
        images
    }
}

/// Lance `work` sur son propre fil, sauf si l'analyse tourne déjà. La page
/// reçoit l'avancement toutes les 400 ms, puis `storage.changed`.
fn start<T, F>(
    shared: &Arc<Shared>,
    name: &'static str,
    slot: fn(&Shared) -> &Mutex<Job<T>>,
    subject: String,
    work: F,
) -> Result<()>
where
    T: Send + 'static,
    F: FnOnce(&Progress) -> T + Send + 'static,
{
    let progress = {
        let mut job = slot(shared).lock().unwrap();
        if job.running {
            return Ok(());
        }
        job.running = true;
        job.subject = subject;
        job.started = now_ms();
        job.progress.reset();
        job.progress.clone()
    };

    let shared = shared.clone();
    std::thread::Builder::new()
        .name(format!("storage-{name}"))
        .spawn(move || {
            let done = Arc::new(AtomicBool::new(false));
            let ticker = {
                let done = done.clone();
                let progress = progress.clone();
                let shared = shared.clone();
                std::thread::spawn(move || {
                    while !done.load(Ordering::Relaxed) {
                        std::thread::sleep(Duration::from_millis(400));
                        shared.broadcast(
                            "storage.progress",
                            json!({
                                "job": name,
                                "files": progress.files.load(Ordering::Relaxed),
                                "bytes": progress.bytes.load(Ordering::Relaxed),
                            }),
                        );
                    }
                })
            };

            let result = work(&progress);
            done.store(true, Ordering::Relaxed);
            let _ = ticker.join();

            {
                let mut job = slot(&shared).lock().unwrap();
                job.running = false;
                job.finished = now_ms();
                // Une analyse interrompue ne laisse pas de résultat partiel.
                job.result = if progress.cancelled() {
                    None
                } else {
                    Some(result)
                };
            }
            shared.broadcast("storage.changed", json!({ "job": name }));
        })
        .context("lancement de l’analyse")?;
    Ok(())
}

fn param<'a>(params: &'a Value, name: &str) -> Result<&'a Value> {
    params
        .get(name)
        .filter(|value| !value.is_null())
        .ok_or_else(|| anyhow!("paramètre manquant\u{a0}: {name}"))
}

fn text_param(params: &Value, name: &str) -> Result<String> {
    param(params, name)?
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| anyhow!("paramètre illisible\u{a0}: {name}"))
}

/// Ce qu'on voit d'un dossier de l'arbre : ses sous-dossiers retenus, ses
/// plus gros fichiers (lus à l'instant), et le reste regroupé.
fn view(tree: &Tree, path: &Path) -> Option<FolderView> {
    let index = tree.find(path)?;
    let folder = &tree.folders[index];
    let mut entries: Vec<Entry> = folder
        .children
        .iter()
        .map(|child| {
            let child = &tree.folders[*child];
            Entry {
                name: child.name.clone(),
                path: path.join(&child.name).to_string_lossy().into_owned(),
                kind: "dir".to_string(),
                bytes: child.usage.bytes,
                count: child.usage.files,
            }
        })
        .collect();

    let mut files: Vec<Entry> = Vec::new();
    let mut small_dirs = 0u64;
    if let Ok(read) = fs::read_dir(path) {
        for entry in read.flatten() {
            let Ok(metadata) = entry.metadata() else {
                continue;
            };
            if metadata.is_dir() {
                small_dirs += 1;
            } else {
                files.push(Entry {
                    name: entry.file_name().to_string_lossy().into_owned(),
                    path: entry.path().to_string_lossy().into_owned(),
                    kind: "file".to_string(),
                    bytes: walk::allocated(&entry.path(), &metadata),
                    count: 1,
                });
            }
        }
    }
    small_dirs = small_dirs.saturating_sub(folder.children.len() as u64);
    files.sort_by_key(|file| std::cmp::Reverse(file.bytes));
    let hidden_files = files.len().saturating_sub(FILES_SHOWN) as u64;
    files.truncate(FILES_SHOWN);
    files.retain(|file| file.bytes > 0);
    entries.extend(files);
    entries.sort_by_key(|entry| std::cmp::Reverse(entry.bytes));

    let listed: u64 = entries.iter().map(|entry| entry.bytes).sum();
    let rest = folder.usage.bytes.saturating_sub(listed);
    if rest > 0 {
        entries.push(Entry {
            name: String::new(),
            path: path.to_string_lossy().into_owned(),
            kind: "rest".to_string(),
            bytes: rest,
            count: small_dirs + hidden_files,
        });
    }

    Some(FolderView {
        path: path.to_string_lossy().into_owned(),
        bytes: folder.usage.bytes,
        files: folder.usage.files,
        parent: (index != 0)
            .then(|| {
                path.parent()
                    .map(|parent| parent.to_string_lossy().into_owned())
            })
            .flatten(),
        entries,
    })
}

/// Ouvre un dossier, ou le dossier d'un fichier avec ce fichier sélectionné.
fn reveal(path: &Path) -> Result<()> {
    let metadata =
        fs::symlink_metadata(path).map_err(|_| anyhow!("{} n’existe plus", path.display()))?;
    if metadata.is_dir() {
        return crate::shell::open(path);
    }
    use std::os::windows::process::CommandExt;
    std::process::Command::new("explorer.exe")
        .raw_arg(format!("/select,\"{}\"", path.display()))
        .spawn()
        .map(|_| ())
        .context("ouverture de l’Explorateur")
}

fn projects_payload(shared: &Shared) -> Value {
    // Toujours les réglages avant l'analyse : `projects.exclude` prend les
    // deux verrous dans cet ordre.
    let (roots, excluded) = match &shared.demo {
        Some(demo) => (demo.roots.clone(), demo.excluded.clone()),
        None => {
            let config = shared.config.lock().unwrap();
            (config.roots.clone(), config.excluded.clone())
        }
    };
    let job = shared.projects.lock().unwrap();
    let projects = match &shared.demo {
        Some(demo) => Some(demo.projects.clone()),
        None => job.result.clone(),
    };
    json!({
        "job": job.state(),
        "projects": projects,
        "roots": roots,
        "excluded": excluded,
        "demo": shared.demo.is_some(),
    })
}

fn dispatch(shared: &Arc<Shared>, method: &str, params: Value) -> Result<Value> {
    match method {
        "volumes" => {
            // Ce qui se vide sans perte, si la mesure a déjà eu lieu : le
            // widget le montre à part dans la barre du disque système.
            let reclaimable: Option<u64> = match &shared.demo {
                Some(demo) => Some(demo.spots.iter().map(|spot| spot.bytes).sum()),
                None => shared
                    .spots
                    .lock()
                    .unwrap()
                    .result
                    .as_ref()
                    .map(|reports| reports.iter().map(|report| report.bytes).sum()),
            };
            Ok(json!({
                "volumes": shared.volumes(),
                "reclaimable": reclaimable,
                "demo": shared.demo.is_some(),
            }))
        }

        "overview" => {
            let job = shared.spots.lock().unwrap();
            let spots = match &shared.demo {
                Some(demo) => Some(demo.spots.clone()),
                None => job.result.clone(),
            };
            let state = job.state();
            drop(job);
            Ok(json!({
                "volumes": shared.volumes(),
                "images": shared.images(),
                "spots": spots,
                "job": state,
                "demo": shared.demo.is_some(),
            }))
        }

        "spots.scan" => {
            if shared.demo.is_some() {
                return Ok(Value::Null);
            }
            start(
                shared,
                "spots",
                |s| &s.spots,
                String::new(),
                |progress| {
                    spots::catalog()
                        .iter()
                        .filter(|spot| spots::present(spot))
                        .map(|spot| spots::measure(spot, progress))
                        .collect()
                },
            )?;
            Ok(Value::Null)
        }

        "spots.clear" => {
            shared.ensure_real()?;
            let id = text_param(&params, "id")?;
            let spot = spots::catalog()
                .into_iter()
                .find(|spot| spot.id == id)
                .ok_or_else(|| anyhow!("emplacement inconnu\u{a0}: {id}"))?;
            let before = shared
                .spots
                .lock()
                .unwrap()
                .result
                .as_ref()
                .and_then(|reports| reports.iter().find(|report| report.id == id).cloned())
                .unwrap_or_else(|| spots::measure(&spot, &Progress::default()));
            let after = spots::clear(&spot)?;
            let freed = before.bytes.saturating_sub(after.bytes);
            log_line!(
                "emplacement vidé : {id}, {freed} octets libérés, {} restants",
                after.bytes
            );
            if let Some(reports) = shared.spots.lock().unwrap().result.as_mut()
                && let Some(report) = reports.iter_mut().find(|report| report.id == id)
            {
                *report = after.clone();
            }
            Ok(json!({ "freed": freed, "left": after.bytes, "leftFiles": after.files }))
        }

        "projects" => Ok(projects_payload(shared)),

        "projects.scan" => {
            if shared.demo.is_some() {
                return Ok(Value::Null);
            }
            let (roots, excluded) = {
                let config = shared.config.lock().unwrap();
                (config.root_paths(), config.excluded_paths())
            };
            if roots.is_empty() {
                return Err(anyhow!("aucun dossier de projets à analyser"));
            }
            start(
                shared,
                "projects",
                |s| &s.projects,
                String::new(),
                move |progress| projects::scan(&roots, &excluded, progress),
            )?;
            Ok(Value::Null)
        }

        "projects.clean" => {
            shared.ensure_real()?;
            let paths: Vec<String> = serde_json::from_value(param(&params, "paths")?.clone())
                .context("dossiers visés illisibles")?;
            let mut job = shared.projects.lock().unwrap();
            if job.running {
                return Err(anyhow!("une analyse est en cours"));
            }
            let projects = job
                .result
                .as_mut()
                .ok_or_else(|| anyhow!("aucune analyse des projets"))?;
            let mut freed = 0u64;
            let mut deleted = 0usize;
            let mut errors: Vec<String> = Vec::new();
            for path in &paths {
                // Seul ce que l'analyse a proposé peut être supprimé.
                let Some(artifact) = projects
                    .iter_mut()
                    .flat_map(|project| project.artifacts.iter_mut())
                    .find(|artifact| artifact.path.eq_ignore_ascii_case(path))
                else {
                    errors.push(format!("{path} n’a pas été proposé par l’analyse"));
                    continue;
                };
                match projects::delete(Path::new(&artifact.path)) {
                    Ok(left) => {
                        freed += artifact.bytes.saturating_sub(left.bytes);
                        if left.files > 0 {
                            errors.push(format!(
                                "{}\u{a0}: des fichiers ouverts par un programme sont restés",
                                artifact.path
                            ));
                        } else {
                            deleted += 1;
                        }
                        artifact.bytes = left.bytes;
                        artifact.files = left.files;
                        log_line!("dossier de build supprimé : {}", artifact.path);
                    }
                    Err(error) => errors.push(format!("{error:#}")),
                }
            }
            for project in projects.iter_mut() {
                project.artifacts.retain(|artifact| artifact.bytes > 0);
                project.bytes = project
                    .artifacts
                    .iter()
                    .map(|artifact| artifact.bytes)
                    .sum();
            }
            projects.retain(|project| project.bytes > 0);
            Ok(json!({ "freed": freed, "deleted": deleted, "errors": errors }))
        }

        "projects.exclude" => {
            shared.ensure_real()?;
            let path = text_param(&params, "path")?;
            let excluded = params
                .get("excluded")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            let mut config = shared.config.lock().unwrap();
            config
                .excluded
                .retain(|existing| !existing.eq_ignore_ascii_case(&path));
            if excluded {
                config.excluded.push(path.clone());
                config.excluded.sort();
                if let Some(projects) = shared.projects.lock().unwrap().result.as_mut() {
                    projects.retain(|project| {
                        !projects::is_under(Path::new(&project.path), Path::new(&path))
                    });
                }
            }
            config.save()?;
            Ok(json!(config.excluded))
        }

        "projects.roots" => {
            shared.ensure_real()?;
            let roots: Vec<String> = serde_json::from_value(param(&params, "roots")?.clone())
                .context("dossiers illisibles")?;
            let mut clean: Vec<String> = Vec::new();
            for root in roots {
                let root = root
                    .trim()
                    .trim_matches('"')
                    .trim_end_matches('\\')
                    .to_string();
                let root = if root.len() == 2 && root.ends_with(':') {
                    format!("{root}\\")
                } else {
                    root
                };
                if root.is_empty() {
                    continue;
                }
                if !Path::new(&root).is_dir() {
                    return Err(anyhow!("{root} n’est pas un dossier"));
                }
                if !clean.iter().any(|known| known.eq_ignore_ascii_case(&root)) {
                    clean.push(root);
                }
            }
            let mut config = shared.config.lock().unwrap();
            config.roots = clean;
            config.save()?;
            Ok(json!(config.roots))
        }

        "explore" => {
            let job = shared.explore.lock().unwrap();
            let path = params.get("path").and_then(Value::as_str);
            let result = match &shared.demo {
                Some(demo) => {
                    let wanted =
                        path.or_else(|| demo.folders.first().map(|folder| folder.path.as_str()));
                    let view = wanted.and_then(|wanted| {
                        demo.folders
                            .iter()
                            .find(|folder| folder.path.eq_ignore_ascii_case(wanted))
                            .cloned()
                    });
                    json!({
                        "root": demo.folders.first().map(|folder| folder.path.clone()),
                        "view": view,
                        "finished": now_ms(),
                    })
                }
                None => match &job.result {
                    Some(tree) => {
                        let wanted = path.map(PathBuf::from).unwrap_or_else(|| tree.root.clone());
                        json!({
                            "root": tree.root.to_string_lossy(),
                            "view": view(tree, &wanted).or_else(|| view(tree, &tree.root)),
                            "finished": job.finished,
                        })
                    }
                    None => json!({ "root": null, "view": null }),
                },
            };
            Ok(json!({
                "job": job.state(),
                "result": result,
                "volumes": shared.volumes(),
                "demo": shared.demo.is_some(),
            }))
        }

        "explore.scan" => {
            if shared.demo.is_some() {
                return Ok(Value::Null);
            }
            let root = PathBuf::from(text_param(&params, "root")?);
            if !root.is_dir() {
                return Err(anyhow!("{} n’est pas un dossier", root.display()));
            }
            let subject = root.to_string_lossy().into_owned();
            start(
                shared,
                "explore",
                |s| &s.explore,
                subject,
                move |progress| walk::scan_tree(&root, KEEP_IN_TREE, progress),
            )?;
            Ok(Value::Null)
        }

        "explore.cancel" => {
            let job = shared.explore.lock().unwrap();
            if job.running {
                job.progress.cancel.store(true, Ordering::Relaxed);
            }
            Ok(Value::Null)
        }

        "reveal" => {
            if shared.demo.is_some() {
                return Ok(Value::Null);
            }
            reveal(Path::new(&text_param(&params, "path")?))?;
            Ok(Value::Null)
        }

        other => Err(anyhow!("méthode inconnue : {other}")),
    }
}

pub struct Storage {
    shared: Arc<Shared>,
}

impl Storage {
    pub fn new() -> Self {
        Self {
            shared: Arc::new(Shared {
                demo: load_demo(),
                config: Mutex::new(Config::load()),
                spots: Mutex::new(Job::default()),
                projects: Mutex::new(Job::default()),
                explore: Mutex::new(Job::default()),
                images: Mutex::new(None),
                host: Mutex::new(None),
            }),
        }
    }
}

impl Module for Storage {
    fn id(&self) -> &'static str {
        ID
    }

    fn script(&self) -> &'static str {
        crate::ui_files!(
            "modules/storage/setup.js",
            "modules/storage/texts.js",
            "modules/storage/format.js",
            "modules/storage/rows.js",
            "modules/storage/views/overview.js",
            "modules/storage/views/folders-parts.js",
            "modules/storage/views/folders.js",
            "modules/storage/views/projects-parts.js",
            "modules/storage/views/projects.js",
            "modules/storage/pages/storage.js",
            "modules/storage/module.js",
            "modules/storage/widgets/volumes.js",
            "modules/storage/widgets/reclaim.js",
        )
    }

    fn style(&self) -> &'static str {
        crate::ui_files!("modules/storage/style.css")
    }

    fn start(&self, context: ModuleContext) {
        *self.shared.host.lock().unwrap() = Some(context.host);
    }

    fn handle(&self, method: &str, params: Value, reply: Responder) {
        // Une mesure ou une suppression peut durer : hors du fil de
        // l'interface.
        let shared = self.shared.clone();
        let method = method.to_string();
        std::thread::spawn(move || reply.result(dispatch(&shared, &method, params)));
    }

    fn stop(&self) {
        // Une analyse en cours s'arrête avec le programme.
        for progress in [
            self.shared.spots.lock().unwrap().progress.clone(),
            self.shared.projects.lock().unwrap().progress.clone(),
            self.shared.explore.lock().unwrap().progress.clone(),
        ] {
            progress.cancel.store(true, Ordering::Relaxed);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn view_lists_folders_files_and_the_rest() {
        let dir = std::env::temp_dir().join(format!("atelier-view-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("heavy")).unwrap();
        fs::create_dir_all(dir.join("light")).unwrap();
        fs::write(dir.join("heavy/data.bin"), vec![0u8; 3000]).unwrap();
        fs::write(dir.join("light/x.bin"), vec![0u8; 5]).unwrap();
        fs::write(dir.join("note.txt"), vec![0u8; 40]).unwrap();

        let tree = walk::scan_tree(&dir, 1000, &Progress::default());
        let view = view(&tree, &dir).unwrap();
        assert_eq!(view.bytes, 3045);
        assert!(view.parent.is_none());
        let kinds: Vec<(&str, &str)> = view
            .entries
            .iter()
            .map(|entry| (entry.kind.as_str(), entry.name.as_str()))
            .collect();
        assert_eq!(
            kinds,
            [("dir", "heavy"), ("file", "note.txt"), ("dir", "light")]
        );

        let inner = super::view(&tree, &dir.join("HEAVY")).unwrap();
        assert_eq!(inner.bytes, 3000);
        assert!(inner.parent.is_some());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn demo_reads_partial_files() {
        let demo: Demo = serde_json::from_str(r#"{"volumes":[{"root":"C:\\","label":"","total":10,"free":4,"system":true,"removable":false}]}"#).unwrap();
        assert_eq!(demo.volumes.len(), 1);
        assert!(demo.folders.is_empty());
    }
}
