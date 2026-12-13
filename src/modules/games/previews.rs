//! Aperçus des affichages (lanceur, widgets) montrés dans Jeux › Réglages :
//! des captures de l'application sur les données de la vitrine, gardées
//! dans le programme.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;

/// `affichage-forme` et l'image JPEG.
const PREVIEWS: &[(&str, &[u8])] = &[];

/// L'aperçu en URL de données, ou `None` s'il n'y en a pas.
pub fn data_url(id: &str) -> Option<String> {
    let (_, bytes) = PREVIEWS.iter().find(|(name, _)| *name == id)?;
    Some(format!("data:image/jpeg;base64,{}", STANDARD.encode(bytes)))
}
