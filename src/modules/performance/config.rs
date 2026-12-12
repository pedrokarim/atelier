//! Réglages du module, enregistrés dans `config.json`.

use anyhow::{Context, Result, anyhow};
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    /// Serveur visé par le ping. `None` : la box, sans rien envoyer hors du
    /// réseau local.
    pub ping_host: Option<String>,
    /// Prévenir quand la carte graphique est bridée, ou qu'un pilote
    /// graphique attend un redémarrage.
    pub notify: bool,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            ping_host: None,
            notify: true,
        }
    }
}

/// Un nom d'hôte ou une adresse IPv4, sans rien d'autre : le texte part tel
/// quel au résolveur de noms.
pub fn clean_host(text: &str) -> Result<Option<String>> {
    let host = text.trim();
    if host.is_empty() {
        return Ok(None);
    }
    let valid = host.len() <= 253
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        && !host.starts_with(['.', '-'])
        && !host.ends_with('-');
    if !valid {
        return Err(anyhow!(
            "adresse invalide\u{a0}: un nom comme 1.1.1.1 ou serveur.exemple.fr est attendu"
        ));
    }
    Ok(Some(host.to_ascii_lowercase()))
}

impl Config {
    /// Un fichier illisible est mis de côté : les valeurs par défaut
    /// s'appliquent.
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
    fn hosts() {
        assert_eq!(clean_host("  ").unwrap(), None);
        assert_eq!(clean_host(" 1.1.1.1 ").unwrap().as_deref(), Some("1.1.1.1"));
        assert_eq!(
            clean_host("Serveur.Exemple.fr").unwrap().as_deref(),
            Some("serveur.exemple.fr")
        );
        assert!(clean_host("http://exemple.fr").is_err());
        assert!(clean_host("-exemple").is_err());
    }

    #[test]
    fn missing_fields_keep_defaults() {
        let config: Config = serde_json::from_str(r#"{"ping_host":"1.1.1.1"}"#).unwrap();
        assert!(config.notify);
        assert_eq!(config.ping_host.as_deref(), Some("1.1.1.1"));
    }
}
