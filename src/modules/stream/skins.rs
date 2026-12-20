//! Les habillages des deux cartes d'OBS (titre en cours, à suivre), dans
//! `modules/stream/skins.json` : un thème du catalogue, quelques réglages
//! communs, ceux de chaque carte, et le CSS de l'utilisateur.
//!
//! Une page d'OBS charge, dans cet ordre : `obs.css` (la carte d'origine),
//! la feuille du thème choisi, puis le CSS de l'utilisateur. Elle reçoit
//! l'habillage à l'ouverture de `/events` (`event: skin`), puis à chaque
//! changement : OBS suit sans qu'on recharge la source. Les paramètres de
//! l'adresse (`?theme=light`, `?count=5`…) passent avant l'habillage.
//!
//! Le CSS n'est jamais interprété ici : la page le pose tel quel dans une
//! balise `<style>`. Seul du CSS est accepté, jamais de script.

#[cfg(test)]
mod tests;

use anyhow::Result;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::state::Shared;
use crate::ipc::Responder;
use crate::paths;

/// Taille maximale du CSS de l'utilisateur.
const CSS_LIMIT: usize = 64 * 1024;
/// Taille maximale de la description donnée à l'IA.
const WISH_LIMIT: usize = 2000;

/// Un thème du catalogue : une feuille posée sur la carte d'origine.
pub struct Theme {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    /// Le thème suit la variante sombre ou claire.
    pub variants: bool,
    pub css: &'static str,
}

macro_rules! theme_css {
    ($file:literal) => {
        include_str!(concat!("../../../ui/modules/stream/obs/themes/", $file))
    };
}

/// Le catalogue, dans l'ordre de la page Habillages. Un fichier ajouté à
/// `ui/modules/stream/obs/themes/` s'ajoute ici (un test le vérifie).
pub const THEMES: &[Theme] = &[
    Theme {
        id: "atelier",
        name: "Atelier",
        description: "La carte d’origine, sombre ou claire, la pochette à gauche.",
        variants: true,
        css: "",
    },
    Theme {
        id: "bulle",
        name: "Bulle",
        description: "Une bulle crème au trait brun et une étiquette posée sur le bord, comme un message du chat.",
        variants: false,
        css: theme_css!("bulle.css"),
    },
    Theme {
        id: "nuit",
        name: "Nuit",
        description: "Bleu nuit, une lueur rouge dans les coins, une barre orange qui brille et le temps écoulé.",
        variants: false,
        css: theme_css!("nuit.css"),
    },
    Theme {
        id: "neon",
        name: "Néon",
        description: "Un tube cyan autour de la carte, qui grésille de temps en temps. Pour les scènes sombres.",
        variants: false,
        css: theme_css!("neon.css"),
    },
    Theme {
        id: "vinyle",
        name: "Vinyle",
        description: "La pochette devient un disque qui tourne pendant la lecture et s’arrête à la pause.",
        variants: false,
        css: theme_css!("vinyle.css"),
    },
    Theme {
        id: "bandeau",
        name: "Bandeau",
        description: "Sans carte : un titre de télévision en deux bandes, qui se déroule à chaque titre.",
        variants: false,
        css: theme_css!("bandeau.css"),
    },
    Theme {
        id: "arcade",
        name: "Arcade",
        description: "Une police de borne, des coins en escalier et une barre qui avance par blocs.",
        variants: false,
        css: theme_css!("arcade.css"),
    },
];

pub fn theme(id: &str) -> Option<&'static Theme> {
    THEMES.iter().find(|theme| theme.id == id)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Variant {
    #[default]
    Dark,
    Light,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Align {
    #[default]
    Left,
    Right,
}

/// La carte du titre en cours.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NowPlayingSkin {
    pub align: Align,
    pub scale: f64,
    pub cover: bool,
    pub requester: bool,
    pub progress: bool,
    /// Visible aussi pendant la playlist.
    pub playlist: bool,
}

impl Default for NowPlayingSkin {
    fn default() -> Self {
        Self {
            align: Align::Left,
            scale: 1.0,
            cover: true,
            requester: true,
            progress: true,
            playlist: true,
        }
    }
}

/// La carte des titres à suivre.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct QueueSkin {
    pub align: Align,
    pub scale: f64,
    pub count: u8,
    /// Le prochain titre de la playlist quand personne ne demande rien.
    pub playlist: bool,
}

impl Default for QueueSkin {
    fn default() -> Self {
        Self {
            align: Align::Left,
            scale: 1.0,
            count: 3,
            playlist: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Skins {
    pub theme: String,
    pub variant: Variant,
    /// `None` : la couleur, l'arrondi et la police du thème.
    pub accent: Option<String>,
    pub radius: Option<u8>,
    pub font: Option<String>,
    pub now_playing: NowPlayingSkin,
    pub queue: QueueSkin,
    /// Ce que l'utilisateur veut obtenir, repris dans la demande à l'IA.
    pub wish: String,
    pub css: String,
}

impl Default for Skins {
    fn default() -> Self {
        Self {
            theme: "atelier".into(),
            variant: Variant::Dark,
            accent: None,
            radius: None,
            font: None,
            now_playing: NowPlayingSkin::default(),
            queue: QueueSkin::default(),
            wish: String::new(),
            css: String::new(),
        }
    }
}

fn scale(value: f64) -> f64 {
    if value.is_finite() {
        (value.clamp(0.5, 3.0) * 100.0).round() / 100.0
    } else {
        1.0
    }
}

fn hex_color(text: &str) -> bool {
    text.len() == 7 && text.starts_with('#') && text[1..].chars().all(|ch| ch.is_ascii_hexdigit())
}

fn path() -> Result<std::path::PathBuf> {
    Ok(paths::module_dir(super::ID)?.join("skins.json"))
}

impl Skins {
    /// L'habillage enregistré, ou celui d'origine. Un fichier illisible est
    /// mis de côté plutôt que perdu.
    pub fn load() -> Skins {
        let Ok(path) = path() else {
            return Skins::default();
        };
        match std::fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str::<Skins>(&text)
                .map(|mut skins| {
                    let _ = skins.normalize();
                    skins
                })
                .unwrap_or_else(|error| {
                    crate::logging::log_line!(
                        "habillages de Twitch illisibles, mis de côté\u{a0}: {error}"
                    );
                    let _ = std::fs::rename(&path, path.with_extension("json.illisible"));
                    Skins::default()
                }),
            Err(_) => Skins::default(),
        }
    }

    pub fn save(&self) -> Result<()> {
        let text = serde_json::to_vec_pretty(self)?;
        paths::write_atomic(&path()?, &text)
    }

    /// Remet les valeurs dans leurs bornes ; refuse ce qui ne peut pas
    /// servir, avec la phrase à afficher.
    pub fn normalize(&mut self) -> Result<(), String> {
        if theme(&self.theme).is_none() {
            self.theme = "atelier".into();
        }
        self.now_playing.scale = scale(self.now_playing.scale);
        self.queue.scale = scale(self.queue.scale);
        self.queue.count = self.queue.count.clamp(1, 10);
        self.radius = self.radius.map(|radius| radius.min(60));
        if self.wish.chars().count() > WISH_LIMIT {
            self.wish = self.wish.chars().take(WISH_LIMIT).collect();
        }
        let accent = self
            .accent
            .take()
            .map(|accent| accent.trim().to_lowercase());
        self.accent = accent.filter(|accent| !accent.is_empty());
        if let Some(accent) = &self.accent
            && !hex_color(accent)
        {
            self.accent = None;
            return Err("La couleur doit s’écrire #rrvvbb.".into());
        }
        let font = self.font.take().map(|font| font.trim().to_string());
        self.font = font.filter(|font| !font.is_empty());
        if let Some(font) = &self.font
            && (font.chars().count() > 60
                || !font
                    .chars()
                    .all(|ch| ch.is_alphanumeric() || matches!(ch, ' ' | '-' | '_')))
        {
            self.font = None;
            return Err("Le nom de police ne prend que des lettres, des chiffres, des espaces et des tirets.".into());
        }
        if self.css.len() > CSS_LIMIT {
            return Err("Le CSS dépasse 64\u{a0}Kio.".into());
        }
        Ok(())
    }
}

/// Ce que reçoit la page Habillages : l'habillage, le catalogue et la
/// feuille d'origine, pour la demande à l'IA.
fn view(skins: &Skins) -> Value {
    let themes: Vec<Value> = THEMES
        .iter()
        .map(|theme| {
            json!({
                "id": theme.id,
                "name": theme.name,
                "description": theme.description,
                "variants": theme.variants,
                "css": theme.css,
            })
        })
        .collect();
    json!({ "skins": skins, "themes": themes, "baseCss": super::overlay::OBS_CSS })
}

/// Diffuse l'habillage aux pages d'OBS et aux pages d'Atelier.
fn publish(shared: &Shared, skins: &Skins) {
    shared.events.broadcast("skin", skins);
    shared.broadcast("stream.skins", json!(skins));
}

/// `skins` et `skins.set`.
pub fn request(shared: &Shared, method: &str, params: &Value, reply: Responder) {
    if method == "skins" {
        return reply.ok(view(&shared.skins()));
    }
    let Ok(mut skins) =
        serde_json::from_value::<Skins>(params.get("skins").cloned().unwrap_or_default())
    else {
        return reply.err("Habillage illisible.");
    };
    if let Err(refusal) = skins.normalize() {
        return reply.err(refusal);
    }
    *shared.skins.lock().unwrap() = skins.clone();
    if let Err(error) = skins.save() {
        return reply.err(format!("Habillage non enregistré\u{a0}: {error:#}"));
    }
    publish(shared, &skins);
    reply.ok(view(&skins));
}
