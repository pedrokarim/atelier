//! Disposition des widgets : la grille de l'accueil et les widgets épinglés
//! sur le bureau, enregistrées dans `layout.json`.
//!
//! L'hôte ne sait rien de ce qu'affiche un widget : il range des instances
//! (un identifiant de widget, une taille, des réglages libres) et des
//! positions. Le rendu appartient au module.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::paths;

/// Tailles de widget, en cases de la grille.
pub const SIZES: &[(&str, i32, i32)] = &[("s", 1, 1), ("m", 2, 1), ("l", 2, 2), ("w", 4, 1)];

/// Côté d'une case et espacement, en pixels logiques. La grille de l'accueil
/// et les fenêtres du bureau utilisent les mêmes mesures : un widget a la
/// même allure aux deux endroits.
pub const CELL: i32 = 196;
pub const GAP: i32 = 16;

/// Taille logique d'un widget sur le bureau.
pub fn pixel_size(size: &str) -> (i32, i32) {
    let (columns, rows) = SIZES
        .iter()
        .find(|(name, _, _)| *name == size)
        .map(|(_, columns, rows)| (*columns, *rows))
        .unwrap_or((1, 1));
    (
        columns * CELL + (columns - 1) * GAP,
        rows * CELL + (rows - 1) * GAP,
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Instance {
    /// Identifiant unique de l'instance : un même widget peut être posé
    /// plusieurs fois, avec des réglages différents. Absent d'une demande
    /// d'épinglage : l'hôte le choisit.
    #[serde(default)]
    pub id: String,
    /// Identifiant du widget, préfixé par son module : `screen-time.today`.
    pub widget: String,
    pub size: String,
    #[serde(default)]
    pub settings: Value,
    /// Widget libre du bureau (île, média, étagère de jeux) : pas de carte
    /// ni de grille, une fenêtre transparente de cette taille.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canvas: Option<Canvas>,
}

/// Fenêtre d'un widget libre. Le widget y dessine sa propre surface et dit à
/// l'hôte où sont ses zones cliquables ; ailleurs, les clics passent au
/// bureau. La fenêtre est assez grande pour ce qui se déplie (une jaquette
/// qui s'ouvre, un panneau qui coule) : rien ne change de taille au survol.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Canvas {
    /// Taille logique (pixels à 96 ppp).
    pub width: i32,
    pub height: i32,
    pub anchor: Anchor,
}

/// Ce qui tient la fenêtre d'un widget libre en place.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Anchor {
    /// Déplaçable ; la position enregistrée est ce coin, qui reste en place
    /// quand la fenêtre change de taille.
    BottomLeft,
    BottomRight,
    /// Collée au milieu de ce bord de l'écran principal.
    Left,
    Right,
    Top,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Pinned {
    #[serde(flatten)]
    pub instance: Instance,
    /// Position en pixels physiques.
    pub x: i32,
    pub y: i32,
    #[serde(default)]
    pub topmost: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Layout {
    pub board: Vec<Instance>,
    pub desktop: Vec<Pinned>,
    /// Les widgets du bureau sont-ils affichés ? (bascule de la zone de
    /// notification)
    pub desktop_hidden: bool,
    /// Faux tant que la disposition par défaut n'a pas été posée.
    pub initialized: bool,
}

impl Layout {
    pub fn load() -> Layout {
        paths::layout_path()
            .ok()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) -> Result<()> {
        let text = serde_json::to_vec_pretty(self).context("sérialisation de la disposition")?;
        paths::write_atomic(&paths::layout_path()?, &text)
    }

    pub fn pinned_mut(&mut self, id: &str) -> Option<&mut Pinned> {
        self.desktop
            .iter_mut()
            .find(|pinned| pinned.instance.id == id)
    }
}

/// Identifiant d'instance neuf.
pub fn new_instance_id() -> String {
    use std::sync::atomic::{AtomicU32, Ordering};
    static COUNTER: AtomicU32 = AtomicU32::new(0);

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    format!("w{now:x}{:x}", COUNTER.fetch_add(1, Ordering::Relaxed))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sizes_span_cells_and_gaps() {
        assert_eq!(pixel_size("s"), (CELL, CELL));
        assert_eq!(pixel_size("m"), (2 * CELL + GAP, CELL));
        assert_eq!(pixel_size("l"), (2 * CELL + GAP, 2 * CELL + GAP));
        assert_eq!(pixel_size("inconnue"), (CELL, CELL));
    }

    #[test]
    fn canvas_anchor_reads_kebab_case() {
        let instance: Instance = serde_json::from_str(
            r#"{"id":"w1","widget":"games.shelf","size":"s","canvas":{"width":900,"height":480,"anchor":"bottom-left"}}"#,
        )
        .unwrap();
        assert_eq!(instance.canvas.unwrap().anchor, Anchor::BottomLeft);
        let plain: Instance =
            serde_json::from_str(r#"{"id":"w2","widget":"x","size":"s"}"#).unwrap();
        assert!(plain.canvas.is_none());
        assert!(!serde_json::to_string(&plain).unwrap().contains("canvas"));
    }

    #[test]
    fn pinned_widgets_flatten_their_instance() {
        let pinned = Pinned {
            instance: Instance {
                id: "w1".into(),
                widget: "screen-time.now".into(),
                size: "s".into(),
                settings: Value::Null,
                canvas: None,
            },
            x: 10,
            y: 20,
            topmost: false,
        };
        let text = serde_json::to_string(&pinned).unwrap();
        assert!(text.contains(r#""widget":"screen-time.now""#));
        let back: Pinned = serde_json::from_str(&text).unwrap();
        assert_eq!(back.instance.id, "w1");
    }
}
