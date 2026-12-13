//! Les emplacements qui se vident sans rien perdre : caches de shaders, de
//! gestionnaires de paquets, fichiers temporaires, corbeille.
//!
//! Chacun se reconstruit tout seul. Le prix est un délai : un jeu recompile
//! ses shaders à son lancement suivant, un `npm install` retélécharge ses
//! paquets. Les textes qui le disent sont côté page (`ui/modules/storage/texts.js`),
//! rangés par identifiant.

use std::path::{Path, PathBuf};

use anyhow::{Result, anyhow};
use serde::{Deserialize, Serialize};
use windows::Win32::UI::Shell::{
    SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND, SHEmptyRecycleBinW, SHQUERYRBINFO,
    SHQueryRecycleBinW,
};
use windows::core::PCWSTR;

use super::walk::{self, Progress, Usage};

/// Identifiant de la corbeille, qui se mesure et se vide par le Shell.
pub const RECYCLE_BIN: &str = "recycle-bin";

/// Un emplacement connu.
#[derive(Debug, Clone)]
pub struct Spot {
    pub id: &'static str,
    pub group: &'static str,
    /// Dossiers dont le contenu est supprimé (les dossiers eux-mêmes restent).
    pub paths: Vec<PathBuf>,
    /// Seuls les fichiers plus anciens partent.
    pub min_age_days: Option<u32>,
}

/// Ce qu'on en sait après mesure.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotReport {
    pub id: String,
    pub group: String,
    pub bytes: u64,
    pub files: u64,
    /// Dossiers présents sur cet ordinateur.
    pub paths: Vec<String>,
    #[serde(default)]
    pub min_age_days: Option<u32>,
}

/// Dossiers de l'utilisateur, d'après l'environnement.
struct Places {
    local: PathBuf,
    local_low: PathBuf,
    home: PathBuf,
    temp: PathBuf,
    cargo: PathBuf,
}

impl Places {
    fn current() -> Option<Places> {
        let home = dirs::home_dir()?;
        let local = dirs::data_local_dir().unwrap_or_else(|| home.join(r"AppData\Local"));
        let cargo = std::env::var_os("CARGO_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".cargo"));
        Some(Places {
            local_low: home.join(r"AppData\LocalLow"),
            temp: std::env::temp_dir(),
            local,
            home,
            cargo,
        })
    }
}

fn spot(id: &'static str, group: &'static str, paths: Vec<PathBuf>) -> Spot {
    Spot {
        id,
        group,
        paths,
        min_age_days: None,
    }
}

/// Le catalogue, résolu pour l'utilisateur courant.
pub fn catalog() -> Vec<Spot> {
    let Some(p) = Places::current() else {
        return Vec::new();
    };
    let mut spots = vec![
        spot(
            "nvidia-shaders",
            "shaders",
            vec![
                p.local.join(r"NVIDIA\DXCache"),
                p.local.join(r"NVIDIA\GLCache"),
                p.local.join(r"NVIDIA\OptixCache"),
                p.local_low.join(r"NVIDIA\DXCache"),
                p.local_low.join(r"NVIDIA\PerDriverVersion\DXCache"),
                p.local_low.join(r"NVIDIA\PerDriverVersion\GLCache"),
            ],
        ),
        spot(
            "amd-shaders",
            "shaders",
            vec![
                p.local.join(r"AMD\DxCache"),
                p.local.join(r"AMD\DxcCache"),
                p.local.join(r"AMD\GLCache"),
                p.local.join(r"AMD\VkCache"),
                p.local_low.join(r"AMD\DxCache"),
            ],
        ),
        spot(
            "intel-shaders",
            "shaders",
            vec![
                p.local.join(r"Intel\ShaderCache"),
                p.local_low.join(r"Intel\ShaderCache"),
            ],
        ),
        spot(
            "directx-shaders",
            "shaders",
            vec![p.local.join("D3DSCache")],
        ),
        spot("npm", "packages", vec![p.local.join(r"npm-cache\_cacache")]),
        spot("bun", "packages", vec![p.home.join(r".bun\install\cache")]),
        spot("yarn", "packages", vec![p.local.join(r"Yarn\Cache")]),
        spot("pip", "packages", vec![p.local.join(r"pip\cache")]),
        spot(
            "cargo",
            "packages",
            vec![
                p.cargo.join(r"registry\cache"),
                p.cargo.join(r"registry\src"),
                p.cargo.join(r"git\checkouts"),
            ],
        ),
        spot("gradle", "packages", vec![p.home.join(r".gradle\caches")]),
        spot("go", "packages", vec![p.local.join("go-build")]),
        spot(
            "nuget",
            "packages",
            vec![
                p.home.join(r".nuget\packages"),
                p.local.join(r"NuGet\v3-cache"),
            ],
        ),
        Spot {
            min_age_days: Some(7),
            ..spot("temp", "windows", vec![p.temp.clone()])
        },
        spot("crash-dumps", "windows", vec![p.local.join("CrashDumps")]),
        spot(
            "error-reports",
            "windows",
            vec![p.local.join(r"Microsoft\Windows\WER")],
        ),
        spot("squirrel", "windows", vec![p.local.join("SquirrelTemp")]),
        spot(RECYCLE_BIN, "windows", Vec::new()),
    ];
    // Les applications Electron gardent l'installateur de leur dernière mise
    // à jour dans `<application>-updater`, une fois celle-ci appliquée.
    if let Ok(entries) = std::fs::read_dir(&p.local) {
        let mut updaters: Vec<PathBuf> = entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| {
                path.file_name()
                    .is_some_and(|name| name.to_string_lossy().ends_with("-updater"))
            })
            .collect();
        updaters.sort();
        spots.push(spot("updaters", "windows", updaters));
    }
    spots
}

fn recycle_bin_usage() -> Usage {
    let mut info = SHQUERYRBINFO {
        cbSize: size_of::<SHQUERYRBINFO>() as u32,
        ..Default::default()
    };
    match unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) } {
        Ok(()) => Usage {
            bytes: u64::try_from(info.i64Size).unwrap_or(0),
            files: u64::try_from(info.i64NumItems).unwrap_or(0),
        },
        Err(_) => Usage::default(),
    }
}

/// Mesure un emplacement. Les dossiers absents de cet ordinateur sont omis.
pub fn measure(spot: &Spot, progress: &Progress) -> SpotReport {
    let mut report = SpotReport {
        id: spot.id.to_string(),
        group: spot.group.to_string(),
        bytes: 0,
        files: 0,
        paths: Vec::new(),
        min_age_days: spot.min_age_days,
    };
    if spot.id == RECYCLE_BIN {
        let usage = recycle_bin_usage();
        report.bytes = usage.bytes;
        report.files = usage.files;
        return report;
    }
    let cutoff = walk::cutoff(spot.min_age_days);
    for path in spot.paths.iter().filter(|path| path.is_dir()) {
        let usage = walk::measure(path, cutoff, Some(progress));
        report.bytes += usage.bytes;
        report.files += usage.files;
        report.paths.push(path.to_string_lossy().into_owned());
    }
    report
}

/// Un emplacement existe-t-il sur cet ordinateur ?
pub fn present(spot: &Spot) -> bool {
    spot.id == RECYCLE_BIN || spot.paths.iter().any(|path| path.is_dir())
}

/// Vide un emplacement et renvoie ce qu'il en reste.
pub fn clear(spot: &Spot) -> Result<SpotReport> {
    if spot.id == RECYCLE_BIN {
        let flags = SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND;
        // Une corbeille déjà vide répond par une erreur : sans gravité.
        let _ = unsafe { SHEmptyRecycleBinW(None, PCWSTR::null(), flags) };
        return Ok(measure(spot, &Progress::default()));
    }
    let cutoff = walk::cutoff(spot.min_age_days);
    let present: Vec<&Path> = spot
        .paths
        .iter()
        .map(PathBuf::as_path)
        .filter(|path| path.is_dir())
        .collect();
    if present.is_empty() {
        return Err(anyhow!("cet emplacement n’existe plus"));
    }
    for path in present {
        walk::clear_contents(path, cutoff);
    }
    Ok(measure(spot, &Progress::default()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifiers_are_unique() {
        let spots = catalog();
        let mut ids: Vec<&str> = spots.iter().map(|spot| spot.id).collect();
        let count = ids.len();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), count);
    }

    #[test]
    fn temporary_files_keep_a_week() {
        let spots = catalog();
        let temp = spots.iter().find(|spot| spot.id == "temp").unwrap();
        assert_eq!(temp.min_age_days, Some(7));
    }
}
