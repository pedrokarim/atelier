//! Les autres boutiques et ce que Windows sait des jeux.
//!
//! - **GOG Galaxy, Ubisoft Connect, Rockstar** : leurs clés de registre.
//! - **Riot** : les fichiers `*.product_settings.yaml` du client.
//! - **Amazon Games** : ses clés de désinstallation `AmazonGames/…`.
//! - **Battle.net, EA app et éditeurs de jeux** : les programmes installés
//!   dont l'éditeur est un éditeur de jeux.
//! - **Windows** : la liste des jeux que la Game Bar a reconnus
//!   (`GameConfigStore`), y compris ceux qu'aucun launcher ne déclare.

use std::fs;
use std::path::{Path, PathBuf};

use winreg::RegKey;
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

use super::engines::{game_root, guess_executable};
use super::library::{Entry, slug};

const WOW: &str = r"SOFTWARE\WOW6432Node";

fn exists(path: &Path) -> bool {
    path.exists()
}

fn text(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

fn folder_rule(folder: &Path) -> Vec<String> {
    vec![format!("{}\\*", text(folder).trim_end_matches('\\'))]
}

// --- Programmes installés -------------------------------------------------

/// Une clé de désinstallation, lue une fois par passage.
#[derive(Debug, Clone, Default)]
pub struct Installed {
    pub key: String,
    pub name: String,
    pub publisher: String,
    pub location: Option<PathBuf>,
    /// Programme désigné par `DisplayIcon`, s'il existe et n'est pas le
    /// désinstalleur.
    pub icon_exe: Option<PathBuf>,
    pub uninstall: String,
}

pub fn installed_programs() -> Vec<Installed> {
    let mut list = Vec::new();
    let places = [
        (
            HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Uninstall".to_string(),
        ),
        (
            HKEY_LOCAL_MACHINE,
            r"Software\Microsoft\Windows\CurrentVersion\Uninstall".to_string(),
        ),
        (
            HKEY_LOCAL_MACHINE,
            format!(r"{WOW}\Microsoft\Windows\CurrentVersion\Uninstall"),
        ),
    ];
    for (hive, path) in places {
        let Ok(root) = RegKey::predef(hive).open_subkey(&path) else {
            continue;
        };
        for key in root.enum_keys().flatten() {
            let Ok(entry) = root.open_subkey(&key) else {
                continue;
            };
            let value = |name: &str| {
                entry
                    .get_value::<String, _>(name)
                    .unwrap_or_default()
                    .trim()
                    .to_string()
            };
            let name = value("DisplayName");
            if name.is_empty() || entry.get_value::<u32, _>("SystemComponent").unwrap_or(0) == 1 {
                continue;
            }
            let icon = value("DisplayIcon");
            let icon_exe = PathBuf::from(icon.split(',').next().unwrap_or("").trim_matches('"'));
            let icon_exe = (icon_exe
                .extension()
                .and_then(|ext| ext.to_str())
                .map(str::to_lowercase)
                == Some("exe".into())
                && !icon_exe.to_string_lossy().to_lowercase().contains("unins")
                && icon_exe.is_file())
            .then_some(icon_exe);
            let location = value("InstallLocation");
            let location = if location.is_empty() {
                icon_exe
                    .as_ref()
                    .and_then(|exe| exe.parent().map(Path::to_path_buf))
            } else {
                Some(PathBuf::from(location.trim_matches('"')))
            };
            list.push(Installed {
                key,
                name,
                publisher: value("Publisher"),
                location,
                icon_exe,
                uninstall: value("UninstallString"),
            });
        }
    }
    list
}

// --- GOG Galaxy -----------------------------------------------------------

pub fn gog() -> (Vec<Entry>, String) {
    let Ok(root) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(format!(r"{WOW}\GOG.com\Games"))
    else {
        return (Vec::new(), "GOG Galaxy n’est pas installé".into());
    };
    let client: Option<PathBuf> = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(format!(r"{WOW}\GOG.com\GalaxyClient\paths"))
        .and_then(|key| key.get_value::<String, _>("client"))
        .ok()
        .map(|folder| PathBuf::from(folder).join("GalaxyClient.exe"))
        .filter(|path| path.is_file());
    let mut entries = Vec::new();
    for id in root.enum_keys().flatten() {
        let Ok(key) = root.open_subkey(&id) else {
            continue;
        };
        let value = |name: &str| key.get_value::<String, _>(name).unwrap_or_default();
        let folder = PathBuf::from(value("path"));
        let name = value("gameName");
        if name.is_empty() || !folder.is_dir() {
            continue;
        }
        let exe = PathBuf::from(value("exe"));
        entries.push(Entry {
            id: format!("gog-{id}"),
            name,
            source: "gog".into(),
            installed: true,
            launcher: client.as_ref().map(|_| "gog".to_string()),
            launcher_name: client.as_ref().map(|_| "GOG Galaxy".to_string()),
            launcher_path: client.as_ref().map(|path| text(path)),
            launcher_args: format!("/command=runGame /gameId={id} /path=\"{}\"", text(&folder)),
            direct: exe.is_file().then(|| text(&exe)),
            track_launcher: vec!["GalaxyClient.exe".into()],
            track_game: folder_rule(&folder),
            ..Entry::default()
        });
    }
    (entries, format!(r"Registre HKLM\{WOW}\GOG.com\Games"))
}

// --- Ubisoft Connect ------------------------------------------------------

pub fn ubisoft(installed: &[Installed]) -> (Vec<Entry>, String) {
    let Ok(root) =
        RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(format!(r"{WOW}\Ubisoft\Launcher\Installs"))
    else {
        return (Vec::new(), "Ubisoft Connect n’est pas installé".into());
    };
    let mut entries = Vec::new();
    for id in root.enum_keys().flatten() {
        let Ok(key) = root.open_subkey(&id) else {
            continue;
        };
        let folder = PathBuf::from(key.get_value::<String, _>("InstallDir").unwrap_or_default());
        if !folder.is_dir() {
            continue;
        }
        let name = installed
            .iter()
            .find(|program| program.key == format!("Uplay Install {id}"))
            .map(|program| program.name.clone())
            .unwrap_or_else(|| super::engines::folder_name(&folder));
        entries.push(Entry {
            id: format!("ubisoft-{id}"),
            direct: guess_executable(&folder, &name).map(|path| text(&path)),
            name,
            source: "ubisoft".into(),
            installed: true,
            launcher: Some("ubisoft".into()),
            launcher_name: Some("Ubisoft Connect".into()),
            launcher_path: Some(format!("uplay://launch/{id}/0")),
            direct_warn: Some("Les jeux Ubisoft rouvrent Ubisoft Connect au démarrage.".into()),
            track_launcher: vec!["UbisoftConnect.exe".into(), "upc.exe".into()],
            track_game: folder_rule(&folder),
            ..Entry::default()
        });
    }
    (
        entries,
        format!(r"Registre HKLM\{WOW}\Ubisoft\Launcher\Installs"),
    )
}

// --- Rockstar Games Launcher ----------------------------------------------

pub fn rockstar() -> (Vec<Entry>, String) {
    let Ok(root) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(format!(r"{WOW}\Rockstar Games"))
    else {
        return (
            Vec::new(),
            "Rockstar Games Launcher n’est pas installé".into(),
        );
    };
    let mut entries = Vec::new();
    for title in root.enum_keys().flatten() {
        if title.eq_ignore_ascii_case("Launcher") || title.contains("Social Club") {
            continue;
        }
        let Ok(key) = root.open_subkey(&title) else {
            continue;
        };
        let folder = PathBuf::from(
            key.get_value::<String, _>("InstallFolder")
                .unwrap_or_default(),
        );
        if !folder.is_dir() {
            continue;
        }
        entries.push(Entry {
            id: format!("rockstar-{}", slug(&title)),
            direct: guess_executable(&folder, &title).map(|path| text(&path)),
            name: title,
            source: "rockstar".into(),
            installed: true,
            track_launcher: vec!["Launcher.exe".into(), "SocialClubHelper.exe".into()],
            track_game: folder_rule(&folder),
            ..Entry::default()
        });
    }
    (entries, format!(r"Registre HKLM\{WOW}\Rockstar Games"))
}

// --- Riot Games -----------------------------------------------------------

const RIOT_GAMES: &[(&str, &str)] = &[
    ("league_of_legends", "League of Legends"),
    ("valorant", "VALORANT"),
    ("bacon", "Legends of Runeterra"),
    ("lion", "2XKO"),
];

pub fn riot() -> (Vec<Entry>, String) {
    let metadata = PathBuf::from(r"C:\ProgramData\Riot Games\Metadata");
    let client = fs::read_to_string(r"C:\ProgramData\Riot Games\RiotClientInstalls.json")
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|json| {
            json.get("rc_default")
                .and_then(|path| path.as_str())
                .map(PathBuf::from)
        })
        .filter(|path| path.is_file());
    let mut entries = Vec::new();
    for product in fs::read_dir(&metadata).into_iter().flatten().flatten() {
        let product_dir = product.path();
        let id = product.file_name().to_string_lossy().to_string();
        let settings = product_dir.join(format!("{id}.product_settings.yaml"));
        let Ok(yaml) = fs::read_to_string(&settings) else {
            continue;
        };
        let Some(folder) = yaml_value(&yaml, "product_install_full_path").map(PathBuf::from) else {
            continue;
        };
        let (product_id, patchline) = id.split_once('.').unwrap_or((&id, "live"));
        let name = RIOT_GAMES
            .iter()
            .find(|(known, _)| *known == product_id)
            .map(|(_, name)| name.to_string())
            .unwrap_or_else(|| super::engines::folder_name(&folder));
        entries.push(Entry {
            id: format!("riot-{}", slug(product_id)),
            name,
            source: "riot".into(),
            installed: folder.is_dir(),
            launcher: client.as_ref().map(|_| "riot".to_string()),
            launcher_name: client.as_ref().map(|_| "Riot Client".to_string()),
            launcher_path: client.as_ref().map(|path| text(path)),
            launcher_args: format!("--launch-product={product_id} --launch-patchline={patchline}"),
            direct_warn: Some("Les jeux Riot ne démarrent que par le Riot Client.".into()),
            track_launcher: vec!["RiotClientServices.exe".into(), "RiotClientUx.exe".into()],
            track_game: folder_rule(&folder),
            ..Entry::default()
        });
    }
    let how = if metadata.is_dir() {
        format!("{} (*.product_settings.yaml)", metadata.display())
    } else {
        "Riot Client n’est pas installé".into()
    };
    (entries, how)
}

/// Valeur d'une clé de premier niveau dans un YAML simple.
fn yaml_value(yaml: &str, key: &str) -> Option<String> {
    yaml.lines().find_map(|line| {
        let rest = line.strip_prefix(key)?.trim_start().strip_prefix(':')?;
        let value = rest.trim().trim_matches('"').trim_matches('\'');
        (!value.is_empty()).then(|| value.replace('/', "\\"))
    })
}

// --- Amazon Games ---------------------------------------------------------

pub fn amazon(installed: &[Installed]) -> (Vec<Entry>, String) {
    let mut entries = Vec::new();
    for program in installed
        .iter()
        .filter(|program| program.key.starts_with("AmazonGames/"))
    {
        let Some(folder) = program.location.clone().filter(|folder| folder.is_dir()) else {
            continue;
        };
        let product = program
            .uninstall
            .split_whitespace()
            .skip_while(|part| *part != "-p")
            .nth(1)
            .map(|id| id.trim_matches('"').to_string());
        entries.push(Entry {
            id: format!("amazon-{}", slug(&program.name)),
            name: program.name.clone(),
            source: "amazon".into(),
            installed: true,
            launcher: product.as_ref().map(|_| "amazon".to_string()),
            launcher_name: product.as_ref().map(|_| "Amazon Games".to_string()),
            launcher_path: product.map(|id| format!("amazon-games://play/{id}")),
            direct: guess_executable(&folder, &program.name).map(|path| text(&path)),
            track_launcher: vec!["Amazon Games UI.exe".into()],
            track_game: folder_rule(&folder),
            ..Entry::default()
        });
    }
    (entries, "Clés de désinstallation AmazonGames/…".into())
}

// --- Éditeurs de jeux -----------------------------------------------------

/// Éditeurs dont tout programme installé est un jeu, ou son launcher.
const PUBLISHERS: &[&str] = &[
    "activision",
    "bandai namco",
    "blizzard",
    "bluepoch",
    "capcom",
    "cognosphere",
    "electronic arts",
    "gryphline",
    "hero games",
    "hypergryph",
    "infold",
    "kakao games",
    "konami",
    "krafton",
    "kuro games",
    "kurogames",
    "level infinite",
    "mihoyo",
    "ncsoft",
    "netease",
    "netmarble",
    "nexon",
    "papergames",
    "pearl abyss",
    "perfect world",
    "seasun",
    "sega",
    "shift up",
    "smilegate",
    "square enix",
    "sunborn",
    "tencent games",
    "yostar",
    "hotta studio",
    "nuverse",
    "manjuu",
    "skystone",
    "xd inc",
    "lilith games",
    "kingsoft",
    "neowiz",
    "wemade",
    "com2us",
    "gravity",
    "pmang",
    "hoyoverse",
    "fromsoftware",
    "devolver",
];

/// Programmes installés qui ne sont pas des jeux, même chez ces éditeurs.
const NOT_GAMES: &[&str] = &[
    "launcher",
    "gryphlink",
    "hoyoplay",
    "kuro games",
    "wegame",
    "stove",
    "pmang",
    "battle.net",
    "ea app",
    "origin",
    "anticheat",
    "anti-cheat",
    "redistributable",
    "runtime",
    "driver",
    "toolkit",
    "helper",
    "uninstall",
    "updater",
    "service",
];

/// Battle.net ouvre un jeu par son code.
const BATTLENET: &[(&str, &str)] = &[
    ("world of warcraft", "WoW"),
    ("overwatch", "Pro"),
    ("diablo iv", "Fen"),
    ("diablo iii", "D3"),
    ("diablo ii: resurrected", "OSI"),
    ("hearthstone", "WTCG"),
    ("starcraft ii", "S2"),
    ("starcraft", "S1"),
    ("heroes of the storm", "Hero"),
    ("call of duty", "Auks"),
];

pub fn publishers(installed: &[Installed]) -> (Vec<Entry>, String) {
    let mut entries = Vec::new();
    for program in installed {
        let publisher = program.publisher.to_lowercase();
        let name = program.name.to_lowercase();
        if !PUBLISHERS.iter().any(|known| publisher.contains(known))
            || NOT_GAMES.iter().any(|word| name.contains(word))
        {
            continue;
        }
        let Some(folder) = program.location.clone().filter(|folder| folder.is_dir()) else {
            continue;
        };
        let icon_is_launcher = program
            .icon_exe
            .as_ref()
            .is_some_and(|exe| exe.to_string_lossy().to_lowercase().contains("launch"));
        let direct = program
            .icon_exe
            .clone()
            .filter(|_| !icon_is_launcher)
            .or_else(|| guess_executable(&folder, &program.name));
        let battlenet = publisher
            .contains("blizzard")
            .then(|| BATTLENET.iter().find(|(title, _)| name.starts_with(title)))
            .flatten();
        let ea = publisher.contains("electronic arts");
        let mut entry = Entry {
            id: format!("installed-{}", slug(&program.name)),
            name: program.name.clone(),
            source: "publishers".into(),
            installed: true,
            direct: direct.map(|path| text(&path)),
            track_game: folder_rule(&folder),
            ..Entry::default()
        };
        if icon_is_launcher && let Some(launcher) = &program.icon_exe {
            entry.launcher = Some("own".into());
            entry.launcher_name = launcher
                .file_stem()
                .map(|stem| stem.to_string_lossy().to_string());
            entry.launcher_path = Some(text(launcher));
            entry.track_launcher = vec![text(launcher)];
        } else if let Some((_, code)) = battlenet {
            entry.launcher = Some("battlenet".into());
            entry.launcher_name = Some("Battle.net".into());
            entry.launcher_path = Some(format!("battlenet://{code}"));
            entry.track_launcher = vec!["Battle.net.exe".into()];
        } else if ea {
            entry.launcher_name = Some("EA app".into());
            entry.track_launcher = vec!["EADesktop.exe".into()];
        }
        entries.push(entry);
    }
    (
        entries,
        "Programmes installés d’éditeurs de jeux connus".into(),
    )
}

// --- Ce que Windows a reconnu ---------------------------------------------

/// Programmes que la Game Bar prend parfois pour des jeux.
const NOT_A_GAME_EXE: &[&str] = &[
    "javaw.exe",
    "java.exe",
    "python.exe",
    "pythonw.exe",
    "explorer.exe",
    "chrome.exe",
    "msedge.exe",
    "firefox.exe",
    "brave.exe",
    "obs64.exe",
    "discord.exe",
    "code.exe",
    "atelier.exe",
    "vlc.exe",
    "mpv.exe",
];

pub fn windows() -> (Vec<Entry>, String) {
    let mut entries = Vec::new();
    let Ok(root) =
        RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"System\GameConfigStore\Children")
    else {
        return (entries, "La Game Bar n’a encore reconnu aucun jeu".into());
    };
    for child in root.enum_keys().flatten() {
        let Ok(key) = root.open_subkey(&child) else {
            continue;
        };
        let Ok(path) = key.get_value::<String, _>("MatchedExeFullPath") else {
            continue;
        };
        let exe = PathBuf::from(&path);
        let file = exe
            .file_name()
            .map(|name| name.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        let lower = path.to_lowercase();
        if !exists(&exe)
            || NOT_A_GAME_EXE.contains(&file.as_str())
            || lower.contains(r"\windows\")
            || lower.contains(r"\google\play games\")
        {
            continue;
        }
        let folder = game_root(&exe).unwrap_or_else(|| exe.parent().unwrap_or(&exe).to_path_buf());
        // Un Unreal place son vrai programme dans `Binaries\Win64` ; celui
        // à la racine passe par les vérifications du jeu.
        let direct = super::engines::recognize(&folder)
            .map(|found| found.executable)
            .unwrap_or_else(|| exe.clone());
        let name = crate::modules::screen_time::probe::executable_name(&path)
            .filter(|name| {
                !name.to_lowercase().contains("unreal") && !name.to_lowercase().contains("shipping")
            })
            .unwrap_or_else(|| super::engines::folder_name(&folder));
        entries.push(Entry {
            id: format!("windows-{}", slug(&super::engines::folder_name(&folder))),
            name,
            source: "windows".into(),
            installed: true,
            direct: Some(text(&direct)),
            track_game: folder_rule(&folder),
            ..Entry::default()
        });
    }
    (
        entries,
        r"Jeux reconnus par la Game Bar (HKCU\System\GameConfigStore)".into(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn riot_settings_give_the_install_folder() {
        let yaml = "product_install_full_path: \"C:/Riot Games/VALORANT/live\"\nproduct_install_root: \"C:/Riot Games\"\n";
        assert_eq!(
            yaml_value(yaml, "product_install_full_path").as_deref(),
            Some(r"C:\Riot Games\VALORANT\live")
        );
        assert_eq!(yaml_value(yaml, "missing"), None);
    }
}
