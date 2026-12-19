//! Les commandes du chat : reconnaissance, délai entre deux réponses,
//! réponses.
//!
//! Une commande est le premier mot du message, comparé sans tenir compte de
//! la casse aux noms réglés dans `config.rs`. Le reste du message est son
//! argument (le lien de `!sr`, à l'étape 3).

use std::collections::HashMap;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::config::CommandNames;
use super::queue::Queue;

/// Délai entre deux réponses à une même commande, pour ne pas inonder le
/// chat.
pub const COOLDOWN: Duration = Duration::from_secs(5);

/// Combien de titres à venir `!queue` cite.
const QUEUE_PREVIEW: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
pub enum Command {
    #[serde(rename = "song")]
    Song,
    #[serde(rename = "queue")]
    Queue,
    #[serde(rename = "sr")]
    SongRequest,
    #[serde(rename = "skip")]
    Skip,
    #[serde(rename = "wrongsong")]
    WrongSong,
}

/// Une commande reconnue et son argument, sans les espaces autour.
#[derive(Debug, PartialEq, Eq)]
pub struct Invocation {
    pub command: Command,
    #[allow(dead_code)] // Lien de `!sr`, lu à l'étape 3.
    pub argument: String,
}

/// Reconnaît une commande en tête du message.
pub fn recognize(names: &CommandNames, text: &str) -> Option<Invocation> {
    let text = text.trim();
    let word = text.split_whitespace().next()?;
    let table = [
        (&names.song, Command::Song),
        (&names.queue, Command::Queue),
        (&names.song_request, Command::SongRequest),
        (&names.skip, Command::Skip),
        (&names.wrong_song, Command::WrongSong),
    ];
    let command = table.into_iter().find_map(|(name, command)| {
        let name = name.trim();
        (!name.is_empty() && name.to_lowercase() == word.to_lowercase()).then_some(command)
    })?;
    Some(Invocation {
        command,
        argument: text[word.len()..].trim().to_string(),
    })
}

/// Le dernier instant où chaque commande a reçu une réponse.
#[derive(Debug, Default)]
pub struct Cooldowns {
    last: HashMap<Command, Instant>,
}

impl Cooldowns {
    /// Vrai si la commande peut répondre à `now`, et le note ; faux si sa
    /// dernière réponse date de moins de `COOLDOWN`.
    pub fn try_use(&mut self, command: Command, now: Instant) -> bool {
        match self.last.get(&command) {
            Some(last) if now.saturating_duration_since(*last) < COOLDOWN => false,
            _ => {
                self.last.insert(command, now);
                true
            }
        }
    }
}

/// La réponse à poster dans le chat, s'il y en a une.
pub fn answer(command: Command, queue: &Queue) -> Option<String> {
    match command {
        Command::Song => Some(match queue.current() {
            Some(track) => format!(
                "En cours\u{a0}: {}, demandé par {}.",
                track.title, track.requested_by
            ),
            None => "Rien en cours de lecture.".to_string(),
        }),
        Command::Queue => Some(if queue.is_empty() {
            "La file d’attente est vide.".to_string()
        } else {
            let next: Vec<&str> = queue
                .waiting()
                .take(QUEUE_PREVIEW)
                .map(|track| track.title.as_str())
                .collect();
            format!("{} en attente\u{a0}: {}.", queue.len(), next.join(", "))
        }),
        // `!sr`, `!skip` et `!wrongsong` arrivent avec la file, à l'étape 3.
        Command::SongRequest | Command::Skip | Command::WrongSong => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_commands_whatever_the_case_and_spaces() {
        let names = CommandNames::default();
        let song = recognize(&names, "  !SONG  ").unwrap();
        assert_eq!(song.command, Command::Song);
        assert_eq!(song.argument, "");

        let request = recognize(&names, "!sr   https://youtu.be/dQw4w9WgXcQ  merci").unwrap();
        assert_eq!(request.command, Command::SongRequest);
        assert_eq!(request.argument, "https://youtu.be/dQw4w9WgXcQ  merci");

        assert_eq!(
            recognize(&names, "!WrongSong").unwrap().command,
            Command::WrongSong
        );
        assert!(recognize(&names, "qui connaît !song\u{a0}?").is_none());
        assert!(recognize(&names, "!songs").is_none());
        assert!(recognize(&names, "   ").is_none());
    }

    #[test]
    fn a_renamed_command_answers_to_its_new_name_only() {
        let names = CommandNames {
            song: "!Titre".into(),
            skip: String::new(),
            ..CommandNames::default()
        };
        assert_eq!(recognize(&names, "!titre").unwrap().command, Command::Song);
        assert!(recognize(&names, "!song").is_none());
        // Un nom vide désactive la commande.
        assert!(recognize(&names, "!skip").is_none());
        assert!(recognize(&names, "").is_none());
    }

    #[test]
    fn a_command_answers_once_every_five_seconds() {
        let mut cooldowns = Cooldowns::default();
        let start = Instant::now();
        assert!(cooldowns.try_use(Command::Song, start));
        assert!(!cooldowns.try_use(Command::Song, start + Duration::from_secs(4)));
        // Chaque commande a son propre délai.
        assert!(cooldowns.try_use(Command::Queue, start + Duration::from_secs(4)));
        assert!(cooldowns.try_use(Command::Song, start + COOLDOWN));
        assert!(!cooldowns.try_use(Command::Song, start + Duration::from_secs(9)));
    }

    #[test]
    fn an_empty_queue_says_so() {
        let queue = Queue::default();
        assert_eq!(
            answer(Command::Song, &queue).as_deref(),
            Some("Rien en cours de lecture.")
        );
        assert_eq!(
            answer(Command::Queue, &queue).as_deref(),
            Some("La file d’attente est vide.")
        );
        assert_eq!(answer(Command::SongRequest, &queue), None);
    }

    #[test]
    fn commands_serialize_to_their_short_id() {
        assert_eq!(serde_json::json!(Command::WrongSong), "wrongsong");
        assert_eq!(serde_json::json!(Command::SongRequest), "sr");
    }
}
