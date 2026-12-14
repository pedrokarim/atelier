//! Assemblage des pages embarquées.
//!
//! Chaque page est un gabarit (`ui/*.html`) dans lequel l'hôte insère la
//! feuille de style commune, le noyau JavaScript, les scripts des modules et
//! les données de démarrage. Tout est embarqué dans le binaire.

use std::sync::Arc;

use serde_json::Value;

use crate::modules::Module;

/// Colle des fichiers de `ui/`, dans l'ordre donné, en un seul texte
/// embarqué dans le binaire. Un module y liste ses fichiers : ils partagent
/// la même portée, comme s'ils n'en faisaient qu'un, et un fichier absent
/// arrête la compilation.
///
/// ```ignore
/// const SCRIPT: &str = crate::ui_files!("modules/games/format.js", "modules/games/module.js");
/// ```
#[macro_export]
macro_rules! ui_files {
    ($($file:literal),+ $(,)?) => {
        concat!($(include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/ui/", $file))),+)
    };
}

const CORE_CSS: &str = crate::ui_files!(
    "core/styles/base.css",
    "core/styles/orbs.css",
    "core/styles/buttons.css",
    "core/styles/fields.css",
    "core/styles/settings.css",
    "core/styles/cards.css",
    "core/styles/charts.css",
    "core/styles/widgets.css",
    "core/styles/menus.css",
    "core/styles/hotkeys.css",
    "core/styles/desk.css",
    "core/styles/dialogs.css",
    "core/styles/toasts.css",
    "core/styles/motion.css",
);
/// Le noyau : ses fichiers partagent une portée, celle de la fonction qui
/// construit `Atelier`. `core/api.js` déclare `api`, ce que la fonction rend.
const CORE_JS: &str = concat!(
    "\"use strict\";\n\nconst Atelier = (() => {\n",
    crate::ui_files!(
        "core/host.js",
        "core/registry.js",
        "core/format.js",
        "core/icons.js",
        "core/tooltip.js",
        "core/menu.js",
        "core/dialog.js",
        "core/motion.js",
        "core/data-motion.js",
        "core/goo.js",
        "core/toast.js",
        "core/fit-rows.js",
        "core/widget.js",
        "core/audit.js",
        "core/orbs.js",
        "core/theme.js",
        "core/hotkey.js",
        "core/api.js",
    ),
    "return api;\n})();\n\nwindow.Atelier = Atelier;\n"
);
/// Moteur des orbes de chargement, thinking-orbs de Jakub Antalik, sous
/// licence MIT (`ui/vendor/thinking-orbs.LICENSE.txt`).
const ORBS_JS: &str = include_str!("../ui/vendor/thinking-orbs.js");
/// Avatars de l'assistant (bot-avatars) et liseré lumineux (border-beam),
/// portés de Libraries.dev sous licence MIT : fenêtre principale seulement.
const BOTS_JS: &str = concat!(
    include_str!("../ui/vendor/bot-avatars.js"),
    "\n",
    include_str!("../ui/vendor/bot-avatars.element.js")
);
const BEAM_JS: &str = include_str!("../ui/vendor/border-beam.js");
const ICONS_JS: &str = include_str!("../ui/vendor/icon-sets.js");
const BRANDS_JS: &str = include_str!("../ui/vendor/brands.js");
const VENDORS_JS: &str = include_str!("../ui/vendor/hardware-vendors.js");
const PALETTES_CSS: &str = include_str!("../ui/palettes.css");
const SHELL: &str = include_str!("../ui/shell/shell.html");
const SHELL_CSS: &str = crate::ui_files!(
    "shell/styles/frame.css",
    "shell/styles/sidebar.css",
    "shell/styles/titlebar.css",
    "shell/styles/content.css",
    "shell/styles/home.css",
    "shell/styles/settings.css",
);
const SHELL_JS: &str = crate::ui_files!(
    "shell/nav.js",
    "shell/home.js",
    "shell/lab.js",
    "shell/settings/parts.js",
    "shell/settings/appearance.js",
    "shell/settings/page.js",
    "shell/updates.js",
    "shell/sidebar.js",
    "shell/titlebar.js",
    "shell/boot.js",
);
const WIDGET: &str = include_str!("../ui/widget.html");
const OVERLAY: &str = include_str!("../ui/overlay.html");
const DESK: &str = include_str!("../ui/desk.html");
const NOTICE: &str = include_str!("../ui/notice.html");

/// Geist, de Vercel, sous licence SIL OFL 1.1 (`assets/fonts/OFL.txt`).
/// Embarquée pour que l'interface ait la même allure hors ligne et sur toute
/// machine.
const GEIST_SANS: &[u8] = include_bytes!("../assets/fonts/Geist-Variable.woff2");
const GEIST_MONO: &[u8] = include_bytes!("../assets/fonts/GeistMono-Variable.woff2");

/// Déclarations `@font-face`, polices incluses en données : la page est
/// chargée depuis une chaîne et n'a pas d'adresse d'où charger un fichier.
fn font_faces() -> &'static str {
    use base64::Engine;
    use base64::engine::general_purpose::STANDARD;
    use std::sync::OnceLock;

    static FACES: OnceLock<String> = OnceLock::new();
    FACES.get_or_init(|| {
        let face = |family: &str, bytes: &[u8]| {
            format!(
                "@font-face {{ font-family: \"{family}\"; font-weight: 100 900; font-style: normal; \
                 font-display: block; src: url(data:font/woff2;base64,{}) format(\"woff2\"); }}\n",
                STANDARD.encode(bytes)
            )
        };
        face("Geist", GEIST_SANS) + &face("Geist Mono", GEIST_MONO)
    })
}

#[derive(Clone, Copy)]
pub enum Page {
    /// Fenêtre principale : accueil, pages des modules, réglages.
    Shell,
    /// Un widget épinglé sur le bureau.
    Widget,
    /// Notification dans le coin de l'écran.
    Notice,
    /// Voile plein écran d'un module (le lanceur de jeux).
    Overlay,
    /// Widget libre du bureau, transparent.
    Desk,
}

/// Isole le script d'un module : une erreur dans l'un ne doit pas priver la
/// page des autres.
fn wrap_module(id: &str, script: &str) -> String {
    format!(
        "(function () {{\ntry {{\n{script}\n}} catch (error) {{ Atelier.moduleFailed({}, error); }}\n}})();\n",
        crate::ipc::json(id)
    )
}

pub fn render(
    page: Page,
    modules: &[Arc<dyn Module>],
    dark: bool,
    appearance: &crate::appearance::Appearance,
    boot: &Value,
) -> String {
    let template = match page {
        Page::Shell => SHELL,
        Page::Widget => WIDGET,
        Page::Overlay => OVERLAY,
        Page::Desk => DESK,
        Page::Notice => NOTICE,
    };

    // Les styles des modules viennent après ceux de la page, comme quand
    // chaque module ajoutait le sien à la fin de <head>.
    let styles: String = match page {
        Page::Notice => String::new(),
        _ => modules
            .iter()
            .map(|module| module.style())
            .filter(|style| !style.is_empty())
            .collect::<Vec<_>>()
            .join("\n"),
    };

    let scripts: String = match page {
        Page::Notice => String::new(),
        _ => modules
            .iter()
            .map(|module| wrap_module(module.id(), module.script()))
            .collect(),
    };

    // La fenêtre principale d'abord : son code ne doit pas être cherché dans
    // ce que les autres remplacements insèrent.
    let html = template
        .replacen("/*@shell.css*/", SHELL_CSS, 1)
        .replacen("/*@shell.js*/", SHELL_JS, 1)
        .replacen(
            "/*@core.css*/",
            &format!("{}{CORE_CSS}\n{PALETTES_CSS}", font_faces()),
            1,
        )
        .replacen("/*@boot*/", &format!("window.ATELIER_BOOT = {};", boot), 1)
        // Le moteur des orbes après le noyau : le « use strict » du noyau doit
        // rester la première instruction du script.
        .replacen(
            "/*@core.js*/",
            &match page {
                Page::Shell => {
                    format!("{CORE_JS}\n{ORBS_JS}\n{ICONS_JS}\n{BRANDS_JS}\n{VENDORS_JS}\n{BOTS_JS}\n{BEAM_JS}")
                }
                _ => format!("{CORE_JS}\n{ORBS_JS}\n{ICONS_JS}\n{BRANDS_JS}\n{VENDORS_JS}"),
            },
            1,
        )
        .replacen("/*@modules.css*/", &styles, 1)
        .replacen("/*@modules*/", &scripts, 1);

    // Le thème est posé par l'hôte plutôt que laissé à la seule requête de
    // média : WebView2 ne suit pas toujours le réglage de Windows.
    // La palette et le jeu d'icônes aussi, pour qu'aucune fenêtre ne
    // s'affiche d'abord dans ceux par défaut.
    let theme = if dark { "dark" } else { "light" };
    html.replacen(
        "<html lang=\"fr\">",
        &format!(
            "<html lang=\"fr\" data-theme=\"{theme}\" {}>",
            appearance.attributes()
        ),
        1,
    )
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    /// Taille au plus d'un fichier de `ui/` (hors `vendor/`), en lignes.
    const MAX_LINES: usize = 400;

    /// Fichiers encore trop longs, avec leur taille au moment où la règle a
    /// été posée : ils ne grossissent plus, et chacun quitte la liste une
    /// fois coupé.
    // shortcut: fichiers tolérés au-delà de 400 lignes, retirer chaque ligne quand son fichier est coupé
    const TOLERATED: &[(&str, usize)] = &[
        ("modules/system/pages/processes.js", 859),
        ("modules/games/library.js", 726),
        ("modules/assistant/conversation.js", 639),
        ("modules/storage/views/projects.js", 486),
        ("modules/storage/views/folders.js", 466),
    ];

    fn ui_root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("ui")
    }

    fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(&path, out);
            } else {
                out.push(path);
            }
        }
    }

    fn files_under(dir: &Path) -> Vec<PathBuf> {
        let mut out = Vec::new();
        walk(dir, &mut out);
        out.sort();
        out
    }

    fn relative(path: &Path) -> String {
        path.strip_prefix(ui_root())
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/")
    }

    #[test]
    fn ui_files_stay_short() {
        let mut errors = Vec::new();
        for path in files_under(&ui_root()) {
            let name = relative(&path);
            let is_source = ["js", "css", "html"]
                .iter()
                .any(|ext| path.extension().is_some_and(|e| e == *ext));
            if name.starts_with("vendor/") || !is_source {
                continue;
            }
            let lines = std::fs::read_to_string(&path).unwrap().lines().count();
            let limit = TOLERATED
                .iter()
                .find(|(file, _)| *file == name)
                .map_or(MAX_LINES, |(_, size)| *size);
            if lines > limit {
                errors.push(format!("{name} : {lines} lignes, {limit} au plus"));
            }
        }
        for (file, _) in TOLERATED {
            let path = ui_root().join(file);
            if path.exists() && std::fs::read_to_string(&path).unwrap().lines().count() <= MAX_LINES
            {
                errors.push(format!(
                    "{file} tient en {MAX_LINES} lignes : le retirer de TOLERATED"
                ));
            }
        }
        assert!(errors.is_empty(), "\n{}", errors.join("\n"));
    }

    /// Chaque fichier du dossier d'un module est bien listé dans son
    /// `script()` ou son `style()` : un oubli ferait disparaître du code
    /// sans erreur de compilation.
    #[test]
    fn module_folders_are_fully_embedded() {
        for module in crate::modules::registry() {
            let dir = ui_root().join("modules").join(module.id());
            assert!(dir.is_dir(), "dossier absent : ui/modules/{}", module.id());
            let size_of = |ext: &str| -> usize {
                files_under(&dir)
                    .iter()
                    .filter(|path| path.extension().is_some_and(|e| e == ext))
                    .map(|path| std::fs::read_to_string(path).unwrap().len())
                    .sum()
            };
            assert_eq!(
                size_of("js"),
                module.script().len(),
                "{} : un .js n'est pas listé dans script()",
                module.id()
            );
            assert_eq!(
                size_of("css"),
                module.style().len(),
                "{} : un .css n'est pas listé dans style()",
                module.id()
            );
            assert!(
                !module.script().contains("style.textContent = `"),
                "{} : le CSS d'un module va dans un fichier .css",
                module.id()
            );
        }
    }
}
