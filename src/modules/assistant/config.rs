//! Réglages de l'assistant, dans `modules/assistant/config.json`.
//!
//! Les clés d'API n'y sont jamais en clair : chiffrées par DPAPI
//! (`crate::secret`), elles ne se déchiffrent que dans la session Windows qui
//! les a enregistrées.

use std::collections::BTreeSet;

use anyhow::{Context, Result, anyhow};
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Provider {
    /// Claude Code installé sur le PC, avec son propre compte.
    ClaudeCli,
    /// Codex installé sur le PC, avec son propre compte.
    CodexCli,
    /// API d'Anthropic, avec une clé.
    ClaudeApi,
    /// API d'OpenAI, avec une clé.
    OpenaiApi,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Config {
    /// Désactivé par défaut : rien ne part tant que l'utilisateur ne l'a pas
    /// activé en connaissance de cause.
    pub enabled: bool,
    pub provider: Provider,
    pub claude_model: String,
    /// Vide : le modèle par défaut de Codex (`~/.codex/config.toml`).
    pub openai_model: String,
    /// Vide : le modèle par défaut de la CLI.
    pub cli_model: String,
    /// `low`, `medium` ou `high` (API d'Anthropic).
    pub effort: String,
    /// Coupe d'un coup tout ce qui n'est pas une lecture.
    pub read_only: bool,
    /// Outils de niveau « modification » autorisés sans confirmation.
    pub always_allow: BTreeSet<String>,
    /// Le dossier de l'utilisateur est remplacé par `%USERPROFILE%` dans ce
    /// qui part vers le fournisseur.
    pub hide_paths: bool,
    pub claude_key: Option<String>,
    pub openai_key: Option<String>,
    /// La mascotte : une forme de bot-avatars (`BOT_SHAPES`).
    pub bot_shape: String,
    /// Sa matière : `fur` (peluche) ou `plastic`.
    pub bot_material: String,
}

/// Les formes que dessine `<atelier-bot>` (ui/vendor/bot-avatars.element.js).
pub const BOT_SHAPES: &[&str] = &[
    "clover", "flower", "triangle", "square", "blob", "ghost", "circle", "drop", "star", "droid",
    "mech", "alien", "hexagon", "cat", "cloud", "pill", "pebble", "puddle",
];
pub const BOT_MATERIALS: &[&str] = &["fur", "plastic"];

impl Default for Config {
    fn default() -> Self {
        Self {
            enabled: false,
            provider: Provider::ClaudeCli,
            claude_model: "claude-opus-5-5".into(),
            openai_model: String::new(),
            cli_model: String::new(),
            effort: "medium".into(),
            read_only: false,
            always_allow: BTreeSet::new(),
            hide_paths: true,
            claude_key: None,
            openai_key: None,
            bot_shape: "clover".into(),
            bot_material: "fur".into(),
        }
    }
}

fn path() -> Result<std::path::PathBuf> {
    Ok(paths::module_dir(super::ID)?.join("config.json"))
}

impl Config {
    pub fn load() -> Config {
        let Ok(path) = path() else {
            return Config::default();
        };
        match std::fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|error| {
                crate::logging::log_line!(
                    "réglages de l'assistant illisibles, mis de côté : {error}"
                );
                let _ = std::fs::rename(&path, path.with_extension("json.illisible"));
                Config::default()
            }),
            Err(_) => Config::default(),
        }
    }

    pub fn save(&self) -> Result<()> {
        // Les tests ne touchent jamais aux données réelles de l'utilisateur.
        if cfg!(test) {
            return Ok(());
        }
        let text = serde_json::to_vec_pretty(self).context("sérialisation des réglages")?;
        paths::write_atomic(&path()?, &text)
    }

    pub fn key(&self, provider: Provider) -> Result<String> {
        let stored = match provider {
            Provider::ClaudeApi => &self.claude_key,
            Provider::OpenaiApi => &self.openai_key,
            _ => return Err(anyhow!("ce branchement n'utilise pas de clé")),
        };
        let stored = stored
            .as_deref()
            .ok_or_else(|| anyhow!("aucune clé d'API enregistrée"))?;
        // Le message d'origine, quel que soit l'échec : la page l'affiche.
        crate::secret::unprotect(stored).map_err(|_| {
            anyhow!("clé illisible dans cette session Windows : l'enregistrer de nouveau")
        })
    }
}

/// Modèle que Codex utilise par défaut, lu dans sa configuration.
pub fn codex_default_model() -> Option<String> {
    let path = dirs::home_dir()?.join(".codex").join("config.toml");
    let text = std::fs::read_to_string(path).ok()?;
    text.lines().find_map(|line| {
        let (name, value) = line.split_once('=')?;
        (name.trim() == "model").then(|| value.trim().trim_matches('"').to_string())
    })
}
