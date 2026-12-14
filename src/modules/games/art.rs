//! Jaquettes, bannières, logos et icônes.
//!
//! Les sources sont essayées dans l'ordre, chaque emplacement gardant la
//! première image trouvée :
//!
//! 1. le cache local de Steam (`appcache\librarycache`), sans réseau ;
//! 2. le launcher lui-même : HoYoPlay publie le fond, le logo et l'icône ;
//! 3. le magasin Steam, pour tout jeu qui y est vendu, même installé ailleurs ;
//! 4. l'icône du programme, dont la page tire une jaquette composée.
//!
//! Les images sont copiées dans `images\` du dossier du module : rien n'est
//! retéléchargé. La page les demande une à une par `art.image`.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, anyhow};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;

use super::config::Settings;
use super::library::{Art, Entry, slug};

/// Taille maximale d'une image téléchargée.
const IMAGE_LIMIT: usize = 12 * 1024 * 1024;
const JSON_LIMIT: usize = 4 * 1024 * 1024;
const STEAM_ASSETS: &str = "https://shared.akamai.steamstatic.com/store_item_assets/";
const HOYOPLAY_GAMES: &str = "https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGames?launcher_id=VYTpXlbWo8&language=fr-fr";

pub const ART_SOURCES: &[(&str, &str)] = &[
    ("steam-cache", "Cache local du launcher"),
    ("launcher", "Le launcher lui-même"),
    ("steam-store", "Magasin Steam"),
    ("steamgriddb", "SteamGridDB"),
    ("icon", "Jaquette composée"),
];

/// Source d'une image choisie par l'utilisateur : une nouvelle recherche
/// ne la remplace pas.
pub const CHOSEN: &str = "Choisie à la main";

/// Place occupée par le cache des images : octets, fichiers, dossier.
pub fn cache_summary() -> Value {
    let Ok(dir) = images_dir() else {
        return Value::Null;
    };
    let (mut bytes, mut files) = (0u64, 0u64);
    for entry in fs::read_dir(&dir).into_iter().flatten().flatten() {
        if let Ok(meta) = entry.metadata()
            && meta.is_file()
        {
            bytes += meta.len();
            files += 1;
        }
    }
    serde_json::json!({ "bytes": bytes, "files": files, "path": dir })
}

pub fn images_dir() -> Result<PathBuf> {
    let dir = super::data_dir()?.join("images");
    fs::create_dir_all(&dir).context("création du dossier des images")?;
    Ok(dir)
}

/// Ce que l'index des images retient d'une fiche.
pub type ArtIndex = BTreeMap<String, Art>;

pub fn load_index() -> ArtIndex {
    super::data_dir()
        .ok()
        .and_then(|dir| fs::read_to_string(dir.join("art.json")).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub fn save_index(index: &ArtIndex) -> Result<()> {
    let path = super::data_dir()?.join("art.json");
    crate::paths::write_atomic(&path, &serde_json::to_vec_pretty(index)?)
}

/// Une fiche à qui il manque encore la jaquette ou la bannière.
pub fn incomplete(art: Option<&Art>) -> bool {
    art.is_none_or(|art| art.cover.is_none() && art.hero.is_none())
}

/// Cherche les images d'une fiche. Les emplacements déjà remplis restent.
pub fn fetch(
    entry: &Entry,
    known: Option<&Art>,
    settings: &Settings,
    hoyo: &mut Option<Value>,
) -> Art {
    let mut art = known.cloned().unwrap_or_default();
    let name = slug(&entry.id);

    if settings.art_on("steam-cache")
        && let Some(app) = entry.steam_app
    {
        steam_cache(app, &name, &mut art);
    }
    if settings.art_on("launcher")
        && let Some(biz) = &entry.hoyo_biz
    {
        if hoyo.is_none() {
            *hoyo = download_json(HOYOPLAY_GAMES).ok();
        }
        if let Some(games) = hoyo {
            hoyoplay(games, biz, &name, &mut art);
        }
    }
    if settings.art_on("steam-store") && (art.cover.is_none() || art.hero.is_none()) {
        let app = entry.steam_app.or_else(|| steam_search(&entry.name));
        if let Some(app) = app {
            steam_store(app, &name, &mut art);
        }
    }
    if settings.art_on("steamgriddb")
        && !settings.steamgriddb_key.is_empty()
        && (art.cover.is_none() || art.hero.is_none() || art.logo.is_none())
    {
        steamgriddb(entry, &settings.steamgriddb_key, &name, &mut art);
    }
    if settings.art_on("icon")
        && art.icon.is_none()
        && let Some(program) = entry.direct.as_deref().or(entry.launcher_path.as_deref())
        && Path::new(program).is_absolute()
    {
        icon(program, &name, &mut art);
    }
    art
}

/// La source d'une fiche qui n'avait que l'icône de son programme.
const ICON_SOURCE: &str = "Icône du programme";

fn fill(slot: &mut Option<String>, source: &mut String, label: &str, file: Option<String>) {
    if slot.is_none()
        && let Some(file) = file
    {
        *slot = Some(file);
        // Une vraie image trouvée ensuite nomme sa source à la place de l'icône.
        if source.is_empty() || source == ICON_SOURCE {
            *source = label.to_string();
        }
    }
}

// --- Cache de Steam -------------------------------------------------------

fn steam_cache(app: u32, name: &str, art: &mut Art) {
    let Some(root) = steam_root() else {
        return;
    };
    let folder = root
        .join("appcache")
        .join("librarycache")
        .join(app.to_string());
    let mut files = Vec::new();
    collect(&folder, 0, &mut files);
    let pick = |wanted: &[&str]| {
        wanted.iter().find_map(|file| {
            files.iter().find(|path| {
                path.file_name()
                    .is_some_and(|name| name.eq_ignore_ascii_case(file))
            })
        })
    };
    let label = "Cache de Steam";
    let cover = pick(&[
        "library_600x900_2x.jpg",
        "library_600x900.jpg",
        "library_capsule_2x.jpg",
        "library_capsule.jpg",
    ])
    .and_then(|path| copy(path, name, "cover"));
    fill(&mut art.cover, &mut art.source, label, cover);
    let hero = pick(&["library_hero_2x.jpg", "library_hero.jpg"])
        .and_then(|path| copy(path, name, "hero"));
    fill(&mut art.hero, &mut art.source, label, hero);
    let logo = pick(&["logo_2x.png", "logo.png"]).and_then(|path| copy(path, name, "logo"));
    fill(&mut art.logo, &mut art.source, label, logo);
}

fn collect(folder: &Path, depth: usize, files: &mut Vec<PathBuf>) {
    let Ok(read) = fs::read_dir(folder) else {
        return;
    };
    for entry in read.flatten() {
        let path = entry.path();
        if path.is_dir() && depth < 2 {
            collect(&path, depth + 1, files);
        } else {
            files.push(path);
        }
    }
}

fn steam_root() -> Option<PathBuf> {
    let key = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .open_subkey(r"Software\Valve\Steam")
        .ok()?;
    let path: String = key.get_value("SteamPath").ok()?;
    Some(PathBuf::from(path.replace('/', "\\")))
}

// --- HoYoPlay -------------------------------------------------------------

fn hoyoplay(games: &Value, biz: &str, name: &str, art: &mut Art) {
    let Some(game) = games["data"]["games"]
        .as_array()
        .and_then(|list| list.iter().find(|game| game["biz"] == biz))
    else {
        return;
    };
    let display = &game["display"];
    let url = |key: &str| {
        display[key]["url"]
            .as_str()
            .filter(|url| !url.is_empty())
            .map(str::to_string)
    };
    let label = "HoYoPlay";
    fill(
        &mut art.hero,
        &mut art.source,
        label,
        url("background").and_then(|url| download(&url, name, "hero")),
    );
    fill(
        &mut art.logo,
        &mut art.source,
        label,
        url("logo").and_then(|url| download(&url, name, "logo")),
    );
    fill(
        &mut art.icon,
        &mut art.source,
        label,
        url("icon").and_then(|url| download(&url, name, "icon")),
    );
}

// --- Magasin Steam --------------------------------------------------------

/// Un jeu vendu sur Steam sous ce nom (voir `same_game`). Un nom collé
/// (« SevenDeadlySins Origin ») est cherché avec ses mots séparés : la
/// recherche de Steam ne le trouve pas autrement.
fn steam_search(name: &str) -> Option<u32> {
    let spaced = split_words(name);
    let mut terms = vec![name.to_string()];
    if spaced != name {
        terms.push(spaced);
    }
    terms.iter().find_map(|term| {
        let url = format!(
            "https://store.steampowered.com/api/storesearch/?term={}&l=french&cc=FR",
            encode(term)
        );
        let json = download_json(&url).ok()?;
        json["items"]
            .as_array()?
            .iter()
            .enumerate()
            .find_map(|(rank, item)| {
                same_game(item["name"].as_str()?, name, rank == 0)
                    .then(|| item["id"].as_u64())
                    .flatten()
            })
            .and_then(|id| u32::try_from(id).ok())
    })
}

/// Le nom du magasin désigne-t-il ce jeu ? Casse et ponctuation ignorées,
/// « The » en tête aussi. Le premier résultat peut porter un sous-titre
/// (« NTE: Neverness to Everness » pour « NTE » comme pour « Neverness to
/// Everness ») ; plus bas dans la liste, ce serait un contenu additionnel.
fn same_game(store: &str, wanted: &str, first: bool) -> bool {
    let wanted = simple(wanted);
    let bare = |text: &str| {
        let text = simple(text);
        text.strip_prefix("the").map(str::to_string).unwrap_or(text)
    };
    if simple(store) == wanted || bare(store) == bare(&wanted) {
        return true;
    }
    first
        && store
            .split_once(':')
            .is_some_and(|(head, tail)| bare(head) == bare(&wanted) || bare(tail) == bare(&wanted))
}

/// « SevenDeadlySins Origin » → « Seven Deadly Sins Origin ».
fn split_words(name: &str) -> String {
    let mut out = String::new();
    let mut previous: Option<char> = None;
    for c in name.chars() {
        if previous.is_some_and(|p| p.is_lowercase()) && c.is_uppercase() {
            out.push(' ');
        }
        out.push(c);
        previous = Some(c);
    }
    out
}

fn steam_store(app: u32, name: &str, art: &mut Art) {
    let query = format!(
        r#"{{"ids":[{{"appid":{app}}}],"context":{{"language":"french","country_code":"FR"}},"data_request":{{"include_assets":true}}}}"#
    );
    let url = format!(
        "https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json={}",
        encode(&query)
    );
    let Ok(json) = download_json(&url) else {
        return;
    };
    let assets = &json["response"]["store_items"][0]["assets"];
    let format = assets["asset_url_format"].as_str().unwrap_or_default();
    let asset = |keys: &[&str]| {
        keys.iter()
            .find_map(|key| assets[*key].as_str())
            .map(|file| format!("{STEAM_ASSETS}{}", format.replace("${FILENAME}", file)))
    };
    let label = "Magasin Steam";
    let cover = asset(&["library_capsule_2x", "library_capsule"])
        .and_then(|url| download(&url, name, "cover"));
    fill(&mut art.cover, &mut art.source, label, cover);
    let hero =
        asset(&["library_hero_2x", "library_hero"]).and_then(|url| download(&url, name, "hero"));
    fill(&mut art.hero, &mut art.source, label, hero);
    // Le logo n'est pas dans la liste : son ancienne adresse sert encore.
    let logo = download(
        &format!("{STEAM_ASSETS}steam/apps/{app}/logo.png"),
        name,
        "logo",
    );
    fill(&mut art.logo, &mut art.source, label, logo);
}

const STEAMGRIDDB: &str = "https://www.steamgriddb.com/api/v2/";

/// SteamGridDB : des images faites par des joueurs, pour les jeux absents
/// de Steam. Demande la clé personnelle de l'utilisateur.
fn steamgriddb(entry: &Entry, key: &str, name: &str, art: &mut Art) {
    let headers = format!("Authorization: Bearer {key}\r\n");
    let get = |path: &str| -> Option<Value> {
        let bytes = crate::http::get_with(
            &format!("{STEAMGRIDDB}{path}"),
            &headers,
            "application/json",
            JSON_LIMIT,
        )
        .ok()?;
        let json: Value = serde_json::from_slice(&bytes).ok()?;
        json["success"].as_bool().unwrap_or(false).then_some(json)
    };
    let game = match entry.steam_app {
        Some(app) => {
            get(&format!("games/steam/{app}")).and_then(|json| json["data"]["id"].as_u64())
        }
        None => None,
    }
    .or_else(|| {
        get(&format!("search/autocomplete/{}", encode(&entry.name)))
            .and_then(|json| pick_game(&json, &entry.name))
    });
    let Some(game) = game else {
        return;
    };
    let first =
        |path: &str| get(path).and_then(|json| json["data"][0]["url"].as_str().map(str::to_string));
    let label = "SteamGridDB";
    if art.cover.is_none() {
        let cover = first(&format!(
            "grids/game/{game}?dimensions=600x900,342x482,660x930&types=static"
        ))
        .and_then(|url| download(&url, name, "cover"));
        fill(&mut art.cover, &mut art.source, label, cover);
    }
    if art.hero.is_none() {
        let hero = first(&format!("heroes/game/{game}?types=static"))
            .and_then(|url| download(&url, name, "hero"));
        fill(&mut art.hero, &mut art.source, label, hero);
    }
    if art.logo.is_none() {
        let logo = first(&format!("logos/game/{game}?types=static"))
            .and_then(|url| download(&url, name, "logo"));
        fill(&mut art.logo, &mut art.source, label, logo);
    }
}

/// Le jeu de la recherche qui porte ce nom, sinon le premier proposé.
fn pick_game(json: &Value, name: &str) -> Option<u64> {
    let list = json["data"].as_array()?;
    let wanted = simple(name);
    list.iter()
        .find(|game| {
            game["name"]
                .as_str()
                .is_some_and(|found| simple(found) == wanted)
        })
        .or_else(|| list.first())
        .and_then(|game| game["id"].as_u64())
}

fn simple(text: &str) -> String {
    text.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

fn encode(text: &str) -> String {
    let mut out = String::new();
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.~".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

// --- Icône du programme ---------------------------------------------------

fn icon(program: &str, name: &str, art: &mut Art) {
    let Some(data_url) = crate::modules::screen_time::probe::executable_icon(program) else {
        return;
    };
    let Some(bytes) = data_url
        .strip_prefix("data:image/png;base64,")
        .and_then(|data| STANDARD.decode(data).ok())
    else {
        return;
    };
    let file = format!("{name}-icon.png");
    if images_dir()
        .and_then(|dir| crate::paths::write_atomic(&dir.join(&file), &bytes))
        .is_ok()
    {
        fill(&mut art.icon, &mut art.source, ICON_SOURCE, Some(file));
    }
}

// --- Fichiers -------------------------------------------------------------

fn extension(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("png"),
        [0xFF, 0xD8, 0xFF, ..] => Some("jpg"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("webp"),
        [b'G', b'I', b'F', ..] => Some("gif"),
        [0, 0, 1, 0, ..] => Some("ico"),
        _ => None,
    }
}

fn mime(file: &str) -> &'static str {
    match file.rsplit('.').next().unwrap_or("") {
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "ico" => "image/x-icon",
        _ => "image/jpeg",
    }
}

fn store(bytes: &[u8], name: &str, slot: &str) -> Option<String> {
    let ext = extension(bytes)?;
    let file = format!("{name}-{slot}.{ext}");
    crate::paths::write_atomic(&images_dir().ok()?.join(&file), bytes).ok()?;
    Some(file)
}

fn copy(path: &Path, name: &str, slot: &str) -> Option<String> {
    store(&fs::read(path).ok()?, name, slot)
}

fn download(url: &str, name: &str, slot: &str) -> Option<String> {
    let bytes = crate::http::get(url, "image/*", IMAGE_LIMIT).ok()?;
    store(&bytes, name, slot)
}

fn download_json(url: &str) -> Result<Value> {
    let bytes = crate::http::get(url, "application/json", JSON_LIMIT)?;
    serde_json::from_slice(&bytes).context("réponse illisible")
}

/// Une image choisie par l'utilisateur, copiée dans le cache.
pub fn import(path: &Path, id: &str, slot: &str) -> Result<String> {
    let bytes = fs::read(path).with_context(|| format!("lecture de {}", path.display()))?;
    store(&bytes, &format!("{}-custom", slug(id)), slot).ok_or_else(|| {
        anyhow!(
            "{} n’est pas une image PNG, JPEG, WebP, GIF ou ICO",
            path.display()
        )
    })
}

/// Une image du cache, prête pour une balise `<img>`.
///
/// shortcut: images envoyées en data URL une par une, servir le dossier par
/// le protocole `atelier://` si la bibliothèque dépasse quelques centaines de jeux.
pub fn data_url(file: &str) -> Result<String> {
    if file.contains(['/', '\\']) || file.contains("..") {
        return Err(anyhow!("nom d’image invalide"));
    }
    let bytes = fs::read(images_dir()?.join(file)).context("image absente du cache")?;
    Ok(format!(
        "data:{};base64,{}",
        mime(file),
        STANDARD.encode(bytes)
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn store_names_match_local_names() {
        assert!(same_game("NTE: Neverness to Everness", "NTE", true));
        assert!(same_game(
            "NTE: Neverness to Everness",
            "Neverness to Everness",
            true
        ));
        assert!(same_game(
            "The Seven Deadly Sins: Origin",
            "SevenDeadlySins Origin",
            false
        ));
        assert!(same_game("Wuthering Waves", "wuthering waves", false));
        // Plus bas que le premier résultat, un sous-titre est un contenu additionnel.
        assert!(!same_game(
            "NTE: Neverness to Everness - Soundtrack",
            "NTE",
            false
        ));
        assert!(!same_game("Minecraft Dungeons II", "Minecraft", true));
        assert!(!same_game("Stardiver", "STARDIVE", true));
        assert_eq!(
            split_words("SevenDeadlySins Origin"),
            "Seven Deadly Sins Origin"
        );
        assert_eq!(split_words("NTE"), "NTE");
    }

    #[test]
    fn images_are_recognized_by_their_bytes() {
        assert_eq!(extension(b"\x89PNG\r\n"), Some("png"));
        assert_eq!(extension(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("jpg"));
        assert_eq!(extension(b"RIFF\0\0\0\0WEBPVP8"), Some("webp"));
        assert_eq!(extension(b"<html>"), None);
    }

    #[test]
    fn steamgriddb_search_prefers_the_exact_name() {
        let json = serde_json::json!({ "success": true, "data": [
            { "id": 1, "name": "Genshin Impact Fan Art" },
            { "id": 2, "name": "Genshin Impact" },
        ]});
        assert_eq!(super::pick_game(&json, "Genshin impact"), Some(2));
        assert_eq!(super::pick_game(&json, "Autre jeu"), Some(1));
        assert_eq!(
            super::pick_game(&serde_json::json!({ "data": [] }), "Rien"),
            None
        );
    }

    #[test]
    fn names_compare_without_punctuation() {
        assert_eq!(simple("Honkai: Star Rail"), simple("Honkai Star Rail"));
        assert_eq!(encode("AION 2"), "AION%202");
    }

    #[test]
    fn cache_names_cannot_leave_the_folder() {
        assert!(data_url(r"..\config.json").is_err());
        assert!(data_url("a/b.png").is_err());
    }
}
