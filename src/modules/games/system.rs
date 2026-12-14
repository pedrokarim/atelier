//! Raccourcis système de l'île : capture d'écran (l'outil Capture de
//! Windows) et alimentation (veille, redémarrage, arrêt).

use std::os::windows::process::CommandExt;
use std::process::Command;

use anyhow::{Result, anyhow};
use windows::Win32::System::Power::SetSuspendState;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Ouvre l'outil Capture de Windows dans le mode demandé.
pub fn capture(mode: &str) -> Result<()> {
    let clipping = match mode {
        "rectangle" => "Rectangle",
        "window" => "Window",
        "screen" => "Fullscreen",
        _ => return Err(anyhow!("mode de capture inconnu : {mode}")),
    };
    crate::shell::open_target(&format!("ms-screenclip:?clippingMode={clipping}"))
}

/// Veille, redémarrage ou arrêt. La page demande une confirmation avant.
pub fn power(action: &str) -> Result<()> {
    match action {
        "sleep" => {
            // Veille, sans hibernation ni réveil forcé.
            if unsafe { SetSuspendState(0, 0, 0) } == 0 {
                return Err(anyhow!("Windows a refusé la mise en veille"));
            }
            Ok(())
        }
        "restart" | "shutdown" => {
            let flag = if action == "restart" { "/r" } else { "/s" };
            Command::new("shutdown")
                .args([flag, "/t", "0"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|error| anyhow!("commande shutdown introuvable : {error}"))?;
            Ok(())
        }
        _ => Err(anyhow!("action inconnue : {action}")),
    }
}
