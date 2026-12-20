//! Noms et droits des commandes du chat, dans `Rules.commands`.
//!
//! L'étape 2 enregistrait un nom par commande (`"song": "!song"`, un nom
//! vide pour désactiver) : ce format est relu, et chaque commande absente du
//! fichier garde ses valeurs par défaut.

use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Map, Value};

use super::Rank;
use crate::modules::stream::commands::Command;

/// Une commande : son nom, le rang minimal pour l'utiliser, allumée ou non.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandRule {
    pub name: String,
    pub min_rank: Rank,
    pub enabled: bool,
}

impl CommandRule {
    fn new(name: &str, min_rank: Rank) -> Self {
        Self {
            name: name.to_string(),
            min_rank,
            enabled: true,
        }
    }

    /// Ce mot appelle-t-il la commande ? Sans tenir compte de la casse.
    pub fn answers_to(&self, word: &str) -> bool {
        let name = self.name.trim();
        self.enabled && !name.is_empty() && name.to_lowercase() == word.to_lowercase()
    }
}

/// Une valeur partielle lue dans le fichier : les champs absents gardent
/// leur valeur par défaut.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavedRule {
    name: Option<String>,
    min_rank: Option<Rank>,
    enabled: Option<bool>,
}

/// Les règles de chaque commande, rangées par `Command`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandRules {
    rules: Vec<(Command, CommandRule)>,
}

fn default_rule(command: Command) -> CommandRule {
    use Rank::{Broadcaster, Moderator, Viewer};
    let (name, rank) = match command {
        Command::SongRequest => ("!sr", Viewer),
        Command::Open => ("on", Moderator),
        Command::Close => ("off", Moderator),
        Command::Clear => ("clear", Broadcaster),
        Command::Remove => ("remove", Moderator),
        Command::WrongSong => ("!wrongsong", Viewer),
        Command::Queue => ("!queue", Viewer),
        Command::Position => ("!position", Viewer),
        Command::Song => ("!song", Viewer),
        Command::Skip => ("!skip", Moderator),
        Command::Promote => ("!promote", Moderator),
        Command::Pause => ("!pause", Moderator),
        Command::Play => ("!play", Moderator),
        Command::Volume => ("!volume", Moderator),
        Command::SongBan => ("!songban", Moderator),
        Command::SrBan => ("!srban", Moderator),
        Command::SrUnban => ("!srunban", Moderator),
        Command::Keep => ("!keep", Broadcaster),
    };
    CommandRule::new(name, rank)
}

impl Default for CommandRules {
    fn default() -> Self {
        Self {
            rules: Command::ALL
                .into_iter()
                .map(|command| (command, default_rule(command)))
                .collect(),
        }
    }
}

impl CommandRules {
    pub fn get(&self, command: Command) -> &CommandRule {
        &self
            .rules
            .iter()
            .find(|(candidate, _)| *candidate == command)
            .expect("chaque commande a sa règle")
            .1
    }

    pub fn get_mut(&mut self, command: Command) -> &mut CommandRule {
        &mut self
            .rules
            .iter_mut()
            .find(|(candidate, _)| *candidate == command)
            .expect("chaque commande a sa règle")
            .1
    }

    /// Noms rognés ; un nom vide reprend celui par défaut et éteint la
    /// commande.
    pub fn normalize(&mut self) {
        for (command, rule) in &mut self.rules {
            rule.name = rule.name.trim().to_string();
            if rule.name.is_empty() {
                rule.name = default_rule(*command).name;
                rule.enabled = false;
            }
        }
    }

    fn merge(&mut self, command: Command, value: &Value) -> Result<(), serde_json::Error> {
        let rule = self.get_mut(command);
        match value {
            // Format de l'étape 2 : le nom seul, vide pour éteindre.
            Value::String(name) if name.trim().is_empty() => rule.enabled = false,
            Value::String(name) => rule.name = name.trim().to_string(),
            Value::Object(_) => {
                let saved: SavedRule = serde_json::from_value(value.clone())?;
                if let Some(name) = saved.name {
                    rule.name = name;
                }
                if let Some(rank) = saved.min_rank {
                    rule.min_rank = rank;
                }
                if let Some(enabled) = saved.enabled {
                    rule.enabled = enabled;
                }
            }
            _ => {}
        }
        Ok(())
    }
}

impl Serialize for CommandRules {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = Map::new();
        for (command, rule) in &self.rules {
            map.insert(
                command.key().to_string(),
                serde_json::to_value(rule).map_err(serde::ser::Error::custom)?,
            );
        }
        map.serialize(serializer)
    }
}

impl<'de> Deserialize<'de> for CommandRules {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let saved = Map::<String, Value>::deserialize(deserializer)?;
        let mut rules = CommandRules::default();
        for command in Command::ALL {
            if let Some(value) = saved.get(command.key()) {
                rules.merge(command, value).map_err(D::Error::custom)?;
            }
        }
        rules.normalize();
        Ok(rules)
    }
}
