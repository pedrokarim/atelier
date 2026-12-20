//! La recherche d'un titre : YouTube Music d'abord, la recherche YouTube
//! ordinaire ensuite, puis l'oEmbed sur le candidat retenu pour vérifier
//! qu'il s'intègre hors de YouTube.

use super::super::track::{Lookup, Track, TrackOrigin};
use super::gate::{self, Service};
use super::matches::{self, Cached};
use super::matching::{self, Candidate, Wanted};
use super::spotify::Song;
use super::{Refusal, covers, youtube};

/// Candidats vérifiés par oEmbed, au plus, pour chaque recherche.
const CHECKED: usize = 2;

/// Le meilleur candidat dont l'intégration est autorisée ; ses chaîne et
/// titre viennent de l'oEmbed quand la recherche ne les donne pas.
pub fn find(wanted: &Wanted) -> Result<Candidate, Refusal> {
    let query = wanted.query();
    let mut refusal = Refusal::NotFound;
    for search in [youtube::search_music, youtube::search_videos] {
        let candidates = match search(&query) {
            Ok(candidates) => candidates,
            // Débit limité : la recherche suivante n'irait pas plus loin.
            Err(error @ Refusal::Unavailable(_)) if gate::check(Service::YouTube).is_err() => {
                return Err(error);
            }
            Err(error) => {
                refusal = error;
                continue;
            }
        };
        for mut candidate in matching::choose(&candidates, wanted)
            .into_iter()
            .take(CHECKED)
        {
            match youtube::oembed(&candidate.video_id) {
                Ok(embed) => {
                    if embed.channel_id.is_some() {
                        candidate.channel_id = embed.channel_id;
                    }
                    candidate.channel_name = embed.channel_name.or(candidate.channel_name);
                    return Ok(candidate);
                }
                Err(error @ Refusal::Unavailable(_)) => return Err(error),
                Err(error) => refusal = error,
            }
        }
    }
    Err(refusal)
}

/// Une vidéo YouTube devenue titre de la file.
pub fn track(candidate: Candidate, origin: TrackOrigin) -> Track {
    Track {
        video_id: Some(candidate.video_id),
        title: candidate.title,
        artists: candidate.artists,
        channel_id: candidate.channel_id,
        channel_name: candidate.channel_name,
        duration_ms: candidate.duration_ms,
        cover: candidate.cover,
        origin,
        lookup: Lookup::Resolved,
    }
}

/// Un lien YouTube : l'oEmbed suffit.
pub fn video(video_id: &str) -> Result<Track, Refusal> {
    let embed = youtube::oembed(video_id)?;
    Ok(track(
        Candidate {
            video_id: video_id.to_string(),
            title: embed.title,
            artists: Vec::new(),
            album: None,
            channel_id: embed.channel_id,
            channel_name: embed.channel_name,
            duration_ms: None,
            audio_track: false,
            official_artist: false,
            cover: Some(covers::youtube(video_id)),
        },
        TrackOrigin::YouTube,
    ))
}

/// Des mots.
pub fn words(query: &str) -> Result<Track, Refusal> {
    let found = find(&Wanted::Words(query.to_string()))?;
    Ok(track(
        found,
        TrackOrigin::Search {
            query: query.to_string(),
        },
    ))
}

/// Un titre Spotify : sa concordance sur YouTube, par le cache si elle y
/// est. Titre, artistes et pochette restent ceux de Spotify.
pub fn spotify(song: Song) -> Result<Track, Refusal> {
    let found = match matches::get(&song.id) {
        Cached::Found(found) => *found,
        Cached::Missed => return Err(Refusal::NotFound),
        Cached::Unknown => {
            let wanted = Wanted::Song {
                title: song.title.clone(),
                artists: song.artists.clone(),
                duration_ms: song.duration_ms,
            };
            match find(&wanted) {
                Ok(found) => {
                    matches::put(&song.id, Some(&found));
                    found
                }
                Err(Refusal::NotFound) => {
                    matches::put(&song.id, None);
                    return Err(Refusal::NotFound);
                }
                Err(error) => return Err(error),
            }
        }
    };
    let origin = TrackOrigin::Spotify {
        track_id: song.id,
        duration_ms: song.duration_ms,
    };
    let cover = song.cover.or_else(|| found.cover.clone());
    Ok(Track {
        title: song.title,
        artists: song.artists,
        cover,
        ..track(found, origin)
    })
}
