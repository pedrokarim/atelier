use std::time::{Duration, Instant};

use super::run::{promote, remove_latest};
use super::*;
use crate::modules::stream::effects::Effects;
use crate::modules::stream::queue::model::{Actor, Channel};
use crate::modules::stream::queue::tests::{library, playlist, track, viewer};
use crate::modules::stream::rules::{Rank, Rules};

fn command(text: &str) -> Option<(Command, String)> {
    recognize(&CommandRules::default(), text).map(|found| (found.command, found.argument))
}

#[test]
fn recognizes_commands_whatever_the_case_and_spaces() {
    assert_eq!(command("  !SONG  "), Some((Command::Song, String::new())));
    assert_eq!(
        command("!sr   https://youtu.be/dQw4w9WgXcQ  merci"),
        Some((
            Command::SongRequest,
            "https://youtu.be/dQw4w9WgXcQ  merci".into()
        ))
    );
    assert_eq!(
        command("!WrongSong 2").unwrap(),
        (Command::WrongSong, "2".into())
    );
    assert!(command("qui connaît !song\u{a0}?").is_none());
    assert!(command("!songs").is_none());
    assert!(command("   ").is_none());
}

#[test]
fn subcommands_of_sr_stand_alone_or_take_a_viewer() {
    assert_eq!(command("!sr on").unwrap().0, Command::Open);
    assert_eq!(command("!SR OFF").unwrap().0, Command::Close);
    assert_eq!(command("!sr clear").unwrap().0, Command::Clear);
    assert_eq!(
        command("!sr remove @viewer 2").unwrap(),
        (Command::Remove, "@viewer 2".into())
    );
    // Un titre qui commence par « off » reste une demande.
    assert_eq!(
        command("!sr off the wall").unwrap(),
        (Command::SongRequest, "off the wall".into())
    );
}

#[test]
fn a_renamed_or_disabled_command_answers_to_its_new_name_only() {
    let mut rules = CommandRules::default();
    rules.get_mut(Command::Song).name = "!Titre".into();
    rules.get_mut(Command::Skip).enabled = false;
    rules.get_mut(Command::Close).enabled = false;
    assert_eq!(recognize(&rules, "!titre").unwrap().command, Command::Song);
    assert!(recognize(&rules, "!song").is_none());
    assert!(recognize(&rules, "!skip").is_none());
    // Sous-commande éteinte : « off » est cherché comme un titre.
    assert_eq!(
        recognize(&rules, "!sr off").unwrap().command,
        Command::SongRequest
    );
}

#[test]
fn shared_answers_wait_for_everyone_actions_per_viewer() {
    let mut cooldowns = Cooldowns::default();
    let start = Instant::now();
    assert!(cooldowns.try_use(Command::Song, "a", start));
    assert!(!cooldowns.try_use(Command::Song, "b", start + Duration::from_secs(4)));
    assert!(cooldowns.try_use(Command::Queue, "b", start + Duration::from_secs(4)));
    assert!(cooldowns.try_use(Command::Song, "b", start + COOLDOWN));

    assert!(cooldowns.try_use(Command::SongRequest, "a", start));
    assert!(cooldowns.try_use(Command::SongRequest, "b", start));
    assert!(!cooldowns.try_use(Command::SongRequest, "a", start + Duration::from_secs(1)));
}

#[test]
fn commands_serialize_to_their_short_id() {
    assert_eq!(serde_json::json!(Command::WrongSong), "wrongsong");
    assert_eq!(serde_json::json!(Command::SongRequest), "sr");
    assert_eq!(serde_json::json!(Command::Open), "sr-on");
}

#[test]
fn replies_describe_the_queue() {
    let mut library = library();
    let rules = Rules::default();
    assert_eq!(replies::song(&library), "Rien ne joue en ce moment.");
    assert_eq!(replies::queue(&library), "Aucune demande en attente.");
    playlist(&mut library, &["p"], false);
    assert_eq!(
        replies::queue(&library),
        "Aucune demande en attente\u{a0}; la playlist «\u{a0}Fond\u{a0}» tourne."
    );

    for (video, login) in [("a", "un"), ("b", "deux"), ("c", "un"), ("d", "trois")] {
        library.enqueue(
            &rules,
            track(video),
            viewer(login, Rank::Viewer),
            Channel::Chat,
            0,
        );
    }
    assert_eq!(
        replies::queue(&library),
        "4 demandes en attente\u{a0}: Titre a, Titre b, Titre c…"
    );
    assert_eq!(
        replies::position(&library, "id-un", "un"),
        "Tes demandes\u{a0}: position 1 (dans moins d’une minute), position 3 (dans 6\u{a0}min)."
    );
    assert_eq!(
        replies::position(&library, "id-x", "x"),
        "Tu n’as aucune demande en attente."
    );
    let d = library.requests[3].id;
    assert_eq!(
        replies::added(&library, d),
        "Ajouté en position 4\u{a0}: «\u{a0}Titre d\u{a0}», dans 9\u{a0}min environ."
    );

    library.advance(
        &rules,
        crate::modules::stream::queue::model::Outcome::Completed,
        0,
    );
    let a = library.now.as_ref().unwrap().request().unwrap().id;
    assert_eq!(
        replies::added(&library, a),
        "C’est parti\u{a0}: «\u{a0}Titre a\u{a0}»."
    );
    assert_eq!(
        replies::song(&library),
        "En cours\u{a0}: Titre a, demandé par un. https://youtu.be/a"
    );
}

#[test]
fn wrongsong_removes_the_latest_request_then_the_current_one_within_bounds() {
    let mut library = library();
    let rules = Rules::default();
    let mut fx = Effects::default();
    let by = Actor::Chatter {
        login: "un".into(),
        rank: Rank::Viewer,
    };
    for (video, at) in [("a", 0), ("b", 10), ("c", 20)] {
        library.enqueue(
            &rules,
            track(video),
            viewer("un", Rank::Viewer),
            Channel::Chat,
            at,
        );
    }
    library.advance(
        &rules,
        crate::modules::stream::queue::model::Outcome::Completed,
        30,
    );
    // En cours : a ; en attente : b, c.
    let removed = remove_latest(
        &mut library,
        &rules,
        "id-un",
        "un",
        9,
        by.clone(),
        40,
        &mut fx,
    );
    assert_eq!(removed, Err(3));
    let removed = remove_latest(
        &mut library,
        &rules,
        "id-un",
        "un",
        1,
        by.clone(),
        40,
        &mut fx,
    );
    assert_eq!(removed.unwrap(), "Titre c");
    let removed = remove_latest(
        &mut library,
        &rules,
        "id-un",
        "un",
        2,
        by.clone(),
        40,
        &mut fx,
    );
    assert_eq!(removed.unwrap(), "Titre a");
    // Le titre en cours retiré : b joue, et la fin de a est notée.
    assert_eq!(
        library.now.as_ref().unwrap().track.video_id.as_deref(),
        Some("b")
    );
    assert!(fx.history.iter().any(|entry| matches!(
        entry.outcome,
        crate::modules::stream::queue::model::Outcome::Removed { .. }
    )));
    assert_eq!(
        remove_latest(&mut library, &rules, "", "personne", 1, by, 40, &mut fx),
        Err(0)
    );
}

#[test]
fn promote_accepts_a_position_or_a_viewer() {
    let mut library = library();
    let rules = Rules::default();
    let mut fx = Effects::default();
    for (video, login) in [("a", "un"), ("b", "deux"), ("c", "trois")] {
        library.enqueue(
            &rules,
            track(video),
            viewer(login, Rank::Viewer),
            Channel::Chat,
            0,
        );
    }
    assert_eq!(
        promote(&mut library, "3", &mut fx),
        "«\u{a0}Titre c\u{a0}» passe en position 1."
    );
    assert_eq!(
        promote(&mut library, "@deux", &mut fx),
        "«\u{a0}Titre b\u{a0}» passe en position 2."
    );
    assert_eq!(
        promote(&mut library, "9", &mut fx),
        "Aucune demande ne correspond."
    );
    assert!(promote(&mut library, "", &mut fx).starts_with("Précise"));
}
