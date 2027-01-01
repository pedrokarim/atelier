//! Import local des révélations de Silver Palace.
use anyhow::{Result, anyhow, ensure};
use chrono::{DateTime, NaiveDateTime};
use serde_json::Value;
use std::{collections::BTreeMap, path::Path};

use super::{
    catalog::{Catalog, Item},
    model::Pull,
    provider::{Fetched, Found, Known, Net, Pool, Progress, Provider, Wording},
    transfer::Import,
};
use crate::modules::games::library::Entry;

pub struct Silver;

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
    pool("limited_repertoire", "Répertoire limité", 100),
    pool("limited_monologue", "Monologue limité", 80),
    pool("standard_repertoire", "Répertoire permanent", 80),
    pool("standard_monologue", "Monologue permanent", 80),
];
const DATE: &str = "%Y-%m-%d %H:%M:%S";

// shortcut: seuls les libellés français et anglais sont reconnus, passer aux identifiants après validation des quatre bannières en jeu.
fn banner(label: &str) -> Result<&'static Pool> {
    let s = label.to_lowercase().replace('é', "e");
    let category = if s.contains("repertoire") {
        "repertoire"
    } else if s.contains("monologue") {
        "monologue"
    } else {
        return Err(anyhow!("type de révélation inconnu"));
    };
    let scope = if s.contains("limit") || s.contains("evenement") {
        "limited"
    } else if s.contains("standard") || s.contains("permanent") {
        "standard"
    } else {
        return Err(anyhow!("durée de bannière inconnue"));
    };
    POOLS
        .iter()
        .find(|p| p.id.starts_with(scope) && p.id.ends_with(category))
        .ok_or_else(|| anyhow!("bannière inconnue"))
}

fn pull(name: &str, kind: &str, level: u8, time: String, source: &str) -> Result<Pull> {
    ensure!(
        !name.trim().is_empty() && level <= 4,
        "révélation illisible"
    );
    let kind = match kind.to_lowercase().as_str() {
        "character" | "detective" | "détective" | "personnage" | "repertoire" | "répertoire" => {
            "character"
        }
        "weapon" | "arme" | "monologue" => "weapon",
        _ => "",
    };
    Ok(Pull {
        name: name.into(),
        kind: kind.into(),
        rank: [3, 4, 4, 5, 5][level as usize],
        time,
        group: (level == 4).then(|| "featured".into()),
        source: source.into(),
        ..Pull::default()
    })
}

fn valid_uid(uid: &str) -> bool {
    !uid.is_empty() && uid.len() <= 32 && uid.bytes().all(|b| b.is_ascii_digit())
}

/// Sauvegarde chronologique par compte ou pages locales d’une bannière.
pub fn imports(data: &Value) -> Result<Vec<Import>> {
    if data.get("pages").is_some() {
        return Ok(vec![pages(data)?]);
    }
    let histories = data["histories"]
        .as_object()
        .ok_or_else(|| anyhow!("sauvegarde locale de Silver Palace attendue"))?;
    let mut imports = Vec::new();
    for (uid, history) in histories {
        ensure!(valid_uid(uid), "identifiant de joueur absent ou invalide");
        let mut pools = BTreeMap::<String, Vec<Pull>>::new();
        let rows = history["pulls"]
            .as_array()
            .ok_or_else(|| anyhow!("liste de révélations absente"))?;
        for row in rows {
            let (label, name, kind, level, at): (String, String, String, u8, i64) =
                serde_json::from_value(row.clone()).map_err(|_| anyhow!("révélation illisible"))?;
            let time = DateTime::from_timestamp(at, 0).ok_or_else(|| anyhow!("date invalide"))?;
            pools
                .entry(banner(&label)?.id.into())
                .or_default()
                .push(pull(
                    &name,
                    &kind,
                    level,
                    time.format(DATE).to_string(),
                    "silver_file",
                )?);
        }
        imports.push(Import {
            source: "silver_file",
            uid: Some(uid.clone()),
            pools: pools.into_iter().collect(),
        });
    }
    Ok(imports)
}

fn pages(file: &Value) -> Result<Import> {
    let uid = file["uid"]
        .as_str()
        .filter(|id| valid_uid(id))
        .ok_or_else(|| anyhow!("identifiant de joueur invalide"))?;
    let offset = file["offset"]
        .as_i64()
        .filter(|v| (-86400..=86400).contains(v))
        .ok_or_else(|| anyhow!("décalage UTC en secondes absent ou invalide"))?;
    let pages = file["pages"]
        .as_array()
        .filter(|p| (1..=1000).contains(&p.len()))
        .ok_or_else(|| anyhow!("liste de pages invalide"))?;
    let mut pulls = Vec::new();
    let mut id = None;
    for (index, reply) in pages.iter().enumerate() {
        let page = index + 1;
        let data = &reply["data"];
        ensure!(
            reply["code"] == 0 && data["incomplete"] != true && data["current_page"] == page,
            "page absente, incomplète ou dans le désordre"
        );
        ensure!(data["total_page"] == pages.len(), "historique incomplet");
        let rows = data["log_data"]
            .as_array()
            .filter(|r| !r.is_empty())
            .ok_or_else(|| anyhow!("page vide dans l’historique"))?;
        for row in rows {
            let field = |k: &str| row[k].as_str().ok_or_else(|| anyhow!("champ {k} absent"));
            let pool = banner(field("pool_type_name")?)?;
            ensure!(*id.get_or_insert(pool.id) == pool.id, "bannières mélangées");
            let date = NaiveDateTime::parse_from_str(field("date")?, DATE)
                .map_err(|_| anyhow!("date de révélation invalide"))?;
            let utc = date
                .checked_sub_signed(chrono::Duration::seconds(offset))
                .ok_or_else(|| anyhow!("date hors limites"))?;
            let level = row["level"]
                .as_u64()
                .and_then(|n| u8::try_from(n).ok())
                .or_else(|| row["level"].as_str()?.parse().ok())
                .ok_or_else(|| anyhow!("rareté absente"))?;
            pulls.push(pull(
                field("item_name")?,
                field("item_type_name")?,
                level,
                utc.format(DATE).to_string(),
                "silver_file",
            )?);
        }
    }
    pulls.reverse();
    let pool = id.ok_or_else(|| anyhow!("bannière absente"))?;
    Ok(Import {
        source: "silver_file",
        uid: Some(uid.into()),
        pools: vec![(pool.into(), pulls)],
    })
}

const LOCAL_ONLY: &str = "Importez une sauvegarde JSON de Silver Palace depuis ce PC.";

impl Provider for Silver {
    fn id(&self) -> &'static str {
        "silver"
    }
    fn name(&self) -> &'static str {
        "Silver Palace"
    }
    fn wording(&self) -> Wording {
        Wording {
            one: "révélation",
            many: "révélations",
            currency: "cristaux de réacteur",
            cost: 160,
            how: LOCAL_ONLY,
        }
    }
    fn pools(&self) -> &'static [Pool] {
        POOLS
    }
    fn matches(&self, entry: &Entry) -> bool {
        entry
            .direct
            .as_deref()
            .is_some_and(|p| p.to_ascii_lowercase().ends_with("silverpalaceclient.exe"))
    }
    fn resets_top(&self, pool: &Pool, pull: &Pull) -> bool {
        !pool.id.starts_with("limited_") || pull.group.as_deref() == Some("featured")
    }
    fn find_links(&self, _: &Path) -> Found {
        Found::default()
    }
    fn parse_link(&self, _: &str) -> Result<String> {
        Err(anyhow!(LOCAL_ONLY))
    }
    fn fetch(&self, _: &[String], _: &Known, _: &Net, _: Progress) -> Fetched {
        Fetched {
            error: Some(LOCAL_ONLY.into()),
            ..Fetched::default()
        }
    }
    fn catalog(&self, _: &Net) -> Result<Catalog> {
        Ok(Catalog::default())
    }
    fn images(&self, _: &Item, _: &str, _: &Net) -> Vec<String> {
        Vec::new()
    }
    fn off_banner(&self, _: &str, _: &str) -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn backup_keeps_batches_and_limited_pity() {
        let data = json!({"histories":{"123":{"pulls":[
        ["limited_repertoire","A","character",4,1700000000],
        ["limited_repertoire","B","character",3,1700000000],
        ["limited_repertoire","C","character",0,1700000000],
        ["limited_repertoire","D","character",4,1700000000],
        ["limited_repertoire","E","character",3,1700000000]
        ]}}});
        let mut all = imports(&data).unwrap();
        let pulls = all.remove(0).pools.remove(0).1;
        let view = super::super::stats::view(&pulls, &POOLS[0], &Silver, &Catalog::default());
        assert_eq!(view["top"], 1);
        assert_eq!(view["topCount"], 4);
        assert_eq!(view["topAverage"], 3.0);
        assert_eq!(
            super::super::stats::count(&pulls, &POOLS[2], &Silver).top,
            0
        );
        let mut stored = pulls.clone();
        assert_eq!(super::super::store::merge(&mut stored, pulls), 0);
    }
    fn page(index: u64) -> Value {
        json!({"code":0,"data":{"current_page":index,"total_page":2,"log_data":[{"item_name":index.to_string(),"item_type_name":"Détective","pool_type_name":"Répertoire limité","date":"2026-12-14 01:00:00","level":4}]}})
    }
    #[test]
    fn local_pages_preserve_order_and_utc() {
        let file = json!({"uid":"456","offset":3600,"pages":[page(1),page(2)]});
        let imports =
            super::super::transfer::parse(&file.to_string(), "silver", &Catalog::default())
                .unwrap();
        let pulls = &imports[0].pools[0].1;
        assert_eq!(pulls[0].name, "2");
        assert_eq!(pulls[0].time, "2026-12-14 00:00:00");
        assert_eq!(pulls[1].name, "1");
    }
    #[test]
    fn rejects_partial_pages_and_links() {
        assert!(Silver.parse_link("example").is_err());
        for pages in [
            vec![page(1)],
            vec![page(2), page(1)],
            vec![page(1), page(1)],
        ] {
            assert!(imports(&json!({"uid":"456","offset":0,"pages":pages})).is_err());
        }
    }
}
