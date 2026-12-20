use serde_json::json;

use super::*;
use crate::modules::stream::commands::Command;
use crate::modules::stream::track::{Lookup, Track, TrackOrigin};

#[test]
fn the_step_two_file_keeps_its_names() {
    let rules: Rules = serde_json::from_str(
        r#"{ "commands": { "song": "!titre", "skip": "", "queue": "!file" } }"#,
    )
    .unwrap();
    let commands = &rules.commands;
    assert_eq!(commands.get(Command::Song).name, "!titre");
    assert_eq!(commands.get(Command::Queue).name, "!file");
    // Un nom vide éteignait la commande : il l'éteint toujours.
    assert!(!commands.get(Command::Skip).enabled);
    assert_eq!(commands.get(Command::Skip).name, "!skip");
    assert_eq!(commands.get(Command::SongRequest).name, "!sr");
    assert_eq!(commands.get(Command::Skip).min_rank, Rank::Moderator);
    assert_eq!(rules.max_duration_s, Some(360));
    assert_eq!(rules.overlay_port, DEFAULT_PORT);
}

#[test]
fn rules_serialize_every_field_in_camel_case() {
    let value = json!(Rules::default());
    for key in [
        "duplicates",
        "duplicateWindowMin",
        "afterPlay",
        "persistRequests",
        "insertAt",
        "maxPending",
        "cooldownS",
        "minDurationS",
        "maxDurationS",
        "maxQueueLen",
        "acceptSearch",
        "acceptSpotify",
        "announceNowPlaying",
        "blocklist",
        "commands",
        "overlayPort",
    ] {
        assert!(value.get(key).is_some(), "champ absent\u{a0}: {key}");
    }
    assert_eq!(value["duplicates"], "refuse");
    assert_eq!(value["afterPlay"], "remove");
    assert_eq!(value["insertAt"], "back");
    assert_eq!(value["maxQueueLen"], serde_json::Value::Null);
    assert_eq!(value["maxPending"]["viewer"], 2);
    assert_eq!(value["blocklist"]["viewers"], json!([]));
    assert_eq!(
        value["commands"]["songRequest"],
        json!({ "name": "!sr", "minRank": "viewer", "enabled": true })
    );
    assert_eq!(value["commands"]["open"]["name"], "on");
    assert_eq!(
        value["commands"].as_object().unwrap().len(),
        Command::ALL.len()
    );

    // Aller-retour : la page renvoie l'objet complet.
    let back: Rules = serde_json::from_value(value).unwrap();
    assert_eq!(back, Rules::default());
}

#[test]
fn an_explicit_null_means_no_limit() {
    let rules: Rules =
        serde_json::from_str(r#"{ "maxDurationS": null, "maxPending": { "viewer": null } }"#)
            .unwrap();
    assert_eq!(rules.max_duration_s, None);
    assert_eq!(rules.max_pending.viewer, None);
    assert_eq!(rules.max_pending.subscriber, Some(3));
}

#[test]
fn normalize_tidies_lists_and_refuses_what_cannot_work() {
    let mut rules = Rules::default();
    rules.blocklist.words = vec!["  Live ".into(), "live".into(), "".into()];
    rules.blocklist.viewers.push(BannedViewer {
        user_id: None,
        login: " @Troll ".into(),
    });
    assert_eq!(rules.normalize(), Ok(()));
    assert_eq!(rules.blocklist.words, ["Live"]);
    assert_eq!(rules.blocklist.viewers[0].login, "troll");

    rules.overlay_port = 80;
    assert!(rules.normalize().is_err());
    rules.overlay_port = DEFAULT_PORT;
    rules.min_duration_s = 400;
    assert!(rules.normalize().is_err());
}

#[test]
fn durations_compare_in_whole_seconds() {
    let rules = Rules {
        min_duration_s: 60,
        ..Rules::default()
    };
    assert_eq!(rules.duration_refusal(360_400), None);
    assert_eq!(
        rules.duration_refusal(361_000).as_deref(),
        Some("Titre trop long (6:01, 6:00 au plus).")
    );
    assert_eq!(
        rules.duration_refusal(40_000).as_deref(),
        Some("Titre trop court (0:40, 1:00 au moins).")
    );
    let open = Rules {
        max_duration_s: None,
        ..Rules::default()
    };
    assert_eq!(open.duration_refusal(3_600_000), None);
}

fn track(title: &str) -> Track {
    Track {
        video_id: Some("dQw4w9WgXcQ".into()),
        title: title.into(),
        artists: vec!["Rick Astley".into()],
        channel_id: Some("UCuAXFkgsw1L7xaCfnd5JJOw".into()),
        channel_name: Some("Rick Astley".into()),
        duration_ms: None,
        cover: None,
        origin: TrackOrigin::YouTube,
        lookup: Lookup::Resolved,
    }
}

#[test]
fn the_blocklist_matches_videos_channels_words_and_viewers() {
    let mut blocklist = Blocklist::default();
    assert_eq!(blocklist.refusal(&track("Never Gonna Give You Up")), None);
    blocklist.words.push("astley".into());
    assert!(
        blocklist
            .refusal(&track("Titre"))
            .unwrap()
            .contains("mot interdit")
    );
    blocklist.words.clear();
    blocklist
        .channel_ids
        .push("UCuAXFkgsw1L7xaCfnd5JJOw".into());
    assert!(
        blocklist
            .refusal(&track("Titre"))
            .unwrap()
            .contains("chaîne")
    );
    assert!(Blocklist::add(&mut blocklist.video_ids, "dQw4w9WgXcQ"));
    assert!(!Blocklist::add(&mut blocklist.video_ids, "dQw4w9WgXcQ"));
    assert_eq!(
        blocklist.refusal(&track("Titre")).unwrap(),
        "Ce titre est sur la liste noire."
    );

    assert!(blocklist.ban(None, "Troll"));
    assert!(!blocklist.ban(Some("42"), "troll"));
    assert_eq!(blocklist.viewers[0].user_id.as_deref(), Some("42"));
    assert!(blocklist.bans("42", "nouveau_nom"));
    assert!(blocklist.bans("", "TROLL"));
    assert!(blocklist.unban("troll"));
    assert!(!blocklist.unban("troll"));
    assert!(!blocklist.bans("42", "troll"));
}

#[test]
fn ranks_come_from_badges_highest_first() {
    use crate::modules::stream::twitch::eventsub::Badges;
    let badges = Badges {
        moderator: true,
        subscriber: true,
        ..Badges::default()
    };
    assert_eq!(Rank::from_badges(&badges), Rank::Moderator);
    assert_eq!(Rank::from_badges(&Badges::default()), Rank::Viewer);
    assert!(Rank::Vip > Rank::Subscriber && Rank::Broadcaster > Rank::Moderator);
}
