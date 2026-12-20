//! Un titre, tel que le connaissent la file, les playlists, l'historique et
//! les pages. Partagé par la recherche (`sources`) et la file (`queue`).
//!
//! Sérialisé tel quel vers les pages (camelCase, énumérations marquées par
//! `kind`) et dans les fichiers du module.

use serde::{Deserialize, Serialize};

/// Un titre jouable par le lecteur YouTube, ou à chercher s'il vient de
/// Spotify.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    /// Identifiant YouTube (11 caractères). `None` tant qu'un titre Spotify
    /// importé n'a pas été cherché.
    pub video_id: Option<String>,
    /// Titre affiché : celui de Spotify pour un titre Spotify, sinon celui de
    /// la vidéo.
    pub title: String,
    /// Artistes, connus pour Spotify et YouTube Music ; vide pour une vidéo
    /// ordinaire.
    #[serde(default)]
    pub artists: Vec<String>,
    /// Chaîne YouTube, pour l'affichage et la liste noire des chaînes.
    pub channel_id: Option<String>,
    pub channel_name: Option<String>,
    /// Durée connue avant lecture (recherche, Spotify) ; le lecteur la
    /// corrige au chargement.
    pub duration_ms: Option<u32>,
    pub cover: Option<Cover>,
    pub origin: TrackOrigin,
    pub lookup: Lookup,
}

/// D'où vient le titre.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum TrackOrigin {
    /// Un lien ou un identifiant YouTube.
    YouTube,
    /// Des mots cherchés sur YouTube Music, puis sur YouTube.
    Search { query: String },
    /// Un titre Spotify, joué par sa concordance sur YouTube.
    Spotify { track_id: String, duration_ms: u32 },
}

/// Où en est la recherche de la vidéo YouTube.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Lookup {
    Resolved,
    /// Titre importé de Spotify, pas encore cherché.
    Pending,
    /// Rien trouvé ; nouvel essai après `retry_after` (ms depuis l'époque).
    NotFound {
        retry_after: i64,
    },
    /// Erreur du lecteur (101, 150…) : sauté aux tours suivants.
    Unplayable {
        player_error: u16,
    },
}

/// Une pochette : miniature YouTube ou pochette d'album Spotify.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cover {
    /// Adresse d'origine (i.ytimg.com, i.scdn.co…).
    pub url: String,
    pub width: u16,
    pub height: u16,
    /// Nom du fichier dans le cache local (`sources::covers_dir()`), `None`
    /// tant qu'il n'est pas téléchargé.
    pub file: Option<String>,
}

// Appelées par la file, qui arrive avec l’étape 3.
#[allow(dead_code)]
impl Track {
    /// Le titre a sa vidéo et peut passer au lecteur.
    pub fn playable(&self) -> bool {
        self.video_id.is_some() && matches!(self.lookup, Lookup::Resolved)
    }

    /// « Artiste – Titre » quand l'artiste est connu, pour le chat.
    pub fn label(&self) -> String {
        match self.artists.first() {
            Some(artist) if !self.title.contains(artist.as_str()) => {
                format!("{artist} – {}", self.title)
            }
            _ => self.title.clone(),
        }
    }
}
