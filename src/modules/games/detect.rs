//! Où Atelier trouve les jeux.
//!
//! Chaque source rend des fiches complètes : nom, launcher, programme du jeu,
//! processus à suivre. Un jeu vu par deux sources (installé par Steam et
//! connu par son propre launcher) n'apparaît qu'une fois : la première
//! source qui le trouve garde la fiche.
//!
//! - **Steam** : `libraryfolders.vdf` puis chaque `appmanifest_*.acf`.
//! - **Epic Games** : les manifestes `*.item` du launcher.
//! - **HoYoPlay** : la base de registre du launcher (`Cognosphere\HYP`).
//! - **Launchers connus** (Kuro, Duet Night Abyss, Gryphline, Yostar,
//!   Silver Palace) : reconnus à leurs exécutables, dans les dossiers donnés
//!   par les clés de désinstallation, à la racine des disques et dans les
//!   dossiers ajoutés par l'utilisateur.
//! - **Microsoft Store / Xbox** : `XboxGames\*\Content\MicrosoftGame.config`.
//! - **Les autres boutiques et Windows** : voir `stores.rs`.
//! - **Les dossiers des disques**, externes compris : les jeux reconnus à
//!   leur moteur (`engines.rs`).

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use winreg::RegKey;
use winreg::enums::HKEY_CURRENT_USER;

use super::config::Settings;
use super::engines::{self, guess_executable};
use super::library::{Entry, Kind, slug};
use super::stores;

/// Une source de détection, pour la page des réglages.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceReport {
    pub id: &'static str,
    pub name: &'static str,
    /// Ce qu'Atelier lit, en clair.
    pub how: String,
    pub found: usize,
    pub enabled: bool,
}

/// Dans l'ordre de lecture : un jeu vu deux fois garde la fiche de la
/// première source, qui sait le mieux le lancer.
pub const SOURCES: &[(&str, &str)] = &[
    ("steam", "Steam"),
    ("epic", "Epic Games"),
    ("gog", "GOG Galaxy"),
    ("ubisoft", "Ubisoft Connect"),
    ("riot", "Riot Games"),
    ("rockstar", "Rockstar Games"),
    ("amazon", "Amazon Games"),
    ("hoyoplay", "HoYoPlay"),
    ("known", "Launchers de jeux"),
    ("xbox", "Microsoft Store et Xbox"),
    ("publishers", "Programmes d’éditeurs de jeux"),
    ("windows", "Jeux reconnus par Windows"),
    ("engines", "Dossiers des disques"),
];

/// Lit toutes les sources actives. Rend les fiches et le compte rendu par
/// source.
pub fn scan(settings: &Settings) -> (Vec<Entry>, Vec<SourceReport>) {
    let mut entries: Vec<Entry> = Vec::new();
    let mut reports = Vec::new();
    let installed = stores::installed_programs();
    let candidates = candidate_folders(&settings.folders, &installed);
    for (id, name) in SOURCES {
        let enabled = settings.source_on(id);
        let (found, how) = if enabled {
            match *id {
                "steam" => steam(),
                "epic" => epic(),
                "gog" => stores::gog(),
                "ubisoft" => stores::ubisoft(&installed),
                "riot" => stores::riot(),
                "rockstar" => stores::rockstar(),
                "amazon" => stores::amazon(&installed),
                "hoyoplay" => hoyoplay(),
                "known" => known(&candidates, !settings.folders.is_empty()),
                "xbox" => xbox(),
                "publishers" => stores::publishers(&installed),
                "windows" => stores::windows(),
                "engines" => engines_source(&candidates),
                _ => (Vec::new(), String::new()),
            }
        } else {
            (Vec::new(), String::new())
        };
        let mut added = 0;
        for mut entry in found {
            // Un programme installé qui est le launcher d'un jeu déjà vu
            // (GRYPHLINK, le launcher d'Azur Promilia) n'est pas un jeu.
            if entries
                .iter()
                .any(|existing| is_launcher_of(existing, &entry))
            {
                continue;
            }
            if let Some(existing) = entries
                .iter_mut()
                .find(|existing| same_game(existing, &entry))
            {
                // Le doublon complète la fiche gardée. Le programme que
                // Windows a vu tourner comme un jeu vaut mieux que celui
                // deviné dans un dossier.
                let guessed = matches!(existing.source.as_str(), "publishers" | "engines");
                if existing.direct.is_none() || (entry.source == "windows" && guessed) {
                    existing.direct = entry.direct.take();
                }
                continue;
            }
            if entry.launcher_path.is_none() {
                find_launcher(&mut entry);
            }
            entries.push(entry);
            added += 1;
        }
        reports.push(SourceReport {
            id,
            name,
            how,
            found: added,
            enabled,
        });
    }
    (entries, reports)
}

/// Même jeu : même identifiant, ou l'un des dossiers d'installation contient
/// l'autre (le launcher connaît `DNA Game`, Windows a vu
/// `Duet Night Abyss\DNA Game\EM\Binaries`).
pub fn same_game(a: &Entry, b: &Entry) -> bool {
    if a.id == b.id {
        return true;
    }
    match (game_folder(a), game_folder(b)) {
        (Some(x), Some(y)) => {
            let inside = |outer: &str, inner: &str| {
                inner == outer || inner.starts_with(&format!("{outer}\\"))
            };
            inside(&x, &y) || inside(&y, &x)
        }
        _ => false,
    }
}

/// `entry` est-il le launcher de `game` : son dossier contient le launcher
/// du jeu, sans contenir le jeu ?
fn is_launcher_of(game: &Entry, entry: &Entry) -> bool {
    let (Some(folder), Some(launcher)) = (game_folder(entry), game.launcher_path.as_deref()) else {
        return false;
    };
    let launcher = launcher.to_lowercase();
    let game_folder = game_folder(game).unwrap_or_default();
    launcher.starts_with(&format!("{folder}\\")) && !game_folder.starts_with(&format!("{folder}\\"))
}

/// Un jeu sans launcher connu en a souvent un à côté de lui : un programme
/// dont le nom contient « launcher », dans le dossier d'installation ou un
/// niveau plus bas (`NTEGlobalLauncher.exe`, `HottaLauncher.exe`).
fn find_launcher(entry: &mut Entry) {
    let Some(direct) = entry.direct.as_deref().map(PathBuf::from) else {
        return;
    };
    if !direct.is_absolute() {
        return;
    }
    let Some(top) = engines::install_root(&direct) else {
        return;
    };
    let looks_like = |path: &Path| {
        let name = path
            .file_name()
            .map(|name| name.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        name.ends_with(".exe") && name.contains("launcher") && !name.contains("unins")
    };
    let mut found = subfiles(&top).into_iter().find(|path| looks_like(path));
    if found.is_none() {
        found = subfolders(&top)
            .into_iter()
            .flat_map(|folder| subfiles(&folder))
            .find(|path| looks_like(path));
    }
    if let Some(launcher) = found {
        let path = launcher.to_string_lossy().to_string();
        entry.launcher = Some("own".into());
        entry.launcher_name = launcher
            .file_stem()
            .map(|stem| stem.to_string_lossy().to_string());
        entry.track_launcher = vec![path.clone()];
        entry.launcher_path = Some(path);
    }
}

fn subfiles(folder: &Path) -> Vec<PathBuf> {
    fs::read_dir(folder)
        .map(|read| {
            read.flatten()
                .filter(|entry| {
                    entry
                        .file_type()
                        .map(|kind| kind.is_file())
                        .unwrap_or(false)
                })
                .map(|entry| entry.path())
                .collect()
        })
        .unwrap_or_default()
}

/// Dossier d'installation d'une fiche, en minuscules, sans `\*`.
pub fn game_folder(entry: &Entry) -> Option<String> {
    entry
        .track_game
        .iter()
        .find_map(|rule| rule.strip_suffix("\\*"))
        .map(|folder| folder.trim_end_matches('\\').to_lowercase())
}

// --- Steam ----------------------------------------------------------------

/// Applications Steam qui ne sont pas des jeux (outils, runtimes).
const STEAM_TOOLS: &[u32] = &[228980, 1070560, 1391110, 1628350, 1493710, 2180100];

fn steam() -> (Vec<Entry>, String) {
    let Some(root) = steam_root() else {
        return (Vec::new(), "Steam n’est pas installé".into());
    };
    let libraries = steam_libraries(&root);
    let mut entries = Vec::new();
    for library in &libraries {
        let apps = library.join("steamapps");
        let Ok(read) = fs::read_dir(&apps) else {
            continue;
        };
        for file in read.flatten() {
            let name = file.file_name().to_string_lossy().to_string();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            let Ok(text) = fs::read_to_string(file.path()) else {
                continue;
            };
            if let Some(entry) = steam_entry(&vdf::parse(&text), &apps) {
                entries.push(entry);
            }
        }
    }
    let how = format!(
        "{} : libraryfolders.vdf et appmanifest_*.acf ({} bibliothèque{})",
        root.display(),
        libraries.len(),
        if libraries.len() > 1 { "s" } else { "" }
    );
    (entries, how)
}

fn steam_root() -> Option<PathBuf> {
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Valve\Steam")
        .ok()?;
    let path: String = key.get_value("SteamPath").ok()?;
    let path = PathBuf::from(path.replace('/', "\\"));
    path.is_dir().then_some(path)
}

fn steam_libraries(root: &Path) -> Vec<PathBuf> {
    let mut libraries = vec![root.to_path_buf()];
    let file = root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(text) = fs::read_to_string(file) {
        let tree = vdf::parse(&text);
        if let Some(folders) = tree.child("libraryfolders") {
            for (_, folder) in folders.children() {
                if let Some(path) = folder.text("path") {
                    let path = PathBuf::from(path);
                    if path.is_dir() && !libraries.iter().any(|known| same_path(known, &path)) {
                        libraries.push(path);
                    }
                }
            }
        }
    }
    libraries
}

fn same_path(a: &Path, b: &Path) -> bool {
    a.to_string_lossy().to_lowercase().trim_end_matches('\\')
        == b.to_string_lossy().to_lowercase().trim_end_matches('\\')
}

fn steam_entry(manifest: &vdf::Node, apps: &Path) -> Option<Entry> {
    let state = manifest.child("AppState")?;
    let app: u32 = state.text("appid")?.parse().ok()?;
    let name = state.text("name")?.to_string();
    if STEAM_TOOLS.contains(&app)
        || name.starts_with("Proton")
        || name.starts_with("Steam Linux Runtime")
        || name.starts_with("Steamworks")
    {
        return None;
    }
    let folder = apps.join("common").join(state.text("installdir")?);
    let installed = folder.is_dir();
    let direct = installed
        .then(|| guess_executable(&folder, &name))
        .flatten();
    Some(Entry {
        id: format!("steam-{app}"),
        name,
        kind: Kind::Game,
        source: "steam".into(),
        installed,
        launcher: Some("steam".into()),
        launcher_name: Some("Steam".into()),
        launcher_path: Some(format!("steam://rungameid/{app}")),
        direct: direct.map(|path| path.to_string_lossy().to_string()),
        direct_warn: Some("Un jeu Steam lancé sans Steam peut refuser de démarrer.".into()),
        // Steam sert à tous ses jeux : son temps ne compte pour aucun.
        track_game: vec![format!("{}\\*", folder.display())],
        steam_app: Some(app),
        ..Entry::default()
    })
}

// --- Epic Games -----------------------------------------------------------

fn epic() -> (Vec<Entry>, String) {
    let folder = PathBuf::from(r"C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests");
    let mut entries = Vec::new();
    if let Ok(read) = fs::read_dir(&folder) {
        for file in read.flatten() {
            if file.path().extension().and_then(|ext| ext.to_str()) != Some("item") {
                continue;
            }
            let Ok(text) = fs::read_to_string(file.path()) else {
                continue;
            };
            let Ok(item) = serde_json::from_str::<serde_json::Value>(&text) else {
                continue;
            };
            if let Some(entry) = epic_entry(&item) {
                entries.push(entry);
            }
        }
    }
    let how = if folder.is_dir() {
        format!("{} (*.item)", folder.display())
    } else {
        "Epic Games Launcher n’est pas installé".into()
    };
    (entries, how)
}

fn epic_entry(item: &serde_json::Value) -> Option<Entry> {
    let text = |key: &str| item.get(key).and_then(|value| value.as_str()).unwrap_or("");
    let name = text("DisplayName");
    let location = text("InstallLocation");
    let app = text("AppName");
    if name.is_empty() || location.is_empty() || app.is_empty() {
        return None;
    }
    // Les extensions (DLC) partagent le dossier du jeu.
    if item.get("bIsApplication").and_then(|value| value.as_bool()) == Some(false) {
        return None;
    }
    let folder = PathBuf::from(location);
    let executable = text("LaunchExecutable");
    let direct = (!executable.is_empty()).then(|| folder.join(executable));
    let target = format!(
        "{}%3A{}%3A{}",
        text("CatalogNamespace"),
        text("CatalogItemId"),
        app
    );
    Some(Entry {
        id: format!("epic-{}", slug(app)),
        name: name.to_string(),
        source: "epic".into(),
        installed: folder.is_dir(),
        launcher: Some("epic".into()),
        launcher_name: Some("Epic Games".into()),
        launcher_path: Some(format!(
            "com.epicgames.launcher://apps/{target}?action=launch&silent=true"
        )),
        direct: direct.map(|path| path.to_string_lossy().to_string()),
        direct_warn: Some("Beaucoup de jeux Epic refusent de démarrer sans le launcher.".into()),
        track_launcher: vec!["EpicGamesLauncher.exe".into()],
        track_game: vec![format!("{}\\*", folder.display())],
        ..Entry::default()
    })
}

// --- HoYoPlay -------------------------------------------------------------

/// Jeux HoYoverse : identifiant HoYoPlay, nom, exécutable.
const HOYO_GAMES: &[(&str, &str, &str)] = &[
    ("hk4e_global", "Genshin Impact", "GenshinImpact.exe"),
    ("hkrpg_global", "Honkai: Star Rail", "StarRail.exe"),
    ("nap_global", "Zenless Zone Zero", "ZenlessZoneZero.exe"),
    ("bh3_global", "Honkai Impact 3rd", "BH3.exe"),
];

fn hoyoplay() -> (Vec<Entry>, String) {
    let Ok(root) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Cognosphere\HYP\1_0")
    else {
        return (Vec::new(), "HoYoPlay n’est pas installé".into());
    };
    let install: String = root.get_value("InstallPath").unwrap_or_default();
    let launcher = PathBuf::from(&install).join("launcher.exe");
    let mut entries = Vec::new();
    for biz in root.enum_keys().flatten() {
        let Ok(key) = root.open_subkey(&biz) else {
            continue;
        };
        let Ok(folder) = key.get_value::<String, _>("GameInstallPath") else {
            continue;
        };
        let folder = PathBuf::from(folder);
        let known = HOYO_GAMES.iter().find(|(id, _, _)| *id == biz);
        let name = known
            .map(|(_, name, _)| name.to_string())
            .unwrap_or_else(|| biz.clone());
        let direct = match known {
            Some((_, _, exe)) => Some(folder.join(exe)).filter(|path| path.is_file()),
            None => guess_executable(&folder, &name),
        };
        entries.push(Entry {
            id: format!("hoyoplay-{biz}"),
            name,
            source: "hoyoplay".into(),
            installed: folder.is_dir(),
            launcher: Some("hoyoplay".into()),
            launcher_name: Some("HoYoPlay".into()),
            launcher_path: launcher
                .is_file()
                .then(|| launcher.to_string_lossy().to_string()),
            launcher_args: format!("--game={biz}"),
            direct: direct.map(|path| path.to_string_lossy().to_string()),
            track_launcher: vec!["HYP.exe".into(), launcher.to_string_lossy().to_string()],
            track_game: vec![format!("{}\\*", folder.display())],
            hoyo_biz: Some(biz.clone()),
            ..Entry::default()
        });
    }
    (entries, format!("{install} (registre Cognosphere\\HYP)"))
}

// --- Launchers connus -----------------------------------------------------

/// Un jeu reconnu à ses fichiers : le launcher et le jeu, relatifs au
/// dossier d'installation.
struct Known {
    launcher: &'static str,
    launcher_name: &'static str,
    /// Exécutable du launcher, relatif au dossier (vide : launcher ailleurs).
    launcher_exe: &'static str,
    /// Exécutable du jeu, relatif au dossier ; `*` remplace un nom de dossier.
    game_exe: &'static str,
    /// Nom du jeu ; vide : lu dans l'exécutable.
    name: &'static str,
}

const KNOWN: &[Known] = &[
    Known {
        launcher: "kuro",
        launcher_name: "Kuro Games",
        launcher_exe: "launcher.exe",
        game_exe: r"Wuthering Waves Game\Wuthering Waves.exe",
        name: "Wuthering Waves",
    },
    Known {
        launcher: "kuro",
        launcher_name: "Kuro Games",
        launcher_exe: "launcher.exe",
        game_exe: r"Punishing Gray Raven Game\PGR.exe",
        name: "Punishing: Gray Raven",
    },
    Known {
        launcher: "dna",
        launcher_name: "Launcher DNA",
        launcher_exe: "EMLauncher.exe",
        game_exe: r"DNA Game\EM.exe",
        name: "Duet Night Abyss",
    },
    Known {
        launcher: "silver",
        launcher_name: "Silver Palace",
        launcher_exe: "Launcher.exe",
        game_exe: r"Silver Palace\SilverPalaceClient.exe",
        name: "Silver Palace",
    },
    Known {
        launcher: "gryphline",
        launcher_name: "GRYPHLINK",
        launcher_exe: "",
        game_exe: "Endfield.exe",
        name: "Arknights: Endfield",
    },
    Known {
        launcher: "yostar",
        launcher_name: "Yostar",
        launcher_exe: r"..\*_Gamelauncher\*_Gamelauncher.exe",
        game_exe: r"*.exe",
        name: "",
    },
];

fn known(candidates: &[PathBuf], extra: bool) -> (Vec<Entry>, String) {
    let gryphlink = gryphlink_launcher();
    let mut entries = Vec::new();
    for folder in candidates {
        for known in KNOWN {
            if let Some(entry) = known_entry(known, folder, gryphlink.as_deref())
                && !entries.iter().any(|existing| same_game(existing, &entry))
            {
                entries.push(entry);
            }
        }
    }
    let how = format!(
        "Clés de désinstallation, racine des disques{} ({} dossiers vus)",
        if extra { ", dossiers ajoutés" } else { "" },
        candidates.len()
    );
    (entries, how)
}

/// Les jeux reconnus à leur moteur, dans tous les dossiers vus.
fn engines_source(candidates: &[PathBuf]) -> (Vec<Entry>, String) {
    let mut entries: Vec<Entry> = Vec::new();
    for folder in candidates {
        let Some(found) = engines::recognize(folder) else {
            continue;
        };
        let entry = Entry {
            id: format!("folder-{}", slug(&found.name)),
            name: found.name,
            source: "engines".into(),
            installed: true,
            direct: Some(found.executable.to_string_lossy().to_string()),
            track_game: vec![format!("{}\\*", folder.display())],
            ..Entry::default()
        };
        if !entries.iter().any(|existing| same_game(existing, &entry)) {
            entries.push(entry);
        }
    }
    let drives = drives();
    let how = format!(
        "Unity, Unreal, Godot, GameMaker, Ren’Py et RPG Maker, sur {} disque{} ({})",
        drives.len(),
        if drives.len() > 1 { "s" } else { "" },
        drives
            .iter()
            .map(|drive| drive.to_string_lossy().trim_end_matches('\\').to_string())
            .collect::<Vec<_>>()
            .join(", ")
    );
    (entries, how)
}

fn known_entry(known: &Known, folder: &Path, gryphlink: Option<&Path>) -> Option<Entry> {
    let (game, launcher) = if known.launcher == "yostar" {
        yostar_files(folder)?
    } else {
        let game = folder.join(known.game_exe);
        if !game.is_file() {
            return None;
        }
        let launcher = match known.launcher_exe {
            "" if known.launcher == "gryphline" => gryphlink.map(Path::to_path_buf),
            "" => None,
            exe => Some(folder.join(exe)).filter(|path| path.is_file()),
        };
        (game, launcher)
    };
    let name = if known.name.is_empty() {
        crate::modules::screen_time::probe::executable_name(&game.to_string_lossy())
            .unwrap_or_else(|| stem(&game))
    } else {
        known.name.to_string()
    };
    let mut track_launcher = Vec::new();
    if let Some(launcher) = &launcher {
        // Le launcher et ses processus annexes, s'il vit dans son propre dossier.
        let own_folder = launcher.parent().filter(|parent| !game.starts_with(parent));
        track_launcher.push(match own_folder {
            Some(parent) => format!("{}\\*", parent.display()),
            None => launcher.to_string_lossy().to_string(),
        });
    }
    if known.launcher == "gryphline" {
        track_launcher.push(
            folder
                .join("PlatformProcess.exe")
                .to_string_lossy()
                .to_string(),
        );
    }
    let game_folder =
        if known.launcher == "silver" || known.launcher == "dna" || known.launcher == "kuro" {
            game.parent().unwrap_or(folder).to_path_buf()
        } else {
            folder.to_path_buf()
        };
    Some(Entry {
        id: format!("{}-{}", known.launcher, slug(&name)),
        name,
        source: "known".into(),
        installed: true,
        launcher: launcher.as_ref().map(|_| known.launcher.to_string()),
        launcher_name: launcher.as_ref().map(|_| known.launcher_name.to_string()),
        launcher_path: launcher.map(|path| path.to_string_lossy().to_string()),
        direct: Some(game.to_string_lossy().to_string()),
        track_launcher,
        track_game: vec![format!("{}\\*", game_folder.display())],
        ..Entry::default()
    })
}

/// Yostar range le jeu et son launcher côte à côte : `X\` et
/// `X_Gamelauncher\X_Gamelauncher.exe`.
fn yostar_files(folder: &Path) -> Option<(PathBuf, Option<PathBuf>)> {
    let name = folder.file_name()?.to_string_lossy().to_string();
    if name.ends_with("_Gamelauncher") {
        return None;
    }
    let launcher_folder = folder.parent()?.join(format!("{name}_Gamelauncher"));
    let launcher = launcher_folder.join(format!("{name}_Gamelauncher.exe"));
    if !launcher.is_file() {
        return None;
    }
    let game = guess_executable(folder, &name)?;
    Some((game, Some(launcher)))
}

/// GRYPHLINK, le launcher de Gryphline : son dossier est dans le registre.
fn gryphlink_launcher() -> Option<PathBuf> {
    let root = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\GRYPHLINK\Launcher")
        .ok()?;
    root.enum_keys().flatten().find_map(|name| {
        let key = root.open_subkey(name).ok()?;
        let install: String = key.get_value("install_path").ok()?;
        Some(PathBuf::from(install).join("Launcher.exe")).filter(|path| path.is_file())
    })
}

/// Dossiers où chercher des jeux : ceux des programmes installés, chaque
/// disque (externes compris) sur deux niveaux, le bureau, les
/// téléchargements, les jeux itch.io, la bibliothèque de GRYPHLINK et les
/// dossiers ajoutés par l'utilisateur, eux aussi sur deux niveaux.
fn candidate_folders(extra: &[String], installed: &[stores::Installed]) -> Vec<PathBuf> {
    let mut folders: Vec<PathBuf> = Vec::new();
    let push = |path: PathBuf, folders: &mut Vec<PathBuf>| {
        if path.is_dir() && !folders.iter().any(|known| same_path(known, &path)) {
            folders.push(path);
        }
    };
    for program in installed {
        if let Some(location) = &program.location {
            push(location.clone(), &mut folders);
        }
    }
    let mut roots: Vec<PathBuf> = drives();
    if let Some(home) = dirs::home_dir() {
        roots.push(home.join("Desktop"));
        roots.push(home.join("Downloads"));
    }
    if let Some(appdata) = dirs::config_dir() {
        roots.push(appdata.join("itch").join("apps"));
    }
    if let Some(gryphlink) =
        gryphlink_launcher().and_then(|exe| exe.parent().map(|dir| dir.join("games")))
    {
        roots.push(gryphlink);
    }
    roots.extend(extra.iter().map(PathBuf::from));
    for root in roots {
        push(root.clone(), &mut folders);
        for child in subfolders(&root) {
            if is_system_folder(&child) {
                continue;
            }
            push(child.clone(), &mut folders);
            for grandchild in subfolders(&child) {
                if !is_system_folder(&grandchild) {
                    push(grandchild, &mut folders);
                }
            }
        }
    }
    folders
}

/// Racines des disques présents : internes, externes et clés USB. Les
/// lecteurs réseau et optiques sont laissés de côté (lents, ou sans jeux).
pub fn drives() -> Vec<PathBuf> {
    crate::modules::storage::disks::volumes()
        .into_iter()
        .map(|volume| PathBuf::from(volume.root))
        .collect()
}

fn subfolders(folder: &Path) -> Vec<PathBuf> {
    fs::read_dir(folder)
        .map(|read| {
            read.flatten()
                .filter(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false))
                .map(|entry| entry.path())
                .collect()
        })
        .unwrap_or_default()
}

fn is_system_folder(folder: &Path) -> bool {
    let name = folder
        .file_name()
        .map(|name| name.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    name.starts_with('$')
        || name.starts_with('.')
        || matches!(
            name.as_str(),
            "windows"
                | "users"
                | "programdata"
                | "recovery"
                | "system volume information"
                | "perflogs"
                | "msocache"
                | "node_modules"
                | "windowsapps"
                | "common files"
                | "microsoft"
                | "windows defender"
                | "windows nt"
                | "internet explorer"
                | "dotnet"
                | "nvidia corporation"
        )
}

// --- Microsoft Store / Xbox -----------------------------------------------

fn xbox() -> (Vec<Entry>, String) {
    let families = package_families();
    let mut entries = Vec::new();
    for drive in drives() {
        let root = drive.join("XboxGames");
        for folder in subfolders(&root) {
            let config = folder.join("Content").join("MicrosoftGame.config");
            let Ok(text) = fs::read_to_string(&config) else {
                continue;
            };
            if let Some(entry) = xbox_entry(&folder, &text, &families) {
                entries.push(entry);
            }
        }
    }
    (
        entries,
        "XboxGames\\*\\Content\\MicrosoftGame.config, sur chaque disque".into(),
    )
}

fn xbox_entry(folder: &Path, config: &str, families: &BTreeMap<String, String>) -> Option<Entry> {
    let identity = xml_attribute(config, "<Identity", "Name")?;
    let executable = xml_attribute(config, "<Executable", "Name")?;
    let app_id = xml_attribute(config, "<Executable", "Id").unwrap_or_else(|| "Game".into());
    let name = xml_attribute(config, "<ShellVisuals", "DefaultDisplayName")
        .filter(|name| !name.starts_with("ms-resource"))
        .unwrap_or_else(|| {
            folder
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
                .unwrap_or_default()
        });
    let content = folder.join("Content");
    let direct = match families.get(&identity.to_lowercase()) {
        Some(family) => format!("shell:AppsFolder\\{family}!{app_id}"),
        None => content.join(&executable).to_string_lossy().to_string(),
    };
    let logo = xml_attribute(config, "<ShellVisuals", "Square150x150Logo")
        .map(|logo| content.join(logo))
        .filter(|path| path.is_file());
    Some(Entry {
        id: format!("xbox-{}", slug(&identity)),
        name,
        source: "xbox".into(),
        installed: true,
        direct: Some(direct),
        track_game: vec![format!("{}\\*", content.display())],
        art: super::library::Art {
            icon: logo.map(|path| path.to_string_lossy().to_string()),
            ..Default::default()
        },
        ..Entry::default()
    })
}

/// Familles de paquets installés : `microsoft.lovika` → `Microsoft.Lovika_8wekyb3d8bbwe`.
fn package_families() -> BTreeMap<String, String> {
    let mut families = BTreeMap::new();
    let path = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
    if let Ok(root) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(path) {
        for full in root.enum_keys().flatten() {
            // Nom_Version_Architecture_Ressource_Éditeur
            let parts: Vec<&str> = full.split('_').collect();
            if parts.len() >= 5 {
                families.insert(
                    parts[0].to_lowercase(),
                    format!("{}_{}", parts[0], parts[parts.len() - 1]),
                );
            }
        }
    }
    families
}

/// Valeur d'un attribut dans la première balise qui commence par `tag`, en
/// sautant les commentaires.
fn xml_attribute(text: &str, tag: &str, attribute: &str) -> Option<String> {
    let mut rest = text;
    while let Some(start) = rest.find(tag) {
        let before = &rest[..start];
        let in_comment = before
            .rfind("<!--")
            .is_some_and(|open| before[open..].find("-->").is_none());
        let after = &rest[start..];
        let end = after.find('>')?;
        let element = &after[..end];
        if !in_comment {
            let needle = format!(" {attribute}=\"");
            if let Some(position) = element.find(&needle) {
                let value = &element[position + needle.len()..];
                return value.find('"').map(|close| value[..close].to_string());
            }
        }
        rest = &after[end..];
    }
    None
}

// --- Programme principal d'un dossier -------------------------------------

/// Morceaux de noms qui désignent un utilitaire, jamais le jeu.
/// Dossiers d'outils fournis avec un jeu : on n'y cherche pas le jeu.
const SKIPPED_FOLDERS: &[&str] = &[
    "anticheat",
    "redist",
    "directx",
    "crashreport",
    "crashsight",
    "pxcrash",
    "patcher",
    "launcher",
    "vcredist",
    "_commonredist",
    "support",
    "tools",
    "utility",
];

pub const NOT_THE_GAME: &[&str] = &[
    "launcher",
    "ace-",
    "anticheat",
    "sguard",
    "browser",
    "errrep",
    "loginhelper",
    "patcher",
    "crash",
    "unins",
    "setup",
    "redist",
    "vc_",
    "vcredist",
    "dxsetup",
    "helper",
    "report",
    "update",
    "easyanticheat",
    "eac",
    "battleye",
    "be_service",
    "uninstall",
    "install",
    "prereq",
    "dotnet",
    "directx",
    "cefprocess",
    "webhelper",
    "launcherhelper",
];

/// Le programme du jeu dans son dossier : un exécutable dont le nom ressemble
/// au nom du jeu, sinon le plus gros, sur quatre niveaux au plus.
pub fn main_executable(folder: &Path, name: &str) -> Option<PathBuf> {
    let wanted: String = name
        .to_lowercase()
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .collect();
    let mut found: Vec<(PathBuf, u64, bool)> = Vec::new();
    collect_executables(folder, 0, &mut found, &wanted);
    found.sort_by(|a, b| b.2.cmp(&a.2).then(b.1.cmp(&a.1)));
    found.into_iter().next().map(|(path, _, _)| path)
}

fn collect_executables(
    folder: &Path,
    depth: usize,
    found: &mut Vec<(PathBuf, u64, bool)>,
    wanted: &str,
) {
    if depth > 4 || found.len() > 400 {
        return;
    }
    let Ok(read) = fs::read_dir(folder) else {
        return;
    };
    for entry in read.flatten() {
        let path = entry.path();
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            let name = entry.file_name().to_string_lossy().to_lowercase();
            if !SKIPPED_FOLDERS.iter().any(|part| name.contains(part)) {
                collect_executables(&path, depth + 1, found, wanted);
            }
            continue;
        }
        let file = entry.file_name().to_string_lossy().to_lowercase();
        if !file.ends_with(".exe") || NOT_THE_GAME.iter().any(|part| file.contains(part)) {
            continue;
        }
        let stem: String = file
            .trim_end_matches(".exe")
            .chars()
            .filter(char::is_ascii_alphanumeric)
            .collect();
        let alike = !stem.is_empty()
            && !wanted.is_empty()
            && (wanted.contains(&stem) || stem.contains(wanted));
        let size = entry.metadata().map(|meta| meta.len()).unwrap_or(0);
        found.push((path, size, alike));
    }
}

fn stem(path: &Path) -> String {
    path.file_stem()
        .map(|stem| stem.to_string_lossy().to_string())
        .unwrap_or_default()
}

// --- Format VDF de Valve --------------------------------------------------

/// Lecteur du format texte « KeyValues » de Valve : des chaînes entre
/// guillemets, des blocs entre accolades.
pub mod vdf {
    #[derive(Debug, Clone, Default)]
    pub struct Node {
        pub entries: Vec<(String, Value)>,
    }

    #[derive(Debug, Clone)]
    pub enum Value {
        Text(String),
        Block(Node),
    }

    impl Node {
        /// Bloc enfant, quelle que soit la casse de la clé.
        pub fn child(&self, key: &str) -> Option<&Node> {
            self.entries.iter().find_map(|(name, value)| match value {
                Value::Block(node) if name.eq_ignore_ascii_case(key) => Some(node),
                _ => None,
            })
        }

        pub fn text(&self, key: &str) -> Option<&str> {
            self.entries.iter().find_map(|(name, value)| match value {
                Value::Text(text) if name.eq_ignore_ascii_case(key) => Some(text.as_str()),
                _ => None,
            })
        }

        pub fn children(&self) -> impl Iterator<Item = (&str, &Node)> {
            self.entries.iter().filter_map(|(name, value)| match value {
                Value::Block(node) => Some((name.as_str(), node)),
                Value::Text(_) => None,
            })
        }
    }

    pub fn parse(text: &str) -> Node {
        let tokens = tokenize(text);
        let mut position = 0;
        block(&tokens, &mut position)
    }

    #[derive(Debug, PartialEq)]
    enum Token {
        Text(String),
        Open,
        Close,
    }

    fn block(tokens: &[Token], position: &mut usize) -> Node {
        let mut node = Node::default();
        while *position < tokens.len() {
            match &tokens[*position] {
                Token::Close => {
                    *position += 1;
                    break;
                }
                Token::Open => *position += 1,
                Token::Text(key) => {
                    *position += 1;
                    match tokens.get(*position) {
                        Some(Token::Open) => {
                            *position += 1;
                            let child = block(tokens, position);
                            node.entries.push((key.clone(), Value::Block(child)));
                        }
                        Some(Token::Text(value)) => {
                            node.entries.push((key.clone(), Value::Text(value.clone())));
                            *position += 1;
                        }
                        _ => {}
                    }
                }
            }
        }
        node
    }

    fn tokenize(text: &str) -> Vec<Token> {
        let mut tokens = Vec::new();
        let mut chars = text.chars().peekable();
        while let Some(character) = chars.next() {
            match character {
                '{' => tokens.push(Token::Open),
                '}' => tokens.push(Token::Close),
                '/' if chars.peek() == Some(&'/') => {
                    for next in chars.by_ref() {
                        if next == '\n' {
                            break;
                        }
                    }
                }
                '"' => {
                    let mut value = String::new();
                    while let Some(next) = chars.next() {
                        match next {
                            '\\' => match chars.next() {
                                Some('n') => value.push('\n'),
                                Some('t') => value.push('\t'),
                                Some(other) => value.push(other),
                                None => {}
                            },
                            '"' => break,
                            other => value.push(other),
                        }
                    }
                    tokens.push(Token::Text(value));
                }
                _ => {}
            }
        }
        tokens
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIBRARIES: &str = r#"
"libraryfolders"
{
	"0"
	{
		"path"		"C:\\Program Files (x86)\\Steam"
		"apps"
		{
			"431960"		"1006632960"
		}
	}
	"1"
	{
		"path"		"D:\\SteamLibrary"
	}
}
"#;

    const MANIFEST: &str = r#"
"AppState"
{
	"appid"		"3393110"
	"name"		"AION 2"
	"installdir"		"AION2" // commentaire
	"StateFlags"		"4"
}
"#;

    #[test]
    fn vdf_reads_nested_blocks_and_escaped_paths() {
        let tree = vdf::parse(LIBRARIES);
        let folders = tree.child("libraryfolders").unwrap();
        let paths: Vec<&str> = folders
            .children()
            .filter_map(|(_, node)| node.text("path"))
            .collect();
        assert_eq!(
            paths,
            vec![r"C:\Program Files (x86)\Steam", r"D:\SteamLibrary"]
        );
        assert_eq!(
            folders
                .child("0")
                .unwrap()
                .child("apps")
                .unwrap()
                .text("431960"),
            Some("1006632960")
        );
    }

    #[test]
    fn a_steam_manifest_becomes_a_launcher_first_entry() {
        let entry = steam_entry(&vdf::parse(MANIFEST), Path::new(r"Z:\nowhere\steamapps")).unwrap();
        assert_eq!(entry.id, "steam-3393110");
        assert_eq!(entry.name, "AION 2");
        assert_eq!(
            entry.launcher_path.as_deref(),
            Some("steam://rungameid/3393110")
        );
        assert_eq!(
            entry.track_game,
            vec![r"Z:\nowhere\steamapps\common\AION2\*".to_string()]
        );
        assert!(
            entry.track_launcher.is_empty(),
            "Steam ne compte pour aucun jeu"
        );
        assert!(!entry.installed);
    }

    #[test]
    fn steam_tools_are_skipped() {
        let manifest = MANIFEST.replace("3393110", "228980");
        assert!(steam_entry(&vdf::parse(&manifest), Path::new("Z:\\x")).is_none());
    }

    #[test]
    fn epic_manifests_launch_through_the_launcher() {
        let item = serde_json::json!({
            "DisplayName": "Fortnite", "InstallLocation": "Z:\\Epic\\Fortnite",
            "LaunchExecutable": "FortniteGame\\Binaries\\Win64\\FortniteLauncher.exe",
            "AppName": "Fortnite", "CatalogNamespace": "fn", "CatalogItemId": "4fe7",
            "bIsApplication": true
        });
        let entry = epic_entry(&item).unwrap();
        assert_eq!(entry.id, "epic-fortnite");
        assert_eq!(
            entry.launcher_path.as_deref(),
            Some("com.epicgames.launcher://apps/fn%3A4fe7%3AFortnite?action=launch&silent=true")
        );
    }

    #[test]
    fn xml_attributes_skip_comments() {
        let config = r#"<!-- <Identity Name="Faux" --> <Identity Name="Microsoft.Lovika" Publisher="CN=x" />
            <Executable Name="Dungeons\Binaries\Win64\Dungeons.exe" Id="Game" />"#;
        assert_eq!(
            xml_attribute(config, "<Identity", "Name").as_deref(),
            Some("Microsoft.Lovika")
        );
        assert_eq!(
            xml_attribute(config, "<Executable", "Id").as_deref(),
            Some("Game")
        );
    }

    #[test]
    fn an_xbox_game_launches_through_its_package() {
        let families = BTreeMap::from([(
            "microsoft.lovika".to_string(),
            "Microsoft.Lovika_8wekyb3d8bbwe".to_string(),
        )]);
        let config =
            r#"<Identity Name="Microsoft.Lovika" /><Executable Name="Dungeons.exe" Id="Game" />"#;
        let entry = xbox_entry(
            Path::new(r"D:\XboxGames\Minecraft Dungeons"),
            config,
            &families,
        )
        .unwrap();
        assert_eq!(entry.name, "Minecraft Dungeons");
        assert_eq!(
            entry.direct.as_deref(),
            Some(r"shell:AppsFolder\Microsoft.Lovika_8wekyb3d8bbwe!Game")
        );
    }

    #[test]
    fn the_same_install_folder_is_one_game() {
        let a = Entry {
            id: "steam-1".into(),
            track_game: vec![r"D:\Jeux\X\*".into()],
            ..Entry::default()
        };
        let b = Entry {
            id: "kuro-x".into(),
            track_game: vec![r"d:\jeux\x\*".into()],
            ..Entry::default()
        };
        assert!(same_game(&a, &b));
    }

    /// Détection réelle sur ce PC, pour la lire à l'œil :
    /// `cargo test scan_this_pc -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn scan_this_pc() {
        let started = std::time::Instant::now();
        let (entries, reports) = scan(&Settings::default());
        for report in &reports {
            println!(
                "[{}] {} : {} ({})",
                report.id, report.name, report.found, report.how
            );
        }
        for entry in &entries {
            println!(
                "{:<12} {:<38} launcher={:<20} direct={}",
                entry.source,
                entry.name,
                entry.launcher_name.as_deref().unwrap_or("-"),
                entry.direct.as_deref().unwrap_or("-")
            );
        }
        println!(
            "{} fiches en {} ms",
            entries.len(),
            started.elapsed().as_millis()
        );
    }
}
