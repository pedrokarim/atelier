//! Les bornes de l'habillage et le catalogue des thèmes.

use super::*;

#[test]
fn every_theme_file_is_in_the_catalogue() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("ui/modules/stream/obs/themes");
    for entry in std::fs::read_dir(dir).unwrap() {
        let name = entry.unwrap().file_name().to_string_lossy().to_string();
        let id = name.trim_end_matches(".css");
        assert!(
            theme(id).is_some(),
            "ui/modules/stream/obs/themes/{name} n'est pas au catalogue"
        );
    }
    for theme in THEMES.iter().filter(|theme| theme.id != "atelier") {
        assert!(
            !theme.css.is_empty(),
            "le thème {} n'a pas de feuille",
            theme.id
        );
    }
}

#[test]
fn an_old_or_partial_file_takes_the_defaults() {
    let skins: Skins =
        serde_json::from_str(r#"{ "theme": "nuit", "queue": { "count": 5 } }"#).unwrap();
    assert_eq!(skins.theme, "nuit");
    assert_eq!(skins.queue.count, 5);
    assert!(skins.queue.playlist);
    assert!(skins.now_playing.requester);
    assert_eq!(skins.now_playing.scale, 1.0);
}

#[test]
fn values_are_kept_within_their_bounds() {
    let mut skins = Skins {
        theme: "inconnu".into(),
        radius: Some(200),
        accent: Some(" #FF00AA ".into()),
        font: Some("  ".into()),
        ..Skins::default()
    };
    skins.now_playing.scale = 9.0;
    skins.queue.count = 0;
    assert_eq!(skins.normalize(), Ok(()));
    assert_eq!(skins.theme, "atelier");
    assert_eq!(skins.radius, Some(60));
    assert_eq!(skins.accent.as_deref(), Some("#ff00aa"));
    assert_eq!(skins.font, None);
    assert_eq!(skins.now_playing.scale, 3.0);
    assert_eq!(skins.queue.count, 1);
}

#[test]
fn what_could_break_the_page_is_refused() {
    let mut skins = Skins {
        accent: Some("red; }".into()),
        ..Skins::default()
    };
    assert!(skins.normalize().is_err());
    assert_eq!(skins.accent, None);

    let mut skins = Skins {
        font: Some("Arial\"; } body { display: none".into()),
        ..Skins::default()
    };
    assert!(skins.normalize().is_err());
    assert_eq!(skins.font, None);

    let mut skins = Skins {
        css: "a".repeat(CSS_LIMIT + 1),
        ..Skins::default()
    };
    assert!(skins.normalize().is_err());
}
