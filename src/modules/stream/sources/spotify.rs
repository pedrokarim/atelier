//! Spotify sans clé : la page embed (`__NEXT_DATA__`) donne un titre, une
//! playlist ou un album ; la page publique lue en `Twitterbot/1.0` sert de
//! repli pour un titre, et la même page lue sans navigateur donne le nombre
//! de titres d'une playlist (`initialState`, en base64).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;

use super::super::track::{Cover, Lookup, Track, TrackOrigin};
use super::gate::{self, BROWSER, Service};
use super::{Refusal, covers};

/// Ce que la page embed lit d'une playlist ; au-delà, il faut l'API.
pub const EMBED_LIMIT: usize = 100;

/// Un titre lu chez Spotify.
#[derive(Debug, Clone, PartialEq)]
pub struct Song {
    pub id: String,
    pub title: String,
    pub artists: Vec<String>,
    pub duration_ms: u32,
    pub cover: Option<Cover>,
}

impl Song {
    /// Le titre importé, à chercher sur YouTube plus tard.
    pub fn pending(self) -> Track {
        Track {
            video_id: None,
            title: self.title,
            artists: self.artists,
            channel_id: None,
            channel_name: None,
            duration_ms: Some(self.duration_ms),
            cover: self.cover,
            origin: TrackOrigin::Spotify {
                track_id: self.id,
                duration_ms: self.duration_ms,
            },
            lookup: Lookup::Pending,
        }
    }
}

/// Une playlist ou un album lu par la page embed.
#[derive(Debug, Clone, PartialEq)]
pub struct List {
    pub name: String,
    pub songs: Vec<Song>,
}

fn page(url: &str, agent: Option<&str>) -> Result<String, Refusal> {
    let headers = match agent {
        Some(agent) => format!("Accept: text/html\r\nUser-Agent: {agent}\r\n"),
        None => "Accept: text/html\r\n".to_string(),
    };
    let response = gate::send(Service::Spotify, "GET", url, &headers, None)?;
    match response.status {
        200 => Ok(String::from_utf8_lossy(&response.body).into_owned()),
        400 | 404 => Err(Refusal::NotFound),
        status => Err(Refusal::Unavailable(format!("Spotify a répondu {status}"))),
    }
}

/// Le titre `id`, par la page embed, ou par la page publique si le format
/// de la première a changé.
pub fn song(id: &str) -> Result<Song, Refusal> {
    let embed = page(
        &format!("https://open.spotify.com/embed/track/{id}"),
        Some(BROWSER),
    )?;
    if let Some(song) = entity(&embed).and_then(|entity| embed_song(&entity, id)) {
        return Ok(song);
    }
    let public = page(
        &format!("https://open.spotify.com/track/{id}"),
        Some("Twitterbot/1.0"),
    )?;
    page_song(&public, id).ok_or(Refusal::NotFound)
}

/// Une playlist (`kind` = `playlist`) ou un album (`album`), et le nombre de
/// titres annoncé.
pub fn list(kind: &str, id: &str) -> Result<(List, u32), Refusal> {
    let embed = page(
        &format!("https://open.spotify.com/embed/{kind}/{id}"),
        Some(BROWSER),
    )?;
    let list = entity(&embed)
        .and_then(|entity| embed_list(&entity))
        .ok_or_else(|| Refusal::Unavailable("page Spotify illisible".into()))?;
    let mut total = list.songs.len() as u32;
    if kind == "playlist" && list.songs.len() >= EMBED_LIMIT {
        // Sans navigateur annoncé, la page publique contient le total.
        if let Ok(public) = page(&format!("https://open.spotify.com/playlist/{id}"), None) {
            total = playlist_total(&public).unwrap_or(total).max(total);
        }
    }
    Ok((list, total))
}

/// Le contenu d'une balise `<script id="…">`.
fn script<'a>(html: &'a str, id: &str) -> Option<&'a str> {
    let start = html.find(&format!("<script id=\"{id}\""))?;
    let body = start + html[start..].find('>')? + 1;
    let end = body + html[body..].find("</script>")?;
    Some(html[body..end].trim())
}

/// `props.pageProps.state.data.entity` de la page embed.
pub fn entity(html: &str) -> Option<Value> {
    let data: Value = serde_json::from_str(script(html, "__NEXT_DATA__")?).ok()?;
    let entity = data["props"]["pageProps"]["state"]["data"]["entity"].clone();
    entity.is_object().then_some(entity)
}

fn images(entity: &Value) -> Vec<(String, u16, u16)> {
    let size = |value: &Value| value.as_u64().unwrap_or(0).min(u16::MAX.into()) as u16;
    let mut out: Vec<(String, u16, u16)> = Vec::new();
    for image in entity["visualIdentity"]["image"]
        .as_array()
        .into_iter()
        .flatten()
    {
        if let Some(url) = image["url"].as_str() {
            out.push((
                url.into(),
                size(&image["maxWidth"]),
                size(&image["maxHeight"]),
            ));
        }
    }
    for source in entity["coverArt"]["sources"]
        .as_array()
        .into_iter()
        .flatten()
    {
        if let Some(url) = source["url"].as_str() {
            // Taille absente : la pochette par défaut de Spotify fait 300 px.
            let width = Some(size(&source["width"]))
                .filter(|w| *w > 0)
                .unwrap_or(300);
            out.push((url.into(), width, width));
        }
    }
    out
}

fn embed_song(entity: &Value, id: &str) -> Option<Song> {
    let title = entity["name"].as_str().or(entity["title"].as_str())?;
    let artists: Vec<String> = entity["artists"]
        .as_array()?
        .iter()
        .filter_map(|artist| artist["name"].as_str().map(str::to_string))
        .collect();
    Some(Song {
        id: id.to_string(),
        title: title.to_string(),
        artists,
        duration_ms: u32::try_from(entity["duration"].as_u64()?).ok()?,
        cover: covers::spotify(&images(entity)),
    })
}

fn embed_list(entity: &Value) -> Option<List> {
    // Un album a une pochette pour tous ses titres ; une playlist n'en a
    // aucune par titre.
    let cover = (entity["type"] == "album")
        .then(|| covers::spotify(&images(entity)))
        .flatten();
    let songs = entity["trackList"]
        .as_array()?
        .iter()
        .filter_map(|item| {
            let id = item["uri"].as_str()?.strip_prefix("spotify:track:")?;
            // shortcut: artistes coupés aux virgules (« Tyler, The Creator »
            // donne deux noms), lire `artists` si la page embed le donne un jour.
            let artists = item["subtitle"]
                .as_str()
                .unwrap_or("")
                .split(", ")
                .map(|name| name.trim().replace('\u{a0}', " "))
                .filter(|name| !name.is_empty())
                .collect();
            Some(Song {
                id: id.to_string(),
                title: item["title"].as_str()?.to_string(),
                artists,
                duration_ms: u32::try_from(item["duration"].as_u64()?).ok()?,
                cover: cover.clone(),
            })
        })
        .collect();
    Some(List {
        name: entity["name"].as_str().unwrap_or("Spotify").to_string(),
        songs,
    })
}

/// Valeurs d'une balise `<meta property|name="…" content="…">`.
fn meta(html: &str, name: &str) -> Vec<String> {
    let mut out = Vec::new();
    for marker in [format!("property=\"{name}\""), format!("name=\"{name}\"")] {
        let mut rest = html;
        while let Some(index) = rest.find(&marker) {
            let tag_start = rest[..index].rfind('<').unwrap_or(0);
            let tag_end = index + rest[index..].find('>').unwrap_or(rest.len() - index);
            let tag = &rest[tag_start..tag_end];
            if let Some(content) = tag
                .split("content=\"")
                .nth(1)
                .and_then(|c| c.split('"').next())
            {
                out.push(unescape(content));
            }
            rest = &rest[tag_end..];
        }
    }
    out
}

fn unescape(text: &str) -> String {
    text.replace("&quot;", "\"")
        .replace("&#x27;", "'")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
}

/// Repli : balises `og:` et `music:` de la page publique.
fn page_song(html: &str, id: &str) -> Option<Song> {
    let title = meta(html, "og:title").into_iter().next()?;
    let artists = meta(html, "music:musician_description");
    let seconds: u32 = meta(html, "music:duration").first()?.parse().ok()?;
    let cover = meta(html, "og:image").into_iter().next().map(|url| Cover {
        url,
        width: 640,
        height: 640,
        file: None,
    });
    (!artists.is_empty()).then(|| Song {
        id: id.to_string(),
        title,
        artists,
        duration_ms: seconds * 1000,
        cover,
    })
}

/// `totalCount` de la playlist, dans le bloc `initialState` en base64.
pub fn playlist_total(html: &str) -> Option<u32> {
    let bytes = STANDARD.decode(script(html, "initialState")?).ok()?;
    let state: Value = serde_json::from_slice(&bytes).ok()?;
    state["entities"]["items"]
        .as_object()?
        .values()
        .find_map(|item| item["content"]["totalCount"].as_u64())
        .and_then(|total| u32::try_from(total).ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_track_from_the_embed_page() {
        let entity = entity(include_str!("fixtures/spotify-embed-track.html")).unwrap();
        let song = embed_song(&entity, "4PTG3Z6ehGkBFwjybzWkR8").unwrap();
        assert_eq!(song.title, "Never Gonna Give You Up");
        assert_eq!(song.artists, ["Rick Astley"]);
        assert_eq!(song.duration_ms, 213_573);
        let cover = song.cover.unwrap();
        assert_eq!(cover.width, 300);
        assert!(
            cover
                .url
                .ends_with("ab67616d00001e0215ebbedaacef61af244262a8")
        );
    }

    #[test]
    fn falls_back_on_the_public_page() {
        let song = page_song(
            include_str!("fixtures/spotify-page-track.html"),
            "4PTG3Z6ehGkBFwjybzWkR8",
        )
        .unwrap();
        assert_eq!(song.title, "Never Gonna Give You Up");
        assert_eq!(song.artists, ["Rick Astley"]);
        assert_eq!(song.duration_ms, 214_000);
        assert_eq!(song.cover.unwrap().width, 640);
    }

    #[test]
    fn reads_a_playlist_and_its_total() {
        let entity = entity(include_str!("fixtures/spotify-embed-playlist.html")).unwrap();
        let list = embed_list(&entity).unwrap();
        assert_eq!(list.name, "All Out 80s");
        assert_eq!(list.songs.len(), 3);
        assert!(list.songs.iter().all(|song| song.cover.is_none()));
        assert_eq!(
            playlist_total(include_str!("fixtures/spotify-page-playlist.html")),
            Some(150)
        );
    }

    #[test]
    fn album_tracks_share_the_album_cover() {
        let entity = entity(include_str!("fixtures/spotify-embed-album.html")).unwrap();
        let list = embed_list(&entity).unwrap();
        assert_eq!(list.name, "Whenever You Need Somebody");
        assert_eq!(list.songs[0].id, "4PTG3Z6ehGkBFwjybzWkR8");
        assert_eq!(list.songs[0].artists, ["Rick Astley"]);
        assert_eq!(list.songs[0].duration_ms, 213_573);
        assert_eq!(list.songs[0].cover.as_ref().unwrap().width, 300);
        let track = list.songs[0].clone().pending();
        assert_eq!(track.lookup, Lookup::Pending);
        assert!(!track.playable());
    }

    #[test]
    fn splits_artists_of_a_playlist_track() {
        let entity: Value = serde_json::from_str(
            r#"{"type":"playlist","name":"P","trackList":[
                {"uri":"spotify:track:3h5T5JypYU7huFiVYhv1dr","title":"BbY WOW",
                 "subtitle":"KAROL G, Judeline, rusowsky","duration":225834},
                {"uri":"spotify:local:abc","title":"Fichier local","subtitle":"","duration":1000}
            ]}"#,
        )
        .unwrap();
        let list = embed_list(&entity).unwrap();
        assert_eq!(list.songs.len(), 1);
        assert_eq!(list.songs[0].artists, ["KAROL G", "Judeline", "rusowsky"]);
    }
}
