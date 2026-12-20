//! Les commandes du chat : reconnaissance, délai entre deux réponses.
//!
//! Une commande est le premier mot du message, comparé sans tenir compte de
//! la casse aux noms réglés dans les règles (`rules::CommandRules`). Le reste
//! du message est son argument. `!sr on`, `!sr off`, `!sr clear` et
//! `!sr remove @viewer` sont des sous-commandes de `!sr` : leur nom est le
//! mot qui suit `!sr`.
//!
//! L'exécution est dans `run.rs`, les phrases du chat dans `replies.rs`.

pub mod replies;
pub mod run;

#[cfg(test)]
mod tests;

use std::collections::HashMap;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::rules::CommandRules;

/// Délai entre deux réponses à une même commande (et, pour les actions, à
/// un même viewer), pour ne pas inonder le chat.
pub const COOLDOWN: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
pub enum Command {
    #[serde(rename = "sr")]
    SongRequest,
    #[serde(rename = "sr-on")]
    Open,
    #[serde(rename = "sr-off")]
    Close,
    #[serde(rename = "sr-clear")]
    Clear,
    #[serde(rename = "sr-remove")]
    Remove,
    #[serde(rename = "wrongsong")]
    WrongSong,
    #[serde(rename = "queue")]
    Queue,
    #[serde(rename = "position")]
    Position,
    #[serde(rename = "song")]
    Song,
    #[serde(rename = "skip")]
    Skip,
    #[serde(rename = "promote")]
    Promote,
    #[serde(rename = "pause")]
    Pause,
    #[serde(rename = "play")]
    Play,
    #[serde(rename = "volume")]
    Volume,
    #[serde(rename = "songban")]
    SongBan,
    #[serde(rename = "srban")]
    SrBan,
    #[serde(rename = "srunban")]
    SrUnban,
    #[serde(rename = "keep")]
    Keep,
}

impl Command {
    pub const ALL: [Command; 18] = [
        Command::SongRequest,
        Command::Open,
        Command::Close,
        Command::Clear,
        Command::Remove,
        Command::WrongSong,
        Command::Queue,
        Command::Position,
        Command::Song,
        Command::Skip,
        Command::Promote,
        Command::Pause,
        Command::Play,
        Command::Volume,
        Command::SongBan,
        Command::SrBan,
        Command::SrUnban,
        Command::Keep,
    ];

    /// Clé de la commande dans `Rules.commands`.
    pub fn key(self) -> &'static str {
        match self {
            Command::SongRequest => "songRequest",
            Command::Open => "open",
            Command::Close => "close",
            Command::Clear => "clear",
            Command::Remove => "remove",
            Command::WrongSong => "wrongSong",
            Command::Queue => "queue",
            Command::Position => "position",
            Command::Song => "song",
            Command::Skip => "skip",
            Command::Promote => "promote",
            Command::Pause => "pause",
            Command::Play => "play",
            Command::Volume => "volume",
            Command::SongBan => "songBan",
            Command::SrBan => "srBan",
            Command::SrUnban => "srUnban",
            Command::Keep => "keep",
        }
    }

    /// Sous-commande de `!sr` : son nom est le mot qui suit `!sr`.
    pub fn is_subcommand(self) -> bool {
        matches!(
            self,
            Command::Open | Command::Close | Command::Clear | Command::Remove
        )
    }

    /// Une réponse qui ne dépend pas de qui demande : un seul délai pour
    /// tout le chat. Les autres commandes ont un délai par viewer.
    fn shared_answer(self) -> bool {
        matches!(self, Command::Song | Command::Queue)
    }
}

/// Une commande reconnue et son argument, sans les espaces autour.
#[derive(Debug, PartialEq, Eq)]
pub struct Invocation {
    pub command: Command,
    pub argument: String,
}

/// Reconnaît une commande en tête du message.
pub fn recognize(rules: &CommandRules, text: &str) -> Option<Invocation> {
    let text = text.trim();
    let word = text.split_whitespace().next()?;
    let rest = text[word.len()..].trim();
    let command = Command::ALL
        .into_iter()
        .filter(|command| !command.is_subcommand())
        .find(|command| rules.get(*command).answers_to(word))?;

    if command == Command::SongRequest
        && let Some(sub) = rest.split_whitespace().next()
    {
        let after = rest[sub.len()..].trim();
        let found = Command::ALL.into_iter().find(|candidate| {
            candidate.is_subcommand()
                && rules.get(*candidate).answers_to(sub)
                // `!sr off` seul ferme les demandes ; `!sr off the wall`
                // demande un titre.
                && (*candidate == Command::Remove || after.is_empty())
        });
        if let Some(sub) = found {
            return Some(Invocation {
                command: sub,
                argument: after.to_string(),
            });
        }
    }
    Some(Invocation {
        command,
        argument: rest.to_string(),
    })
}

/// Le dernier instant où chaque commande a reçu une réponse, pour tout le
/// chat ou pour un viewer.
#[derive(Debug, Default)]
pub struct Cooldowns {
    last: HashMap<(Command, Option<String>), Instant>,
}

impl Cooldowns {
    /// Vrai si la commande peut répondre à `user` à `now`, et le note ; faux
    /// si sa dernière réponse date de moins de `COOLDOWN`.
    pub fn try_use(&mut self, command: Command, user: &str, now: Instant) -> bool {
        let user = (!command.shared_answer()).then(|| user.to_string());
        let key = (command, user);
        match self.last.get(&key) {
            Some(last) if now.saturating_duration_since(*last) < COOLDOWN => false,
            _ => {
                self.last.insert(key, now);
                true
            }
        }
    }
}
