//! File d'attente du song request.
//!
//! Vide à l'étape 2 : `!sr` la remplira à l'étape 3, avec l'historique, les
//! limites et la liste noire. Les réponses de `!song` et `!queue` la lisent
//! déjà.

use std::collections::VecDeque;

/// Un titre demandé.
#[derive(Debug, Clone, PartialEq)]
// Construit par `!sr` à l'étape 3.
#[allow(dead_code)]
pub struct Track {
    pub title: String,
    pub requested_by: String,
}

#[derive(Debug, Default)]
pub struct Queue {
    current: Option<Track>,
    waiting: VecDeque<Track>,
}

impl Queue {
    /// Le titre en cours de lecture.
    pub fn current(&self) -> Option<&Track> {
        self.current.as_ref()
    }

    /// Les titres en attente, dans l'ordre de passage.
    pub fn waiting(&self) -> impl Iterator<Item = &Track> {
        self.waiting.iter()
    }

    pub fn len(&self) -> usize {
        self.waiting.len()
    }

    pub fn is_empty(&self) -> bool {
        self.waiting.is_empty()
    }
}
