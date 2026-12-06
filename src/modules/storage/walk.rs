//! Mesure de la place occupée sur le disque.
//!
//! Une taille est la place **réellement allouée** : un fichier clairsemé
//! (disque virtuel, image d'émulateur), compressé par NTFS ou laissé dans le
//! nuage par OneDrive compte pour ce qu'il occupe sur le disque, et non pour
//! sa taille apparente. Un disque virtuel de 512 Go qui n'en occupe que 3 est
//! compté 3 Go.
//!
//! Les jonctions et liens symboliques ne sont pas suivis : un dossier n'est
//! jamais compté deux fois par ce biais. Les liens physiques (les
//! `node_modules` de pnpm ou de bun, par exemple) sont comptés à chaque
//! emplacement : la place libérée en les supprimant peut être moindre.

use std::fs;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use windows::Win32::Storage::FileSystem::GetCompressedFileSizeW;
use windows::core::PCWSTR;

const ATTRIBUTE_SPARSE: u32 = 0x200;
const ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
const ATTRIBUTE_COMPRESSED: u32 = 0x800;
const ATTRIBUTE_OFFLINE: u32 = 0x1000;
const ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x4_0000;
const ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x40_0000;

/// Attributs d'un fichier dont la taille apparente peut différer de la
/// place qu'il occupe.
const NOT_PLAIN: u32 = ATTRIBUTE_SPARSE
    | ATTRIBUTE_REPARSE_POINT
    | ATTRIBUTE_COMPRESSED
    | ATTRIBUTE_OFFLINE
    | ATTRIBUTE_RECALL_ON_OPEN
    | ATTRIBUTE_RECALL_ON_DATA_ACCESS;

/// Place occupée et nombre de fichiers.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Usage {
    pub bytes: u64,
    pub files: u64,
}

impl std::ops::AddAssign for Usage {
    fn add_assign(&mut self, other: Usage) {
        self.bytes += other.bytes;
        self.files += other.files;
    }
}

/// Avancement d'une mesure, lu par un autre fil, et demande d'arrêt.
#[derive(Default)]
pub struct Progress {
    pub files: AtomicU64,
    pub bytes: AtomicU64,
    pub cancel: AtomicBool,
}

impl Progress {
    fn add(&self, bytes: u64) {
        self.files.fetch_add(1, Ordering::Relaxed);
        self.bytes.fetch_add(bytes, Ordering::Relaxed);
    }

    pub fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }

    pub fn reset(&self) {
        self.files.store(0, Ordering::Relaxed);
        self.bytes.store(0, Ordering::Relaxed);
        self.cancel.store(false, Ordering::Relaxed);
    }
}

/// Chemin utilisable par les fonctions Win32 au-delà de 260 caractères.
fn long_path(path: &Path) -> Vec<u16> {
    let text = path.to_string_lossy();
    if text.len() < 248 || text.starts_with(r"\\?\") {
        return crate::to_wide(&text);
    }
    match text.strip_prefix(r"\\") {
        Some(share) => crate::to_wide(&format!(r"\\?\UNC\{share}")),
        None => crate::to_wide(&format!(r"\\?\{text}")),
    }
}

/// Place allouée à un fichier, d'après ses métadonnées de dossier.
pub fn allocated(path: &Path, metadata: &fs::Metadata) -> u64 {
    if metadata.file_attributes() & NOT_PLAIN == 0 {
        return metadata.len();
    }
    let wide = long_path(path);
    let mut high = 0u32;
    let low = unsafe { GetCompressedFileSizeW(PCWSTR(wide.as_ptr()), Some(&mut high)) };
    // INVALID_FILE_SIZE seul signale une erreur : la taille apparente fait
    // alors foi.
    if low == u32::MAX && high == 0 {
        return metadata.len();
    }
    (u64::from(high) << 32) | u64::from(low)
}

/// Un dossier à parcourir : ni jonction, ni lien symbolique.
pub fn is_plain_dir(metadata: &fs::Metadata) -> bool {
    metadata.is_dir() && metadata.file_attributes() & ATTRIBUTE_REPARSE_POINT == 0
}

fn older_than(metadata: &fs::Metadata, cutoff: Option<SystemTime>) -> bool {
    match cutoff {
        None => true,
        Some(cutoff) => metadata
            .modified()
            .map(|time| time < cutoff)
            .unwrap_or(false),
    }
}

/// Limite d'ancienneté : les fichiers modifiés depuis restent en place.
pub fn cutoff(min_age_days: Option<u32>) -> Option<SystemTime> {
    min_age_days.map(|days| SystemTime::now() - Duration::from_secs(u64::from(days) * 86_400))
}

/// Place occupée par un fichier ou un dossier, sous-dossiers compris. Avec
/// `cutoff`, seuls les fichiers plus anciens sont comptés.
pub fn measure(path: &Path, cutoff: Option<SystemTime>, progress: Option<&Progress>) -> Usage {
    let mut usage = Usage::default();
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return usage;
    };
    if !metadata.is_dir() {
        if older_than(&metadata, cutoff) {
            usage.bytes = allocated(path, &metadata);
            usage.files = 1;
        }
        return usage;
    }
    if !is_plain_dir(&metadata) {
        return usage;
    }

    // Une pile plutôt que la récursion : un `node_modules` peut être très
    // profond.
    let mut stack = vec![path.to_path_buf()];
    while let Some(dir) = stack.pop() {
        if progress.is_some_and(Progress::cancelled) {
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(metadata) = entry.metadata() else {
                continue;
            };
            if metadata.is_dir() {
                if is_plain_dir(&metadata) {
                    stack.push(entry.path());
                }
            } else if older_than(&metadata, cutoff) {
                let bytes = allocated(&entry.path(), &metadata);
                usage.bytes += bytes;
                usage.files += 1;
                if let Some(progress) = progress {
                    progress.add(bytes);
                }
            }
        }
    }
    usage
}

/// Un dossier retenu dans l'arbre d'une analyse.
#[derive(Debug, Clone)]
pub struct Folder {
    pub name: String,
    pub usage: Usage,
    /// Sous-dossiers retenus, du plus lourd au plus léger.
    pub children: Vec<usize>,
}

/// Arbre des dossiers d'une analyse : chaque dossier y figure avec sa taille,
/// sous-dossiers compris, s'il dépasse le seuil retenu.
#[derive(Debug, Clone)]
pub struct Tree {
    pub root: PathBuf,
    pub folders: Vec<Folder>,
}

impl Tree {
    /// Indice du dossier `path`, s'il a été retenu.
    pub fn find(&self, path: &Path) -> Option<usize> {
        // Comparaison sans casse : Windows ne la distingue pas.
        let mut rest = path.components();
        for part in self.root.components() {
            let other = rest.next()?;
            if !part.as_os_str().eq_ignore_ascii_case(other.as_os_str()) {
                return None;
            }
        }
        let mut index = 0;
        for part in rest {
            let name = part.as_os_str().to_string_lossy();
            index = *self.folders[index]
                .children
                .iter()
                .find(|child| self.folders[**child].name.eq_ignore_ascii_case(&name))?;
        }
        Some(index)
    }
}

struct Raw {
    parent: usize,
    name: Box<str>,
    own: Usage,
}

/// Parcourt `root` sur plusieurs fils et en tire l'arbre des dossiers d'au
/// moins `keep` octets. Le dossier racine et ses enfants directs sont
/// toujours retenus.
pub fn scan_tree(root: &Path, keep: u64, progress: &Progress) -> Tree {
    let nodes = Mutex::new(vec![Raw {
        parent: 0,
        name: "".into(),
        own: Usage::default(),
    }]);
    let queue = Mutex::new(vec![(0usize, root.to_path_buf())]);
    let pending = AtomicUsize::new(1);
    let wake = Condvar::new();
    let workers = std::thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(4)
        .clamp(2, 8);

    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                loop {
                    let next = {
                        let mut waiting = queue.lock().unwrap();
                        loop {
                            if let Some(item) = waiting.pop() {
                                break Some(item);
                            }
                            if pending.load(Ordering::Acquire) == 0 {
                                break None;
                            }
                            waiting = wake
                                .wait_timeout(waiting, Duration::from_millis(50))
                                .unwrap()
                                .0;
                        }
                    };
                    let Some((id, dir)) = next else {
                        wake.notify_all();
                        return;
                    };

                    let mut own = Usage::default();
                    let mut subdirs: Vec<(Box<str>, PathBuf)> = Vec::new();
                    if !progress.cancelled()
                        && let Ok(entries) = fs::read_dir(&dir)
                    {
                        for entry in entries.flatten() {
                            let Ok(metadata) = entry.metadata() else {
                                continue;
                            };
                            if metadata.is_dir() {
                                if is_plain_dir(&metadata) {
                                    let name = entry.file_name().to_string_lossy().into();
                                    subdirs.push((name, entry.path()));
                                }
                            } else {
                                let bytes = allocated(&entry.path(), &metadata);
                                own.bytes += bytes;
                                own.files += 1;
                                progress.add(bytes);
                            }
                        }
                    }

                    let mut children = Vec::with_capacity(subdirs.len());
                    {
                        let mut nodes = nodes.lock().unwrap();
                        nodes[id].own = own;
                        for (name, path) in subdirs {
                            nodes.push(Raw {
                                parent: id,
                                name,
                                own: Usage::default(),
                            });
                            children.push((nodes.len() - 1, path));
                        }
                    }
                    if !children.is_empty() {
                        pending.fetch_add(children.len(), Ordering::AcqRel);
                        queue.lock().unwrap().extend(children);
                    }
                    pending.fetch_sub(1, Ordering::AcqRel);
                    wake.notify_all();
                }
            });
        }
    });

    let nodes = nodes.into_inner().unwrap();
    build_tree(root, &nodes, keep)
}

/// Additionne les tailles de bas en haut, puis ne garde que les dossiers
/// assez lourds. Un enfant a toujours un indice plus grand que son parent.
fn build_tree(root: &Path, nodes: &[Raw], keep: u64) -> Tree {
    let mut totals: Vec<Usage> = nodes.iter().map(|node| node.own).collect();
    for index in (1..nodes.len()).rev() {
        let parent = nodes[index].parent;
        let child = totals[index];
        totals[parent] += child;
    }

    let mut kept: Vec<Option<usize>> = vec![None; nodes.len()];
    let mut folders: Vec<Folder> = Vec::new();
    for (index, node) in nodes.iter().enumerate() {
        let parent_kept = if index == 0 { None } else { kept[node.parent] };
        let keep_it = index == 0
            || parent_kept.is_some_and(|parent| parent == 0 || totals[index].bytes >= keep);
        if !keep_it {
            continue;
        }
        folders.push(Folder {
            name: node.name.to_string(),
            usage: totals[index],
            children: Vec::new(),
        });
        let position = folders.len() - 1;
        kept[index] = Some(position);
        if let Some(parent) = parent_kept {
            folders[parent].children.push(position);
        }
    }

    let sizes: Vec<u64> = folders.iter().map(|folder| folder.usage.bytes).collect();
    for folder in &mut folders {
        folder.children.sort_by(|a, b| sizes[*b].cmp(&sizes[*a]));
    }
    Tree {
        root: root.to_path_buf(),
        folders,
    }
}

/// Supprime le contenu d'un dossier, en gardant le dossier lui-même. Avec
/// `cutoff`, seuls les fichiers plus anciens partent. Un fichier ouvert par
/// un programme reste en place : la suppression continue avec les autres.
pub fn clear_contents(dir: &Path, cutoff: Option<SystemTime>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if metadata.is_dir() {
            if !is_plain_dir(&metadata) {
                // Un lien : on retire le lien, jamais sa cible.
                if cutoff.is_none() {
                    let _ = fs::remove_dir(&path);
                }
            } else if cutoff.is_none() && fs::remove_dir_all(&path).is_ok() {
                continue;
            } else {
                clear_contents(&path, cutoff);
                // Échoue sans dommage s'il reste quelque chose dedans.
                let _ = fs::remove_dir(&path);
            }
        } else if older_than(&metadata, cutoff) {
            remove_file(&path, &metadata);
        }
    }
}

fn remove_file(path: &Path, metadata: &fs::Metadata) {
    if fs::remove_file(path).is_ok() {
        return;
    }
    // Un fichier en lecture seule refuse d'être supprimé tel quel.
    let mut permissions = metadata.permissions();
    if permissions.readonly() {
        #[allow(clippy::permissions_set_readonly_false)]
        permissions.set_readonly(false);
        if fs::set_permissions(path, permissions).is_ok() {
            let _ = fs::remove_file(path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("atelier-walk-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn measures_nested_files() {
        let dir = scratch("measure");
        fs::create_dir_all(dir.join("a/b")).unwrap();
        fs::write(dir.join("a/one.bin"), vec![0u8; 1000]).unwrap();
        fs::write(dir.join("a/b/two.bin"), vec![0u8; 500]).unwrap();
        let usage = measure(&dir, None, None);
        assert_eq!(
            usage,
            Usage {
                bytes: 1500,
                files: 2
            }
        );
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn tree_keeps_heavy_folders_and_sums_them() {
        let dir = scratch("tree");
        fs::create_dir_all(dir.join("big/inner")).unwrap();
        fs::create_dir_all(dir.join("small/tiny")).unwrap();
        fs::write(dir.join("big/inner/data.bin"), vec![0u8; 4000]).unwrap();
        fs::write(dir.join("small/tiny/x.bin"), vec![0u8; 10]).unwrap();
        fs::write(dir.join("root.bin"), vec![0u8; 7]).unwrap();

        let tree = scan_tree(&dir, 1000, &Progress::default());
        assert_eq!(tree.folders[0].usage.bytes, 4017);
        // Les enfants directs de la racine sont toujours retenus.
        let names: Vec<&str> = tree.folders[0]
            .children
            .iter()
            .map(|child| tree.folders[*child].name.as_str())
            .collect();
        assert_eq!(names, ["big", "small"]);
        // « inner » dépasse le seuil, « tiny » non.
        assert!(tree.find(&dir.join("big").join("inner")).is_some());
        assert!(tree.find(&dir.join("small").join("tiny")).is_none());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn clear_contents_keeps_the_folder() {
        let dir = scratch("clear");
        fs::create_dir_all(dir.join("sub")).unwrap();
        fs::write(dir.join("sub/file.bin"), b"x").unwrap();
        fs::write(dir.join("top.bin"), b"y").unwrap();
        clear_contents(&dir, None);
        assert!(dir.is_dir());
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn clear_contents_spares_recent_files_with_a_cutoff() {
        let dir = scratch("cutoff");
        fs::write(dir.join("recent.bin"), b"x").unwrap();
        clear_contents(&dir, cutoff(Some(7)));
        assert!(dir.join("recent.bin").exists());
        fs::remove_dir_all(&dir).unwrap();
    }
}
