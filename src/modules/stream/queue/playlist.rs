//! Les playlists du streamer, jouées quand la file des demandes est vide.
//!
//! Une playlist ne s'épuise jamais : elle se joue par tours. `cycle` est
//! l'ordre du tour en cours (identifiants d'éléments), mélangé si
//! `shuffle`, refait à chaque tour ; `cursor` est le prochain index du tour
//! et revient à 0 quand le tour finit. Le tour suivant est préparé dès que
//! le dernier titre du tour part, pour que « à suivre » soit déjà juste.

use serde::{Deserialize, Serialize};

use super::model::PlaylistItem;

/// Générateur pseudo-aléatoire (xorshift64*), assez bon pour mélanger une
/// playlist. Graine tirée par `RandomState` de la bibliothèque standard.
#[derive(Debug, Clone)]
pub struct Rng(u64);

impl Rng {
    pub fn new() -> Self {
        use std::hash::{BuildHasher, Hasher};
        let mut hasher = std::collections::hash_map::RandomState::new().build_hasher();
        hasher.write_u128(
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|elapsed| elapsed.as_nanos())
                .unwrap_or_default(),
        );
        Self::seeded(hasher.finish())
    }

    pub fn seeded(seed: u64) -> Self {
        Self(seed | 1)
    }

    /// Un nombre de `0..bound` (`bound` > 0).
    pub fn below(&mut self, bound: usize) -> usize {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        (self.0.wrapping_mul(0x2545_f491_4f6c_dd1d) % bound as u64) as usize
    }

    pub fn shuffle<T>(&mut self, list: &mut [T]) {
        for index in (1..list.len()).rev() {
            list.swap(index, self.below(index + 1));
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub id: u32,
    pub name: String,
    pub shuffle: bool,
    pub items: Vec<PlaylistItem>,
    #[serde(default)]
    pub cycle: Vec<u64>,
    #[serde(default)]
    pub cursor: usize,
}

impl Playlist {
    pub fn new(id: u32, name: &str) -> Self {
        Self {
            id,
            name: name.to_string(),
            shuffle: false,
            items: Vec::new(),
            cycle: Vec::new(),
            cursor: 0,
        }
    }

    pub fn item(&self, id: u64) -> Option<&PlaylistItem> {
        self.items.iter().find(|item| item.id == id)
    }

    pub fn item_mut(&mut self, id: u64) -> Option<&mut PlaylistItem> {
        self.items.iter_mut().find(|item| item.id == id)
    }

    /// Nouveau tour : tous les éléments, mélangés si `shuffle`. `after`
    /// est le titre qui vient de jouer : il ne rejoue pas en premier.
    pub fn new_round(&mut self, rng: &mut Rng, after: Option<u64>) {
        self.cycle = self.items.iter().map(|item| item.id).collect();
        self.cursor = 0;
        if self.shuffle {
            rng.shuffle(&mut self.cycle);
            if self.cycle.len() > 1 && self.cycle.first().copied() == after {
                let other = 1 + rng.below(self.cycle.len() - 1);
                self.cycle.swap(0, other);
            }
        }
    }

    /// Remet `cycle` d'accord avec `items` après une relecture du fichier.
    pub fn repair(&mut self, rng: &mut Rng) {
        let ids: Vec<u64> = self.items.iter().map(|item| item.id).collect();
        let complete =
            self.cycle.len() == ids.len() && ids.iter().all(|id| self.cycle.contains(id));
        if !complete || self.cursor > self.cycle.len() {
            self.new_round(rng, None);
        }
    }

    /// Le prochain élément jouable du tour ; la playlist avance jusqu'à lui.
    /// Les éléments refusés par `usable` (injouables, à chercher) sont
    /// passés pour ce tour. `None` si aucun ne l'est, sur deux tours.
    pub fn take(&mut self, rng: &mut Rng, usable: impl Fn(&PlaylistItem) -> bool) -> Option<u64> {
        if self.items.is_empty() {
            return None;
        }
        let mut last = None;
        for _ in 0..2 * self.items.len() {
            if self.cursor >= self.cycle.len() {
                self.new_round(rng, last);
            }
            let id = self.cycle[self.cursor];
            self.cursor += 1;
            last = Some(id);
            if self.item(id).is_some_and(&usable) {
                if self.cursor >= self.cycle.len() {
                    self.new_round(rng, Some(id));
                }
                return Some(id);
            }
        }
        None
    }

    /// Les `count` prochains éléments du tour, sans avancer ; au bout du
    /// tour, la suite reprend du début du même ordre (approximation : le
    /// tour suivant sera peut-être mélangé autrement).
    pub fn upcoming(&self, count: usize) -> Vec<u64> {
        let len = self.cycle.len();
        (0..len.min(count))
            .map(|offset| self.cycle[(self.cursor + offset) % len])
            .collect()
    }

    /// Ajoute un élément ; il joue dans le tour en cours, à une place tirée
    /// au sort parmi celles qui restent si la playlist est mélangée.
    pub fn add(&mut self, item: PlaylistItem, rng: &mut Rng) {
        let id = item.id;
        self.items.push(item);
        let at = if self.shuffle {
            self.cursor + rng.below(self.cycle.len() - self.cursor.min(self.cycle.len()) + 1)
        } else {
            self.cycle.len()
        };
        self.cycle.insert(at.min(self.cycle.len()), id);
    }

    pub fn remove(&mut self, id: u64) -> Option<PlaylistItem> {
        let index = self.items.iter().position(|item| item.id == id)?;
        if let Some(at) = self.cycle.iter().position(|known| *known == id) {
            self.cycle.remove(at);
            if at < self.cursor {
                self.cursor -= 1;
            }
        }
        Some(self.items.remove(index))
    }

    /// Déplace un élément à la position `to` (1…n). Sans mélange, le tour
    /// suit le nouvel ordre et reprend au titre qui devait venir.
    pub fn move_item(&mut self, id: u64, to: usize) -> bool {
        let Some(index) = self.items.iter().position(|item| item.id == id) else {
            return false;
        };
        let item = self.items.remove(index);
        let at = to.saturating_sub(1).min(self.items.len());
        self.items.insert(at, item);
        if !self.shuffle {
            let next = self.cycle.get(self.cursor).copied();
            self.cycle = self.items.iter().map(|item| item.id).collect();
            self.cursor = next
                .and_then(|next| self.cycle.iter().position(|known| *known == next))
                .unwrap_or(0);
        }
        true
    }

    pub fn set_shuffle(&mut self, shuffle: bool, rng: &mut Rng) {
        if self.shuffle != shuffle {
            self.shuffle = shuffle;
            self.new_round(rng, None);
        }
    }

    /// Index dans `items` du prochain titre du tour, pour la page.
    pub fn next_index(&self) -> usize {
        self.upcoming(1)
            .first()
            .and_then(|id| self.items.iter().position(|item| item.id == *id))
            .unwrap_or(0)
    }
}

/// Toutes les playlists, dans `playlists.json`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Playlists {
    pub playlists: Vec<Playlist>,
    /// La playlist jouée quand la file est vide ; `None` = aucune.
    pub active: Option<u32>,
    pub next_id: u32,
    pub next_item_id: u64,
}

impl Default for Playlists {
    fn default() -> Self {
        Self {
            playlists: Vec::new(),
            active: None,
            next_id: 1,
            next_item_id: 1,
        }
    }
}

impl Playlists {
    pub fn get(&self, id: u32) -> Option<&Playlist> {
        self.playlists.iter().find(|playlist| playlist.id == id)
    }

    pub fn get_mut(&mut self, id: u32) -> Option<&mut Playlist> {
        self.playlists.iter_mut().find(|playlist| playlist.id == id)
    }

    pub fn active(&self) -> Option<&Playlist> {
        self.active.and_then(|id| self.get(id))
    }

    pub fn create(&mut self, name: &str) -> u32 {
        let id = self.next_id;
        self.next_id += 1;
        self.playlists.push(Playlist::new(id, name));
        id
    }

    pub fn delete(&mut self, id: u32) -> bool {
        let before = self.playlists.len();
        self.playlists.retain(|playlist| playlist.id != id);
        if self.active == Some(id) {
            self.active = None;
        }
        self.playlists.len() != before
    }

    pub fn next_item_id(&mut self) -> u64 {
        let id = self.next_item_id;
        self.next_item_id += 1;
        id
    }
}
