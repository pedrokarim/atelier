//! La bibliothèque : les fiches détectées, corrigées par l'utilisateur.
//!
//! La détection refait la liste à chaque passage ; ce que l'utilisateur a
//! changé (nom, launcher, chemins, processus, images, favori) est gardé à
//! part dans `library.json` et réappliqué par-dessus. Une entrée ajoutée à la
//! main n'existe que là.

use std::collections::BTreeMap;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

/// Ce que lance une fiche.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    #[default]
    Game,
    /// N'importe quel programme.
    App,
    /// Une adresse : `steam://`, `https://`, un raccourci.
    Link,
}

/// Ce que fait le clic sur une fiche.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Click {
    /// Le launcher, qui fait les mises à jour. Par défaut dès qu'il y en a un.
    #[default]
    Launcher,
    /// Le jeu lui-même, sans passer par le launcher.
    Direct,
}

/// Un autre programme capable de lancer le jeu (un patch, un outil).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AltLauncher {
    pub name: String,
    pub path: String,
    #[serde(default)]
    pub args: String,
}

/// Images d'une fiche : noms de fichiers dans le cache du module.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Art {
    /// Jaquette 2:3.
    pub cover: Option<String>,
    /// Bannière large.
    pub hero: Option<String>,
    /// Logo détouré.
    pub logo: Option<String>,
    /// Icône carrée.
    pub icon: Option<String>,
    /// D'où viennent les images, en clair.
    pub source: String,
    /// Point d'intérêt de la bannière (`50% 30%`), pour y tailler une jaquette.
    pub focus: Option<String>,
    /// Source de chaque image : `cover` → « Magasin Steam ».
    pub sources: BTreeMap<String, String>,
    /// Emplacements qu'une recherche ne remplace pas : choisis à la main, ou
    /// verrouillés par l'utilisateur.
    pub locked: Vec<String>,
    /// Dernière recherche en ligne, en secondes depuis 1970 ; 0 : jamais.
    pub fetched: u64,
}

/// Les quatre emplacements d'images d'une fiche.
pub const SLOTS: [&str; 4] = ["cover", "hero", "logo", "icon"];

impl Art {
    pub fn slot(&self, slot: &str) -> Option<&String> {
        match slot {
            "cover" => self.cover.as_ref(),
            "hero" => self.hero.as_ref(),
            "logo" => self.logo.as_ref(),
            "icon" => self.icon.as_ref(),
            _ => None,
        }
    }

    pub fn slot_mut(&mut self, slot: &str) -> Option<&mut Option<String>> {
        match slot {
            "cover" => Some(&mut self.cover),
            "hero" => Some(&mut self.hero),
            "logo" => Some(&mut self.logo),
            "icon" => Some(&mut self.icon),
            _ => None,
        }
    }

    pub fn is_locked(&self, slot: &str) -> bool {
        self.locked.iter().any(|locked| locked == slot)
    }

    pub fn set_locked(&mut self, slot: &str, locked: bool) {
        self.locked.retain(|other| other != slot);
        if locked {
            self.locked.push(slot.to_string());
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Entry {
    /// Identifiant stable : la source et son identifiant (`steam-3393110`,
    /// `hoyoplay-hk4e_global`) ou `custom-…` pour une entrée ajoutée.
    pub id: String,
    pub name: String,
    pub kind: Kind,
    /// Source de détection (`steam`, `hoyoplay`, `known`, `xbox`, `custom`…).
    pub source: String,
    /// Trouvée sur ce PC au dernier passage.
    pub installed: bool,
    /// Installée sur un disque débranché : gardée, mais pas lançable.
    pub offline: bool,
    /// Launcher : identifiant (`steam`, `hoyoplay`, `kuro`…) ou `None`.
    pub launcher: Option<String>,
    /// Nom affiché du launcher.
    pub launcher_name: Option<String>,
    /// Programme ou adresse qui ouvre le launcher sur ce jeu.
    pub launcher_path: Option<String>,
    pub launcher_args: String,
    pub alt_launchers: Vec<AltLauncher>,
    /// Le jeu lui-même : exécutable, `shell:AppsFolder\…` ou adresse.
    pub direct: Option<String>,
    pub direct_args: String,
    /// Avertissement à montrer à côté du lancement direct.
    pub direct_warn: Option<String>,
    /// Processus comptés dans le temps d'écran, rangés en launcher / jeu.
    /// Un chemin se termine par un nom d'exécutable, ou par `*` pour tout ce
    /// qui tourne dans ce dossier ; un nom seul vaut partout.
    pub track_launcher: Vec<String>,
    pub track_game: Vec<String>,
    pub click: Click,
    pub favorite: bool,
    pub hotkey: Option<String>,
    pub art: Art,
    /// Identifiant Steam, pour les images du magasin.
    pub steam_app: Option<u32>,
    /// Identifiant HoYoPlay (`hk4e_global`), pour les images du launcher.
    pub hoyo_biz: Option<String>,
}

impl Entry {
    /// Le clic lance le launcher s'il y en a un et que l'utilisateur n'a pas
    /// choisi le jeu direct ; sinon le jeu.
    pub fn uses_launcher(&self, direct: bool) -> bool {
        !direct && self.click == Click::Launcher && self.launcher_path.is_some()
    }
}

/// Ce que l'utilisateur a changé, gardé entre deux détections.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Overrides {
    /// Fiches modifiées ou ajoutées, en entier.
    pub entries: BTreeMap<String, Entry>,
    /// Fiches détectées que l'utilisateur a retirées.
    pub removed: Vec<String>,
}

impl Overrides {
    pub fn load() -> Overrides {
        let Ok(path) = super::data_dir().map(|dir| dir.join("library.json")) else {
            return Overrides::default();
        };
        match std::fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|error| {
                crate::logging::log_line!("bibliothèque illisible, mise de côté : {error}");
                let _ = std::fs::rename(&path, path.with_extension("json.illisible"));
                Overrides::default()
            }),
            Err(_) => Overrides::default(),
        }
    }

    pub fn save(&self) -> Result<()> {
        let path = super::data_dir()?.join("library.json");
        let text = serde_json::to_vec_pretty(self).context("sérialisation de la bibliothèque")?;
        paths::write_atomic(&path, &text)
    }
}

/// La liste affichée : les fiches détectées, remplacées par leur version
/// modifiée quand il y en a une, plus les entrées ajoutées, sans les
/// retirées. Une fiche modifiée garde l'état « installé » de la détection.
pub fn merge(detected: Vec<Entry>, overrides: &Overrides) -> Vec<Entry> {
    let mut list: Vec<Entry> = Vec::new();
    for found in detected {
        if overrides.removed.contains(&found.id) {
            continue;
        }
        match overrides.entries.get(&found.id) {
            Some(edited) => {
                let mut edited = edited.clone();
                edited.installed = found.installed;
                edited.offline = found.offline;
                // Images trouvées depuis : elles comblent ce qui manquait.
                fill_art(&mut edited.art, &found.art);
                list.push(edited);
            }
            None => list.push(found),
        }
    }
    for (id, entry) in &overrides.entries {
        if !list.iter().any(|existing| &existing.id == id) && entry.source == "custom" {
            list.push(entry.clone());
        }
    }
    sort(&mut list);
    list
}

fn fill_art(art: &mut Art, found: &Art) {
    for (slot, new) in [
        (&mut art.cover, &found.cover),
        (&mut art.hero, &found.hero),
        (&mut art.logo, &found.logo),
        (&mut art.icon, &found.icon),
    ] {
        if slot.is_none() {
            slot.clone_from(new);
        }
    }
    if art.source.is_empty() {
        art.source.clone_from(&found.source);
    }
}

/// Favoris d'abord, puis les jeux installés, puis par nom.
pub fn sort(list: &mut [Entry]) {
    list.sort_by(|a, b| {
        b.favorite
            .cmp(&a.favorite)
            .then(b.installed.cmp(&a.installed))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
}

/// Un processus suivi par le temps d'écran appartient-il à cette règle ?
///
/// `key` est la clé du temps d'écran : le chemin complet en minuscules, où
/// les dossiers de version sont remplacés par `*`. La règle est un nom
/// d'exécutable seul, un chemin complet, ou un dossier suivi de `\*`.
pub fn track_matches(rule: &str, key: &str) -> bool {
    crate::modules::screen_time::rules::matches(rule, key)
}

/// Nom de fichier propre à une fiche : lettres, chiffres et tirets.
pub fn slug(text: &str) -> String {
    let mut out = String::new();
    for character in text.to_lowercase().chars() {
        if character.is_ascii_alphanumeric() {
            out.push(character);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    out.trim_end_matches('-').to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, name: &str) -> Entry {
        Entry {
            id: id.into(),
            name: name.into(),
            installed: true,
            source: "steam".into(),
            ..Entry::default()
        }
    }

    #[test]
    fn a_bare_name_matches_anywhere() {
        assert!(track_matches(
            "HYP.exe",
            r"c:\program files\hoyoplay\*\hyp.exe"
        ));
        assert!(!track_matches(
            "HYP.exe",
            r"c:\program files\hoyoplay\launcher.exe"
        ));
    }

    #[test]
    fn a_folder_rule_takes_everything_below_it() {
        let rule = r"D:\SteamLibrary\steamapps\common\AION2\*";
        assert!(track_matches(
            rule,
            r"d:\steamlibrary\steamapps\common\aion2\aion2\binaries\win64\aion2.exe"
        ));
        assert!(!track_matches(
            rule,
            r"d:\steamlibrary\steamapps\common\aion2.exe"
        ));
        assert!(!track_matches(
            rule,
            r"d:\steamlibrary\steamapps\common\other\game.exe"
        ));
    }

    #[test]
    fn a_full_path_respects_version_wildcards() {
        let rule = r"C:\Program Files\HoYoPlay\1.19.0.382\HYP.exe";
        assert!(track_matches(rule, r"c:\program files\hoyoplay\*\hyp.exe"));
        assert!(!track_matches(rule, r"c:\program files\other\*\hyp.exe"));
    }

    #[test]
    fn two_launchers_with_the_same_file_name_stay_apart() {
        // Kuro et Silver Palace ont chacun un « launcher.exe ».
        let kuro = r"C:\Program Files\Wuthering Waves\*";
        assert!(!track_matches(
            kuro,
            r"d:\silverpalacelauncherglobal\launcher.exe"
        ));
        assert!(track_matches(
            kuro,
            r"c:\program files\wuthering waves\launcher.exe"
        ));
    }

    #[test]
    fn user_edits_survive_a_new_scan() {
        let mut edited = entry("steam-1", "Renommé");
        edited.favorite = true;
        edited.installed = false;
        let overrides = Overrides {
            entries: BTreeMap::from([("steam-1".to_string(), edited)]),
            removed: vec!["steam-3".into()],
        };
        let mut found = entry("steam-1", "Nom Steam");
        found.art.cover = Some("cover.jpg".into());
        let list = merge(
            vec![found, entry("steam-2", "Autre"), entry("steam-3", "Retiré")],
            &overrides,
        );
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].name, "Renommé");
        assert!(list[0].installed, "l'état installé vient de la détection");
        assert_eq!(list[0].art.cover.as_deref(), Some("cover.jpg"));
    }

    #[test]
    fn custom_entries_are_kept_without_detection() {
        let mut custom = entry("custom-blender", "Blender");
        custom.source = "custom".into();
        custom.kind = Kind::App;
        let overrides = Overrides {
            entries: BTreeMap::from([("custom-blender".to_string(), custom)]),
            removed: Vec::new(),
        };
        let list = merge(Vec::new(), &overrides);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].kind, Kind::App);
    }

    #[test]
    fn the_launcher_comes_first_unless_asked_otherwise() {
        let mut game = entry("x", "X");
        game.launcher_path = Some("launcher.exe".into());
        assert!(game.uses_launcher(false));
        assert!(!game.uses_launcher(true));
        game.click = Click::Direct;
        assert!(!game.uses_launcher(false));
        game.click = Click::Launcher;
        game.launcher_path = None;
        assert!(!game.uses_launcher(false));
    }

    #[test]
    fn slugs_are_file_safe() {
        assert_eq!(slug("Honkai: Star Rail"), "honkai-star-rail");
        assert_eq!(slug("  Azur Promilia (JP) "), "azur-promilia-jp");
    }
}
