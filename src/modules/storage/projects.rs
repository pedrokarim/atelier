//! Les dossiers de build des projets de développement : `node_modules`,
//! `.next`, `target`… Tous se reconstruisent par une installation ou une
//! compilation.
//!
//! Un dossier n'est proposé que si le fichier qui le justifie est à côté
//! (`package.json` pour `node_modules`, `Cargo.toml` ou `pom.xml` pour
//! `target`) : un dossier `target` qui contiendrait des sources n'est jamais
//! visé. Avant suppression, Git est consulté : un dossier dont un fichier est
//! suivi par le dépôt reste en place.

use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::UNIX_EPOCH;

use anyhow::{Result, anyhow};
use serde::{Deserialize, Serialize};

use super::walk::{self, Progress};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Profondeur maximale de la recherche sous un dossier racine.
const MAX_DEPTH: usize = 8;

/// Un genre de dossier de build et les fichiers qui le justifient.
struct Rule {
    name: &'static str,
    markers: &'static [&'static str],
}

const NODE: &[&str] = &["package.json"];
const GRADLE: &[&str] = &[
    "build.gradle",
    "build.gradle.kts",
    "settings.gradle",
    "settings.gradle.kts",
];

const RULES: &[Rule] = &[
    Rule {
        name: "node_modules",
        markers: NODE,
    },
    Rule {
        name: ".next",
        markers: NODE,
    },
    Rule {
        name: ".nuxt",
        markers: NODE,
    },
    Rule {
        name: ".svelte-kit",
        markers: NODE,
    },
    Rule {
        name: ".turbo",
        markers: NODE,
    },
    Rule {
        name: ".parcel-cache",
        markers: NODE,
    },
    Rule {
        name: ".angular",
        markers: NODE,
    },
    Rule {
        name: "target",
        markers: &["Cargo.toml", "pom.xml"],
    },
    Rule {
        name: ".gradle",
        markers: GRADLE,
    },
    Rule {
        name: "build",
        markers: GRADLE,
    },
];

/// Dossiers jamais parcourus : ils ne contiennent pas de projets.
const SKIPPED: &[&str] = &[".git", ".hg", ".svn", ".venv", "venv", "__pycache__"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Artifact {
    pub path: String,
    pub kind: String,
    pub bytes: u64,
    pub files: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub path: String,
    pub name: String,
    /// Dossier racine sous lequel le projet a été trouvé.
    pub root: String,
    pub artifacts: Vec<Artifact>,
    pub bytes: u64,
    /// Dernière modification d'un fichier du projet (hors dossiers de build),
    /// en millisecondes.
    pub active: i64,
}

fn rule_for(dir: &Path, name: &str) -> Option<&'static Rule> {
    RULES.iter().find(|rule| {
        rule.name.eq_ignore_ascii_case(name)
            && rule.markers.iter().any(|marker| dir.join(marker).is_file())
    })
}

fn is_build_name(name: &str) -> bool {
    RULES
        .iter()
        .any(|rule| rule.name.eq_ignore_ascii_case(name))
}

/// Le chemin `path` est-il `excluded` ou à l'intérieur ?
pub fn is_under(path: &Path, excluded: &Path) -> bool {
    let path = path.to_string_lossy().to_lowercase();
    let excluded = excluded.to_string_lossy().to_lowercase();
    let excluded = excluded.trim_end_matches('\\');
    path == excluded || path.starts_with(&format!("{excluded}\\"))
}

/// Dossiers de build trouvés sous `root`, sans les mesurer.
fn find(root: &Path, excluded: &[PathBuf], progress: &Progress) -> Vec<(PathBuf, &'static str)> {
    let mut found = Vec::new();
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        if progress.cancelled() {
            break;
        }
        if excluded.iter().any(|path| is_under(&dir, path)) {
            continue;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(metadata) = entry.metadata() else {
                continue;
            };
            if !walk::is_plain_dir(&metadata) {
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            if let Some(rule) = rule_for(&dir, &name) {
                found.push((entry.path(), rule.name));
            } else if depth < MAX_DEPTH
                && !is_build_name(&name)
                && !SKIPPED.iter().any(|skip| skip.eq_ignore_ascii_case(&name))
            {
                stack.push((entry.path(), depth + 1));
            }
        }
    }
    found
}

fn millis(time: std::time::SystemTime) -> i64 {
    time.duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// Dernière activité d'un projet : la modification la plus récente parmi
/// ses fichiers et dossiers de premier niveau, dossiers de build exclus.
fn last_activity(project: &Path) -> i64 {
    let Ok(entries) = fs::read_dir(project) else {
        return 0;
    };
    entries
        .flatten()
        .filter(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            !is_build_name(&name) && !name.eq_ignore_ascii_case(".git")
        })
        .filter_map(|entry| entry.metadata().ok()?.modified().ok())
        .map(millis)
        .max()
        .unwrap_or(0)
}

/// Cherche et mesure les dossiers de build sous chaque racine.
pub fn scan(roots: &[PathBuf], excluded: &[PathBuf], progress: &Progress) -> Vec<Project> {
    let mut found: Vec<(PathBuf, &'static str, PathBuf)> = Vec::new();
    for root in roots {
        for (path, kind) in find(root, excluded, progress) {
            found.push((path, kind, root.clone()));
        }
    }

    // Mesure sur plusieurs fils : chacun prend le dossier suivant.
    let next = AtomicUsize::new(0);
    let workers = std::thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(4)
        .clamp(2, 8);
    let results = std::sync::Mutex::new(vec![walk::Usage::default(); found.len()]);
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                loop {
                    let index = next.fetch_add(1, Ordering::Relaxed);
                    let Some((path, _, _)) = found.get(index) else {
                        return;
                    };
                    let usage = walk::measure(path, None, Some(progress));
                    results.lock().unwrap()[index] = usage;
                }
            });
        }
    });

    let sizes = results.into_inner().unwrap();
    let mut projects: Vec<Project> = Vec::new();
    for ((path, kind, root), usage) in found.into_iter().zip(sizes) {
        let Some(parent) = path.parent() else {
            continue;
        };
        let artifact = Artifact {
            path: path.to_string_lossy().into_owned(),
            kind: kind.to_string(),
            bytes: usage.bytes,
            files: usage.files,
        };
        let key = parent.to_string_lossy().into_owned();
        match projects.iter_mut().find(|project| project.path == key) {
            Some(project) => {
                project.bytes += artifact.bytes;
                project.artifacts.push(artifact);
            }
            None => projects.push(Project {
                name: parent
                    .file_name()
                    .map(|name| name.to_string_lossy().into_owned())
                    .unwrap_or_else(|| key.clone()),
                root: root.to_string_lossy().into_owned(),
                bytes: artifact.bytes,
                active: last_activity(parent),
                artifacts: vec![artifact],
                path: key,
            }),
        }
    }
    for project in &mut projects {
        project
            .artifacts
            .sort_by_key(|artifact| std::cmp::Reverse(artifact.bytes));
    }
    projects.retain(|project| project.bytes > 0);
    projects.sort_by_key(|project| std::cmp::Reverse(project.bytes));
    projects
}

/// Le dossier contient-il un fichier suivi par Git ? Sans Git installé, ou
/// hors d'un dépôt, la réponse est non.
fn tracked_by_git(path: &Path) -> bool {
    let (Some(parent), Some(name)) = (path.parent(), path.file_name()) else {
        return false;
    };
    Command::new("git")
        .arg("-C")
        .arg(parent)
        .args(["ls-files", "--"])
        .arg(name)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|output| output.status.success() && !output.stdout.trim_ascii().is_empty())
        .unwrap_or(false)
}

/// Supprime un dossier de build et renvoie ce qu'il en reste. Le dossier
/// doit encore être justifié par son fichier voisin.
pub fn delete(path: &Path) -> Result<walk::Usage> {
    let (Some(parent), Some(name)) = (path.parent(), path.file_name()) else {
        return Err(anyhow!("chemin invalide"));
    };
    if rule_for(parent, &name.to_string_lossy()).is_none() {
        return Err(anyhow!(
            "{} n’est plus un dossier de build reconnu",
            path.display()
        ));
    }
    if tracked_by_git(path) {
        return Err(anyhow!(
            "{} contient des fichiers suivis par Git",
            path.display()
        ));
    }
    // `remove_dir_all` ne suit pas les jonctions (celles de pnpm, par
    // exemple) : seul le lien est retiré.
    if fs::remove_dir_all(path).is_err() {
        // Un fichier ouvert bloque la suppression : on retire le reste.
        walk::clear_contents(path, None);
        let _ = fs::remove_dir(path);
    }
    Ok(walk::measure(path, None, None))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("atelier-projects-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_only_justified_folders() {
        let root = scratch("find");
        fs::create_dir_all(root.join("web/node_modules/pkg")).unwrap();
        fs::write(root.join("web/package.json"), "{}").unwrap();
        fs::write(root.join("web/node_modules/pkg/index.js"), "x").unwrap();
        // Un `target` sans Cargo.toml ni pom.xml n'est pas visé.
        fs::create_dir_all(root.join("notes/target")).unwrap();
        fs::write(root.join("notes/target/plan.md"), "x").unwrap();

        let projects = scan(std::slice::from_ref(&root), &[], &Progress::default());
        assert_eq!(projects.len(), 1);
        assert_eq!(projects[0].name, "web");
        assert_eq!(projects[0].artifacts[0].kind, "node_modules");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn excluded_projects_are_skipped() {
        let root = scratch("excluded");
        fs::create_dir_all(root.join("game/target/debug")).unwrap();
        fs::write(root.join("game/Cargo.toml"), "").unwrap();
        fs::write(root.join("game/target/debug/game.exe"), "x").unwrap();

        let projects = scan(
            std::slice::from_ref(&root),
            &[root.join("game")],
            &Progress::default(),
        );
        assert!(projects.is_empty());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn under_is_case_insensitive_and_stops_at_separators() {
        assert!(is_under(
            Path::new(r"C:\Dev\Game\target"),
            Path::new(r"c:\dev\game")
        ));
        assert!(!is_under(
            Path::new(r"C:\Dev\Game2"),
            Path::new(r"C:\Dev\Game")
        ));
    }

    #[test]
    fn delete_refuses_an_unjustified_folder() {
        let root = scratch("delete");
        fs::create_dir_all(root.join("target")).unwrap();
        assert!(delete(&root.join("target")).is_err());
        assert!(root.join("target").is_dir());
        fs::remove_dir_all(&root).unwrap();
    }
}
