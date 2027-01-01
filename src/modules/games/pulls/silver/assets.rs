//! Catalogue facultatif de Silver Palace, indépendant des historiques.
use super::{Catalog, Item, numeric_id};
use anyhow::{Result, ensure};

#[derive(serde::Deserialize)]
struct EntryArt {
    id: String,
    name: String,
    #[serde(default)]
    aliases: Vec<String>,
    kind: String,
    rank: u8,
}

pub(super) fn read_catalog(bytes: &[u8]) -> Result<Catalog> {
    let entries: Vec<EntryArt> = serde_json::from_slice(bytes)?;
    let mut items = Vec::new();
    let mut aliases = Vec::new();
    for entry in entries {
        ensure!(
            numeric_id(&entry.id) && !entry.name.is_empty(),
            "fiche de Silver Palace invalide"
        );
        let item = Item {
            id: entry.id,
            name: entry.name,
            kind: entry.kind,
            rank: entry.rank,
            icon: String::new(),
        };
        for name in entry.aliases.into_iter().filter(|n| !n.is_empty()) {
            aliases.push(Item {
                name,
                ..item.clone()
            });
        }
        items.push(item);
    }
    Ok(Catalog::fresh(vec![items, aliases]))
}

fn asset_dir() -> Result<std::path::PathBuf> {
    Ok(super::super::dir()?.join("silver"))
}

pub(in crate::modules::games::pulls) fn local_catalog() -> Result<Catalog> {
    read_catalog(&std::fs::read(asset_dir()?.join("catalog.json"))?)
}

pub(in crate::modules::games::pulls) fn local_image(
    id: &str,
    slot: &str,
) -> Result<Option<String>> {
    ensure!(
        numeric_id(id) && matches!(slot, "icon" | "splash"),
        "image inconnue"
    );
    let root = asset_dir()?;
    let file = format!("{id}.webp");
    let mut path = root.join(slot).join(&file);
    if slot == "splash" && !path.is_file() {
        path = root.join("icon").join(file);
    }
    if !path.is_file() {
        return Ok(None);
    }
    crate::modules::games::art::local_data_url(&path).map(Some)
}
