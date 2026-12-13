//! Modules activés ou désactivés dans Réglages › Modules.
//!
//! Un module désactivé ne démarre pas : aucun suivi, aucun fil de fond, aucune
//! page, aucun widget. Ses données restent sur le disque, et ses widgets dans
//! la disposition, pour revenir tels quels quand on le réactive. Le choix
//! s'applique au démarrage suivant : la page propose de relancer Atelier.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ModuleSwitch {
    /// Identifiants des modules désactivés.
    pub disabled: Vec<String>,
}

impl ModuleSwitch {
    fn path() -> Result<std::path::PathBuf> {
        Ok(paths::data_dir()?.join("modules.json"))
    }

    pub fn load() -> Self {
        Self::path()
            .ok()
            .and_then(|path| std::fs::read(path).ok())
            .and_then(|bytes| serde_json::from_slice::<Self>(&bytes).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(self).context("sérialisation des modules")?;
        paths::write_atomic(&Self::path()?, &bytes)
    }

    pub fn is_enabled(&self, id: &str) -> bool {
        !self.disabled.iter().any(|disabled| disabled == id)
    }

    /// Active ou désactive un module connu ; un identifiant inconnu est ignoré.
    pub fn set(&mut self, id: &str, enabled: bool, known: &[&str]) {
        if !known.contains(&id) {
            return;
        }
        self.disabled.retain(|disabled| disabled != id);
        if !enabled {
            self.disabled.push(id.to_string());
        }
        self.disabled.sort();
    }
}

/// Le module d'un widget : la partie avant le point (`screen-time.today`).
pub fn widget_module(widget: &str) -> &str {
    widget.split('.').next().unwrap_or(widget)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toggles_known_modules_only() {
        let known = ["screen-time", "speech"];
        let mut switch = ModuleSwitch::default();
        switch.set("speech", false, &known);
        switch.set("speech", false, &known);
        switch.set("inconnu", false, &known);
        assert_eq!(switch.disabled, vec!["speech".to_string()]);
        assert!(!switch.is_enabled("speech"));
        switch.set("speech", true, &known);
        assert!(switch.is_enabled("speech"));
        assert_eq!(widget_module("screen-time.today"), "screen-time");
    }
}
