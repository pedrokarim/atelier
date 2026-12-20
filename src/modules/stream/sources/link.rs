//! Lecture du texte d'une demande : lien YouTube, lien ou URI Spotify, ou
//! mots à chercher.

use super::{Input, Refusal};

/// Ce que contient le texte d'un `!sr` ou d'un champ « Ajouter ».
pub fn parse(text: &str) -> Input {
    let words: Vec<&str> = text.split_whitespace().collect();
    if words.is_empty() {
        return Input::Empty;
    }
    if let Some(link) = words.iter().find(|word| looks_like_link(word)) {
        return parse_link(link);
    }
    if let [single] = words.as_slice()
        && is_bare_video_id(single)
    {
        return Input::YouTube {
            video_id: (*single).to_string(),
        };
    }
    Input::Words(words.join(" "))
}

fn looks_like_link(word: &str) -> bool {
    let lower = word.to_ascii_lowercase();
    lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("spotify:")
        || host_and_path(&lower).is_some_and(|(host, _)| known_host(host).is_some())
}

#[derive(Clone, Copy, PartialEq)]
enum Site {
    YouTube,
    YouTubeShort,
    Spotify,
}

fn known_host(host: &str) -> Option<Site> {
    let host = host.strip_prefix("www.").unwrap_or(host);
    match host {
        "youtube.com" | "m.youtube.com" | "music.youtube.com" | "youtube-nocookie.com" => {
            Some(Site::YouTube)
        }
        "youtu.be" => Some(Site::YouTubeShort),
        "open.spotify.com" | "play.spotify.com" => Some(Site::Spotify),
        _ => None,
    }
}

/// Sépare `hôte/chemin?requête` ; le schéma est facultatif.
fn host_and_path(link: &str) -> Option<(&str, &str)> {
    let rest = link
        .strip_prefix("https://")
        .or_else(|| link.strip_prefix("http://"))
        .unwrap_or(link);
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    host.contains('.').then_some((host, path))
}

fn parse_link(link: &str) -> Input {
    if let Some(uri) = link.strip_prefix("spotify:") {
        return spotify_uri(uri);
    }
    let lower = link.to_ascii_lowercase();
    let Some((host, _)) = host_and_path(&lower) else {
        return Input::Rejected(Refusal::Invalid);
    };
    // La casse compte dans les identifiants : on reprend le chemin d'origine.
    let path = host_and_path(link).map_or("", |(_, path)| path);
    match known_host(host) {
        Some(Site::YouTube) => youtube_path(path),
        Some(Site::YouTubeShort) => {
            let (id, query) = path.split_once('?').unwrap_or((path, ""));
            video_or_playlist(Some(id.trim_end_matches('/')), query)
        }
        Some(Site::Spotify) => spotify_path(path),
        // shortcut: spotify.link n'est pas suivi (redirection non lue), le
        // suivre quand des streamers le demandent.
        None => Input::Rejected(Refusal::Invalid),
    }
}

/// `watch?v=…`, `shorts/…`, `embed/…`, `live/…`, `v/…`, `playlist?list=…`.
fn youtube_path(path: &str) -> Input {
    let (route, query) = path.split_once('?').unwrap_or((path, ""));
    let route = route.trim_end_matches('/');
    let segments: Vec<&str> = route.split('/').collect();
    match segments.as_slice() {
        ["watch"] => video_or_playlist(query_value(query, "v"), query),
        ["playlist"] => match query_value(query, "list") {
            Some(list) if is_list_id(list) => Input::YouTubePlaylist {
                list_id: list.to_string(),
            },
            _ => Input::Rejected(Refusal::Invalid),
        },
        ["shorts" | "embed" | "live" | "v", id] => video_or_playlist(Some(id), ""),
        _ => Input::Rejected(Refusal::Invalid),
    }
}

/// Une vidéo l'emporte sur la playlist qui l'accompagne (`watch?v=…&list=…`).
fn video_or_playlist(video: Option<&str>, query: &str) -> Input {
    match video {
        Some(id) if is_video_id(id) => Input::YouTube {
            video_id: id.to_string(),
        },
        Some(_) => Input::Rejected(Refusal::Invalid),
        None => match query_value(query, "list") {
            Some(list) if is_list_id(list) => Input::YouTubePlaylist {
                list_id: list.to_string(),
            },
            _ => Input::Rejected(Refusal::Invalid),
        },
    }
}

fn query_value<'a>(query: &'a str, name: &str) -> Option<&'a str> {
    query
        .split(['&', '#'])
        .filter_map(|pair| pair.split_once('='))
        .find(|(key, _)| *key == name)
        .map(|(_, value)| value)
}

/// `open.spotify.com/(intl-xx/)?(embed/)?(track|playlist|album)/<id>`.
fn spotify_path(path: &str) -> Input {
    let route = path.split(['?', '#']).next().unwrap_or("");
    let mut segments: Vec<&str> = route.split('/').filter(|s| !s.is_empty()).collect();
    if segments
        .first()
        .is_some_and(|first| first.starts_with("intl-"))
    {
        segments.remove(0);
    }
    if segments.first() == Some(&"embed") {
        segments.remove(0);
    }
    match segments.as_slice() {
        [kind, id] => spotify_entity(kind, id),
        _ => Input::Rejected(Refusal::Invalid),
    }
}

/// `spotify:track:<id>` (le préfixe `spotify:` déjà retiré).
fn spotify_uri(uri: &str) -> Input {
    match uri.split_once(':') {
        Some((kind, id)) => spotify_entity(kind, id),
        None => Input::Rejected(Refusal::Invalid),
    }
}

fn spotify_entity(kind: &str, id: &str) -> Input {
    let valid = id.len() == 22 && id.bytes().all(|b| b.is_ascii_alphanumeric());
    let id = id.to_string();
    match kind {
        _ if !valid => Input::Rejected(Refusal::Invalid),
        "track" => Input::SpotifyTrack { id },
        "playlist" => Input::SpotifyPlaylist { id },
        "album" => Input::SpotifyAlbum { id },
        // Artiste, épisode, émission : reconnus, mais pas des titres.
        "artist" | "episode" | "show" => Input::Rejected(Refusal::Unsupported),
        _ => Input::Rejected(Refusal::Invalid),
    }
}

fn is_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn is_list_id(id: &str) -> bool {
    (2..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Un mot seul de 11 caractères n'est pris pour un identifiant que s'il n'a
/// pas l'air d'un mot : chiffre, `-`, `_` ou majuscule après la première
/// lettre.
fn is_bare_video_id(word: &str) -> bool {
    is_video_id(word)
        && word
            .bytes()
            .enumerate()
            .any(|(index, b)| !b.is_ascii_alphabetic() || (index > 0 && b.is_ascii_uppercase()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn video(id: &str) -> Input {
        Input::YouTube {
            video_id: id.into(),
        }
    }

    #[test]
    fn reads_youtube_video_links() {
        for text in [
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
            "https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ",
            "https://youtu.be/dQw4w9WgXcQ?si=abc",
            "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVM",
            "https://www.youtube.com/shorts/dQw4w9WgXcQ",
            "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
            "https://www.youtube.com/live/dQw4w9WgXcQ?feature=shared",
            "dQw4w9WgXcQ",
            "  regarde ça https://youtu.be/dQw4w9WgXcQ  ",
        ] {
            assert_eq!(parse(text), video("dQw4w9WgXcQ"), "{text}");
        }
    }

    #[test]
    fn a_video_with_a_list_stays_a_video() {
        assert_eq!(
            parse(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG"
            ),
            video("dQw4w9WgXcQ")
        );
    }

    #[test]
    fn reads_youtube_playlists() {
        let list = Input::YouTubePlaylist {
            list_id: "PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG".into(),
        };
        assert_eq!(
            parse("https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG"),
            list
        );
        assert_eq!(
            parse("https://music.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG"),
            list
        );
    }

    #[test]
    fn reads_spotify_links_and_uris() {
        let track = Input::SpotifyTrack {
            id: "4PTG3Z6ehGkBFwjybzWkR8".into(),
        };
        assert_eq!(
            parse("https://open.spotify.com/track/4PTG3Z6ehGkBFwjybzWkR8?si=1234"),
            track
        );
        assert_eq!(
            parse("https://open.spotify.com/intl-fr/track/4PTG3Z6ehGkBFwjybzWkR8"),
            track
        );
        assert_eq!(
            parse("open.spotify.com/intl-pt-BR/track/4PTG3Z6ehGkBFwjybzWkR8"),
            track
        );
        assert_eq!(parse("spotify:track:4PTG3Z6ehGkBFwjybzWkR8"), track);
        assert_eq!(
            parse("https://open.spotify.com/playlist/37i9dQZF1DX4UtSsGT1Sbe"),
            Input::SpotifyPlaylist {
                id: "37i9dQZF1DX4UtSsGT1Sbe".into()
            }
        );
        assert_eq!(
            parse("https://open.spotify.com/album/6eUW0wxWtzkFdaEFsTJto6"),
            Input::SpotifyAlbum {
                id: "6eUW0wxWtzkFdaEFsTJto6".into()
            }
        );
        assert_eq!(
            parse("https://open.spotify.com/artist/0gxyHStUsqpMadRV0Di1Qt"),
            Input::Rejected(Refusal::Unsupported)
        );
    }

    #[test]
    fn refuses_broken_or_foreign_links() {
        for text in [
            "https://www.youtube.com/watch?v=court",
            "https://www.youtube.com/@RickAstleyYT",
            "https://open.spotify.com/track/abc",
            "https://soundcloud.com/artiste/titre",
            "https://spotify.link/abcdef",
        ] {
            assert_eq!(parse(text), Input::Rejected(Refusal::Invalid), "{text}");
        }
    }

    #[test]
    fn everything_else_is_words() {
        assert_eq!(parse("   "), Input::Empty);
        assert_eq!(
            parse("never  gonna give you up"),
            Input::Words("never gonna give you up".into())
        );
        // Un mot de 11 lettres reste un mot.
        assert_eq!(parse("hallelujahs"), Input::Words("hallelujahs".into()));
        assert_eq!(parse("Thunderclap"), Input::Words("Thunderclap".into()));
        assert_eq!(
            parse("Rick Astley feat. personne - Together Forever"),
            Input::Words("Rick Astley feat. personne - Together Forever".into())
        );
    }
}
