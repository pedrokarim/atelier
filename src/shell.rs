//! Ouverture de fichiers et de dossiers avec l'application associée.

use std::path::Path;

use anyhow::{Result, anyhow};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows::core::{PCWSTR, w};

use crate::to_wide;

pub fn open(path: &Path) -> Result<()> {
    open_target(&path.to_string_lossy())
}

/// Ouvre un fichier, un dossier ou une adresse (`ms-screenclip:`…).
pub fn open_target(target_text: &str) -> Result<()> {
    let target = to_wide(target_text);

    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            PCWSTR(target.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };

    // Toute valeur supérieure à 32 signale un succès.
    if result.0 as isize > 32 {
        Ok(())
    } else {
        Err(anyhow!("ouverture de {target_text} impossible"))
    }
}
