//! Les volumes, et les gros fichiers qu'on ne soupçonne pas : disques
//! virtuels (WSL, Docker, émulateurs Android), fichier d'hibernation,
//! fichier d'échange.
//!
//! Rien de tout cela ne se supprime d'ici : chacun a sa façon de rendre la
//! place, que la page explique.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use windows::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
};
use windows::core::PCWSTR;
use winreg::RegKey;
use winreg::enums::HKEY_CURRENT_USER;

use super::walk;

const DRIVE_FIXED: u32 = 3;
const DRIVE_REMOVABLE: u32 = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Volume {
    /// « C:\ ».
    pub root: String,
    pub label: String,
    pub total: u64,
    pub free: u64,
    /// Le volume de Windows.
    pub system: bool,
    pub removable: bool,
}

/// Volumes fixes et amovibles, celui de Windows en premier.
pub fn volumes() -> Vec<Volume> {
    let system = std::env::var("SystemDrive")
        .unwrap_or_else(|_| "C:".to_string())
        .to_uppercase();
    let mask = unsafe { GetLogicalDrives() };
    let mut volumes = Vec::new();
    for index in 0..26u8 {
        if mask & (1 << index) == 0 {
            continue;
        }
        let letter = char::from(b'A' + index);
        let root = format!("{letter}:\\");
        let wide = crate::to_wide(&root);
        let kind = unsafe { GetDriveTypeW(PCWSTR(wide.as_ptr())) };
        if kind != DRIVE_FIXED && kind != DRIVE_REMOVABLE {
            continue;
        }
        let (mut free, mut total) = (0u64, 0u64);
        if unsafe {
            GetDiskFreeSpaceExW(
                PCWSTR(wide.as_ptr()),
                Some(&mut free),
                Some(&mut total),
                None,
            )
        }
        .is_err()
            || total == 0
        {
            continue;
        }
        let mut label = [0u16; 261];
        let label = match unsafe {
            GetVolumeInformationW(
                PCWSTR(wide.as_ptr()),
                Some(&mut label),
                None,
                None,
                None,
                None,
            )
        } {
            Ok(()) => {
                let end = label.iter().position(|unit| *unit == 0).unwrap_or(0);
                String::from_utf16_lossy(&label[..end])
            }
            Err(_) => String::new(),
        };
        volumes.push(Volume {
            system: root[..2].eq_ignore_ascii_case(&system),
            removable: kind == DRIVE_REMOVABLE,
            root,
            label,
            total,
            free,
        });
    }
    volumes.sort_by_key(|volume| !volume.system);
    volumes
}

/// Un gros fichier ou dossier à connaître.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Image {
    /// `wsl`, `docker`, `android`, `play-games`, `claude-vm`,
    /// `hibernation`, `pagefile` ou `swapfile` : la page en tire ses textes.
    pub kind: String,
    /// Nom propre : la distribution WSL, l'émulateur Android.
    pub name: String,
    pub path: String,
    /// Place occupée sur le disque.
    pub bytes: u64,
    /// Taille annoncée, plus grande pour un fichier clairsemé.
    pub apparent: u64,
    /// Dernière modification, en millisecondes.
    pub modified: i64,
}

fn millis(metadata: &fs::Metadata) -> i64 {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// Un fichier, ou un dossier mesuré en entier.
fn image(kind: &str, name: &str, path: &Path) -> Option<Image> {
    let metadata = fs::symlink_metadata(path).ok()?;
    let (bytes, apparent) = if metadata.is_dir() {
        let usage = walk::measure(path, None, None);
        (usage.bytes, usage.bytes)
    } else {
        (walk::allocated(path, &metadata), metadata.len())
    };
    (bytes > 0).then(|| Image {
        kind: kind.to_string(),
        name: name.to_string(),
        path: path.to_string_lossy().into_owned(),
        bytes,
        apparent: apparent.max(bytes),
        modified: millis(&metadata),
    })
}

/// Distributions WSL inscrites pour l'utilisateur : nom et dossier.
fn wsl_distributions() -> Vec<(String, PathBuf)> {
    let Ok(lxss) = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Lxss")
    else {
        return Vec::new();
    };
    lxss.enum_keys()
        .flatten()
        .filter_map(|key| {
            let entry = lxss.open_subkey(&key).ok()?;
            let name: String = entry.get_value("DistributionName").ok()?;
            let base: String = entry.get_value("BasePath").ok()?;
            Some((name, PathBuf::from(base.trim_start_matches(r"\\?\"))))
        })
        .collect()
}

/// Les gros fichiers connus présents sur cet ordinateur, du plus lourd au
/// plus léger.
pub fn images() -> Vec<Image> {
    let mut found = Vec::new();
    for (name, base) in wsl_distributions() {
        // Docker Desktop inscrit aussi ses distributions : elles sont
        // présentées comme Docker.
        let kind = if name.starts_with("docker-desktop") {
            "docker"
        } else {
            "wsl"
        };
        found.extend(image(kind, &name, &base.join("ext4.vhdx")));
    }

    if let Some(local) = dirs::data_local_dir() {
        for relative in [
            r"Docker\wsl\disk\docker_data.vhdx",
            r"Docker\wsl\data\ext4.vhdx",
        ] {
            let path = local.join(relative);
            let known = found
                .iter()
                .any(|item: &Image| item.path.eq_ignore_ascii_case(&path.to_string_lossy()));
            if !known {
                found.extend(image("docker", "Docker Desktop", &path));
            }
        }
        found.extend(image(
            "play-games",
            "Google Play Jeux",
            &local.join(r"Google\Play Games"),
        ));
    }

    if let Some(home) = dirs::home_dir()
        && let Ok(entries) = fs::read_dir(home.join(r".android\avd"))
    {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                let name = path
                    .file_stem()
                    .map(|stem| stem.to_string_lossy().replace('_', " "))
                    .unwrap_or_default();
                found.extend(image("android", &name, &path));
            }
        }
    }

    if let Some(roaming) = dirs::data_dir() {
        found.extend(image(
            "claude-vm",
            "Claude",
            &roaming.join(r"Claude\vm_bundles"),
        ));
    }

    // Les fichiers du système refusent d'être ouverts : leur taille se lit
    // dans le dossier qui les contient.
    let system = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
    if let Ok(entries) = fs::read_dir(format!(r"{system}\")) {
        for entry in entries.flatten() {
            let file = entry.file_name().to_string_lossy().to_lowercase();
            let kind = match file.as_str() {
                "hiberfil.sys" => "hibernation",
                "pagefile.sys" => "pagefile",
                "swapfile.sys" => "swapfile",
                _ => continue,
            };
            if let Ok(metadata) = entry.metadata()
                && metadata.len() > 0
            {
                found.push(Image {
                    kind: kind.to_string(),
                    name: file,
                    path: entry.path().to_string_lossy().into_owned(),
                    bytes: metadata.len(),
                    apparent: metadata.len(),
                    modified: millis(&metadata),
                });
            }
        }
    }

    found.sort_by_key(|item| std::cmp::Reverse(item.bytes));
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_system_volume_comes_first() {
        let volumes = volumes();
        assert!(!volumes.is_empty());
        assert!(volumes[0].system);
        assert!(volumes.iter().all(|volume| volume.free <= volume.total));
    }
}
