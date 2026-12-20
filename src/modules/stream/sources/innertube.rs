//! Lecture des réponses InnerTube (YouTube Music, recherche YouTube, pages
//! de playlist). InnerTube n'a pas de contrat : chaque champ est cherché
//! dans tout l'arbre, et les deux formats de playlist connus sont lus
//! (`lockupViewModel`, l'actuel, et `playlistVideoRenderer`, l'ancien).

use serde_json::Value;

use super::covers;
use super::matching::Candidate;

/// Tous les objets rangés sous `key`, dans l'ordre du document.
pub fn find_all<'a>(value: &'a Value, key: &str, out: &mut Vec<&'a Value>) {
    match value {
        Value::Object(map) => {
            for (name, child) in map {
                if name == key {
                    out.push(child);
                }
                find_all(child, key, out);
            }
        }
        Value::Array(items) => items.iter().for_each(|item| find_all(item, key, out)),
        _ => {}
    }
}

fn all<'a>(value: &'a Value, key: &str) -> Vec<&'a Value> {
    let mut out = Vec::new();
    find_all(value, key, &mut out);
    out
}

/// Texte d'un champ : `simpleText`, `runs`, ou `content` des nouveaux
/// formats.
pub fn text(value: &Value) -> String {
    if let Some(simple) = value["simpleText"].as_str().or(value["content"].as_str()) {
        return simple.to_string();
    }
    value["runs"]
        .as_array()
        .map(|runs| runs.iter().filter_map(|run| run["text"].as_str()).collect())
        .unwrap_or_default()
}

/// `3:34` ou `1:02:03` en millisecondes.
pub fn duration_ms(text: &str) -> Option<u32> {
    let mut total = 0u32;
    let mut parts = 0;
    for part in text.trim().split(':') {
        if part.is_empty() || part.len() > 2 || !part.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        total = total * 60 + part.parse::<u32>().ok()?;
        parts += 1;
    }
    (2..=3).contains(&parts).then(|| total * 1000)
}

fn page_type(run: &Value) -> &str {
    run["navigationEndpoint"]["browseEndpoint"]["browseEndpointContextSupportedConfigs"]
        ["browseEndpointContextMusicConfig"]["pageType"]
        .as_str()
        .unwrap_or("")
}

/// Résultats d'une recherche YouTube Music, filtre « titres ».
pub fn music_results(response: &Value) -> Vec<Candidate> {
    all(response, "musicResponsiveListItemRenderer")
        .into_iter()
        .filter_map(music_item)
        .collect()
}

fn music_item(item: &Value) -> Option<Candidate> {
    let video_id = item["playlistItemData"]["videoId"]
        .as_str()
        .or_else(|| all(item, "videoId").first().and_then(|id| id.as_str()))?
        .to_string();
    let columns: Vec<&Value> = all(item, "musicResponsiveListItemFlexColumnRenderer");
    let title = text(&columns.first()?["text"]);

    // Deuxième colonne : « artistes • album • durée ».
    let runs = columns
        .get(1)
        .and_then(|column| column["text"]["runs"].as_array())
        .cloned()
        .unwrap_or_default();
    let groups: Vec<&[Value]> = runs
        .split(|run| run["text"].as_str().is_some_and(|t| t.trim() == "•"))
        .collect();
    let artists = groups
        .first()
        .map(|group| {
            group
                .iter()
                .filter_map(|run| run["text"].as_str())
                .filter(|name| !matches!(name.trim(), "" | "," | "&" | "et" | "and"))
                .map(|name| name.trim().to_string())
                .collect()
        })
        .unwrap_or_default();
    let album = runs
        .iter()
        .find(|run| page_type(run) == "MUSIC_PAGE_TYPE_ALBUM")
        .and_then(|run| run["text"].as_str())
        .map(str::to_string);
    let duration_ms = groups
        .last()
        .and_then(|group| group.first())
        .and_then(|run| run["text"].as_str())
        .and_then(duration_ms);
    let audio_track = all(item, "musicVideoType")
        .first()
        .and_then(|kind| kind.as_str())
        == Some("MUSIC_VIDEO_TYPE_ATV");
    let cover = all(item, "thumbnails")
        .first()
        .and_then(|list| list.as_array())
        .and_then(|list| list.last())
        .and_then(|thumbnail| thumbnail["url"].as_str())
        .map(covers::square_art);

    Some(Candidate {
        video_id,
        title,
        artists,
        album,
        // La chaîne de la vidéo (« Artiste - Topic ») n'est pas celle de
        // l'artiste : l'oEmbed la donne ensuite.
        channel_id: None,
        channel_name: None,
        duration_ms,
        audio_track,
        official_artist: false,
        cover,
    })
}

/// Résultats d'une recherche YouTube ordinaire, filtre « vidéos ».
pub fn video_results(response: &Value) -> Vec<Candidate> {
    all(response, "videoRenderer")
        .into_iter()
        .filter_map(|video| {
            let video_id = video["videoId"].as_str()?.to_string();
            let owner = &video["ownerText"]["runs"][0];
            let official_artist = video["ownerBadges"].as_array().is_some_and(|badges| {
                badges.iter().any(|badge| {
                    badge["metadataBadgeRenderer"]["style"] == "BADGE_STYLE_TYPE_VERIFIED_ARTIST"
                })
            });
            Some(Candidate {
                cover: Some(covers::youtube(&video_id)),
                video_id,
                title: text(&video["title"]),
                artists: Vec::new(),
                album: None,
                channel_id: owner["navigationEndpoint"]["browseEndpoint"]["browseId"]
                    .as_str()
                    .map(str::to_string),
                channel_name: owner["text"].as_str().map(str::to_string),
                duration_ms: duration_ms(&text(&video["lengthText"])),
                audio_track: false,
                official_artist,
            })
        })
        .collect()
}

/// Une page de playlist YouTube.
#[derive(Debug, Default)]
pub struct PlaylistPage {
    pub name: Option<String>,
    pub total: Option<u32>,
    pub videos: Vec<Candidate>,
    /// Jeton de la page suivante.
    pub next: Option<String>,
}

pub fn playlist_page(response: &Value) -> PlaylistPage {
    let mut videos: Vec<Candidate> = all(response, "lockupViewModel")
        .into_iter()
        .filter_map(lockup_video)
        .collect();
    videos.extend(
        all(response, "playlistVideoRenderer")
            .into_iter()
            .filter_map(legacy_video),
    );

    let header = &response["header"]["playlistHeaderRenderer"];
    let name = response["metadata"]["playlistMetadataRenderer"]["title"]
        .as_str()
        .map(str::to_string)
        .or_else(|| Some(text(&header["title"])).filter(|name| !name.is_empty()));
    let total = Some(text(&header["numVideosText"]))
        .map(|count| {
            count
                .chars()
                .filter(char::is_ascii_digit)
                .collect::<String>()
        })
        .and_then(|digits| digits.parse().ok());
    let next = all(response, "continuationCommand")
        .into_iter()
        .find_map(|command| command["token"].as_str())
        .or_else(|| {
            all(response, "nextContinuationData")
                .into_iter()
                .find_map(|data| data["continuation"].as_str())
        })
        .map(str::to_string);

    PlaylistPage {
        name,
        total,
        videos,
        next,
    }
}

/// Une vidéo au format `lockupViewModel`. Sans durée (vidéo privée ou
/// supprimée, direct), elle est sautée.
fn lockup_video(lockup: &Value) -> Option<Candidate> {
    if lockup["contentType"].as_str() != Some("LOCKUP_CONTENT_TYPE_VIDEO") {
        return None;
    }
    let video_id = lockup["contentId"].as_str()?.to_string();
    let metadata = &lockup["metadata"]["lockupMetadataViewModel"];
    let duration_ms = all(lockup, "thumbnailBadgeViewModel")
        .into_iter()
        .find_map(|badge| badge["text"].as_str().and_then(duration_ms))?;
    let channel = all(&metadata["metadata"], "metadataParts")
        .first()
        .map(|parts| &parts[0]["text"]);
    let channel_name = channel
        .and_then(|text| text["content"].as_str())
        .map(str::to_string);
    let channel_id = channel
        .and_then(|text| all(text, "browseId").first().and_then(|id| id.as_str()))
        .map(str::to_string);
    Some(Candidate {
        cover: Some(covers::youtube(&video_id)),
        video_id,
        title: metadata["title"]["content"].as_str()?.to_string(),
        artists: Vec::new(),
        album: None,
        channel_id,
        channel_name,
        duration_ms: Some(duration_ms),
        audio_track: false,
        official_artist: false,
    })
}

fn legacy_video(video: &Value) -> Option<Candidate> {
    if video["isPlayable"] == false {
        return None;
    }
    let video_id = video["videoId"].as_str()?.to_string();
    let owner = &video["shortBylineText"]["runs"][0];
    let duration_ms = video["lengthSeconds"]
        .as_str()
        .and_then(|seconds| seconds.parse::<u32>().ok())
        .map(|seconds| seconds * 1000)
        .or_else(|| duration_ms(&text(&video["lengthText"])))?;
    Some(Candidate {
        cover: Some(covers::youtube(&video_id)),
        video_id,
        title: text(&video["title"]),
        artists: Vec::new(),
        album: None,
        channel_id: owner["navigationEndpoint"]["browseEndpoint"]["browseId"]
            .as_str()
            .map(str::to_string),
        channel_name: owner["text"].as_str().map(str::to_string),
        duration_ms: Some(duration_ms),
        audio_track: false,
        official_artist: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(text: &str) -> Value {
        serde_json::from_str(text).unwrap()
    }

    #[test]
    fn reads_durations() {
        assert_eq!(duration_ms("3:34"), Some(214_000));
        assert_eq!(duration_ms("1:02:03"), Some(3_723_000));
        assert_eq!(duration_ms("EN DIRECT"), None);
        assert_eq!(duration_ms("251 M lectures"), None);
    }

    #[test]
    fn reads_youtube_music_results() {
        let results = music_results(&fixture(include_str!("fixtures/youtube-music-search.json")));
        assert_eq!(results.len(), 7);
        let first = &results[0];
        assert_eq!(first.video_id, "MYrXK5ek_PQ");
        assert_eq!(first.title, "Hallelujah");
        assert_eq!(first.artists, ["Jeff Buckley"]);
        assert_eq!(first.album.as_deref(), Some("Grace"));
        assert_eq!(first.duration_ms, Some(414_000));
        assert!(first.audio_track);
        assert!(first.cover.as_ref().unwrap().url.contains("=w300-h300-"));
        // « Jeff Buckley et Gary Lucas » : deux artistes.
        assert_eq!(results[1].artists, ["Jeff Buckley", "Gary Lucas"]);
        assert_eq!(results[5].title, "Hallelujah (Made Famous by Jeff Buckley)");
    }

    #[test]
    fn reads_youtube_video_results() {
        let results = video_results(&fixture(include_str!("fixtures/youtube-search.json")));
        assert_eq!(results.len(), 6);
        let first = &results[0];
        assert_eq!(first.video_id, "dQw4w9WgXcQ");
        assert_eq!(first.duration_ms, Some(214_000));
        assert_eq!(first.channel_name.as_deref(), Some("Rick Astley"));
        assert_eq!(
            first.channel_id.as_deref(),
            Some("UCuAXFkgsw1L7xaCfnd5JJOw")
        );
        assert!(first.official_artist);
        assert!(!results[2].official_artist);
    }

    #[test]
    fn reads_a_playlist_page() {
        let page = playlist_page(&fixture(include_str!("fixtures/youtube-playlist.json")));
        assert_eq!(
            page.name.as_deref(),
            Some("Vidéos mises en ligne par Rick Astley")
        );
        assert_eq!(page.total, Some(446));
        assert_eq!(page.videos.len(), 3);
        assert_eq!(page.videos[0].video_id, "685V77JiHCg");
        assert_eq!(page.videos[0].duration_ms, Some(41_000));
        assert_eq!(page.videos[0].channel_name.as_deref(), Some("Rick Astley"));
        assert_eq!(
            page.videos[0].channel_id.as_deref(),
            Some("UCuAXFkgsw1L7xaCfnd5JJOw")
        );
        assert_eq!(page.next.as_deref(), Some("TOKEN-PAGE-2"));
    }

    #[test]
    fn reads_a_continuation_and_the_old_format() {
        let page = playlist_page(&fixture(
            r#"{"onResponseReceivedActions":[{"appendContinuationItemsAction":{"continuationItems":[
                {"playlistVideoRenderer":{"videoId":"dQw4w9WgXcQ","title":{"runs":[{"text":"Never Gonna Give You Up"}]},
                 "lengthSeconds":"213","isPlayable":true,"shortBylineText":{"runs":[{"text":"Rick Astley"}]}}},
                {"playlistVideoRenderer":{"videoId":"xxxxxxxxxxx","title":{"runs":[{"text":"[Vidéo privée]"}]},"isPlayable":false}}
            ]}}]}"#,
        ));
        assert_eq!(page.videos.len(), 1);
        assert_eq!(page.videos[0].duration_ms, Some(213_000));
        assert_eq!(page.next, None);
        assert_eq!(page.total, None);
    }
}
