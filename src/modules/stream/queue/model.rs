//! Les données de la file, des playlists et de l'historique, sérialisées
//! telles quelles vers les pages et dans les fichiers du module (camelCase,
//! énumérations marquées par `kind`).

use serde::{Deserialize, Serialize};

use crate::modules::stream::rules::Rank;
use crate::modules::stream::track::Track;

/// Le viewer qui a demandé, tel que l'envoie EventSub.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Requester {
    pub user_id: String,
    pub login: String,
    pub display_name: String,
    pub rank: Rank,
}

/// Par où la demande est arrivée.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Channel {
    Chat,
    /// Points de chaîne (étape 4).
    #[allow(dead_code)]
    #[serde(rename = "channel-points")]
    Points,
    /// Ajout par le streamer depuis Atelier.
    Streamer,
}

/// Une demande en attente.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub id: u64,
    pub track: Track,
    pub requester: Requester,
    pub requested_at: i64,
    pub channel: Channel,
    /// Placée en tête (réglage `insertAt` ou `!promote`).
    pub priority: bool,
    /// Copie de `persistRequests` au moment de la demande : jouée jusqu'au
    /// bout, elle rejoint la playlist active.
    pub persist: bool,
}

/// D'où sort le titre en cours.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Source {
    Request { request: Box<Request> },
    Playlist { playlist_id: u32, item_id: u64 },
}

/// Le titre en cours.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    pub source: Source,
    pub track: Track,
    pub started_at: i64,
    /// Dernière position lue par le lecteur : reprise au même endroit si le
    /// lecteur se rouvre.
    #[serde(default)]
    pub position_ms: u64,
    /// La durée réelle a été lue et comparée aux règles.
    #[serde(default)]
    pub duration_checked: bool,
}

impl NowPlaying {
    pub fn request(&self) -> Option<&Request> {
        match &self.source {
            Source::Request { request } => Some(request.as_ref()),
            Source::Playlist { .. } => None,
        }
    }
}

/// Un titre d'une playlist du streamer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistItem {
    pub id: u64,
    pub track: Track,
    pub added_at: i64,
    pub source: ItemSource,
}

/// Comment le titre est entré dans la playlist.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum ItemSource {
    Streamer,
    #[serde(rename = "youtube-import")]
    YouTubeImport,
    SpotifyImport,
    /// Demande permanente, ou `!keep` : qui l'avait demandée.
    Request {
        requester: Requester,
    },
}

/// Qui a agi.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Actor {
    /// Le streamer depuis Atelier (page, widget).
    Streamer,
    /// Une commande du chat.
    Chatter { login: String, rank: Rank },
}

/// Comment un titre s'est terminé.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Outcome {
    Completed,
    /// Passé ; sans `by`, passé par les règles (durée relue par le lecteur).
    Skipped {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        by: Option<Actor>,
    },
    /// Erreur du lecteur YouTube (2, 5, 100, 101, 150…).
    Failed {
        player_error: u16,
    },
    /// Retiré pendant la lecture (`!wrongsong`, `!songban`, la page).
    Removed {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        by: Option<Actor>,
    },
}

/// D'où venait le titre joué, dans l'historique.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PlayedFrom {
    Request,
    Playlist,
}

/// Une ligne d'historique : un titre qui a commencé à jouer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: u64,
    pub session_id: u32,
    pub track: Track,
    pub requester: Option<Requester>,
    pub from: PlayedFrom,
    pub channel: Option<Channel>,
    pub started_at: i64,
    pub ended_at: i64,
    pub played_ms: u64,
    pub outcome: Outcome,
}

/// Une session de live, déduite de l'historique.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: u32,
    pub started_at: i64,
    /// `None` tant que la session dure.
    pub ended_at: Option<i64>,
    pub count: usize,
}

/// Deux titres sont-ils le même ? Même vidéo, ou même titre Spotify tant
/// que la vidéo n'est pas connue.
pub fn same_track(a: &Track, b: &Track) -> bool {
    use crate::modules::stream::track::TrackOrigin;
    if let (Some(left), Some(right)) = (&a.video_id, &b.video_id) {
        return left == right;
    }
    match (&a.origin, &b.origin) {
        (
            TrackOrigin::Spotify { track_id: left, .. },
            TrackOrigin::Spotify {
                track_id: right, ..
            },
        ) => left == right,
        _ => false,
    }
}
