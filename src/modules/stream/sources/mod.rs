//! Trouver un titre : lien YouTube, mots, lien Spotify ; importer une
//! playlist ; mettre les pochettes en cache.
//!
//! Tout est bloquant (réseau par `crate::http`) : à appeler depuis un fil de
//! travail, jamais depuis le fil de l'interface. Une recherche à la fois
//! (`gate`) : un import YouTube de plusieurs pages fait attendre le `!sr`
//! suivant de quelques secondes.
//!
//! ```text
//! lien YouTube → oEmbed (titre, chaîne, intégration)
//! mots         → YouTube Music (titres) → YouTube (vidéos) → oEmbed
//! Spotify      → page embed → cache des concordances → même recherche
//! ```

// shortcut: la file n'appelle pas encore ces fonctions, retirer cette ligne
// quand `!sr` et l'import seront branchés.
#![allow(dead_code)]

mod covers;
mod gate;
mod innertube;
mod link;
mod matches;
mod matching;
mod search;
mod spotify;
mod youtube;

#[cfg(test)]
mod live;

use std::path::PathBuf;

use self::gate::Pace;
use self::search::track;
use super::track::{Cover, Track, TrackOrigin};

/// Ce que contient le texte d'un `!sr` ou d'un champ « Ajouter ».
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
    /// Un lien reconnu comme tel, mais illisible (`Invalid`) ou d'un genre
    /// refusé, comme un artiste Spotify (`Unsupported`).
    Rejected(Refusal),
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
    /// Les titres lus. Ceux de Spotify arrivent en `Lookup::Pending` :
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
    link::parse(text)
}

/// Le titre d'un lien YouTube, de mots ou d'un lien Spotify, prêt à jouer
/// (`Lookup::Resolved`), intégration vérifiée.
pub fn resolve(input: &Input) -> Result<Track, Refusal> {
    let _turn = gate::turn(Pace::Live);
    match input {
        Input::YouTube { video_id } => search::video(video_id),
        Input::Words(words) => search::words(words),
        Input::SpotifyTrack { id } => search::spotify(spotify::song(id)?),
        // Un seul titre par demande.
        Input::YouTubePlaylist { .. }
        | Input::SpotifyPlaylist { .. }
        | Input::SpotifyAlbum { .. } => Err(Refusal::Unsupported),
        Input::Rejected(refusal) => Err(refusal.clone()),
        Input::Empty => Err(Refusal::Invalid),
    }
}

/// Cherche la vidéo d'un titre importé en `Lookup::Pending`. Un titre déjà
/// jouable revient tel quel.
pub fn complete(track: &Track) -> Result<Track, Refusal> {
    if track.playable() {
        return Ok(track.clone());
    }
    let _turn = gate::turn(Pace::Batch);
    match &track.origin {
        TrackOrigin::Spotify {
            track_id,
            duration_ms,
        } => search::spotify(spotify::Song {
            id: track_id.clone(),
            title: track.title.clone(),
            artists: track.artists.clone(),
            duration_ms: *duration_ms,
            cover: track.cover.clone(),
        }),
        TrackOrigin::Search { query } => search::words(query),
        TrackOrigin::YouTube => match &track.video_id {
            Some(video_id) => search::video(video_id),
            None => Err(Refusal::Invalid),
        },
    }
}

/// Lit une playlist YouTube ou Spotify, ou un album Spotify.
pub fn import(input: &Input, progress: &dyn Fn(Progress)) -> Result<Imported, Refusal> {
    let _turn = gate::turn(Pace::Batch);
    let (kind, id) = match input {
        Input::YouTubePlaylist { list_id } => {
            let (name, total, videos) = youtube::playlist(list_id, progress)?;
            return Ok(Imported {
                name,
                tracks: videos
                    .into_iter()
                    .map(|video| track(video, TrackOrigin::YouTube))
                    .collect(),
                total,
            });
        }
        Input::SpotifyPlaylist { id } => ("playlist", id),
        Input::SpotifyAlbum { id } => ("album", id),
        Input::Rejected(refusal) => return Err(refusal.clone()),
        _ => return Err(Refusal::Unsupported),
    };
    let (list, total) = spotify::list(kind, id)?;
    progress(Progress {
        done: list.songs.len() as u32,
        total,
    });
    Ok(Imported {
        name: list.name,
        tracks: list.songs.into_iter().map(spotify::Song::pending).collect(),
        total,
    })
}

/// Télécharge la pochette dans le cache s'il le faut ; rend le nom du
/// fichier. Hors du tour de recherche : les images ne comptent pas dans le
/// débit des recherches.
pub fn fetch_cover(cover: &Cover) -> Option<String> {
    covers::fetch(cover, &covers_dir()?)
}

/// Dossier du cache des pochettes, servi par le serveur local sous
/// `/covers/<fichier>`.
pub fn covers_dir() -> Option<PathBuf> {
    crate::paths::module_dir(super::ID)
        .ok()
        .map(|dir| dir.join("covers"))
}
