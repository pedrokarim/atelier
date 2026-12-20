//! Essais réels, ignorés par défaut : ils parlent à YouTube et Spotify.
//! Un seul passage, dans un seul processus, pour que le débit (`gate`)
//! espace toutes les requêtes de 4 s :
//!
//! ```text
//! cargo test sources::live -- --ignored --test-threads=1 --nocapture
//! ```
//!
//! Environ 16 requêtes vers YouTube et 4 vers Spotify en tout. Google bloque
//! l'adresse IP après un balayage : ne pas les lancer en boucle.

use super::gate::{self, Service};
use super::*;

fn show(label: &str, result: &Result<Track, Refusal>) {
    match result {
        Ok(track) => eprintln!(
            "{label}\u{a0}: {} | {:?} | {:?} | {:?} ms | {:?} | {:?}",
            track.title,
            track.video_id,
            track.channel_name,
            track.duration_ms,
            track.artists,
            track.cover.as_ref().map(|cover| &cover.url)
        ),
        Err(refusal) => eprintln!("{label}\u{a0}: refus {refusal:?}"),
    }
    eprintln!(
        "  requêtes YouTube {}, Spotify {}",
        gate::sent(Service::YouTube),
        gate::sent(Service::Spotify)
    );
}

/// WinHTTP garde-t-il le `User-Agent` passé en en-tête (Twitterbot pour la
/// page publique de Spotify) ?
#[test]
#[ignore = "réseau"]
fn live_0_user_agent_header() {
    let response = crate::http::send(
        "GET",
        "https://httpbin.org/user-agent",
        "User-Agent: Twitterbot/1.0\r\n",
        None,
        4096,
        10_000,
    )
    .unwrap();
    let body = String::from_utf8_lossy(&response.body);
    eprintln!("httpbin\u{a0}: {} {body}", response.status);
    assert!(body.contains("\"Twitterbot/1.0\""));
}

#[test]
#[ignore = "réseau"]
fn live_1_youtube_links() {
    let ok = resolve(&parse("https://youtu.be/dQw4w9WgXcQ"));
    show("lien", &ok);
    assert!(ok.unwrap().title.contains("Never Gonna Give You Up"));
    let disabled = resolve(&parse("https://www.youtube.com/watch?v=YTcCVvswQOE"));
    show("intégration interdite", &disabled);
    assert_eq!(disabled, Err(Refusal::EmbedDisabled));
}

#[test]
#[ignore = "réseau"]
fn live_2_words() {
    let found = resolve(&parse("rick astley together forever"));
    show("mots", &found);
    assert!(
        found
            .unwrap()
            .title
            .to_lowercase()
            .contains("together forever")
    );
}

#[test]
#[ignore = "réseau"]
fn live_3_spotify_track() {
    let found = resolve(&parse(
        "https://open.spotify.com/intl-fr/track/4PTG3Z6ehGkBFwjybzWkR8?si=x",
    ));
    show("titre Spotify", &found);
    let track = found.unwrap();
    assert_eq!(track.artists, ["Rick Astley"]);
    // Deuxième fois : le cache répond, aucune requête YouTube.
    let before = gate::sent(Service::YouTube);
    let _ = resolve(&parse("spotify:track:4PTG3Z6ehGkBFwjybzWkR8"));
    assert_eq!(gate::sent(Service::YouTube), before);
}

#[test]
#[ignore = "réseau"]
fn live_4_spotify_playlist() {
    let imported = import(
        &parse("https://open.spotify.com/playlist/37i9dQZF1DX4UtSsGT1Sbe"),
        &|progress| eprintln!("  import {}/{}", progress.done, progress.total),
    )
    .unwrap();
    eprintln!(
        "playlist Spotify\u{a0}: {} | {} titres lus sur {}",
        imported.name,
        imported.tracks.len(),
        imported.total
    );
    assert!(imported.total > imported.tracks.len() as u32);
    for track in imported.tracks.iter().take(2) {
        show(
            &format!("concordance de {}", track.label()),
            &complete(track),
        );
    }
}

#[test]
#[ignore = "réseau"]
fn live_5_youtube_playlist() {
    let imported = import(
        &parse("https://www.youtube.com/playlist?list=UUuAXFkgsw1L7xaCfnd5JJOw"),
        &|progress| eprintln!("  import {}/{}", progress.done, progress.total),
    )
    .unwrap();
    eprintln!(
        "playlist YouTube\u{a0}: {} | {} vidéos lues sur {}",
        imported.name,
        imported.tracks.len(),
        imported.total
    );
    assert!(imported.tracks.len() > 100);
    assert!(imported.tracks.iter().all(Track::playable));
}

#[test]
#[ignore = "réseau"]
fn live_6_covers() {
    let dir = std::env::temp_dir().join(format!("atelier-live-covers-{}", std::process::id()));
    for cover in [
        covers::youtube("dQw4w9WgXcQ"),
        covers::square_art(
            "https://yt3.googleusercontent.com/8o88mt9VVOkYb7BwAsH5RMf3S5iaTWm-9L9ONf64YbEUTK_cwlITcW-M9-wwzcZrCosGkyHA3xIxI0c=w120-h120-l90-rj",
        ),
        Cover {
            url:
                "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e0215ebbedaacef61af244262a8"
                    .into(),
            width: 300,
            height: 300,
            file: None,
        },
    ] {
        let name = covers::fetch(&cover, &dir);
        let size = name
            .as_ref()
            .and_then(|name| std::fs::metadata(dir.join(name)).ok())
            .map(|meta| meta.len());
        eprintln!(
            "pochette {}\u{a0}: {}, {size:?} octets",
            cover.url,
            dir.join(name.unwrap()).display()
        );
    }
}
