//! Aperçus des affichages (lanceur, widgets) montrés dans Jeux › Réglages :
//! des captures de l'application sur les données de la vitrine, gardées
//! dans le programme. `scripts/audit/previews.py` les refait.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;

macro_rules! preview {
    ($name:literal) => {
        (
            $name,
            include_bytes!(concat!("../../../assets/previews/", $name, ".jpg")).as_slice(),
        )
    };
}

/// `affichage-forme` et l'image JPEG.
const PREVIEWS: &[(&str, &[u8])] = &[
    preview!("overlay-list"),
    preview!("overlay-grid"),
    preview!("overlay-carousel"),
    preview!("shelf-shelf"),
    preview!("shelf-feature"),
    preview!("shelf-column"),
    preview!("shelf-tile"),
    preview!("media-bar"),
    preview!("media-stack"),
    preview!("media-disc"),
    preview!("island-rail"),
    preview!("island-top"),
    preview!("island-bubble"),
];

/// L'aperçu en URL de données, ou `None` s'il n'y en a pas.
pub fn data_url(id: &str) -> Option<String> {
    let (_, bytes) = PREVIEWS.iter().find(|(name, _)| *name == id)?;
    Some(format!("data:image/jpeg;base64,{}", STANDARD.encode(bytes)))
}

#[cfg(test)]
mod tests {
    /// Chaque forme proposée dans Réglages a son aperçu.
    #[test]
    fn every_form_has_a_preview() {
        use crate::modules::games::config::{
            ISLAND_FORMS, MEDIA_FORMS, OVERLAY_FORMS, SHELF_FORMS,
        };
        for (look, forms) in [
            ("overlay", OVERLAY_FORMS),
            ("shelf", SHELF_FORMS),
            ("media", MEDIA_FORMS),
            ("island", ISLAND_FORMS),
        ] {
            for form in forms {
                assert!(
                    super::data_url(&format!("{look}-{form}")).is_some(),
                    "aperçu manquant : {look}-{form}"
                );
            }
        }
    }
}
