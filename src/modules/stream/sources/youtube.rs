//! Requêtes vers YouTube : oEmbed (titre, chaîne, intégration autorisée),
//! recherches InnerTube sans clé, pages de playlist.

use serde_json::{Value, json};

use super::gate::{self, BROWSER, Service};
use super::innertube::{self, PlaylistPage};
use super::matching::Candidate;
use super::{Progress, Refusal};

const MUSIC_CLIENT: (&str, &str) = ("WEB_REMIX", "1.20251210.01.00");
const WEB_CLIENT: (&str, &str) = ("WEB", "2.20251215.01.00");
/// Filtres « titres » (YouTube Music) et « vidéos » (YouTube).
const SONGS_FILTER: &str = "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D";
const VIDEOS_FILTER: &str = "EgIQAQ%3D%3D";
/// 50 pages de 100 vidéos.
const MAX_PAGES: usize = 50;

fn headers(extra: &str) -> String {
    format!("User-Agent: {BROWSER}\r\nAccept-Language: fr-FR,fr;q=0.9\r\n{extra}")
}

/// Ce que l'oEmbed dit d'une vidéo.
#[derive(Debug, Clone, PartialEq)]
pub struct Embed {
    pub title: String,
    pub channel_name: Option<String>,
    /// Seulement quand l'adresse de la chaîne est en `/channel/UC…`.
    pub channel_id: Option<String>,
}

/// Vérifie qu'une vidéo existe, est publique et s'intègre hors de YouTube.
pub fn oembed(video_id: &str) -> Result<Embed, Refusal> {
    let url = format!(
        "https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D{video_id}"
    );
    let response = gate::send(
        Service::YouTube,
        "GET",
        &url,
        &headers("Accept: application/json\r\n"),
        None,
    )?;
    read_oembed(response.status, &response.body)
}

fn read_oembed(status: u32, body: &[u8]) -> Result<Embed, Refusal> {
    match status {
        200 => {}
        401 => return Err(Refusal::EmbedDisabled),
        403 => return Err(Refusal::Private),
        404 => return Err(Refusal::Deleted),
        400 => return Err(Refusal::Invalid),
        status => {
            return Err(Refusal::Unavailable(format!(
                "oEmbed de YouTube a répondu {status}"
            )));
        }
    }
    let value: Value = serde_json::from_slice(body)
        .map_err(|_| Refusal::Unavailable("oEmbed de YouTube illisible".into()))?;
    let author_url = value["author_url"].as_str().unwrap_or("");
    Ok(Embed {
        title: value["title"]
            .as_str()
            .ok_or_else(|| Refusal::Unavailable("oEmbed de YouTube sans titre".into()))?
            .to_string(),
        channel_name: value["author_name"].as_str().map(str::to_string),
        channel_id: author_url
            .split_once("/channel/")
            .map(|(_, id)| id.trim_end_matches('/').to_string()),
    })
}

fn innertube(
    host: &str,
    endpoint: &str,
    client: (&str, &str),
    payload: Value,
) -> Result<Value, Refusal> {
    let mut body = json!({
        "context": { "client": { "clientName": client.0, "clientVersion": client.1, "hl": "fr", "gl": "FR" } }
    });
    if let (Some(body), Value::Object(payload)) = (body.as_object_mut(), payload) {
        body.extend(payload);
    }
    let response = gate::send(
        Service::YouTube,
        "POST",
        &format!("https://{host}/youtubei/v1/{endpoint}?prettyPrint=false"),
        &headers("Content-Type: application/json\r\nAccept: application/json\r\n"),
        Some(body.to_string().as_bytes()),
    )?;
    gate::json(Service::YouTube, &response)
}

/// Recherche YouTube Music, filtre « titres ».
pub fn search_music(query: &str) -> Result<Vec<Candidate>, Refusal> {
    let response = innertube(
        "music.youtube.com",
        "search",
        MUSIC_CLIENT,
        json!({ "query": query, "params": SONGS_FILTER }),
    )?;
    Ok(innertube::music_results(&response))
}

/// Recherche YouTube ordinaire, filtre « vidéos ».
pub fn search_videos(query: &str) -> Result<Vec<Candidate>, Refusal> {
    let response = innertube(
        "www.youtube.com",
        "search",
        WEB_CLIENT,
        json!({ "query": query, "params": VIDEOS_FILTER }),
    )?;
    Ok(innertube::video_results(&response))
}

/// Toutes les pages d'une playlist : son nom, le nombre de vidéos annoncé
/// et les vidéos lisibles.
pub fn playlist(
    list_id: &str,
    progress: &dyn Fn(Progress),
) -> Result<(String, u32, Vec<Candidate>), Refusal> {
    let first = innertube(
        "www.youtube.com",
        "browse",
        WEB_CLIENT,
        json!({ "browseId": format!("VL{list_id}") }),
    )?;
    if first["alerts"].is_array() && innertube::playlist_page(&first).videos.is_empty() {
        // Playlist privée ou inexistante : YouTube répond par une alerte.
        return Err(Refusal::Private);
    }
    let PlaylistPage {
        name,
        total,
        mut videos,
        mut next,
    } = innertube::playlist_page(&first);
    let total = total.unwrap_or(0);
    let report = |count: usize| {
        progress(Progress {
            done: count as u32,
            total: total.max(count as u32),
        })
    };
    report(videos.len());

    for _ in 1..MAX_PAGES {
        let Some(token) = next.take() else { break };
        let page = innertube::playlist_page(&innertube(
            "www.youtube.com",
            "browse",
            WEB_CLIENT,
            json!({ "continuation": token }),
        )?);
        if page.videos.is_empty() {
            break;
        }
        videos.extend(page.videos);
        next = page.next;
        report(videos.len());
    }

    let name = name.unwrap_or_else(|| "Playlist YouTube".into());
    Ok((name, total.max(videos.len() as u32), videos))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_oembed_answers() {
        let body =
            br#"{"title":"Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
            "author_name":"Rick Astley","author_url":"https://www.youtube.com/@RickAstleyYT",
            "type":"video","thumbnail_url":"https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"}"#;
        let embed = read_oembed(200, body).unwrap();
        assert_eq!(embed.channel_name.as_deref(), Some("Rick Astley"));
        assert_eq!(embed.channel_id, None);
        let topic = br#"{"title":"Hallelujah","author_name":"Jeff Buckley - Topic",
            "author_url":"https://www.youtube.com/channel/UCxxxxxxxxxxxxxxxxxxxxxx"}"#;
        assert_eq!(
            read_oembed(200, topic).unwrap().channel_id.as_deref(),
            Some("UCxxxxxxxxxxxxxxxxxxxxxx")
        );
    }

    #[test]
    fn maps_oembed_refusals() {
        assert_eq!(
            read_oembed(401, b"Unauthorized"),
            Err(Refusal::EmbedDisabled)
        );
        assert_eq!(read_oembed(403, b"Forbidden"), Err(Refusal::Private));
        assert_eq!(read_oembed(404, b"Not Found"), Err(Refusal::Deleted));
        assert_eq!(read_oembed(400, b"Bad Request"), Err(Refusal::Invalid));
        assert!(matches!(
            read_oembed(500, b""),
            Err(Refusal::Unavailable(_))
        ));
    }
}
