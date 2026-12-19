//! Réglages du module Twitch, dans `modules/stream/config.json`.
//!
//! À l'étape 2, seuls les noms des commandes y figurent ; la page Règles
//! (étape 3) y ajoutera les limites de la file et les droits.

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::paths;

/// Les noms des commandes du chat, changeables par le streamer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct CommandNames {
    pub song: String,
    pub queue: String,
    pub song_request: String,
    pub skip: String,
    pub wrong_song: String,
}

impl Default for CommandNames {
    fn default() -> Self {
        Self {
            song: "!song".into(),
            queue: "!queue".into(),
            song_request: "!sr".into(),
            skip: "!skip".into(),
            wrong_song: "!wrongsong".into(),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Config {
    pub commands: CommandNames,
}

fn path() -> Result<std::path::PathBuf> {
    Ok(paths::module_dir(super::ID)?.join("config.json"))
}

impl Config {
    /// Les réglages enregistrés, ou les valeurs par défaut. Un fichier
    /// illisible est mis de côté plutôt que perdu.
    pub fn load() -> Config {
        let Ok(path) = path() else {
            return Config::default();
        };
        match std::fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|error| {
                crate::logging::log_line!(
                    "réglages de Twitch illisibles, mis de côté\u{a0}: {error}"
                );
                let _ = std::fs::rename(&path, path.with_extension("json.illisible"));
                Config::default()
            }),
            Err(_) => Config::default(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_names_keep_their_default() {
        let config: Config =
            serde_json::from_str(r#"{ "commands": { "song": "!titre" } }"#).unwrap();
        assert_eq!(config.commands.song, "!titre");
        assert_eq!(config.commands.queue, "!queue");
        assert_eq!(config.commands.wrong_song, "!wrongsong");
    }
}
