//! Endfield, serveurs mondiaux de Gryphline.

mod history;
mod link;
mod skport;
#[cfg(test)]
mod tests;

use super::catalog::{Catalog, Item};
use super::model::Pull;
use super::provider::{Fetched, Found, Known, Net, Pool, Progress, Provider, Wording};
use crate::modules::games::library::Entry;
use anyhow::{Result, anyhow};
pub(super) use history::{backup, matching_account};
pub(super) use skport::login;
use std::path::Path;

pub struct Endfield;

const fn pool(id: &'static str, name: &'static str, hard_top: u32) -> Pool {
    Pool {
        id,
        name,
        hard_top,
        hard_second: 10,
        duel: None,
    }
}

const POOLS: &[Pool] = &[
    pool("Special", "Recrutement certifié", 80),
    pool("Standard", "Recrutement de base", 80),
    pool("Beginner", "Recrutement débutant", 40),
    pool("Joint", "Recrutement conjoint", 80),
    Pool {
        hard_second: 1,
        ..pool("Weapon", "Armes", 4)
    },
    pool("Rerun", "Retour d’opérateurs", 80),
];

const TABLE: &str =
    "https://raw.githubusercontent.com/FrostN0v0/EndfieldGachaPoolTable/master/GachaPoolTable.json";
const ART: &str = "https://raw.githubusercontent.com/555me/EndfieldAssets/main/assets/beyond/dynamicassets/gameplay/ui/sprites";

fn valid_id(id: &str) -> bool {
    (id.starts_with("chr_") || id.starts_with("wpn_"))
        && id.len() <= 80
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

impl Provider for Endfield {
    fn id(&self) -> &'static str {
        "endfield"
    }
    fn name(&self) -> &'static str {
        "Arknights: Endfield"
    }
    fn wording(&self) -> Wording {
        Wording {
            one: "tirage",
            many: "tirages",
            currency: "orobéryls",
            cost: 500,
            how: "Dans Endfield, ouvrez Détail du recrutement puis Historique des recrutements. Vous pouvez aussi vous connecter à SKPORT.",
        }
    }
    fn pools(&self) -> &'static [Pool] {
        POOLS
    }
    fn top_rank(&self) -> u8 {
        6
    }
    fn resets_second(&self) -> bool {
        true
    }
    fn unit_cost(&self, pool: &Pool) -> u32 {
        if pool.id == "Weapon" {
            198
        } else {
            self.wording().cost
        }
    }
    fn finished(&self, pool: &Pool, pulls: &[Pull]) -> bool {
        pool.id == "Beginner" && pulls.len() >= 40
    }
    fn matches(&self, entry: &Entry) -> bool {
        entry.id == "gryphline-arknights-endfield"
            || entry.direct.as_deref().is_some_and(|p| {
                Path::new(p)
                    .file_name()
                    .is_some_and(|f| f.eq_ignore_ascii_case("Endfield.exe"))
            })
    }
    fn find_links(&self, _: &Path) -> Found {
        link::find()
    }
    fn parse_link(&self, text: &str) -> Result<String> {
        link::parse(text)?;
        Ok(text.trim().to_owned())
    }
    fn fetch(&self, links: &[String], known: &Known, net: &Net, progress: Progress) -> Fetched {
        let mut result = Fetched::default();
        if let Err(error) = history::read(links, known, net, progress, &mut result) {
            result.error = Some(error.to_string());
        }
        result
    }
    fn catalog(&self, net: &Net) -> Result<Catalog> {
        let table = (net.get)(TABLE)?;
        let mut items = std::collections::HashMap::new();
        let mut featured = std::collections::HashMap::new();
        for (pool, info) in table
            .as_object()
            .ok_or_else(|| anyhow!("catalogue d’Endfield illisible"))?
        {
            for row in info["all"].as_array().into_iter().flatten() {
                let Some(id) = row["id"].as_str().filter(|id| valid_id(id)) else {
                    continue;
                };
                if row["name"].is_string() && row["name"] == info["up6_name"] {
                    featured.insert(pool.clone(), id.to_owned());
                }
                items.entry(id.to_owned()).or_insert_with(|| Item {
                    id: id.into(),
                    // On affiche le nom français du tirage, la table est en chinois.
                    name: String::new(),
                    rank: row["rarity"].as_u64().unwrap_or_default() as u8,
                    kind: if id.starts_with("chr_") {
                        "character"
                    } else {
                        "weapon"
                    }
                    .into(),
                    icon: id.into(),
                });
            }
        }
        let mut catalog = Catalog::fresh(vec![items.into_values().collect()]);
        catalog.featured = featured;
        Ok(catalog)
    }
    fn images(&self, item: &Item, slot: &str, _: &Net) -> Vec<String> {
        if !valid_id(&item.id) {
            return vec![];
        }
        let path = match (item.kind.as_str(), slot) {
            ("character", "splash") => "charremoteicon700/icon_",
            ("character", _) => "charicon/icon_",
            (_, "splash") => "gachaweapon/",
            _ => "itemicon/",
        };
        vec![format!("{ART}/{path}{}.png", item.id)]
    }
    fn off_banner(&self, _: &str, _: &str) -> bool {
        false
    }
}

/// Chaque lot de dix armes garantit au moins une arme 5 étoiles. Deux
/// armes 6 étoiles dans le même lot ne déclenchent qu’une remise à zéro.
fn weapon_counters(rows: &[Pull]) -> super::stats::Counters {
    use super::stats::{Counters, Mark};
    let mut state = Counters::default();
    for batch in rows
        .chunk_by(|a, b| a.time == b.time)
        .flat_map(|group| group.chunks(10))
    {
        state.top += 1;
        let mut reset = false;
        for row in batch {
            let top = row.rank == 6;
            state.marks.push(Mark {
                pity: if top {
                    state.top
                } else {
                    u32::from(row.rank == 5)
                },
                exact: !top || state.top_exact,
                duel: None,
            });
            reset |= top;
        }
        if reset {
            state.top = 0;
            state.top_exact = true;
        }
    }
    state
}

/// La pity des opérateurs limités se reporte. Chaque tirage d’armes a ses
/// propres compteurs, même si Gryphline renvoie toutes les armes ensemble.
pub(super) fn views(pulls: Vec<Pull>, pool: &Pool, catalog: &Catalog) -> Vec<serde_json::Value> {
    use serde_json::json;
    let weapon = pool.id == "Weapon";
    let mut groups = std::collections::BTreeMap::new();
    if weapon && !pulls.is_empty() {
        for pull in pulls {
            groups
                .entry(pull.group.clone().unwrap_or_default())
                .or_insert_with(Vec::new)
                .push(pull);
        }
    } else {
        groups.insert(String::new(), pulls);
    }
    groups
        .into_iter()
        .map(|(key, rows)| {
            let mut view = if weapon {
                super::stats::with_counters(
                    &rows,
                    pool,
                    &Endfield,
                    catalog,
                    &weapon_counters(&rows),
                )
            } else {
                super::stats::view(&rows, pool, &Endfield, catalog)
            };
            let Some(last) = rows.last() else { return view };
            if weapon {
                view["id"] = json!(format!("Weapon/{key}"));
                view["name"] = json!(last.banner.as_deref().unwrap_or(pool.name));
                view["currency"] = json!("bons d’arsenal");
                view["batchSize"] = json!(10);
            }
            if weapon || pool.id == "Special" {
                let current = rows
                    .iter()
                    .filter(|row| row.group == last.group && !row.free);
                let featured = last.group.as_ref().and_then(|id| catalog.featured.get(id));
                let obtained =
                    featured.map(|item| current.clone().any(|row| row.item.as_ref() == Some(item)));
                view["featured"] = json!({
                    "name":last.banner,
                    "count":if weapon {current.count().div_ceil(10)} else {current.count()},
                    "limit":if weapon {8} else {120},
                    "obtained":obtained,
                });
            }
            view
        })
        .collect()
}
