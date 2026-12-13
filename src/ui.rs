//! Assemblage des pages embarquées.
//!
//! Chaque page est un gabarit (`ui/*.html`) dans lequel l'hôte insère la
//! feuille de style commune, le noyau JavaScript, les scripts des modules et
//! les données de démarrage. Tout est embarqué dans le binaire.

use std::sync::Arc;

use serde_json::Value;

use crate::modules::Module;

const CORE_CSS: &str = include_str!("../ui/core.css");
const CORE_JS: &str = include_str!("../ui/core.js");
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
const SHELL: &str = include_str!("../ui/shell.html");
const WIDGET: &str = include_str!("../ui/widget.html");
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
        Page::Notice => NOTICE,
    };

    let scripts: String = match page {
        Page::Notice => String::new(),
        _ => modules
            .iter()
            .map(|module| wrap_module(module.id(), module.script()))
            .collect(),
    };

    let html = template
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
