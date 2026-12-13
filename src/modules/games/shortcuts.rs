//! Raccourcis clavier du module, actifs dans toutes les applications : un
//! pour le lanceur plein écran (Ctrl+Alt+G par défaut), un par jeu qui en a
//! reçu un dans sa fiche.
//!
//! Chaque combinaison a son propre fil (`crate::hotkey`). Les jeux qui ont
//! un raccourci restent peu nombreux : un fil chacun ne coûte presque rien.

use std::sync::{Arc, Weak};

use anyhow::{Result, anyhow};
use serde_json::{Value, json};

use super::Shared;
use crate::hotkey::{self, Hotkey, Status};
use crate::logging::log_line;

/// Identifiant du voile plein écran déclaré par la page (`launcher.js`).
pub const OVERLAY: &str = "games.launcher";

#[derive(Default)]
pub struct Shortcuts {
    launcher: Option<Hotkey>,
    /// Fiche, combinaison demandée et son raccourci.
    games: Vec<(String, String, Hotkey)>,
}

/// Démarre le raccourci du lanceur et ceux des jeux.
pub fn start(shared: &Arc<Shared>) {
    let weak = Arc::downgrade(shared);
    let hotkey = match Hotkey::start(move || toggle_launcher(&weak)) {
        Ok(hotkey) => hotkey,
        Err(error) => {
            log_line!("raccourci du lanceur indisponible : {error:#}");
            return;
        }
    };
    let spec = shared.state.lock().unwrap().config.settings.hotkey.clone();
    if let Err(error) = hotkey.set(&spec) {
        log_line!("raccourci du lanceur refusé : {error}");
    }
    shared.shortcuts.lock().unwrap().launcher = Some(hotkey);
    sync_games(shared);
}

pub fn stop(shared: &Shared) {
    let mut shortcuts = shared.shortcuts.lock().unwrap();
    if let Some(hotkey) = shortcuts.launcher.take() {
        hotkey.stop();
    }
    for (_, _, hotkey) in shortcuts.games.drain(..) {
        hotkey.stop();
    }
}

fn toggle_launcher(shared: &Weak<Shared>) {
    if let Some(shared) = shared.upgrade()
        && let Some(host) = shared.host.lock().unwrap().as_ref()
    {
        host.toggle_overlay(OVERLAY);
    }
}

fn launch_game(shared: &Weak<Shared>, id: &str) {
    let Some(shared) = shared.upgrade() else {
        return;
    };
    if let Err(error) = super::launch_entry(&shared, id, false, None) {
        log_line!("jeux : raccourci de {id} sans effet : {error:#}");
    }
}

/// Deux écritures de la même combinaison (« ctrl+alt+g », « Ctrl+Alt+G »)
/// donnent la même clé.
fn key_of(spec: &str) -> Option<(u32, u32)> {
    let parsed = hotkey::parse(spec).ok()?;
    Some((parsed.modifiers.0, parsed.key))
}

/// Refuse une combinaison déjà prise par le lanceur ou par un autre jeu.
/// `owner` est la fiche qui la demande (`None` : le lanceur).
pub fn check_free(shared: &Shared, spec: &str, owner: Option<&str>) -> Result<()> {
    let wanted = key_of(spec).ok_or_else(|| {
        anyhow!(
            "{}",
            hotkey::parse(spec)
                .err()
                .map(|error| format!("{error:#}"))
                .unwrap_or_default()
        )
    })?;
    if owner.is_some() {
        let launcher = shared.state.lock().unwrap().config.settings.hotkey.clone();
        if key_of(&launcher) == Some(wanted) {
            return Err(anyhow!("{spec} ouvre déjà le lanceur"));
        }
    }
    for entry in shared.library() {
        if Some(entry.id.as_str()) == owner {
            continue;
        }
        if entry.hotkey.as_deref().and_then(key_of) == Some(wanted) {
            return Err(anyhow!("{spec} lance déjà {}", entry.name));
        }
    }
    Ok(())
}

/// Change la combinaison du lanceur. Refusée, l'ancienne reste active.
pub fn set_launcher(shared: &Shared, spec: &str) -> Result<()> {
    if !spec.trim().is_empty() {
        check_free(shared, spec, None)?;
    }
    let shortcuts = shared.shortcuts.lock().unwrap();
    match &shortcuts.launcher {
        Some(hotkey) => hotkey.set(spec).map_err(|error| anyhow!(error)),
        None => Ok(()),
    }
}

/// Remet les raccourcis des jeux d'accord avec les fiches.
pub fn sync_games(shared: &Arc<Shared>) {
    let wanted: Vec<(String, String)> = shared
        .library()
        .into_iter()
        .filter_map(|entry| {
            let spec = entry.hotkey?.trim().to_string();
            (!spec.is_empty()).then_some((entry.id, spec))
        })
        .collect();

    let mut shortcuts = shared.shortcuts.lock().unwrap();
    let (kept, gone): (Vec<_>, Vec<_>) = shortcuts
        .games
        .drain(..)
        .partition(|(id, spec, _)| wanted.iter().any(|(i, s)| i == id && s == spec));
    for (_, _, hotkey) in gone {
        hotkey.stop();
    }
    shortcuts.games = kept;

    for (id, spec) in wanted {
        if shortcuts
            .games
            .iter()
            .any(|(existing, _, _)| existing == &id)
        {
            continue;
        }
        let weak = Arc::downgrade(shared);
        let target = id.clone();
        match Hotkey::start(move || launch_game(&weak, &target)) {
            Ok(hotkey) => {
                if let Err(error) = hotkey.set(&spec) {
                    log_line!("jeux : raccourci {spec} refusé : {error}");
                }
                shortcuts.games.push((id, spec, hotkey));
            }
            Err(error) => log_line!("jeux : raccourci {spec} indisponible : {error:#}"),
        }
    }
}

/// Libère les raccourcis le temps qu'une page en capture un nouveau.
pub fn suspend(shared: &Shared, suspended: bool) {
    let shortcuts = shared.shortcuts.lock().unwrap();
    let all = shortcuts
        .launcher
        .iter()
        .chain(shortcuts.games.iter().map(|(_, _, hotkey)| hotkey));
    for hotkey in all {
        if suspended {
            hotkey.suspend();
        } else {
            hotkey.resume();
        }
    }
}

/// L'état de chaque raccourci, pour les pages.
pub fn status(shared: &Shared) -> Value {
    let shortcuts = shared.shortcuts.lock().unwrap();
    let launcher: Status = shortcuts
        .launcher
        .as_ref()
        .map(Hotkey::status)
        .unwrap_or_default();
    let games: serde_json::Map<String, Value> = shortcuts
        .games
        .iter()
        .map(|(id, _, hotkey)| (id.clone(), json!(hotkey.status())))
        .collect();
    json!({ "launcher": launcher, "games": games })
}
