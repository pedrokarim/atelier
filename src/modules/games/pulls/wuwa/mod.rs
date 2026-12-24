//! Wuthering Waves, version mondiale. Kuro renvoie une liste par bannière.

mod history;
mod link;
#[cfg(test)]
mod tests;

use std::path::Path;
use std::time::Duration;

use anyhow::{Result, anyhow};
use serde_json::json;

use super::catalog::{Catalog, Item};
use super::model::Pull;
use super::provider::{Fetched, Found, Known, Net, Pool, Progress, Provider, Wording};
use crate::modules::games::library::Entry;
pub(super) use history::imports;

pub struct Wuwa;

const API: &str = "https://gmserver-api.aki-game2.net/gacha/record/query";
const CATALOG: &str = "https://api-v2.encore.moe/api";
const MEDIA: &str = "https://api-v2.encore.moe/resource/";

const fn pool(
    id: &'static str,
    name: &'static str,
    hard_top: u32,
    duel: Option<&'static str>,
) -> Pool {
    Pool {
        id,
        name,
        hard_top,
        hard_second: 10,
        duel,
    }
}

const POOLS: &[Pool] = &[
    pool("1", "Personnage événement", 80, Some("50/50")),
    pool("2", "Arme événement", 80, None),
    pool("3", "Personnage permanent", 80, None),
    pool("4", "Arme permanente", 80, None),
    pool("5", "Débutant", 50, None),
    pool("6", "Sélection débutant", 80, None),
    pool("7", "Sélection offerte", 1, None),
    pool("8", "Nouveau voyage · Personnage", 80, None),
    pool("9", "Nouveau voyage · Arme", 80, None),
    pool("10", "Collaboration · Personnage", 80, None),
    pool("11", "Collaboration · Arme", 80, None),
    pool("12", "Souvenir · Personnage", 80, None),
    pool("13", "Souvenir · Arme", 80, None),
];

impl Provider for Wuwa {
    fn id(&self) -> &'static str {
        "wuwa"
    }
    fn name(&self) -> &'static str {
        "Wuthering Waves"
    }
    fn wording(&self) -> Wording {
        Wording {
            one: "tirage",
            many: "tirages",
            currency: "astrites",
            cost: 160,
            how: "Dans Wuthering Waves, ouvrez l’historique des tirages et attendez que la liste s’affiche.",
        }
    }
    fn pools(&self) -> &'static [Pool] {
        POOLS
    }
    fn resets_second(&self) -> bool {
        true
    }
    fn unit_cost(&self, pool: &Pool) -> u32 {
        match pool.id {
            "5" => self.wording().cost * 8 / 10,
            "7" => 0,
            _ => self.wording().cost,
        }
    }
    fn finished(&self, pool: &Pool, pulls: &[Pull]) -> bool {
        match pool.id {
            "5" => pulls.len() >= 50,
            "6" => pulls.iter().any(|pull| pull.rank == 5),
            "7" => !pulls.is_empty(),
            _ => false,
        }
    }
    fn matches(&self, entry: &Entry) -> bool {
        entry.direct.as_deref().is_some_and(|path| {
            let path = path.to_ascii_lowercase();
            path.ends_with("wuthering waves.exe")
                || (path.contains("wuthering") && path.ends_with("client-win64-shipping.exe"))
        })
    }
    fn find_links(&self, folder: &Path) -> Found {
        link::find(folder)
    }
    fn parse_link(&self, text: &str) -> Result<String> {
        Ok(link::parse(text)?.url)
    }
    fn fetch(&self, links: &[String], _known: &Known, net: &Net, progress: Progress) -> Fetched {
        let mut result = Fetched::default();
        let Some(link) = links.first().and_then(|s| link::parse(s).ok()) else {
            result.error = Some("lien d’historique de Wuthering Waves invalide".into());
            return result;
        };
        result.link = Some(link.url);
        for pool in POOLS {
            if !result.pools.is_empty() {
                (net.pause)(Duration::from_millis(420));
            }
            // L’adresse de destination est fixe. Aucun paramètre du lien
            // ne peut rediriger la demande vers un autre service.
            let body = json!({
                "playerId":link.uid, "cardPoolId":link.resources, "cardPoolType":pool.id,
                "serverId":link.server, "languageCode":"fr", "recordId":link.record
            });
            let page = (net.post)(API, &body)
                .map_err(|_| anyhow!("le serveur de Kuro ne répond pas"))
                .and_then(|reply| {
                    let rows = reply["data"]
                        .as_array()
                        .filter(|_| reply["code"].as_i64().is_none_or(|code| code == 0))
                        .ok_or_else(|| {
                            anyhow!("Kuro a refusé la demande. Rouvrez l’historique dans le jeu")
                        })?;
                    history::page(pool.id, rows)
                });
            match page {
                Ok(pulls) => {
                    let read = pulls.len();
                    result.pools.push((pool.id.into(), pulls));
                    if !progress(pool.id, read) {
                        result.error = Some("récupération arrêtée".into());
                        break;
                    }
                }
                Err(error) => {
                    result.error = Some(error.to_string());
                    break;
                }
            }
        }
        result.uid = Some(link.uid);
        result
    }
    fn catalog(&self, net: &Net) -> Result<Catalog> {
        ["fr", "en"]
            .into_iter()
            .map(|lang| {
                let mut items = Vec::new();
                for (kind, list, icon) in [
                    ("character", "roleList", "RoleHeadIcon"),
                    ("weapon", "weapons", "Icon"),
                ] {
                    let json = (net.get)(&format!("{CATALOG}/{lang}/{kind}"))?;
                    let rows = json[list]
                        .as_array()
                        .filter(|rows| !rows.is_empty())
                        .ok_or_else(|| anyhow!("catalogue de Wuthering Waves illisible"))?;
                    items.extend(rows.iter().filter_map(|row| {
                        Some(Item {
                            id: row["Id"].as_u64()?.to_string(),
                            name: row["Name"].as_str()?.into(),
                            kind: kind.into(),
                            rank: u8::try_from(row["QualityId"].as_u64()?).ok()?,
                            icon: row[icon].as_str().unwrap_or_default().into(),
                        })
                    }));
                }
                Ok(items)
            })
            .collect::<Result<_>>()
            .map(Catalog::fresh)
    }
    fn images(&self, item: &Item, slot: &str, net: &Net) -> Vec<String> {
        let mut urls = Vec::new();
        if slot == "splash"
            && item.kind == "character"
            && item.id.bytes().all(|c| c.is_ascii_digit())
            && let Ok(detail) = (net.get)(&format!("{CATALOG}/fr/character/{}", item.id))
            && let Some(portrait) = detail["FormationRoleCard"]
                .as_str()
                .filter(|url| url.starts_with(MEDIA))
        {
            urls.push(portrait.to_string());
        }
        if item.icon.starts_with(MEDIA) {
            urls.push(item.icon.clone())
        }
        urls
    }
    fn off_banner(&self, item: &str, _time: &str) -> bool {
        // Lingyang, Encore, Calcharo, Jianxin et Verina.
        matches!(item, "1104" | "1203" | "1301" | "1405" | "1503")
    }
}
