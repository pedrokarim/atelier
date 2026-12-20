//! La lecture : ce que fait l'hôte quand le lecteur d'OBS parle, et la
//! seule fonction qui passe au titre suivant (`play_next`), appelée par
//! toutes les transitions : fin, passage, erreur, retrait du titre en cours.
//!
//! Un seul lecteur commande : le dernier ouvert (`PlayerLink::active`).
//! Sans battement depuis 6 s, il est absent. Tout ici travaille sur
//! `Library` et note ses suites dans `Effects` ; rien ne touche au réseau.

#[cfg(test)]
mod tests;

use serde::{Deserialize, Serialize};

use super::effects::Effects;
use super::queue::Library;
use super::queue::model::{Actor, NowPlaying, Outcome, Source};
use super::rules::{Rank, Rules};
use super::track::Lookup;

/// Sans battement depuis ce délai, le lecteur est considéré absent.
pub const ABSENT_AFTER_MS: i64 = 6000;

/// La position du lecteur est diffusée aux pages au plus toutes les 5 s.
pub const POSITION_EVERY_MS: i64 = 5000;

/// Ordre envoyé au lecteur par `/events` (`event: command`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(
    tag = "action",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum PlayerCommand {
    Load {
        video_id: String,
        start_ms: u64,
    },
    Pause,
    Play,
    Volume {
        volume: u8,
    },
    Stop,
    /// Un autre lecteur a pris la main : celui-ci se tait.
    Standby,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlayerState {
    #[default]
    Idle,
    Loading,
    Playing,
    Paused,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerError {
    pub code: u16,
    pub message: String,
    pub at: i64,
}

/// Ce que l'hôte sait du lecteur d'OBS.
#[derive(Debug, Clone, Default)]
pub struct PlayerLink {
    /// Le lecteur qui commande : le dernier ouvert.
    pub active: Option<String>,
    pub state: PlayerState,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub volume: Option<u8>,
    pub updated_at: i64,
    pub last_beat: Option<i64>,
    pub last_error: Option<PlayerError>,
    /// Dernière diffusion de `stream.live`, pour espacer celles de la
    /// position.
    pub last_published: i64,
}

impl PlayerLink {
    pub fn connected(&self, now: i64) -> bool {
        self.last_beat
            .is_some_and(|beat| now - beat < ABSENT_AFTER_MS)
    }
}

/// Un battement du lecteur (`POST /player/state`). `videoId` s'ajoute au
/// contrat : il écarte la durée d'une vidéo précédente.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Beat {
    pub player_id: String,
    pub state: PlayerState,
    #[serde(default)]
    pub position_ms: f64,
    #[serde(default)]
    pub duration_ms: f64,
    #[serde(default)]
    pub volume: Option<u8>,
    #[serde(default)]
    pub video_id: Option<String>,
}

/// Une erreur du lecteur qui vaut pour toujours, pas pour ce chargement-ci.
pub fn permanent_error(code: u16) -> bool {
    matches!(code, 100 | 101 | 150)
}

/// La phrase d'une erreur du lecteur YouTube.
pub fn error_text(code: u16) -> &'static str {
    match code {
        2 => "Identifiant de vidéo refusé par le lecteur.",
        5 => "Le lecteur n’a pas pu lire cette vidéo.",
        100 => "Vidéo introuvable, supprimée ou privée.",
        101 | 150 => "Lecture interdite hors de YouTube, ou vidéo soumise à une limite d’âge.",
        _ => "Erreur du lecteur YouTube.",
    }
}

/// « En cours : Artiste – Titre, demandé par Viewer. »
pub fn announce(now: &NowPlaying) -> String {
    match now.request() {
        Some(request) => format!(
            "En cours\u{a0}: {}, demandé par {}.",
            now.track.label(),
            request.requester.display_name
        ),
        None => format!("En cours\u{a0}: {}.", now.track.label()),
    }
}

fn playlist_size(library: &Library) -> usize {
    library
        .playlists
        .playlists
        .iter()
        .map(|playlist| playlist.items.len())
        .sum()
}

/// Termine le titre en cours par `outcome` et lance le suivant (ou arrête
/// le lecteur s'il n'y a plus rien).
pub fn play_next(
    library: &mut Library,
    rules: &Rules,
    outcome: Outcome,
    now: i64,
    fx: &mut Effects,
) {
    let size = playlist_size(library);
    if let Some(entry) = library.advance(rules, outcome, now) {
        fx.history.push(entry);
    }
    fx.playlists |= playlist_size(library) != size;
    fx.save_queue = true;
    fx.save_playlists = true;
    fx.live = true;
    fx.complete = true;
    library.link.position_ms = 0;
    library.link.duration_ms = 0;
    match &library.now {
        Some(current) => {
            fx.player.push(PlayerCommand::Load {
                video_id: current.track.video_id.clone().unwrap_or_default(),
                start_ms: 0,
            });
            if rules.announce_now_playing {
                fx.chat.push(announce(current));
            }
        }
        None => fx.player.push(PlayerCommand::Stop),
    }
}

/// Lance la lecture si rien ne joue, qu'un lecteur est là et qu'il y a de
/// quoi jouer.
pub fn kick(library: &mut Library, rules: &Rules, now: i64, fx: &mut Effects) {
    let something = !library.requests.is_empty() || library.playlists.active().is_some();
    if library.now.is_none() && library.link.connected(now) && something {
        play_next(library, rules, Outcome::Completed, now, fx);
    }
}

/// Un lecteur vient de s'ouvrir : il prend la main, reçoit le volume et
/// reprend le titre en cours où il en était.
pub fn connect(library: &mut Library, rules: &Rules, player_id: &str, now: i64, fx: &mut Effects) {
    library.link.active = Some(player_id.to_string());
    library.link.last_beat = Some(now);
    fx.live = true;
    fx.player.push(PlayerCommand::Volume {
        volume: library.volume,
    });
    match &library.now {
        Some(current) => fx.player.push(PlayerCommand::Load {
            video_id: current.track.video_id.clone().unwrap_or_default(),
            start_ms: current.position_ms,
        }),
        None => kick(library, rules, now, fx),
    }
}

/// Le titre en cours est-il la vidéo `video_id`, sur le lecteur qui
/// commande ?
fn is_current(library: &Library, player_id: &str, video_id: &str) -> bool {
    library.link.active.as_deref() == Some(player_id)
        && library
            .now
            .as_ref()
            .is_some_and(|now| now.track.video_id.as_deref() == Some(video_id))
}

pub fn beat(library: &mut Library, rules: &Rules, beat: &Beat, now: i64, fx: &mut Effects) {
    if library.link.active.as_deref() != Some(beat.player_id.as_str()) {
        return;
    }
    let position = beat.position_ms.max(0.0) as u64;
    let duration = beat.duration_ms.max(0.0) as u64;
    let link = &mut library.link;
    let mut changed = !link.connected(now)
        || link.state != beat.state
        || link.volume != beat.volume
        || link.duration_ms != duration;
    link.last_beat = Some(now);
    link.state = beat.state;
    link.position_ms = position;
    link.duration_ms = duration;
    link.volume = beat.volume;
    link.updated_at = now;
    let published = link.last_published;

    if let Some(current) = library.now.as_mut()
        && beat.video_id.is_some()
        && beat.video_id == current.track.video_id
    {
        current.position_ms = position;
        if duration > 0 && !current.duration_checked {
            current.duration_checked = true;
            current.track.duration_ms = Some(duration.min(u64::from(u32::MAX)) as u32);
            changed = true;
            fx.save_queue = true;
            // Comme à l'admission : le diffuseur passe la règle de durée.
            let refusal = current
                .request()
                .filter(|request| request.requester.rank != Rank::Broadcaster)
                .and(current.track.duration_ms)
                .and_then(|ms| rules.duration_refusal(ms));
            if let Some(refusal) = refusal {
                let label = current.track.label();
                fx.chat
                    .push(format!("«\u{a0}{label}\u{a0}» est passé. {refusal}"));
                return play_next(library, rules, Outcome::Skipped { by: None }, now, fx);
            }
        }
    }
    if changed || now - published >= POSITION_EVERY_MS {
        fx.live = true;
    }
}

pub fn ended(
    library: &mut Library,
    rules: &Rules,
    player_id: &str,
    video_id: &str,
    now: i64,
    fx: &mut Effects,
) {
    if is_current(library, player_id, video_id) {
        play_next(library, rules, Outcome::Completed, now, fx);
    }
}

/// Une erreur du lecteur : le titre est passé, le chat prévenu, et un titre
/// de playlist marqué injouable pour les tours suivants.
pub fn failed(
    library: &mut Library,
    rules: &Rules,
    player_id: &str,
    video_id: &str,
    code: u16,
    now: i64,
    fx: &mut Effects,
) {
    if !is_current(library, player_id, video_id) {
        return;
    }
    library.link.last_error = Some(PlayerError {
        code,
        message: error_text(code).to_string(),
        at: now,
    });
    if let Some(current) = &library.now {
        fx.chat.push(format!(
            "«\u{a0}{}\u{a0}» ne peut pas être lu (erreur {code}), titre suivant.",
            current.track.label()
        ));
        // Seules 100, 101 et 150 disent que la vidéo ne jouera jamais
        // (supprimée, privée, intégration refusée) ; 2 et 5 peuvent passer
        // au tour suivant.
        if let Source::Playlist {
            playlist_id,
            item_id,
        } = current.source
            && permanent_error(code)
            && let Some(item) = library
                .playlists
                .get_mut(playlist_id)
                .and_then(|playlist| playlist.item_mut(item_id))
        {
            item.track.lookup = Lookup::Unplayable { player_error: code };
            fx.playlists = true;
        }
    }
    play_next(
        library,
        rules,
        Outcome::Failed { player_error: code },
        now,
        fx,
    );
}

/// Passe le titre en cours, ou lance la lecture si rien ne joue.
pub fn skip(library: &mut Library, rules: &Rules, by: Actor, now: i64, fx: &mut Effects) {
    if library.now.is_some() {
        play_next(library, rules, Outcome::Skipped { by: Some(by) }, now, fx);
    } else {
        kick(library, rules, now, fx);
    }
}

pub fn set_volume(library: &mut Library, volume: u8, fx: &mut Effects) {
    library.volume = volume.min(100);
    fx.player.push(PlayerCommand::Volume {
        volume: library.volume,
    });
    fx.save_queue = true;
    fx.live = true;
}
