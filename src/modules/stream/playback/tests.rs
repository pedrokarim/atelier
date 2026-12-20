//! Ce que fait l'hôte quand le lecteur parle : prise de main, reprise,
//! fin, erreurs, durée réelle trop longue.

use super::*;
use crate::modules::stream::queue::model::{Channel, Outcome};
use crate::modules::stream::queue::tests::{library, playlist, track, viewer};
use crate::modules::stream::rules::Rank;

fn beat_of(player: &str, video: &str, duration_ms: f64) -> Beat {
    Beat {
        player_id: player.into(),
        state: PlayerState::Playing,
        position_ms: 1000.0,
        duration_ms,
        volume: Some(50),
        video_id: Some(video.into()),
    }
}

fn load_of(fx: &Effects) -> Option<String> {
    fx.player.iter().rev().find_map(|command| match command {
        PlayerCommand::Load { video_id, .. } => Some(video_id.clone()),
        _ => None,
    })
}

#[test]
fn a_player_that_opens_takes_over_and_starts_the_music() {
    let mut library = library();
    let rules = Rules::default();
    library.enqueue(
        &rules,
        track("a"),
        viewer("un", Rank::Viewer),
        Channel::Chat,
        0,
    );
    let mut fx = Effects::default();
    connect(&mut library, &rules, "obs", 0, &mut fx);
    assert_eq!(fx.player[0], PlayerCommand::Volume { volume: 50 });
    assert_eq!(load_of(&fx).as_deref(), Some("a"));
    assert!(library.link.connected(5_999));
    assert!(!library.link.connected(6_000));

    // Un deuxième lecteur reprend le titre où il en était.
    library.now.as_mut().unwrap().position_ms = 42_000;
    let mut fx = Effects::default();
    connect(&mut library, &rules, "autre", 1_000, &mut fx);
    assert_eq!(
        fx.player.last(),
        Some(&PlayerCommand::Load {
            video_id: "a".into(),
            start_ms: 42_000
        })
    );
    // L'ancien lecteur ne commande plus.
    let mut fx = Effects::default();
    ended(&mut library, &rules, "obs", "a", 2_000, &mut fx);
    assert!(fx.history.is_empty());
}

#[test]
fn every_transition_goes_through_play_next() {
    let mut library = library();
    let rules = Rules::default();
    playlist(&mut library, &["p"], false);
    library.enqueue(
        &rules,
        track("a"),
        viewer("un", Rank::Viewer),
        Channel::Chat,
        0,
    );
    library.enqueue(
        &rules,
        track("b"),
        viewer("deux", Rank::Viewer),
        Channel::Chat,
        0,
    );
    let mut fx = Effects::default();
    connect(&mut library, &rules, "obs", 0, &mut fx);

    let mut fx = Effects::default();
    ended(&mut library, &rules, "obs", "a", 1, &mut fx);
    assert_eq!(load_of(&fx).as_deref(), Some("b"));
    assert_eq!(fx.history[0].outcome, Outcome::Completed);

    let mut fx = Effects::default();
    skip(&mut library, &rules, Actor::Streamer, 2, &mut fx);
    assert_eq!(
        load_of(&fx).as_deref(),
        Some("p"),
        "la playlist prend le relais"
    );

    // Une fin annoncée pour une autre vidéo est ignorée.
    let mut fx = Effects::default();
    ended(&mut library, &rules, "obs", "b", 3, &mut fx);
    assert!(fx.player.is_empty());
}

#[test]
fn a_player_error_skips_tells_the_chat_and_marks_the_playlist_title() {
    let mut library = library();
    let rules = Rules::default();
    let id = playlist(&mut library, &["p", "q"], false);
    let mut fx = Effects::default();
    connect(&mut library, &rules, "obs", 0, &mut fx);
    let mut fx = Effects::default();
    failed(&mut library, &rules, "obs", "p", 150, 1, &mut fx);
    assert_eq!(load_of(&fx).as_deref(), Some("q"));
    assert!(fx.chat[0].contains("erreur 150"));
    assert_eq!(fx.history[0].outcome, Outcome::Failed { player_error: 150 });
    let list = library.playlists.get(id).unwrap();
    assert_eq!(
        list.items[0].track.lookup,
        Lookup::Unplayable { player_error: 150 }
    );
    assert_eq!(library.link.last_error.as_ref().unwrap().code, 150);

    // Au tour suivant, le titre fautif est sauté.
    let mut fx = Effects::default();
    ended(&mut library, &rules, "obs", "q", 2, &mut fx);
    assert_eq!(load_of(&fx).as_deref(), Some("q"));
}

#[test]
fn a_request_longer_than_allowed_is_skipped_when_the_player_reads_its_duration() {
    let mut library = library();
    let rules = Rules::default();
    library.enqueue(
        &rules,
        track("a"),
        viewer("un", Rank::Viewer),
        Channel::Chat,
        0,
    );
    library.requests[0].track.duration_ms = None;
    let mut fx = Effects::default();
    connect(&mut library, &rules, "obs", 0, &mut fx);

    // Battement d'une vidéo précédente : sa durée ne compte pas.
    let mut fx = Effects::default();
    beat(
        &mut library,
        &rules,
        &beat_of("obs", "autre", 900_000.0),
        100,
        &mut fx,
    );
    assert!(fx.chat.is_empty());

    let mut fx = Effects::default();
    beat(
        &mut library,
        &rules,
        &beat_of("obs", "a", 432_000.0),
        200,
        &mut fx,
    );
    assert_eq!(
        fx.chat,
        ["«\u{a0}Titre a\u{a0}» est passé. Titre trop long (7:12, 6:00 au plus)."]
    );
    assert_eq!(fx.history[0].outcome, Outcome::Skipped { by: None });
    assert_eq!(fx.player.last(), Some(&PlayerCommand::Stop));
}

#[test]
fn positions_are_published_at_most_every_five_seconds() {
    let mut library = library();
    let rules = Rules::default();
    playlist(&mut library, &["p"], false);
    let mut fx = Effects::default();
    connect(&mut library, &rules, "obs", 0, &mut fx);
    let mut fx = Effects::default();
    beat(
        &mut library,
        &rules,
        &beat_of("obs", "p", 180_000.0),
        1_000,
        &mut fx,
    );
    assert!(fx.live, "premier battement : état et durée changent");
    library.link.last_published = 1_000;
    let mut fx = Effects::default();
    beat(
        &mut library,
        &rules,
        &beat_of("obs", "p", 180_000.0),
        3_000,
        &mut fx,
    );
    assert!(!fx.live);
    let mut fx = Effects::default();
    beat(
        &mut library,
        &rules,
        &beat_of("obs", "p", 180_000.0),
        6_000,
        &mut fx,
    );
    assert!(fx.live);
}

#[test]
fn commands_serialize_as_the_player_expects() {
    let load = serde_json::json!(PlayerCommand::Load {
        video_id: "a".into(),
        start_ms: 5
    });
    assert_eq!(
        load,
        serde_json::json!({ "action": "load", "videoId": "a", "startMs": 5 })
    );
    assert_eq!(
        serde_json::json!(PlayerCommand::Standby),
        serde_json::json!({ "action": "standby" })
    );
}

#[test]
fn a_long_title_added_by_the_broadcaster_keeps_playing() {
    let mut library = library();
    let rules = Rules::default();
    library.enqueue(
        &rules,
        track("a"),
        viewer("chaine", Rank::Broadcaster),
        Channel::Streamer,
        0,
    );
    library.requests[0].track.duration_ms = None;
    let mut fx = Effects::default();
    connect(&mut library, &rules, "obs", 0, &mut fx);
    let mut fx = Effects::default();
    beat(
        &mut library,
        &rules,
        &beat_of("obs", "a", 432_000.0),
        200,
        &mut fx,
    );
    assert!(fx.chat.is_empty());
    assert!(fx.history.is_empty());
    assert_eq!(
        library
            .now
            .as_ref()
            .and_then(|now| now.track.video_id.as_deref()),
        Some("a")
    );
}

#[test]
fn a_passing_player_error_keeps_the_playlist_title_playable() {
    let mut library = library();
    let rules = Rules::default();
    let id = playlist(&mut library, &["p", "q"], false);
    let mut fx = Effects::default();
    connect(&mut library, &rules, "obs", 0, &mut fx);
    let mut fx = Effects::default();
    failed(&mut library, &rules, "obs", "p", 5, 1, &mut fx);
    assert_eq!(load_of(&fx).as_deref(), Some("q"));
    let list = library.playlists.get(id).unwrap();
    assert_eq!(list.items[0].track.lookup, Lookup::Resolved);
}
