//! Jaquettes, bannières, logos et icônes.
//!
//! Les sources sont essayées dans l'ordre, chaque emplacement gardant la
//! première image trouvée :
//!
//! 1. le cache local de Steam (`appcache\librarycache`), sans réseau ;
//! 2. le launcher lui-même : HoYoPlay publie le fond, le logo et l'icône ;
//! 3. le magasin Steam, pour tout jeu qui y est vendu, même installé ailleurs ;
//! 4. le Microsoft Store, pour les jeux Xbox ;
//! 5. l'Epic Games Store ;
//! 6. le site officiel des jeux connus (`art_stores`) ;
//! 7. SteamGridDB, avec la clé de l'utilisateur ;
//! 8. l'icône du programme, dont la page tire une jaquette composée.
//!
//! Une image verrouillée (choisie à la main, ou verrouillée dans la fiche)
//! ne bouge plus. Les autres sont cherchées à nouveau au bout de
//! `MAX_AGE_SECS`, ou sur demande ; sans réponse, l'ancienne reste.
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

use super::art_stores;
use super::config::Settings;
use super::library::{Art, Entry, Overrides, SLOTS, slug};

/// Taille maximale d'une image téléchargée.
const IMAGE_LIMIT: usize = 12 * 1024 * 1024;
const JSON_LIMIT: usize = 4 * 1024 * 1024;
const STEAM_ASSETS: &str = "https://shared.akamai.steamstatic.com/store_item_assets/";
const HOYOPLAY_GAMES: &str = "https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGames?launcher_id=VYTpXlbWo8&language=fr-fr";

pub const ART_SOURCES: &[(&str, &str)] = &[
    ("steam-cache", "Cache local du launcher"),
    ("launcher", "Le launcher lui-même"),
    ("steam-store", "Magasin Steam"),
    ("microsoft-store", "Microsoft Store"),
    ("epic", "Epic Games Store"),
    ("official", "Site officiel du jeu"),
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

/// Âge au-delà duquel les images non verrouillées sont cherchées à nouveau :
/// les éditeurs changent leurs visuels à chaque grande mise à jour.
pub const MAX_AGE_SECS: u64 = 7 * 24 * 3600;

pub fn now_secs() -> u64 {
    u64::try_from(chrono::Utc::now().timestamp()).unwrap_or(0)
}

/// Images jamais cherchées, ou cherchées il y a plus de `MAX_AGE_SECS`.
pub fn expired(art: Option<&Art>, now: u64) -> bool {
    art.is_none_or(|art| now.saturating_sub(art.fetched) > MAX_AGE_SECS)
}

/// Ancien format : une image choisie à la main vivait aussi dans
/// `library.json`, et la fiche entière portait la source « Choisie à la
/// main ». Ces images passent dans l'index, chacune verrouillée. Rend vrai
/// s'il y a quelque chose à enregistrer.
pub fn migrate(overrides: &mut Overrides, index: &mut ArtIndex) -> bool {
    let mut changed = false;
    for (id, entry) in &mut overrides.entries {
        if entry.art == Art::default() {
            continue;
        }
        let target = index.entry(id.clone()).or_default();
        for slot in SLOTS {
            if let Some(file) = entry.art.slot(slot).cloned() {
                if let Some(place) = target.slot_mut(slot) {
                    *place = Some(file);
                }
                target.set_locked(slot, true);
                target.sources.insert(slot.into(), CHOSEN.into());
            }
        }
        if target.source.is_empty() {
            target.source = CHOSEN.into();
        }
        entry.art = Art::default();
        changed = true;
    }
    for art in index.values_mut() {
        if art.source == CHOSEN && art.locked.is_empty() {
            for slot in SLOTS {
                if art.slot(slot).is_some() {
                    art.set_locked(slot, true);
                    art.sources
                        .entry(slot.into())
                        .or_insert_with(|| CHOSEN.into());
                }
            }
            changed = true;
        }
    }
    changed
}

/// Cherche les images d'une fiche. Les images verrouillées restent ; les
/// autres prennent ce que donnent les sources aujourd'hui, et gardent
/// l'ancienne quand aucune ne répond (réseau coupé, magasin en panne).
pub fn fetch(
    entry: &Entry,
    known: Option<&Art>,
    settings: &Settings,
    hoyo: &mut Option<Value>,
) -> Art {
    let old = known.cloned().unwrap_or_default();
    let mut art = Art {
        focus: old.focus.clone(),
        locked: old.locked.clone(),
        ..Art::default()
    };
    for slot in SLOTS.into_iter().filter(|slot| old.is_locked(slot)) {
        keep(&mut art, &old, slot);
    }
    let name = slug(&entry.id);
    search(entry, &name, settings, hoyo, &mut art);
    for slot in SLOTS {
        if art.slot(slot).is_none() {
            keep(&mut art, &old, slot);
        }
    }
    art.source = SLOTS
        .iter()
        .find_map(|slot| art.sources.get(*slot))
        .cloned()
        .unwrap_or(old.source);
    art.fetched = now_secs();
    art
}

/// Reprend l'image d'un emplacement et sa source.
fn keep(art: &mut Art, old: &Art, slot: &str) {
    let Some(file) = old.slot(slot).cloned() else {
        return;
    };
    if let Some(place) = art.slot_mut(slot) {
        *place = Some(file);
    }
    if let Some(source) = old
        .sources
        .get(slot)
        .or(Some(&old.source))
        .filter(|s| !s.is_empty())
    {
        art.sources.insert(slot.into(), source.clone());
    }
}

fn search(entry: &Entry, name: &str, settings: &Settings, hoyo: &mut Option<Value>, art: &mut Art) {
    let missing = |art: &Art| art.cover.is_none() || art.hero.is_none();
    if settings.art_on("steam-cache")
        && let Some(app) = entry.steam_app
    {
        steam_cache(app, name, art);
    }
    if settings.art_on("launcher")
        && let Some(biz) = &entry.hoyo_biz
    {
        if hoyo.is_none() {
            *hoyo = download_json(HOYOPLAY_GAMES).ok();
        }
        if let Some(games) = hoyo {
            hoyoplay(games, biz, name, art);
        }
    }
    if settings.art_on("steam-store") && missing(art) {
        let app = entry
            .steam_app
            .or_else(|| steam_search(&art_stores::search_name(entry)));
        if let Some(app) = app {
            steam_store(app, name, art);
        }
    }
    if settings.art_on("microsoft-store") && missing(art) {
        art_stores::microsoft_store(entry, name, art);
    }
    if settings.art_on("epic") && missing(art) {
        art_stores::epic(entry, name, art);
    }
    if settings.art_on("official") && art.hero.is_none() {
        art_stores::official_site(entry, name, art);
    }
    if settings.art_on("steamgriddb")
        && !settings.steamgriddb_key.is_empty()
        && (missing(art) || art.logo.is_none())
    {
        steamgriddb(entry, &settings.steamgriddb_key, name, art);
    }
    if settings.art_on("icon")
        && art.icon.is_none()
        && let Some(program) = entry.direct.as_deref().or(entry.launcher_path.as_deref())
        && Path::new(program).is_absolute()
    {
        icon(program, name, art);
    }
}

/// La source d'une fiche qui n'avait que l'icône de son programme.
const ICON_SOURCE: &str = "Icône du programme";

/// Remplit un emplacement vide. `get` ne télécharge rien quand
/// l'emplacement est déjà pris : une image verrouillée garde son fichier.
pub(super) fn fill(art: &mut Art, slot: &str, label: &str, get: impl FnOnce() -> Option<String>) {
    if art.slot(slot).is_some() {
        return;
    }
    let Some(file) = get() else {
        return;
    };
    if let Some(place) = art.slot_mut(slot) {
        *place = Some(file);
    }
    art.sources.insert(slot.to_string(), label.to_string());
    // Une vraie image trouvée ensuite nomme sa source à la place de l'icône.
    if art.source.is_empty() || art.source == ICON_SOURCE {
        art.source = label.to_string();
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
    fill(art, "cover", label, || {
        pick(&[
            "library_600x900_2x.jpg",
            "library_600x900.jpg",
            "library_capsule_2x.jpg",
            "library_capsule.jpg",
        ])
        .and_then(|path| copy(path, name, "cover"))
    });
    fill(art, "hero", label, || {
        pick(&["library_hero_2x.jpg", "library_hero.jpg"]).and_then(|path| copy(path, name, "hero"))
    });
    fill(art, "logo", label, || {
        pick(&["logo_2x.png", "logo.png"]).and_then(|path| copy(path, name, "logo"))
    });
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
    for (slot, key) in [("hero", "background"), ("logo", "logo"), ("icon", "icon")] {
        fill(art, slot, label, || {
            url(key).and_then(|url| download(&url, name, slot))
        });
    }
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
pub(super) fn same_game(store: &str, wanted: &str, first: bool) -> bool {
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
pub(super) fn split_words(name: &str) -> String {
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
    fill(art, "cover", label, || {
        asset(&["library_capsule_2x", "library_capsule"])
            .and_then(|url| download(&url, name, "cover"))
    });
    fill(art, "hero", label, || {
        asset(&["library_hero_2x", "library_hero"]).and_then(|url| download(&url, name, "hero"))
    });
    // Le logo n'est pas dans la liste : son ancienne adresse sert encore.
    fill(art, "logo", label, || {
        download(
            &format!("{STEAM_ASSETS}steam/apps/{app}/logo.png"),
            name,
            "logo",
        )
    });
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
        let wanted = art_stores::search_name(entry);
        get(&format!("search/autocomplete/{}", encode(&wanted)))
            .and_then(|json| pick_game(&json, &wanted))
    });
    let Some(game) = game else {
        return;
    };
    let first =
        |path: &str| get(path).and_then(|json| json["data"][0]["url"].as_str().map(str::to_string));
    let label = "SteamGridDB";
    fill(art, "cover", label, || {
        first(&format!(
            "grids/game/{game}?dimensions=600x900,342x482,660x930&types=static"
        ))
        .and_then(|url| download(&url, name, "cover"))
    });
    fill(art, "hero", label, || {
        first(&format!("heroes/game/{game}?types=static"))
            .and_then(|url| download(&url, name, "hero"))
    });
    fill(art, "logo", label, || {
        first(&format!("logos/game/{game}?types=static"))
            .and_then(|url| download(&url, name, "logo"))
    });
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

pub(super) fn simple(text: &str) -> String {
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
    fill(art, "icon", ICON_SOURCE, || {
        let data_url = crate::modules::screen_time::probe::executable_icon(program)?;
        let bytes = data_url
            .strip_prefix("data:image/png;base64,")
            .and_then(|data| STANDARD.decode(data).ok())?;
        let file = format!("{name}-icon.png");
        images_dir()
            .and_then(|dir| crate::paths::write_atomic(&dir.join(&file), &bytes))
            .ok()?;
        Some(file)
    });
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

/// Le fichier déjà gardé sous ce nom, quel que soit son format.
pub(super) fn cached(name: &str, slot: &str) -> Option<String> {
    let dir = images_dir().ok()?;
    ["png", "webp", "jpg"]
        .iter()
        .map(|ext| format!("{name}-{slot}.{ext}"))
        .find(|file| dir.join(file).is_file())
}

pub(super) fn store(bytes: &[u8], name: &str, slot: &str) -> Option<String> {
    let ext = extension(bytes)?;
    let file = format!("{name}-{slot}.{ext}");
    crate::paths::write_atomic(&images_dir().ok()?.join(&file), bytes).ok()?;
    Some(file)
}

fn copy(path: &Path, name: &str, slot: &str) -> Option<String> {
    store(&fs::read(path).ok()?, name, slot)
}

pub(super) fn download(url: &str, name: &str, slot: &str) -> Option<String> {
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
    local_data_url(&images_dir()?.join(file))
}

pub(super) fn local_data_url(path: &std::path::Path) -> Result<String> {
    let file = path.to_str().context("chemin d’image invalide")?;
    let bytes = fs::read(path).context("image absente du cache")?;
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
