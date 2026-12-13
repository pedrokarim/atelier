//! Réglages du module, enregistrés dans `config.json`.

use std::collections::BTreeMap;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

/// Formes proposées pour chaque affichage. La première est celle par défaut.
pub const OVERLAY_FORMS: &[&str] = &["list", "grid", "carousel"];
pub const SHELF_FORMS: &[&str] = &["shelf", "feature", "column", "tile"];
pub const MEDIA_FORMS: &[&str] = &["bar", "stack", "disc"];
pub const ISLAND_FORMS: &[&str] = &["rail", "top", "bubble"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// Raccourci du lanceur plein écran, au format de `hotkey::parse`.
    pub hotkey: String,
    /// Affichage du lanceur plein écran.
    pub overlay: String,
    /// Forme des widgets du bureau.
    pub shelf: String,
    pub media: String,
    pub island: String,
    /// Ordre des sources du widget Média : `arrival` (la première arrivée
    /// reste en tête) ou `latest` (la dernière qui joue passe devant).
    pub media_order: String,
    /// Bord de l'écran où se pose l'île : `left` ou `right`.
    pub island_side: String,
    /// Le temps passé dans le launcher d'un jeu compte dans son temps de jeu.
    pub count_launcher: bool,
    /// Clé personnelle SteamGridDB, facultative.
    pub steamgriddb_key: String,
    /// Sources de détection coupées par l'utilisateur (les autres sont lues).
    pub sources_off: Vec<String>,
    /// Dossiers ajoutés à la main, parcourus comme la racine des disques.
    pub folders: Vec<String>,
    /// Sources d'images coupées par l'utilisateur.
    pub art_off: Vec<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            hotkey: "Ctrl+Alt+G".into(),
            overlay: OVERLAY_FORMS[0].into(),
            shelf: SHELF_FORMS[0].into(),
            media: MEDIA_FORMS[0].into(),
            island: ISLAND_FORMS[0].into(),
            media_order: "arrival".into(),
            island_side: "right".into(),
            count_launcher: true,
            steamgriddb_key: String::new(),
            sources_off: Vec::new(),
            folders: Vec::new(),
            art_off: Vec::new(),
        }
    }
}

fn one_of(value: &str, allowed: &[&str]) -> String {
    if allowed.contains(&value) {
        value.to_string()
    } else {
        allowed[0].to_string()
    }
}

impl Settings {
    /// Ramène chaque valeur dans ce qui est permis.
    pub fn clamp(self) -> Settings {
        Settings {
            overlay: one_of(&self.overlay, OVERLAY_FORMS),
            shelf: one_of(&self.shelf, SHELF_FORMS),
            media: one_of(&self.media, MEDIA_FORMS),
            island: one_of(&self.island, ISLAND_FORMS),
            media_order: one_of(&self.media_order, &["arrival", "latest"]),
            island_side: one_of(&self.island_side, &["right", "left"]),
            steamgriddb_key: self.steamgriddb_key.trim().to_string(),
            folders: self
                .folders
                .into_iter()
                .map(|folder| folder.trim().to_string())
                .filter(|folder| !folder.is_empty())
                .collect(),
            ..self
        }
    }

    pub fn source_on(&self, source: &str) -> bool {
        !self.sources_off.iter().any(|off| off == source)
    }

    pub fn art_on(&self, source: &str) -> bool {
        !self.art_off.iter().any(|off| off == source)
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    pub settings: Settings,
    /// Champs libres gardés pour les versions suivantes.
    #[serde(flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
}

impl Config {
    /// Charge la configuration. Un fichier illisible est mis de côté et les
    /// valeurs par défaut s'appliquent.
    pub fn load() -> Config {
        let Ok(path) = super::data_dir().map(|dir| dir.join("config.json")) else {
            return Config::default();
        };
        match std::fs::read_to_string(&path) {
            Ok(text) => match serde_json::from_str::<Config>(&text) {
                Ok(config) => Config {
                    settings: config.settings.clamp(),
                    ..config
                },
                Err(error) => {
                    crate::logging::log_line!("configuration illisible, mise de côté : {error}");
                    let _ = std::fs::rename(&path, path.with_extension("json.illisible"));
                    Config::default()
                }
            },
            Err(_) => Config::default(),
        }
    }

    pub fn save(&self) -> Result<()> {
        let path = super::data_dir()?.join("config.json");
        let text = serde_json::to_vec_pretty(self).context("sérialisation de la configuration")?;
        paths::write_atomic(&path, &text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_forms_fall_back_to_the_default() {
        let settings = Settings {
            overlay: "spiral".into(),
            media: "stack".into(),
            island_side: "top".into(),
            ..Settings::default()
        }
        .clamp();
        assert_eq!(settings.overlay, "list");
        assert_eq!(settings.media, "stack");
        assert_eq!(settings.island_side, "right");
    }

    #[test]
    fn settings_survive_a_round_trip() {
        let config = Config {
            settings: Settings {
                folders: vec!["  D:\\Jeux ".into(), " ".into()],
                ..Settings::default()
            }
            .clamp(),
            ..Config::default()
        };
        let text = serde_json::to_string(&config).unwrap();
        let back: Config = serde_json::from_str(&text).unwrap();
        assert_eq!(back.settings.folders, vec!["D:\\Jeux".to_string()]);
        assert_eq!(back.settings.hotkey, "Ctrl+Alt+G");
    }
}
