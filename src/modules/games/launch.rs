//! Lancement d'une fiche : le launcher d'abord, le jeu direct sur demande.

use std::path::Path;

use anyhow::{Result, anyhow};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows::core::{PCWSTR, w};

use super::library::Entry;
use crate::to_wide;

/// Ce qu'on lance, et comment.
#[derive(Debug, Clone, PartialEq)]
pub struct Target {
    /// Programme, `shell:AppsFolder\…` ou adresse (`steam://…`).
    pub file: String,
    pub args: String,
    /// `launcher`, `direct` ou `alt`.
    pub via: &'static str,
}

/// Choisit la cible : un launcher alternatif s'il est demandé, sinon le
/// launcher sauf si le jeu direct est demandé ou choisi pour le clic.
pub fn target(entry: &Entry, direct: bool, alt: Option<usize>) -> Result<Target> {
    if let Some(index) = alt {
        let other = entry
            .alt_launchers
            .get(index)
            .ok_or_else(|| anyhow!("ce launcher n’existe plus"))?;
        return Ok(Target {
            file: other.path.clone(),
            args: other.args.clone(),
            via: "alt",
        });
    }
    if entry.uses_launcher(direct) {
        return Ok(Target {
            file: entry.launcher_path.clone().unwrap_or_default(),
            args: entry.launcher_args.clone(),
            via: "launcher",
        });
    }
    match &entry.direct {
        Some(file) => Ok(Target {
            file: file.clone(),
            args: entry.direct_args.clone(),
            via: "direct",
        }),
        None => match &entry.launcher_path {
            Some(file) => Ok(Target {
                file: file.clone(),
                args: entry.launcher_args.clone(),
                via: "launcher",
            }),
            None => Err(anyhow!(
                "{} n’a ni programme ni launcher à ouvrir",
                entry.name
            )),
        },
    }
}

/// Ouvre la cible comme le ferait l'explorateur, dans le dossier du
/// programme : beaucoup de jeux cherchent leurs fichiers à côté d'eux.
pub fn run(target: &Target) -> Result<()> {
    // Un nom seul (`node`) se cherche dans le PATH : seul un chemin complet
    // se vérifie.
    let is_file = !target.file.contains("://")
        && !target.file.starts_with("shell:")
        && Path::new(&target.file).is_absolute();
    if is_file && !Path::new(&target.file).exists() {
        return Err(anyhow!("{} est introuvable", target.file));
    }
    let directory = is_file
        .then(|| {
            Path::new(&target.file)
                .parent()
                .map(|dir| dir.to_string_lossy().to_string())
        })
        .flatten();

    let file = to_wide(&target.file);
    let args = (!target.args.trim().is_empty()).then(|| to_wide(target.args.trim()));
    let directory = directory.map(|dir| to_wide(&dir));
    let pointer = |value: &Option<Vec<u16>>| {
        value
            .as_ref()
            .map_or(PCWSTR::null(), |wide| PCWSTR(wide.as_ptr()))
    };

    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            PCWSTR(file.as_ptr()),
            pointer(&args),
            pointer(&directory),
            SW_SHOWNORMAL,
        )
    };
    // Toute valeur supérieure à 32 signale un succès.
    if result.0 as isize > 32 {
        Ok(())
    } else {
        Err(anyhow!("Windows n’a pas pu ouvrir {}", target.file))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::games::library::{AltLauncher, Click};

    fn game() -> Entry {
        Entry {
            name: "Wuthering Waves".into(),
            launcher_path: Some(r"C:\Program Files\Wuthering Waves\launcher.exe".into()),
            direct: Some(
                r"C:\Program Files\Wuthering Waves\Wuthering Waves Game\Wuthering Waves.exe".into(),
            ),
            alt_launchers: vec![AltLauncher {
                name: "Patch FR".into(),
                path: "node".into(),
                args: "launcher-fr.mjs".into(),
            }],
            ..Entry::default()
        }
    }

    #[test]
    fn the_click_opens_the_launcher() {
        assert_eq!(target(&game(), false, None).unwrap().via, "launcher");
    }

    #[test]
    fn the_shortcut_opens_the_game() {
        assert_eq!(target(&game(), true, None).unwrap().via, "direct");
        let mut direct_click = game();
        direct_click.click = Click::Direct;
        assert_eq!(target(&direct_click, false, None).unwrap().via, "direct");
    }

    #[test]
    fn a_game_without_program_falls_back_to_its_launcher() {
        let mut riot = game();
        riot.direct = None;
        assert_eq!(target(&riot, true, None).unwrap().via, "launcher");
        riot.launcher_path = None;
        assert!(target(&riot, true, None).is_err());
    }

    #[test]
    fn an_alternative_launcher_keeps_its_arguments() {
        let chosen = target(&game(), false, Some(0)).unwrap();
        assert_eq!(
            (chosen.file.as_str(), chosen.args.as_str()),
            ("node", "launcher-fr.mjs")
        );
        assert!(target(&game(), false, Some(3)).is_err());
    }
}
