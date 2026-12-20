//! L'ordre de la file, les playlists qui bouclent, les réglages des
//! demandes et l'historique, sans disque ni réseau. Les règles d'admission
//! sont essayées dans dmit.rs.

use super::model::{Channel, ItemSource, Outcome, PlaylistItem, Requester, Source};
use super::playlist::Rng;
use super::*;
use crate::modules::stream::rules::{AfterPlay, InsertAt, Rank, Rules};
use crate::modules::stream::track::{Lookup, Track, TrackOrigin};

pub fn track(video: &str) -> Track {
    Track {
        video_id: Some(video.to_string()),
        title: format!("Titre {video}"),
        artists: Vec::new(),
        channel_id: Some(format!("chaine-{video}")),
        channel_name: Some(format!("Chaîne {video}")),
        duration_ms: Some(180_000),
        cover: None,
        origin: TrackOrigin::YouTube,
        lookup: Lookup::Resolved,
    }
}

pub fn viewer(login: &str, rank: Rank) -> Requester {
    Requester {
        user_id: format!("id-{login}"),
        login: login.to_string(),
        display_name: login.to_string(),
        rank,
    }
}

pub fn library() -> Library {
    Library {
        open: true,
        rng: Rng::seeded(7),
        ..Library::default()
    }
}

pub fn add(library: &mut Library, rules: &Rules, video: &str, login: &str, now: i64) -> usize {
    library.enqueue(
        rules,
        track(video),
        viewer(login, Rank::Viewer),
        Channel::Chat,
        now,
    )
}

fn order(library: &Library) -> Vec<String> {
    library
        .requests
        .iter()
        .map(|request| request.track.video_id.clone().unwrap())
        .collect()
}

fn playing(library: &Library) -> Option<String> {
    library
        .now
        .as_ref()
        .and_then(|now| now.track.video_id.clone())
}

/// Une playlist active de `videos`, rendue par son identifiant.
pub fn playlist(library: &mut Library, videos: &[&str], shuffle: bool) -> u32 {
    let id = library.playlists.create("Fond");
    for video in videos {
        let item_id = library.playlists.next_item_id();
        let Library { playlists, rng, .. } = library;
        let list = playlists.get_mut(id).unwrap();
        list.shuffle = shuffle;
        list.add(
            PlaylistItem {
                id: item_id,
                track: track(video),
                added_at: 0,
                source: ItemSource::Streamer,
            },
            rng,
        );
    }
    library.playlists.active = Some(id);
    id
}

#[test]
fn requests_placed_in_front_keep_their_arrival_order() {
    let mut library = library();
    let back = Rules::default();
    let front = Rules {
        insert_at: InsertAt::Front,
        ..Rules::default()
    };
    add(&mut library, &back, "a", "un", 0);
    add(&mut library, &back, "b", "deux", 0);
    add(&mut library, &front, "c", "trois", 0);
    add(&mut library, &front, "d", "quatre", 0);
    assert_eq!(order(&library), ["c", "d", "a", "b"]);

    // `!promote` : derrière les demandes déjà en tête.
    let b = library.requests[3].id;
    assert_eq!(requests::promote(&mut library.requests, b), Some(2));
    assert_eq!(order(&library), ["c", "d", "b", "a"]);
}

#[test]
fn a_moved_request_takes_the_priority_of_its_new_place() {
    let mut library = library();
    let front = Rules {
        insert_at: InsertAt::Front,
        ..Rules::default()
    };
    add(&mut library, &front, "a", "un", 0);
    add(&mut library, &Rules::default(), "b", "deux", 0);
    let a = library.requests[0].id;
    assert!(requests::move_to(&mut library.requests, a, 2));
    assert_eq!(order(&library), ["b", "a"]);
    assert!(!library.requests[1].priority);
    assert!(!requests::move_to(&mut library.requests, 999, 1));
}

#[test]
fn the_queue_always_plays_before_the_playlist_which_loops_forever() {
    let mut library = library();
    let rules = Rules::default();
    playlist(&mut library, &["p1", "p2", "p3"], false);
    add(&mut library, &rules, "r1", "un", 0);

    let mut played = Vec::new();
    for round in 0..8 {
        library.advance(&rules, Outcome::Completed, round);
        played.push(playing(&library).unwrap());
        if round == 2 {
            // Une demande au milieu passe avant la suite de la playlist.
            add(&mut library, &rules, "r2", "deux", round);
        }
    }
    assert_eq!(played, ["r1", "p1", "p2", "r2", "p3", "p1", "p2", "p3"]);
    assert_eq!(library.history.entries().count(), 7);
}

#[test]
fn a_shuffled_playlist_plays_every_title_once_per_round_in_a_new_order() {
    let mut library = library();
    let rules = Rules::default();
    let videos = ["a", "b", "c", "d", "e", "f"];
    playlist(&mut library, &videos, true);
    let mut rounds: Vec<Vec<String>> = Vec::new();
    for _ in 0..4 {
        let mut round = Vec::new();
        for _ in 0..videos.len() {
            library.advance(&rules, Outcome::Completed, 0);
            round.push(playing(&library).unwrap());
        }
        let mut sorted = round.clone();
        sorted.sort();
        assert_eq!(sorted, videos, "chaque titre une fois par tour");
        if let Some(previous) = rounds.last() {
            assert_ne!(previous.last(), round.first(), "pas deux fois de suite");
        }
        rounds.push(round);
    }
    assert!(
        rounds.windows(2).any(|pair| pair[0] != pair[1]),
        "un nouvel ordre à chaque tour"
    );
}

#[test]
fn unplayable_and_pending_titles_are_skipped_without_stopping_the_music() {
    let mut library = library();
    let rules = Rules::default();
    let id = playlist(&mut library, &["a", "b", "c"], false);
    let list = library.playlists.get_mut(id).unwrap();
    list.items[0].track.lookup = Lookup::Unplayable { player_error: 150 };
    list.items[1].track.lookup = Lookup::Pending;
    library.advance(&rules, Outcome::Completed, 0);
    assert_eq!(playing(&library).as_deref(), Some("c"));
    library.advance(&rules, Outcome::Completed, 0);
    assert_eq!(playing(&library).as_deref(), Some("c"));

    // Plus rien de jouable : la lecture s'arrête au lieu de tourner sans fin.
    library.playlists.get_mut(id).unwrap().items[2].track.lookup = Lookup::Pending;
    library.advance(&rules, Outcome::Completed, 0);
    assert_eq!(playing(&library), None);
}

#[test]
fn the_cursor_returns_to_zero_and_the_view_points_at_the_next_title() {
    let mut library = library();
    let rules = Rules::default();
    let id = playlist(&mut library, &["a", "b"], false);
    library.advance(&rules, Outcome::Completed, 0);
    assert_eq!(library.playlists.get(id).unwrap().next_index(), 1);
    library.advance(&rules, Outcome::Completed, 0);
    let list = library.playlists.get(id).unwrap();
    assert_eq!((list.cursor, list.next_index()), (0, 0));
    assert_eq!(
        library
            .up_next(&rules)
            .and_then(|t| t.video_id.clone())
            .as_deref(),
        Some("a")
    );
}

#[test]
fn requeue_puts_a_finished_request_back_at_the_end_but_not_a_skipped_one() {
    let mut library = library();
    let rules = Rules {
        after_play: AfterPlay::Requeue,
        ..Rules::default()
    };
    add(&mut library, &rules, "a", "un", 0);
    add(&mut library, &rules, "b", "deux", 0);
    library.advance(&rules, Outcome::Completed, 0);
    library.advance(&rules, Outcome::Completed, 1);
    assert_eq!(playing(&library).as_deref(), Some("b"));
    assert_eq!(order(&library), ["a"]);
    library.advance(&rules, Outcome::Skipped { by: None }, 2);
    assert_eq!(playing(&library).as_deref(), Some("a"));
    assert!(order(&library).is_empty());
}

#[test]
fn a_permanent_request_joins_the_active_playlist_once_played() {
    let mut library = library();
    let rules = Rules {
        persist_requests: true,
        ..Rules::default()
    };
    let id = playlist(&mut library, &["p"], false);
    add(&mut library, &rules, "a", "un", 0);
    add(&mut library, &rules, "b", "deux", 0);
    library.advance(&rules, Outcome::Completed, 0);
    library.advance(&rules, Outcome::Completed, 1);
    library.advance(&rules, Outcome::Skipped { by: None }, 2);
    let items = &library.playlists.get(id).unwrap().items;
    let videos: Vec<_> = items
        .iter()
        .map(|item| item.track.video_id.clone().unwrap())
        .collect();
    assert_eq!(videos, ["p", "a"], "jouée jusqu'au bout seulement");
    assert!(
        matches!(&items[1].source, ItemSource::Request { requester } if requester.login == "un")
    );
    // Déjà dans la playlist : pas de doublon.
    assert!(library.keep(&track("a"), None, None, 3).is_err());
}

#[test]
fn the_wait_counts_the_end_of_the_current_title_and_those_before() {
    let mut library = library();
    let rules = Rules::default();
    add(&mut library, &rules, "a", "un", 0);
    add(&mut library, &rules, "b", "deux", 0);
    add(&mut library, &rules, "c", "trois", 0);
    library.advance(&rules, Outcome::Completed, 0);
    library.now.as_mut().unwrap().position_ms = 60_000;
    assert_eq!(library.wait_before(0), 120_000);
    assert_eq!(library.wait_before(1), 300_000);
}

#[test]
fn history_splits_sessions_after_two_hours_of_silence() {
    let mut library = library();
    let rules = Rules::default();
    let (hour, minute) = (3600 * 1000, 60_000);
    add(&mut library, &rules, "a", "un", 0);
    library.advance(&rules, Outcome::Completed, 0);
    add(&mut library, &rules, "b", "un", hour);
    library.advance(&rules, Outcome::Completed, hour);
    library.advance(&rules, Outcome::Completed, hour + 3 * minute);
    // Rien pendant près de trois heures : la session suivante commence.
    add(&mut library, &rules, "c", "un", 4 * hour);
    library.advance(&rules, Outcome::Completed, 4 * hour);
    library.advance(&rules, Outcome::Completed, 4 * hour + minute);
    let sessions = library.history.sessions(4 * hour + 120_000);
    let counts: Vec<_> = sessions
        .iter()
        .map(|session| (session.id, session.count))
        .collect();
    assert_eq!(counts, [(2, 1), (1, 2)]);
    assert_eq!(
        sessions[0].ended_at, None,
        "la session en cours reste ouverte"
    );
    assert!(sessions[1].ended_at.is_some());

    let (page, more) = library.history.page(None, None, 2);
    assert_eq!(page.len(), 2);
    assert!(more);
    let (older, more) = library.history.page(None, Some(page[1].id), 2);
    assert_eq!((older.len(), more), (1, false));
    assert!(matches!(
        library.history.get(1).unwrap().outcome,
        Outcome::Completed
    ));
    let entry = serde_json::json!(library.history.get(1).unwrap());
    assert_eq!(entry["from"], "request");
    assert_eq!(entry["outcome"]["kind"], "completed");
    assert_eq!(entry["channel"], "chat");
}

#[test]
fn sources_serialize_as_the_pages_expect() {
    let mut library = library();
    let rules = Rules::default();
    playlist(&mut library, &["p"], false);
    library.advance(&rules, Outcome::Completed, 0);
    assert!(matches!(
        library.now.as_ref().unwrap().source,
        Source::Playlist { .. }
    ));
    let skipped = serde_json::json!(Outcome::Skipped {
        by: Some(super::model::Actor::Streamer)
    });
    assert_eq!(
        skipped,
        serde_json::json!({ "kind": "skipped", "by": { "kind": "streamer" } })
    );
    let failed = serde_json::json!(Outcome::Failed { player_error: 150 });
    assert_eq!(
        failed,
        serde_json::json!({ "kind": "failed", "playerError": 150 })
    );
    assert_eq!(
        serde_json::json!(ItemSource::YouTubeImport)["kind"],
        "youtube-import"
    );
}
