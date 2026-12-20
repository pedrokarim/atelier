//! Trouver un titre : lien YouTube, mots, lien Spotify ; importer une
//! playlist ; mettre les pochettes en cache.
//!
//! Tout est bloquant (réseau par `crate::http`) : à appeler depuis un fil de
//! travail, jamais depuis le fil de l'interface. Une recherche à la fois.
//!
//! Contrat posé avant son code : la file l'appelle déjà, les corps arrivent
//! avec la recherche.

#![allow(dead_code)]

use std::path::PathBuf;

use super::track::{Cover, Track};

/// Ce que contient le texte d'un `!sr` ou d'un champ « Ajouter ».
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Input {
    /// Lien `youtube.com/watch`, `youtu.be`, `music.youtube.com`, `shorts`,
    /// ou identifiant seul.
    YouTube {
        video_id: String,
    },
    YouTubePlaylist {
        list_id: String,
    },
    SpotifyTrack {
        id: String,
    },
    SpotifyPlaylist {
        id: String,
    },
    SpotifyAlbum {
        id: String,
    },
    /// Des mots à chercher.
    Words(String),
    Empty,
}

/// Pourquoi un titre n'a pas pu être trouvé ou ajouté. `message()` donne la
/// phrase du chat.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refusal {
    /// Rien qui corresponde assez (mots, Spotify).
    NotFound,
    Private,
    Deleted,
    /// L'auteur interdit la lecture hors de YouTube.
    EmbedDisabled,
    /// Lien ou identifiant illisible.
    Invalid,
    /// Reconnu, mais pas accepté ici (une playlist dans `!sr`, par exemple).
    Unsupported,
    /// YouTube ou Spotify ne répond pas, ou limite le débit.
    Unavailable(String),
}

impl Refusal {
    pub fn message(&self) -> String {
        match self {
            Refusal::NotFound => "Aucun titre trouvé pour cette demande.".into(),
            Refusal::Private => "Cette vidéo est privée.".into(),
            Refusal::Deleted => "Cette vidéo n’existe plus.".into(),
            Refusal::EmbedDisabled => {
                "L’auteur de cette vidéo interdit sa lecture hors de YouTube.".into()
            }
            Refusal::Invalid => "Ce lien n’est pas reconnu.".into(),
            Refusal::Unsupported => "Ce type de lien n’est pas accepté ici.".into(),
            Refusal::Unavailable(_) => "YouTube ne répond pas, réessaie dans un instant.".into(),
        }
    }
}

/// Une playlist lue chez YouTube ou Spotify.
#[derive(Debug, Clone)]
pub struct Imported {
    pub name: String,
    /// Les titres lus. Ceux de Spotify arrivent en `Lookup::Pending` :
    /// `complete` les cherche ensuite, un par un.
    pub tracks: Vec<Track>,
    /// Nombre de titres annoncé par la source, qui peut dépasser
    /// `tracks.len()` (Spotify sans clé s'arrête à 100).
    pub total: u32,
}

/// Avancement d'un import, pour la page.
#[derive(Debug, Clone, Copy)]
pub struct Progress {
    pub done: u32,
    pub total: u32,
}

pub fn parse(text: &str) -> Input {
    let _ = text;
    Input::Empty
}

/// Le titre d'un lien YouTube, de mots ou d'un lien Spotify, prêt à jouer
/// (`Lookup::Resolved`), intégration vérifiée.
pub fn resolve(input: &Input) -> Result<Track, Refusal> {
    let _ = input;
    Err(Refusal::Unavailable("recherche pas encore branchée".into()))
}

/// Cherche la vidéo d'un titre importé en `Lookup::Pending`.
pub fn complete(track: &Track) -> Result<Track, Refusal> {
    let _ = track;
    Err(Refusal::Unavailable("recherche pas encore branchée".into()))
}

/// Lit une playlist YouTube ou Spotify, ou un album Spotify.
pub fn import(input: &Input, progress: &dyn Fn(Progress)) -> Result<Imported, Refusal> {
    let _ = (input, progress);
    Err(Refusal::Unavailable("import pas encore branché".into()))
}

/// Télécharge la pochette dans le cache s'il le faut ; rend le nom du
/// fichier.
pub fn fetch_cover(cover: &Cover) -> Option<String> {
    let _ = cover;
    None
}

/// Dossier du cache des pochettes, servi par le serveur local sous
/// `/covers/<fichier>`.
pub fn covers_dir() -> Option<PathBuf> {
    crate::paths::module_dir(super::ID)
        .ok()
        .map(|dir| dir.join("covers"))
}
