//! L'historique de ce qui a joué, dans `history.jsonl` : une ligne JSON par
//! titre, ajoutée à la fin du fichier, jamais réécrite. Une ligne coupée
//! par une panne est ignorée à la relecture.
//!
//! Les sessions se déduisent des lignes : une nouvelle commence quand rien
//! n'a joué depuis deux heures.

use std::io::Write;

use anyhow::Result;

use super::model::{HistoryEntry, Session, same_track};
use crate::modules::stream::track::Track;

// shortcut: sessions découpées par deux heures sans lecture, à remplacer par
// `stream.online` et `stream.offline` d'EventSub quand le module les suivra.
pub const SESSION_GAP_MS: i64 = 2 * 3600 * 1000;

/// Taille d'une page de l'historique, si la page n'en demande pas.
pub const PAGE: usize = 50;

#[derive(Debug)]
pub struct History {
    // shortcut: tout l'historique est gardé en mémoire, découper par mois
    // au-delà de 20 000 lignes.
    entries: Vec<HistoryEntry>,
    next_id: u64,
}

fn path() -> Result<std::path::PathBuf> {
    Ok(crate::paths::module_dir(crate::modules::stream::ID)?.join("history.jsonl"))
}

impl Default for History {
    fn default() -> Self {
        Self::from_entries(Vec::new())
    }
}

impl History {
    pub fn from_entries(entries: Vec<HistoryEntry>) -> Self {
        let next_id = entries.iter().map(|entry| entry.id).max().unwrap_or(0) + 1;
        Self { entries, next_id }
    }

    /// Relit le fichier ; les lignes illisibles sont passées.
    pub fn load() -> Self {
        let Ok(text) = path().and_then(|path| Ok(std::fs::read_to_string(path)?)) else {
            return Self::from_entries(Vec::new());
        };
        let entries = text
            .lines()
            .filter_map(|line| serde_json::from_str::<HistoryEntry>(line).ok())
            .collect();
        Self::from_entries(entries)
    }

    /// Ajoute une ligne au fichier.
    pub fn append_to_file(entry: &HistoryEntry) -> Result<()> {
        let path = path()?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut line = serde_json::to_vec(entry)?;
        line.push(b'\n');
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)?;
        file.write_all(&line)?;
        Ok(())
    }

    /// Range une entrée : numéro, session. Rend l'entrée complétée.
    pub fn push(&mut self, mut entry: HistoryEntry) -> HistoryEntry {
        entry.id = self.next_id;
        self.next_id += 1;
        entry.session_id = match self.entries.last() {
            Some(last) if entry.started_at - last.ended_at < SESSION_GAP_MS => last.session_id,
            Some(last) => last.session_id + 1,
            None => 1,
        };
        self.entries.push(entry.clone());
        entry
    }

    pub fn get(&self, id: u64) -> Option<&HistoryEntry> {
        self.entries.iter().find(|entry| entry.id == id)
    }

    /// Les entrées, de la plus récente à la plus ancienne.
    pub fn entries(&self) -> impl Iterator<Item = &HistoryEntry> {
        self.entries.iter().rev()
    }

    /// Les sessions, de la plus récente à la plus ancienne. La dernière est
    /// ouverte si un titre a joué il y a moins de deux heures.
    pub fn sessions(&self, now: i64) -> Vec<Session> {
        let mut sessions: Vec<Session> = Vec::new();
        for entry in &self.entries {
            match sessions.last_mut() {
                Some(session) if session.id == entry.session_id => {
                    session.ended_at = Some(entry.ended_at);
                    session.count += 1;
                }
                _ => sessions.push(Session {
                    id: entry.session_id,
                    started_at: entry.started_at,
                    ended_at: Some(entry.ended_at),
                    count: 1,
                }),
            }
        }
        if let Some(last) = sessions.last_mut()
            && last
                .ended_at
                .is_some_and(|ended| now - ended < SESSION_GAP_MS)
        {
            last.ended_at = None;
        }
        sessions.reverse();
        sessions
    }

    /// Une page de l'historique : au plus `limit` entrées plus anciennes
    /// que `before`, d'une session ou de toutes. Rend aussi s'il en reste.
    pub fn page(
        &self,
        session: Option<u32>,
        before: Option<u64>,
        limit: usize,
    ) -> (Vec<&HistoryEntry>, bool) {
        let mut matching = self.entries().filter(|entry| {
            session.is_none_or(|id| entry.session_id == id)
                && before.is_none_or(|before| entry.id < before)
        });
        let page: Vec<&HistoryEntry> = matching.by_ref().take(limit.max(1)).collect();
        let more = matching.next().is_some();
        (page, more)
    }

    /// Le titre a-t-il joué depuis `since` ?
    pub fn played_since(&self, track: &Track, since: i64) -> bool {
        self.entries()
            .take_while(|entry| entry.ended_at >= since)
            .any(|entry| same_track(&entry.track, track))
    }

    /// Un identifiant Twitch connu pour ce login, s'il a déjà demandé.
    pub fn user_id_of(&self, login: &str) -> Option<String> {
        self.entries()
            .filter_map(|entry| entry.requester.as_ref())
            .find(|requester| requester.login.eq_ignore_ascii_case(login))
            .map(|requester| requester.user_id.clone())
    }
}
