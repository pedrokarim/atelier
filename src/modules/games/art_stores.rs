//! Images des magasins sans clé : Microsoft Store, Epic Games Store, et le
//! site officiel des jeux connus.
//!
//! Aucun compte ni clé : le catalogue du Microsoft Store se lit par le nom
//! du paquet d'un jeu Xbox, celui d'Epic par une recherche, et le site
//! officiel donne son image de partage (`og:image`).

use serde_json::{Value, json};

use super::art::{download, fill, same_game, simple, split_words};
use super::library::{Art, Entry};

const JSON_LIMIT: usize = 4 * 1024 * 1024;
const PAGE_LIMIT: usize = 2 * 1024 * 1024;

/// Jeux dont le nom local ne suffit pas : leur titre en magasin, leur site.
struct Known {
    /// Noms locaux, simplifiés (minuscules, sans ponctuation).
    names: &'static [&'static str],
    title: &'static str,
    site: Option<&'static str>,
}

// shortcut: table écrite à la main, la compléter quand un jeu installé reste
// sans image alors que son éditeur publie des visuels.
const KNOWN: &[Known] = &[
    Known {
        names: &["azurpromilia", "azurpromiliajp"],
        title: "Azur Promilia",
        site: Some("https://azurpromilia.com/jp/"),
    },
    Known {
        names: &["stardive"],
        title: "Mongil: Star Dive",
        site: None,
    },
];

fn known(entry: &Entry) -> Option<&'static Known> {
    let name = simple(&entry.name);
    KNOWN
        .iter()
        .find(|known| known.names.contains(&name.as_str()))
}

/// Le nom sous lequel chercher le jeu dans un magasin.
pub fn search_name(entry: &Entry) -> String {
    known(entry).map_or_else(|| entry.name.clone(), |known| known.title.to_string())
}

// --- Microsoft Store ------------------------------------------------------

/// Le nom du paquet d'un jeu Xbox : `shell:AppsFolder\Paquet_hash!App`.
fn package_family(entry: &Entry) -> Option<&str> {
    let target = entry.direct.as_deref()?;
    let rest = target.strip_prefix(r"shell:AppsFolder\")?;
    Some(rest.split('!').next().unwrap_or(rest)).filter(|name| name.contains('_'))
}

pub fn microsoft_store(entry: &Entry, name: &str, art: &mut Art) {
    let Some(family) = package_family(entry) else {
        return;
    };
    let url = format!(
        "https://displaycatalog.mp.microsoft.com/v7.0/products/lookup?alternateId=PackageFamilyName&value={family}&market=FR&languages=fr-FR,neutral"
    );
    let Ok(bytes) = crate::http::get(&url, "application/json", JSON_LIMIT) else {
        return;
    };
    let Ok(json) = serde_json::from_slice::<Value>(&bytes) else {
        return;
    };
    let images = json["Products"][0]["LocalizedProperties"][0]["Images"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    // La plus grande image de ce rôle.
    let largest = |purpose: &str| {
        images
            .iter()
            .filter(|image| image["ImagePurpose"] == purpose)
            .max_by_key(|image| image["Width"].as_u64().unwrap_or(0))
            .and_then(|image| image["Uri"].as_str())
            .map(|uri| {
                if uri.starts_with("//") {
                    format!("https:{uri}")
                } else {
                    uri.to_string()
                }
            })
    };
    let label = "Microsoft Store";
    fill(art, "cover", label, || {
        largest("Poster").and_then(|url| download(&url, name, "cover"))
    });
    fill(art, "hero", label, || {
        // Sans visuel large, une capture du jeu fait une bannière.
        ["SuperHeroArt", "TitledHeroArt", "Screenshot"]
            .into_iter()
            .find_map(largest)
            .and_then(|url| download(&url, name, "hero"))
    });
    // Le « Logo » du magasin est une tuile carrée : une icône, pas un logo détouré.
    fill(art, "icon", label, || {
        largest("Logo").and_then(|url| download(&url, name, "icon"))
    });
}

// --- Epic Games Store -----------------------------------------------------

const EPIC_SEARCH: &str = "query search($keywords: String!) { Catalog { searchStore(keywords: $keywords, count: 5, country: \"FR\", locale: \"fr\", category: \"games/edition/base\") { elements { title keyImages { type url } } } } }";

pub fn epic(entry: &Entry, name: &str, art: &mut Art) {
    let wanted = search_name(entry);
    let spaced = split_words(&wanted);
    let mut terms = vec![wanted.clone()];
    if spaced != wanted {
        terms.push(spaced);
    }
    let Some(images) = terms.iter().find_map(|term| epic_game(term, &wanted)) else {
        return;
    };
    let image = |kind: &str| {
        images
            .iter()
            .find(|image| image["type"] == kind)
            .and_then(|image| image["url"].as_str())
            .map(str::to_string)
    };
    let label = "Epic Games Store";
    fill(art, "cover", label, || {
        image("OfferImageTall").and_then(|url| download(&url, name, "cover"))
    });
    fill(art, "hero", label, || {
        image("OfferImageWide").and_then(|url| download(&url, name, "hero"))
    });
}

/// Les images du jeu de base qui porte ce nom.
fn epic_game(term: &str, wanted: &str) -> Option<Vec<Value>> {
    let body = json!({ "query": EPIC_SEARCH, "variables": { "keywords": term } });
    let response = crate::http::post_json(
        "https://store.epicgames.com/graphql",
        "",
        body.to_string().as_bytes(),
        JSON_LIMIT,
        15_000,
    )
    .ok()?;
    if response.status != 200 {
        return None;
    }
    let json: Value = serde_json::from_slice(&response.body).ok()?;
    json["data"]["Catalog"]["searchStore"]["elements"]
        .as_array()?
        .iter()
        .enumerate()
        .find(|(rank, game)| {
            game["title"]
                .as_str()
                .is_some_and(|title| same_game(title, wanted, *rank == 0))
        })
        .and_then(|(_, game)| game["keyImages"].as_array().cloned())
}

// --- Site officiel --------------------------------------------------------

/// L'image de partage du site officiel : en général le visuel principal.
pub fn official_site(entry: &Entry, name: &str, art: &mut Art) {
    let Some(site) = known(entry).and_then(|known| known.site) else {
        return;
    };
    fill(art, "hero", "Site officiel", || {
        let page = crate::http::get(site, "text/html", PAGE_LIMIT).ok()?;
        let url = og_image(&String::from_utf8_lossy(&page))?;
        download(&url, name, "hero")
    });
}

/// `<meta property="og:image" content="…">`, attributs dans n'importe quel ordre.
fn og_image(page: &str) -> Option<String> {
    page.split("<meta").skip(1).find_map(|tag| {
        let tag = &tag[..tag.find('>')?];
        let property = attribute(tag, "property").or_else(|| attribute(tag, "name"))?;
        (property == "og:image" || property == "twitter:image")
            .then(|| attribute(tag, "content"))
            .flatten()
            .filter(|url| url.starts_with("https://"))
    })
}

fn attribute(tag: &str, name: &str) -> Option<String> {
    let start = tag.find(&format!("{name}=\""))? + name.len() + 2;
    let end = tag[start..].find('"')? + start;
    Some(tag[start..end].replace("&amp;", "&"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_share_image_whatever_the_order() {
        let page = r#"<head><meta property="og:image:alt" content="x"><meta content="https://cdn.example/a.jpg?w=1&amp;h=2" property="og:image"></head>"#;
        assert_eq!(
            og_image(page).as_deref(),
            Some("https://cdn.example/a.jpg?w=1&h=2")
        );
    }

    #[test]
    fn known_games_search_under_their_store_title() {
        let entry = Entry {
            name: "STARDIVE".into(),
            ..Entry::default()
        };
        assert_eq!(search_name(&entry), "Mongil: Star Dive");
        let entry = Entry {
            name: "AzurPromiliaJP".into(),
            ..Entry::default()
        };
        assert_eq!(
            known(&entry).and_then(|known| known.site),
            Some("https://azurpromilia.com/jp/")
        );
    }

    #[test]
    fn xbox_targets_give_their_package_family() {
        let entry = Entry {
            direct: Some(r"shell:AppsFolder\Microsoft.MinecraftUWP_8wekyb3d8bbwe!Game".into()),
            ..Entry::default()
        };
        assert_eq!(
            package_family(&entry),
            Some("Microsoft.MinecraftUWP_8wekyb3d8bbwe")
        );
    }
}
