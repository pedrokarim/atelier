//! Le catalogue d'un jeu : ce qui relie un nom reçu à un objet, son rang et
//! ses images. Gardé sur le disque, rafraîchi chaque semaine.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Condvar, Mutex};

use anyhow::{Result, anyhow};
use serde::{Deserialize, Serialize};

use super::model::Pull;
use super::provider::{Net, Provider};
use crate::modules::games::{art, now_ms};

/// Âge au-delà duquel le catalogue est relu : les jeux en ajoutent toutes les
/// trois semaines.
const MAX_AGE_MS: i64 = 7 * 24 * 3600 * 1000;
/// Avec un objet inconnu, le catalogue se relit plus tôt.
const RETRY_MS: i64 = 6 * 3600 * 1000;
/// Largeur d'une illustration gardée : les originales pèsent 1 à 3 Mo.
const SPLASH_WIDTH: u32 = 1200;
const IMAGE_LIMIT: usize = 12 * 1024 * 1024;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub rank: u8,
    /// Nom de l'icône chez la source.
    pub icon: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Catalog {
    pub fetched_at: i64,
    items: HashMap<String, Item>,
    /// Nom simplifié, dans chaque langue, vers l'identifiant.
    names: HashMap<String, String>,
    pub featured: HashMap<String, String>,
}

/// Un nom sans casse, accent typographique ni ponctuation : « Amos' Bow » et
/// `amos_bow` se valent.
fn simple(name: &str) -> String {
    let mut words: Vec<String> = Vec::new();
    let mut word = String::new();
    for c in name.chars().flat_map(char::to_lowercase) {
        if c.is_alphanumeric() {
            word.push(c);
        } else if !matches!(c, '\'' | '’' | '‘' | '"') && !word.is_empty() {
            words.push(std::mem::take(&mut word));
        }
    }
    if !word.is_empty() {
        words.push(word);
    }
    words.join(" ")
}

impl Catalog {
    pub fn fresh(languages: Vec<Vec<Item>>) -> Self {
        Self::new(languages, now_ms())
    }

    pub fn new(languages: Vec<Vec<Item>>, fetched_at: i64) -> Self {
        let mut catalog = Catalog {
            fetched_at,
            ..Self::default()
        };
        for item in languages.into_iter().flatten() {
            catalog
                .names
                .entry(simple(&item.name))
                .or_insert_with(|| item.id.clone());
            catalog.items.entry(item.id.clone()).or_insert(item);
        }
        catalog
    }

    fn path(game: &str) -> Result<PathBuf> {
        Ok(super::dir()?.join(format!("catalog-{game}.json")))
    }

    /// Le catalogue du disque ; vide s'il n'y en a pas. Il se retélécharge :
    /// un fichier illisible n'est pas une perte.
    pub fn load(game: &str) -> Self {
        if game == "silver" {
            return super::silver::local_catalog().unwrap_or_default();
        }
        Self::path(game)
            .ok()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    /// Faut-il le relire ? Plus tôt quand `unknown` signale un objet inconnu.
    pub fn stale(&self, unknown: bool) -> bool {
        let age = now_ms() - self.fetched_at;
        age > MAX_AGE_MS || (unknown && age > RETRY_MS)
    }

    /// Télécharge le catalogue et l'enregistre.
    pub fn refresh(provider: &dyn Provider, net: &Net) -> Result<Self> {
        let catalog = provider.catalog(net)?;
        if catalog.items.is_empty() {
            return Err(anyhow!("catalogue vide"));
        }
        crate::paths::write_atomic(&Self::path(provider.id())?, &serde_json::to_vec(&catalog)?)?;
        Ok(catalog)
    }

    pub fn item(&self, id: &str) -> Option<&Item> {
        self.items.get(id)
    }

    pub fn by_name(&self, name: &str) -> Option<&Item> {
        self.names.get(&simple(name)).and_then(|id| self.item(id))
    }

    /// Complète une invocation avec ce que le catalogue sait de son objet.
    pub fn resolve(&self, pull: &mut Pull) {
        let found = match &pull.item {
            Some(id) => self.item(id),
            None => self.by_name(&pull.name),
        };
        if let Some(item) = found {
            pull.item = Some(item.id.clone());
            pull.kind = item.kind.clone();
            if pull.rank == 0 {
                pull.rank = item.rank;
            }
        }
    }
}

/// Téléchargements d'images simultanés : la page en demande une centaine.
const PARALLEL: usize = 4;

#[derive(Default)]
pub struct Gate {
    busy: Mutex<usize>,
    freed: Condvar,
}

impl Gate {
    fn pass<T>(&self, work: impl FnOnce() -> T) -> T {
        let mut busy = self.busy.lock().unwrap();
        while *busy >= PARALLEL {
            busy = self.freed.wait(busy).unwrap();
        }
        *busy += 1;
        drop(busy);
        let result = work();
        *self.busy.lock().unwrap() -= 1;
        self.freed.notify_one();
        result
    }
}

/// Réduit une illustration ; rend l'originale si elle est déjà assez petite
/// ou dans un format que le programme ne décode pas.
fn shrink(bytes: Vec<u8>) -> Vec<u8> {
    let Ok(picture) = image::load_from_memory_with_format(&bytes, image::ImageFormat::Png) else {
        return bytes;
    };
    if picture.width() <= SPLASH_WIDTH {
        return bytes;
    }
    let small = picture.thumbnail(SPLASH_WIDTH, SPLASH_WIDTH);
    let mut output = std::io::Cursor::new(Vec::new());
    match small.write_to(&mut output, image::ImageFormat::Png) {
        Ok(()) => output.into_inner(),
        Err(_) => bytes,
    }
}

/// Une image d'un objet, en URL de données : celle du cache, sinon téléchargée
/// puis gardée. `None` si aucune source ne l'a.
pub fn image(
    provider: &dyn Provider,
    catalog: &Catalog,
    id: &str,
    slot: &str,
    gate: &Gate,
    online: bool,
) -> Result<Option<String>> {
    if !matches!(slot, "icon" | "splash") {
        return Err(anyhow!("image inconnue : {slot}"));
    }
    let Some(item) = catalog.item(id) else {
        return Ok(None);
    };
    if provider.id() == "silver" {
        return super::silver::local_image(&item.id, slot);
    }
    let name = format!("pull-{}-{}", provider.id(), item.id);
    if let Some(file) = art::cached(&name, slot) {
        return art::data_url(&file).map(Some);
    }
    if !online {
        return Ok(None);
    }
    let file = gate.pass(|| {
        provider
            .images(item, slot, &super::net())
            .iter()
            .find_map(|url| {
                let bytes = crate::http::get(url, "image/*", IMAGE_LIMIT).ok()?;
                let bytes = if slot == "splash" {
                    shrink(bytes)
                } else {
                    bytes
                };
                art::store(&bytes, &name, slot)
            })
    });
    file.map(|file| art::data_url(&file)).transpose()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, name: &str) -> Item {
        Item {
            id: id.into(),
            name: name.into(),
            kind: "weapon".into(),
            rank: 5,
            icon: String::new(),
        }
    }

    #[test]
    fn names_match_in_every_language_and_spelling() {
        let catalog = Catalog::new(
            vec![
                vec![item("13505", "Lance de jade ailée")],
                vec![
                    item("13505", "Primordial Jade Winged-Spear"),
                    item("15502", "Amos' Bow"),
                ],
            ],
            0,
        );
        for name in [
            "Lance de jade ailée",
            "primordial_jade_winged-spear",
            "Primordial Jade Winged-Spear",
        ] {
            let found = catalog.by_name(name).expect(name);
            assert_eq!(
                (found.id.as_str(), found.name.as_str()),
                ("13505", "Lance de jade ailée")
            );
        }
        assert_eq!(catalog.by_name("amos_bow").unwrap().id, "15502");
    }

    #[test]
    fn an_unknown_item_keeps_what_the_game_said() {
        let mut pull = Pull {
            name: "Nouveauté".into(),
            rank: 4,
            ..Pull::default()
        };
        Catalog::default().resolve(&mut pull);
        assert_eq!((pull.item, pull.rank), (None, 4));
    }
}
