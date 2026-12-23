//! Les réponses de Kuro et les sauvegardes de WuWa Tracker.

use anyhow::{Context, Result, anyhow, ensure};
use chrono::{DateTime, FixedOffset, NaiveDateTime};
use serde_json::Value;
use std::collections::BTreeMap;

use super::super::transfer::Import;
use super::{POOLS, Pull};

const TIME: &str = "%Y-%m-%d %H:%M:%S";

fn number(value: &Value) -> Option<u64> {
    value.as_u64().or_else(|| value.as_str()?.parse().ok())
}

fn uid(row: &Value) -> Result<String> {
    number(&row["playerId"])
        .filter(|n| *n > 0)
        .map(|id| id.to_string())
        .context("identifiant de joueur absent ou invalide")
}

fn pool_id(row: &Value) -> Result<String> {
    let id = number(&row["cardPoolType"])
        .context("type de bannière absent")?
        .to_string();
    ensure!(
        POOLS.iter().any(|pool| pool.id == id),
        "bannière de Wuthering Waves inconnue"
    );
    Ok(id)
}

fn pull(row: &Value, offset: Option<FixedOffset>) -> Result<Pull> {
    let time = row["time"].as_str().context("date de tirage absente")?;
    let time = match offset {
        Some(zone) => DateTime::parse_from_rfc3339(time)?
            .with_timezone(&zone)
            .format(TIME)
            .to_string(),
        None => NaiveDateTime::parse_from_str(time, TIME)?
            .format(TIME)
            .to_string(),
    };
    let rank = number(&row["qualityLevel"])
        .filter(|n| (3..=5).contains(n))
        .context("rareté de tirage invalide")? as u8;
    let item = number(&row["resourceId"])
        .filter(|id| *id != 0)
        .map(|id| id.to_string());
    let name = row["name"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .context("nom de tirage absent")?;
    let kind = match row["resourceType"].as_str() {
        Some("Arme" | "Weapon") => "weapon",
        Some("Personnage" | "Resonator") => "character",
        _ => "",
    };
    // Le numéro de WuWa Tracker est relatif à la sauvegarde. Kuro ne fournit
    // pas d’identifiant unique, donc la fusion garde la multiplicité par seconde.
    Ok(Pull {
        time,
        name: name.into(),
        rank,
        item,
        kind: kind.into(),
        source: if offset.is_some() {
            "wuwatracker"
        } else {
            "api"
        }
        .into(),
        ..Default::default()
    })
}

pub(super) fn page(pool: &str, rows: &[Value]) -> Result<Vec<Pull>> {
    let mut pulls = Vec::with_capacity(rows.len());
    for row in rows.iter().rev() {
        ensure!(pool_id(row)? == pool, "réponse pour une autre bannière");
        ensure!(
            number(&row["count"]) == Some(1),
            "nombre d’objets inattendu"
        );
        pulls.push(pull(row, None)?);
    }
    ensure!(
        pulls.windows(2).all(|pair| pair[0].time <= pair[1].time),
        "ordre des tirages inattendu"
    );
    Ok(pulls)
}

/// L’heure du serveur reste fixe toute l’année, y compris en Europe.
fn server_offset(uid: &str) -> Result<FixedOffset> {
    let hours = match uid.as_bytes().first() {
        Some(b'5') => -5,
        Some(b'6') => 1,
        Some(b'7'..=b'9') => 8,
        _ => return Err(anyhow!("serveur de WuWa Tracker inconnu")),
    };
    FixedOffset::east_opt(hours * 3600).context("fuseau horaire invalide")
}

pub(in super::super) fn imports(json: &Value) -> Result<Vec<Import>> {
    if let Some(banners) = json["banners"].as_object() {
        let mut pools = Vec::new();
        for (pool, rows) in banners {
            pools.push((
                pool.clone(),
                page(pool, rows.as_array().context("liste de tirages illisible")?)?,
            ));
        }
        return Ok(vec![Import {
            source: "kuro",
            uid: Some(uid(json)?),
            pools,
        }]);
    }

    let rows = json["pulls"]
        .as_array()
        .or_else(|| json.as_array())
        .context("sauvegarde de WuWa Tracker non reconnue")?;
    let mut accounts = BTreeMap::<String, BTreeMap<String, Vec<(u64, Pull)>>>::new();
    for row in rows {
        let uid = uid(row)?;
        let offset = server_offset(&uid)?;
        let order = number(&row["num"]).context("numéro de tirage absent")?;
        accounts
            .entry(uid)
            .or_default()
            .entry(pool_id(row)?)
            .or_default()
            .push((order, pull(row, Some(offset))?));
    }
    let mut imports = Vec::new();
    for (uid, groups) in accounts {
        let mut pools = Vec::new();
        for (pool, mut rows) in groups {
            rows.sort_by_key(|(order, _)| *order);
            ensure!(
                rows.windows(2).all(|pair| pair[0].0 != pair[1].0),
                "numéro de tirage en double dans la sauvegarde"
            );
            pools.push((pool, rows.into_iter().map(|(_, pull)| pull).collect()));
        }
        imports.push(Import {
            source: "wuwatracker",
            uid: Some(uid),
            pools,
        });
    }
    Ok(imports)
}
