//! Ce que les règles disent d'un titre ou d'un viewer, pris seul : listes
//! noires, durée. Ce qui dépend de la file (doublons, limites, délai) est
//! dans `queue::admit`.

use super::{BannedViewer, Blocklist, Rules};
use crate::modules::stream::text;
use crate::modules::stream::track::Track;

impl Blocklist {
    /// Ce viewer est-il privé de song request ?
    pub fn bans(&self, user_id: &str, login: &str) -> bool {
        self.viewers.iter().any(|viewer| {
            viewer.user_id.as_deref().is_some_and(|id| id == user_id)
                || viewer.login.eq_ignore_ascii_case(login)
        })
    }

    /// Prive un viewer de song request ; faux s'il l'était déjà.
    pub fn ban(&mut self, user_id: Option<&str>, login: &str) -> bool {
        let login = login.to_ascii_lowercase();
        if let Some(known) = self.viewers.iter_mut().find(|viewer| viewer.login == login) {
            if known.user_id.is_none() {
                known.user_id = user_id.map(str::to_string);
            }
            return false;
        }
        self.viewers.push(BannedViewer {
            user_id: user_id.map(str::to_string),
            login,
        });
        true
    }

    /// Rend le song request à un viewer ; faux s'il n'était pas banni.
    pub fn unban(&mut self, login: &str) -> bool {
        let before = self.viewers.len();
        self.viewers
            .retain(|viewer| !viewer.login.eq_ignore_ascii_case(login));
        self.viewers.len() != before
    }

    pub fn blocks_video(&self, video_id: &str) -> bool {
        self.video_ids.iter().any(|id| id == video_id)
    }

    /// Ajoute à une liste ; faux si l'entrée y était déjà.
    pub fn add(list: &mut Vec<String>, entry: &str) -> bool {
        if list.iter().any(|known| known == entry) {
            return false;
        }
        list.push(entry.to_string());
        true
    }

    /// Le motif du refus d'un titre par les listes noires, s'il y en a un.
    pub fn refusal(&self, track: &Track) -> Option<String> {
        if track
            .video_id
            .as_deref()
            .is_some_and(|id| self.blocks_video(id))
        {
            return Some("Ce titre est sur la liste noire.".into());
        }
        if track
            .channel_id
            .as_deref()
            .is_some_and(|id| self.channel_ids.iter().any(|known| known == id))
        {
            return Some("Cette chaîne est sur la liste noire.".into());
        }
        let mut haystack = text::words(&track.title);
        for extra in track.artists.iter().chain(track.channel_name.iter()) {
            haystack.extend(text::words(extra));
        }
        self.words
            .iter()
            .any(|word| text::contains_phrase(&haystack, word))
            .then(|| "Ce titre contient un mot interdit.".into())
    }
}

impl Rules {
    /// Le motif du refus d'une durée, s'il y en a un. Comparé en secondes
    /// entières : 6:01 dépasse une limite de 6 min, 6:00,4 non.
    pub fn duration_refusal(&self, duration_ms: u32) -> Option<String> {
        let duration = u64::from(duration_ms);
        if let Some(max) = self.max_duration_s
            && max > 0
            && duration / 1000 > u64::from(max)
        {
            return Some(format!(
                "Titre trop long ({}, {} au plus).",
                text::clock(duration),
                text::clock(u64::from(max) * 1000)
            ));
        }
        let min = u64::from(self.min_duration_s) * 1000;
        (min > 0 && duration < min).then(|| {
            format!(
                "Titre trop court ({}, {} au moins).",
                text::clock(duration),
                text::clock(min)
            )
        })
    }
}
