//! Modules activés ou désactivés : le set choisi au premier lancement, puis
//! les exceptions posées dans Réglages › Modules.
//!
//! Un set est une liste de modules à activer d'un coup (Standard, Streamer).
//! Chaque module déclare ses sets (`Module::sets`). Un module est actif s'il
//! a été allumé à la main, ou s'il appartient au set choisi et n'a pas été
//! éteint à la main. Un module ajouté par une mise à jour ne s'allume donc
//! que chez ceux dont le set le contient.
//!
//! Un module désactivé ne démarre pas : aucun suivi, aucun fil de fond, aucune
//! page, aucun widget. Ses données restent sur le disque, et ses widgets dans
//! la disposition, pour revenir tels quels quand on le réactive. Le choix
//! s'applique au démarrage suivant : la page propose de relancer Atelier.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

/// Les sets de modules proposés au premier lancement. Un set ne fait que
/// précocher des modules : tous restent disponibles dans Réglages › Modules.
///
/// Ajouter un set (développeur, par exemple) : une variante ici, ses
/// textes dans `name` et `summary`, sa couleur dans `color`, puis la variante dans `sets()` des
/// modules qu'il active. L'écran d'accueil et les réglages lisent la liste
/// sans rien savoir des sets.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ModuleSet {
    Standard,
    Streamer,
}

impl ModuleSet {
    pub const ALL: [ModuleSet; 2] = [ModuleSet::Standard, ModuleSet::Streamer];

    pub fn id(self) -> &'static str {
        match self {
            ModuleSet::Standard => "standard",
            ModuleSet::Streamer => "streamer",
        }
    }

    /// Le nom affiché.
    pub fn name(self) -> &'static str {
        match self {
            ModuleSet::Standard => "Standard",
            ModuleSet::Streamer => "Streamer",
        }
    }

    /// Une phrase pour l'écran d'accueil.
    pub fn summary(self) -> &'static str {
        match self {
            ModuleSet::Standard => "Les modules d’usage courant, pour suivre et entretenir le PC.",
            ModuleSet::Streamer => {
                "Pour qui diffuse en direct : les modules utiles pendant un live."
            }
        }
    }

    /// Couleur du set sur l'écran d'accueil, parmi celles des modules
    /// (`--hue-<couleur>` dans `ui/palettes.css`).
    pub fn color(self) -> &'static str {
        match self {
            ModuleSet::Standard => "blue",
            ModuleSet::Streamer => "purple",
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|set| set.id() == id)
    }
}

/// Les modules légers, utiles au quotidien comme pendant un live.
pub const STANDARD_AND_STREAMER: &[ModuleSet] = &[ModuleSet::Standard, ModuleSet::Streamer];

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ModuleSwitch {
    /// Set choisi au premier lancement ; `None` tant que personne n'a choisi,
    /// lu alors comme Standard (installations d'avant les sets).
    pub set: Option<ModuleSet>,
    /// Modules allumés à la main alors que le set ne les contient pas.
    pub enabled: Vec<String>,
    /// Modules éteints à la main alors que le set les contient.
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

    /// Le set en vigueur.
    pub fn current_set(&self) -> ModuleSet {
        self.set.unwrap_or(ModuleSet::Standard)
    }

    /// Un module, connu par ses sets, est-il actif ?
    pub fn is_enabled(&self, id: &str, sets: &[ModuleSet]) -> bool {
        let listed = |list: &[String]| list.iter().any(|entry| entry == id);
        listed(&self.enabled) || (sets.contains(&self.current_set()) && !listed(&self.disabled))
    }

    /// Allume ou éteint un module connu, à la main ; un identifiant inconnu
    /// est ignoré. L'exception n'est gardée que si elle contredit le set.
    pub fn toggle(&mut self, id: &str, enabled: bool, catalog: &[(&str, &[ModuleSet])]) {
        let Some((_, sets)) = catalog.iter().find(|(known, _)| *known == id) else {
            return;
        };
        self.enabled.retain(|entry| entry != id);
        self.disabled.retain(|entry| entry != id);
        let in_set = sets.contains(&self.current_set());
        if enabled && !in_set {
            self.enabled.push(id.to_string());
            self.enabled.sort();
        } else if !enabled && in_set {
            self.disabled.push(id.to_string());
            self.disabled.sort();
        }
    }

    /// Choisit un set. Sans liste, le set s'applique tel quel ; avec la
    /// liste des modules cochés un par un, les écarts au set deviennent des
    /// exceptions.
    pub fn choose(
        &mut self,
        set: ModuleSet,
        picked: Option<&[String]>,
        catalog: &[(&str, &[ModuleSet])],
    ) {
        self.set = Some(set);
        self.enabled.clear();
        self.disabled.clear();
        if let Some(picked) = picked {
            for (id, _) in catalog {
                let wanted = picked.iter().any(|entry| entry == id);
                self.toggle(id, wanted, catalog);
            }
        }
    }

    /// Les modules inactifs, triés : ce que les pages traitent comme
    /// « désactivé ».
    pub fn inactive(&self, catalog: &[(&str, &[ModuleSet])]) -> Vec<String> {
        let mut ids: Vec<String> = catalog
            .iter()
            .filter(|(id, sets)| !self.is_enabled(id, sets))
            .map(|(id, _)| id.to_string())
            .collect();
        ids.sort();
        ids
    }
}

/// Le module d'un widget : la partie avant le point (`screen-time.today`).
pub fn widget_module(widget: &str) -> &str {
    widget.split('.').next().unwrap_or(widget)
}

#[cfg(test)]
mod tests {
    use super::*;

    const STANDARD: &[ModuleSet] = &[ModuleSet::Standard];
    const BOTH: &[ModuleSet] = STANDARD_AND_STREAMER;
    const STREAMER: &[ModuleSet] = &[ModuleSet::Streamer];
    const CATALOG: &[(&str, &[ModuleSet])] = &[
        ("screen-time", STANDARD),
        ("speech", BOTH),
        ("stream", STREAMER),
    ];

    #[test]
    fn reads_files_from_before_sets() {
        let switch: ModuleSwitch = serde_json::from_str(r#"{ "disabled": ["speech"] }"#).unwrap();
        assert_eq!(switch.set, None);
        assert!(switch.is_enabled("screen-time", STANDARD));
        assert!(!switch.is_enabled("speech", BOTH));
        // Un module de streamer ne s'allume pas chez qui fait la mise à jour.
        assert!(!switch.is_enabled("stream", STREAMER));
        assert_eq!(switch.inactive(CATALOG), vec!["speech", "stream"]);
    }

    #[test]
    fn chosen_set_decides() {
        let mut switch = ModuleSwitch::default();
        switch.choose(ModuleSet::Streamer, None, CATALOG);
        assert!(!switch.is_enabled("screen-time", STANDARD));
        assert!(switch.is_enabled("speech", BOTH));
        assert!(switch.is_enabled("stream", STREAMER));
        let saved = serde_json::to_string(&switch).unwrap();
        assert!(saved.contains(r#""set":"streamer""#));
    }

    #[test]
    fn exceptions_go_both_ways() {
        let mut switch = ModuleSwitch::default();
        switch.choose(ModuleSet::Streamer, None, CATALOG);
        switch.toggle("screen-time", true, CATALOG);
        switch.toggle("speech", false, CATALOG);
        switch.toggle("inconnu", false, CATALOG);
        assert_eq!(switch.enabled, vec!["screen-time"]);
        assert_eq!(switch.disabled, vec!["speech"]);
        assert!(switch.is_enabled("screen-time", STANDARD));
        assert!(!switch.is_enabled("speech", BOTH));
        // Revenir à ce que dit le set efface l'exception.
        switch.toggle("screen-time", false, CATALOG);
        switch.toggle("speech", true, CATALOG);
        assert!(switch.enabled.is_empty() && switch.disabled.is_empty());
        assert_eq!(widget_module("screen-time.today"), "screen-time");
    }

    #[test]
    fn picking_one_by_one_stores_the_gaps() {
        let mut switch = ModuleSwitch::default();
        let picked = vec!["screen-time".to_string(), "stream".to_string()];
        switch.choose(ModuleSet::Streamer, Some(&picked), CATALOG);
        assert_eq!(switch.enabled, vec!["screen-time"]);
        assert_eq!(switch.disabled, vec!["speech"]);
        assert_eq!(switch.inactive(CATALOG), vec!["speech"]);
        // Choisir un set efface les exceptions précédentes.
        switch.choose(ModuleSet::Standard, None, CATALOG);
        assert!(switch.enabled.is_empty() && switch.disabled.is_empty());
    }
}
