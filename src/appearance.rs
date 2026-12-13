//! Apparence choisie dans Réglages : le thème (comme Windows, clair ou
//! sombre), la palette de couleurs et le jeu d'icônes.
//!
//! Les deux valeurs sont posées sur `<html>` au rendu de chaque fenêtre
//! (`data-palette`, `data-icons`), puis poussées aux fenêtres ouvertes quand
//! elles changent. Les palettes sont dans `ui/palettes.css`, les jeux
//! d'icônes dans `ui/vendor/icon-sets.js`.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

/// Les palettes de `ui/palettes.css`, la première par défaut.
pub const PALETTES: &[&str] = &["atelier", "ardoise", "prune"];
pub const DEFAULT_ICONS: &str = "solar-linear";
/// Les thèmes : `system` suit le mode clair ou sombre de Windows.
pub const THEMES: &[&str] = &["system", "light", "dark"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Appearance {
    /// `system`, `light` ou `dark`.
    pub theme: String,
    pub palette: String,
    pub icons: String,
    /// Barre latérale repliée sur ses icônes.
    pub compact_sidebar: bool,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            theme: THEMES[0].to_string(),
            palette: PALETTES[0].to_string(),
            icons: DEFAULT_ICONS.to_string(),
            compact_sidebar: false,
        }
    }
}

/// Un identifiant posé tel quel dans un attribut HTML : lettres minuscules,
/// chiffres et tirets seulement.
fn is_identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 40
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

impl Appearance {
    fn path() -> Result<std::path::PathBuf> {
        Ok(paths::data_dir()?.join("appearance.json"))
    }

    pub fn load() -> Self {
        Self::path()
            .ok()
            .and_then(|path| std::fs::read(path).ok())
            .and_then(|bytes| serde_json::from_slice::<Self>(&bytes).ok())
            .map(Self::sanitized)
            .unwrap_or_default()
    }

    pub fn save(&self) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(self).context("sérialisation de l'apparence")?;
        paths::write_atomic(&Self::path()?, &bytes)
    }

    /// Une valeur inconnue revient au défaut. Un jeu d'icônes inconnu de la
    /// page retombe aussi sur le défaut côté interface.
    pub fn sanitized(mut self) -> Self {
        if !THEMES.contains(&self.theme.as_str()) {
            self.theme = THEMES[0].to_string();
        }
        if !PALETTES.contains(&self.palette.as_str()) {
            self.palette = PALETTES[0].to_string();
        }
        if !is_identifier(&self.icons) {
            self.icons = DEFAULT_ICONS.to_string();
        }
        self
    }

    /// Le thème à afficher, selon le choix et le mode de Windows.
    pub fn is_dark(&self, system_dark: bool) -> bool {
        match self.theme.as_str() {
            "light" => false,
            "dark" => true,
            _ => system_dark,
        }
    }

    /// Les attributs de `<html>`.
    pub fn attributes(&self) -> String {
        format!(
            "data-palette=\"{}\" data-icons=\"{}\" data-sidebar=\"{}\"",
            self.palette,
            self.icons,
            if self.compact_sidebar {
                "compact"
            } else {
                "full"
            }
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_values_fall_back() {
        let appearance = Appearance {
            theme: "violet".into(),
            palette: "fluo".into(),
            icons: "\"><script>".into(),
            compact_sidebar: false,
        }
        .sanitized();
        assert_eq!(appearance, Appearance::default());
        let kept = Appearance {
            theme: "dark".into(),
            palette: "prune".into(),
            icons: "lucide".into(),
            compact_sidebar: true,
        }
        .sanitized();
        assert_eq!(kept.palette, "prune");
        assert!(kept.is_dark(false));
        assert_eq!(
            kept.attributes(),
            "data-palette=\"prune\" data-icons=\"lucide\" data-sidebar=\"compact\""
        );
    }

    #[test]
    fn system_theme_follows_windows() {
        let appearance = Appearance::default();
        assert_eq!(appearance.theme, "system");
        assert!(appearance.is_dark(true));
        assert!(!appearance.is_dark(false));
        let light = Appearance {
            theme: "light".into(),
            ..Appearance::default()
        };
        assert!(!light.is_dark(true));
    }
}
