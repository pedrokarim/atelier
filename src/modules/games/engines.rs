//! Jeux qu'aucun launcher ne déclare, reconnus à leurs fichiers.
//!
//! Un jeu porte presque toujours la marque de son moteur : `UnityPlayer.dll`
//! et un dossier `<jeu>_Data` pour Unity, un dossier `Engine` et un
//! `*-Win64-Shipping.exe` pour Unreal, un `.pck` pour Godot, un `data.win`
//! pour GameMaker, un dossier `renpy` pour Ren'Py, `nw.dll` et un dossier
//! `www` pour RPG Maker. Ces marques suffisent à trouver un jeu installé à la
//! main, copié depuis un autre disque ou posé sur un disque externe.

use std::fs;
use std::path::{Path, PathBuf};

use super::detect::{NOT_THE_GAME, main_executable};

/// Un jeu reconnu dans un dossier.
#[derive(Debug, Clone, PartialEq)]
pub struct Found {
    pub engine: &'static str,
    pub name: String,
    pub executable: PathBuf,
}

/// Cherche un moteur connu dans `folder`, sans descendre plus bas que ce
/// qu'exige chaque moteur.
pub fn recognize(folder: &Path) -> Option<Found> {
    let files = listing(folder);
    let has_file = |name: &str| {
        files
            .iter()
            .any(|(file, dir)| !dir && file.eq_ignore_ascii_case(name))
    };
    let has_dir = |name: &str| {
        files
            .iter()
            .any(|(file, dir)| *dir && file.eq_ignore_ascii_case(name))
    };
    let executables: Vec<&String> = files
        .iter()
        .filter(|(file, dir)| !dir && is_game_exe(file))
        .map(|(file, _)| file)
        .collect();

    // Unity : `X.exe` à côté de `X_Data`.
    if has_file("UnityPlayer.dll") {
        for exe in &executables {
            let stem = exe_stem(exe);
            let data = format!("{stem}_Data");
            if has_dir(&data) {
                let name = unity_product(&folder.join(&data)).unwrap_or_else(|| stem.to_string());
                return Some(found("Unity", name, folder.join(exe)));
            }
        }
    }

    // Unreal : un dossier `Engine`, et le jeu dans `<Projet>\Binaries\Win64`.
    if has_dir("Engine")
        && let Some(shipping) = unreal_shipping(folder, &files)
    {
        let executable = executables
            .first()
            .map(|exe| folder.join(exe))
            .unwrap_or(shipping);
        return Some(found("Unreal", folder_name(folder), executable));
    }

    // Godot : `X.exe` et `X.pck`.
    for exe in &executables {
        if has_file(&format!("{}.pck", exe_stem(exe))) {
            return Some(found("Godot", folder_name(folder), folder.join(exe)));
        }
    }

    // GameMaker : `data.win` à côté du programme.
    if has_file("data.win") && executables.len() == 1 {
        return Some(found(
            "GameMaker",
            folder_name(folder),
            folder.join(executables[0]),
        ));
    }

    // Ren'Py : dossiers `renpy` et `game`.
    if has_dir("renpy") && has_dir("game") {
        let exe = executables
            .iter()
            .find(|exe| !exe.to_lowercase().ends_with("-32.exe"))?;
        return Some(found("Ren'Py", folder_name(folder), folder.join(exe)));
    }

    // RPG Maker MV et MZ : NW.js et un dossier `www` (MV) ou `js` + `data` (MZ).
    if has_file("nw.dll") && (has_dir("www") || (has_dir("js") && has_dir("data"))) {
        let exe = executables
            .iter()
            .find(|exe| exe.eq_ignore_ascii_case("Game.exe"))
            .or(executables.first())?;
        return Some(found("RPG Maker", folder_name(folder), folder.join(exe)));
    }

    None
}

fn found(engine: &'static str, name: String, executable: PathBuf) -> Found {
    Found {
        engine,
        name,
        executable,
    }
}

/// Le nom du jeu tel que Unity l'enregistre : seconde ligne de `app.info`.
fn unity_product(data: &Path) -> Option<String> {
    let text = fs::read_to_string(data.join("app.info")).ok()?;
    let name = text.lines().nth(1)?.trim();
    (!name.is_empty()).then(|| name.to_string())
}

/// `<Projet>\Binaries\Win64\<Projet>-Win64-Shipping.exe`, un niveau ou deux
/// sous le dossier du jeu.
fn unreal_shipping(folder: &Path, files: &[(String, bool)]) -> Option<PathBuf> {
    for (project, dir) in files {
        if !dir || project.eq_ignore_ascii_case("Engine") {
            continue;
        }
        let binaries = folder.join(project).join("Binaries").join("Win64");
        for (file, is_dir) in listing(&binaries) {
            if !is_dir && file.to_lowercase().ends_with("-shipping.exe") {
                return Some(binaries.join(file));
            }
        }
    }
    None
}

fn listing(folder: &Path) -> Vec<(String, bool)> {
    fs::read_dir(folder)
        .map(|read| {
            read.flatten()
                .map(|entry| {
                    let dir = entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false);
                    (entry.file_name().to_string_lossy().to_string(), dir)
                })
                .collect()
        })
        .unwrap_or_default()
}

fn is_game_exe(file: &str) -> bool {
    let lower = file.to_lowercase();
    lower.ends_with(".exe") && !NOT_THE_GAME.iter().any(|part| lower.contains(part))
}

fn exe_stem(file: &str) -> &str {
    &file[..file.len() - 4]
}

pub fn folder_name(folder: &Path) -> String {
    folder
        .file_name()
        .map(|name| {
            name.to_string_lossy()
                .replace(['_', '.'], " ")
                .trim()
                .to_string()
        })
        .unwrap_or_default()
}

/// Dossiers qui rangent des jeux sans en être un : on s'arrête juste en
/// dessous en remontant depuis un exécutable.
const SHELVES: &[&str] = &[
    "common",
    "games",
    "jeux",
    "program files",
    "program files (x86)",
    "xboxgames",
    "steamlibrary",
    "steamapps",
    "epic games",
    "gog games",
    "gog galaxy",
    "ubisoft game launcher",
    "ea games",
    "riot games",
    "amazon games",
    "itch",
    "apps",
    "desktop",
    "bureau",
    "downloads",
    "téléchargements",
    "documents",
];

/// Dossier d'installation d'un jeu à partir de son exécutable : l'ancêtre
/// posé à la racine d'un disque ou dans un dossier qui range des jeux.
///
/// `D:\TowerOfFantasy_Global\Client\WindowsNoEditor\Hotta\Binaries\Win64\QRSL.exe`
/// donne `D:\TowerOfFantasy_Global`.
pub fn install_root(executable: &Path) -> Option<PathBuf> {
    let mut current = executable.parent()?;
    loop {
        let parent = current.parent()?;
        let is_drive = parent.parent().is_none();
        let parent_name = parent
            .file_name()
            .map(|name| name.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if is_drive || SHELVES.contains(&parent_name.as_str()) {
            return Some(current.to_path_buf());
        }
        current = parent;
    }
}

/// Dossier du jeu à partir de son exécutable : le premier ancêtre qui porte
/// la marque d'un moteur (dossier `Engine`, `UnityPlayer.dll`), à défaut le
/// dossier d'installation. `D:\Netmarble Game\STARDIVE\BigCat\Binaries\Win64\…`
/// donne `D:\Netmarble Game\STARDIVE`, pas le dossier de l'éditeur.
pub fn game_root(executable: &Path) -> Option<PathBuf> {
    let top = install_root(executable)?;
    let mut current = executable.parent();
    while let Some(folder) = current {
        if folder.join("Engine").is_dir() || folder.join("UnityPlayer.dll").is_file() {
            return Some(folder.to_path_buf());
        }
        if folder == top {
            break;
        }
        current = folder.parent();
    }
    Some(top)
}

/// Le programme du jeu dans un dossier d'installation reconnu par un
/// launcher, quand le moteur ne le désigne pas : délégué à la recherche
/// générale.
pub fn guess_executable(folder: &Path, name: &str) -> Option<PathBuf> {
    recognize(folder)
        .map(|found| found.executable)
        .or_else(|| main_executable(folder, name))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("atelier-games-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn touch(path: &Path) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, b"x").unwrap();
    }

    #[test]
    fn unity_games_take_their_name_from_app_info() {
        let dir = scratch("unity");
        touch(&dir.join("UnityPlayer.dll"));
        touch(&dir.join("UnityCrashHandler64.exe"));
        touch(&dir.join("Snow.exe"));
        fs::create_dir_all(dir.join("Snow_Data")).unwrap();
        fs::write(
            dir.join("Snow_Data").join("app.info"),
            "Seasun\nSnowbreak: Containment Zone",
        )
        .unwrap();
        let found = recognize(&dir).unwrap();
        assert_eq!(found.engine, "Unity");
        assert_eq!(found.name, "Snowbreak: Containment Zone");
        assert_eq!(found.executable, dir.join("Snow.exe"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unreal_games_prefer_the_root_program() {
        let dir = scratch("Unreal_Game");
        fs::create_dir_all(dir.join("Engine").join("Binaries")).unwrap();
        touch(
            &dir.join("HT")
                .join("Binaries")
                .join("Win64")
                .join("HTGame-Win64-Shipping.exe"),
        );
        touch(&dir.join("HTGame.exe"));
        let found = recognize(&dir).unwrap();
        assert_eq!(found.engine, "Unreal");
        assert_eq!(found.executable, dir.join("HTGame.exe"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_plain_folder_is_not_a_game() {
        let dir = scratch("plain");
        touch(&dir.join("tool.exe"));
        touch(&dir.join("readme.txt"));
        assert_eq!(recognize(&dir), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_install_root_stops_below_a_shelf_or_a_drive() {
        assert_eq!(
            install_root(Path::new(
                r"D:\TowerOfFantasy_Global\Client\WindowsNoEditor\Hotta\Binaries\Win64\QRSL.exe"
            )),
            Some(PathBuf::from(r"D:\TowerOfFantasy_Global"))
        );
        assert_eq!(
            install_root(Path::new(
                r"C:\Program Files (x86)\Duet Night Abyss\DNA Game\EM\Binaries\Win64\EM-Win64-Shipping.exe"
            )),
            Some(PathBuf::from(r"C:\Program Files (x86)\Duet Night Abyss"))
        );
        assert_eq!(
            install_root(Path::new(
                r"C:\Program Files\HoYoPlay\games\Genshin Impact game\GenshinImpact.exe"
            )),
            Some(PathBuf::from(
                r"C:\Program Files\HoYoPlay\games\Genshin Impact game"
            ))
        );
    }
}
