//! Réglages du module, enregistrés dans `config.json`.

use std::path::PathBuf;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    /// Dossiers sous lesquels chercher les projets de développement.
    pub roots: Vec<String>,
    /// Projets à ne plus proposer : leurs dossiers de build sont voulus, ou
    /// le projet est en cours.
    pub excluded: Vec<String>,
}

/// Dossiers où l'on range habituellement ses projets, s'ils existent.
fn default_roots() -> Vec<String> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    candidates.extend(dirs::desktop_dir());
    candidates.extend(dirs::document_dir());
    if let Some(home) = dirs::home_dir() {
        for name in ["source", "Projects", "projects", "dev", "code"] {
            candidates.push(home.join(name));
        }
    }
    let mut roots: Vec<String> = Vec::new();
    for candidate in candidates.into_iter().filter(|path| path.is_dir()) {
        let text = candidate.to_string_lossy().into_owned();
        if !roots.iter().any(|root| root.eq_ignore_ascii_case(&text)) {
            roots.push(text);
        }
    }
    roots
}

impl Config {
    /// Au premier lancement, les dossiers de projets habituels. Un fichier
    /// illisible est mis de côté.
    pub fn load() -> Config {
        let Ok(path) = super::data_dir().map(|dir| dir.join("config.json")) else {
            return Config::default();
        };

        match std::fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|error| {
                crate::logging::log_line!("configuration illisible, mise de côté : {error}");
                let _ = std::fs::rename(&path, path.with_extension("json.illisible"));
                Config::default()
            }),
            Err(_) => Config {
                roots: default_roots(),
                excluded: Vec::new(),
            },
        }
    }

    pub fn save(&self) -> Result<()> {
        let path = super::data_dir()?.join("config.json");
        let text = serde_json::to_vec_pretty(self).context("sérialisation de la configuration")?;
        paths::write_atomic(&path, &text)
    }

    pub fn root_paths(&self) -> Vec<PathBuf> {
        self.roots.iter().map(PathBuf::from).collect()
    }

    pub fn excluded_paths(&self) -> Vec<PathBuf> {
        self.excluded.iter().map(PathBuf::from).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_fields_keep_defaults() {
        let config: Config = serde_json::from_str(r#"{"roots":["D:\\dev"]}"#).unwrap();
        assert_eq!(config.roots, ["D:\\dev"]);
        assert!(config.excluded.is_empty());
    }
}
