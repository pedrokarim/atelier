//! Import et export.
//!
//! Atelier et UIGF en lecture et écriture. Les sauvegardes de paimon.moe,
//! de WuWa Tracker et de Kuro se lisent uniquement.

use anyhow::{Context, Result, anyhow};
use serde_json::{Value, json};

use super::catalog::Catalog;
use super::model::{Account, Pull};
use super::provider;

const FORMAT: &str = "atelier-pulls";

/// Ce qu'un fichier contient.
#[derive(Debug)]
pub struct Import {
    pub source: &'static str,
    /// Absent quand le fichier ne nomme pas le compte.
    pub uid: Option<String>,
    pub pools: Vec<(String, Vec<Pull>)>,
}

pub fn parse(text: &str, game: &str, catalog: &Catalog) -> Result<Vec<Import>> {
    let json: Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
        .context("ce fichier n’est pas du JSON")?;
    let mut imports = if json["format"] == FORMAT {
        atelier(&json, game)?
    } else if game == "genshin" && json.get("info").is_some() {
        uigf(&json)
    } else if game == "genshin" {
        paimon(&json, catalog)?
    } else if game == "endfield" {
        vec![super::endfield::backup(&json)?]
    } else if game == "silver" {
        super::silver::imports(&json)?
    } else if game == "wuwa" {
        super::wuwa::imports(&json)?
    } else {
        Vec::new()
    };
    let provider = provider::find(game).ok_or_else(|| anyhow!("jeu inconnu"))?;
    for (pool, pulls) in imports.iter_mut().flat_map(|import| &mut import.pools) {
        if !(provider.pools().iter().any(|known| known.id == pool)
            || (game == "silver" && super::silver::numeric_id(pool)))
        {
            return Err(anyhow!("bannière inconnue dans le fichier"));
        }
        for pull in pulls.iter_mut() {
            catalog.resolve(pull);
            if pull.rank == 0 || pull.rank > provider.top_rank() {
                return Err(anyhow!("rang absent ou invalide dans le fichier"));
            }
        }
        // Tri stable : l'ordre d'un tirage par dix reste celui du fichier.
        pulls.sort_by(|a, b| a.time.cmp(&b.time));
        if pulls.iter().any(|pull| !valid_time(&pull.time)) {
            return Err(anyhow!("le fichier contient une date illisible"));
        }
    }
    imports.retain(|import| {
        import.pools.iter().any(|(id, pulls)| {
            !pulls.is_empty() || (game == "silver" && super::silver::numeric_id(id))
        })
    });
    if imports.is_empty() {
        return Err(anyhow!("aucune invocation reconnue dans ce fichier"));
    }
    Ok(imports)
}

fn valid_time(time: &str) -> bool {
    chrono::NaiveDateTime::parse_from_str(time, "%Y-%m-%d %H:%M:%S").is_ok()
}

fn atelier(json: &Value, game: &str) -> Result<Vec<Import>> {
    let account: Account =
        serde_json::from_value(json["account"].clone()).context("export d’Atelier illisible")?;
    if account.game != game {
        return Err(anyhow!("cet export vient d’un autre jeu"));
    }
    Ok(vec![Import {
        source: "atelier",
        uid: Some(account.uid).filter(|uid| !uid.is_empty()),
        pools: account.pools.into_iter().collect(),
    }])
}

/// Les bannières de paimon.moe et leur identifiant dans l'API.
const PAIMON: &[(&str, &str)] = &[
    ("wish-counter-character-event", "301"),
    ("wish-counter-weapon-event", "302"),
    ("wish-counter-chronicled", "500"),
    ("wish-counter-standard", "200"),
    ("wish-counter-beginners", "100"),
];

/// shortcut: compte principal de paimon.moe seulement, lire les préfixes de
/// ses autres comptes si quelqu'un en a.
fn paimon(json: &Value, catalog: &Catalog) -> Result<Vec<Import>> {
    let mut unknown = Vec::new();
    let mut pools = Vec::new();
    for (key, pool) in PAIMON {
        let Some(rows) = json[*key]["pulls"].as_array() else {
            continue;
        };
        let mut pulls = Vec::new();
        for row in rows {
            let name = row["id"].as_str().unwrap_or("");
            if catalog.by_name(name).is_none() {
                unknown.push(name.to_string());
            }
            pulls.push(Pull {
                time: row["time"].as_str().unwrap_or("").into(),
                name: name.into(),
                group: row["code"].as_str().map(str::to_string),
                source: "paimon.moe".into(),
                ..Pull::default()
            });
        }
        pools.push((pool.to_string(), pulls));
    }
    // Sans son rang, un objet fausserait la pity de tout ce qui suit.
    if !unknown.is_empty() {
        unknown.sort();
        unknown.dedup();
        return Err(anyhow!(
            "le catalogue des objets ne connaît pas encore : {}",
            unknown.join(", ")
        ));
    }
    let uid = match &json["wish-uid"] {
        Value::String(uid) => Some(uid.clone()),
        Value::Number(uid) => Some(uid.to_string()),
        _ => None,
    };
    Ok(vec![Import {
        source: "paimon.moe",
        uid,
        pools,
    }])
}

/// UIGF 4 range les comptes sous `hk4e` ; les versions 2 et 3 n'en ont qu'un,
/// à la racine.
fn uigf(json: &Value) -> Vec<Import> {
    let accounts = json["hk4e"]
        .as_array()
        .map_or(std::slice::from_ref(json), Vec::as_slice);
    accounts
        .iter()
        .map(|account| {
            let text = |value: &Value| match value {
                Value::String(text) => text.clone(),
                Value::Number(number) => number.to_string(),
                _ => String::new(),
            };
            let uid = [&account["uid"], &account["info"]["uid"]]
                .into_iter()
                .map(text)
                .find(|uid| !uid.is_empty());
            let mut pools: std::collections::BTreeMap<String, Vec<Pull>> = Default::default();
            for row in account["list"].as_array().into_iter().flatten() {
                let group = text(&row["gacha_type"]);
                let pool = match (text(&row["uigf_gacha_type"]).as_str(), group.as_str()) {
                    ("", "400") | ("400", _) => "301".to_string(),
                    ("", group) => group.to_string(),
                    (pool, _) => pool.to_string(),
                };
                let filled = |value: &Value| Some(text(value)).filter(|text| !text.is_empty());
                pools.entry(pool).or_default().push(Pull {
                    id: filled(&row["id"]),
                    time: text(&row["time"]),
                    name: text(&row["name"]),
                    item: filled(&row["item_id"]),
                    kind: String::new(),
                    rank: text(&row["rank_type"]).parse().unwrap_or(0),
                    group: Some(group).filter(|group| !group.is_empty()),
                    source: "uigf".into(),
                    ..Pull::default()
                });
            }
            // Certains fichiers vont du plus récent au plus ancien.
            for pulls in pools.values_mut() {
                if pulls.first().map(|pull| &pull.time) > pulls.last().map(|pull| &pull.time) {
                    pulls.reverse();
                }
            }
            Import {
                source: "uigf",
                uid,
                pools: pools.into_iter().collect(),
            }
        })
        .collect()
}

pub fn to_atelier(account: &Account) -> Value {
    json!({ "format": FORMAT, "version": 1, "account": account })
}

/// Fuseau du serveur, d'après le premier chiffre de l'identifiant.
fn timezone(uid: &str) -> i32 {
    match (uid.len(), uid.chars().next()) {
        (9, Some('6')) => -5,
        (9, Some('7')) => 1,
        _ => 8,
    }
}

/// UIGF 4 exige un identifiant par vœu. Ceux qui n'en ont pas reçoivent, dans
/// l'ordre, les nombres qui précèdent le premier vrai identifiant.
pub fn to_uigf(account: &Account) -> Result<Value> {
    let mut rows = Vec::new();
    let first = account
        .pools
        .values()
        .flatten()
        .filter_map(|pull| pull.id.as_ref()?.parse::<u64>().ok())
        .min()
        .unwrap_or(1_600_000_000_000_000_000);
    let loose = account
        .pools
        .values()
        .flatten()
        .filter(|pull| pull.id.is_none())
        .count() as u64;
    let mut next = first
        .checked_sub(loose)
        .ok_or_else(|| anyhow!("identifiants de vœux inattendus"))?;
    for (pool, pulls) in &account.pools {
        for pull in pulls {
            let item = pull
                .item
                .as_ref()
                .ok_or_else(|| anyhow!("objet inconnu du catalogue : {}", pull.name))?;
            let id = match &pull.id {
                Some(id) => id.clone(),
                None => {
                    next += 1;
                    (next - 1).to_string()
                }
            };
            rows.push(json!({
                "uigf_gacha_type": pool,
                "gacha_type": pull.group.as_ref().unwrap_or(pool),
                "item_id": item,
                "count": "1",
                "time": pull.time,
                "name": pull.name,
                "rank_type": pull.rank.to_string(),
                "id": id,
            }));
        }
    }
    Ok(json!({
        "info": {
            "export_timestamp": chrono::Utc::now().timestamp(),
            "export_app": "Atelier",
            "export_app_version": env!("CARGO_PKG_VERSION"),
            "version": "v4.0",
        },
        "hk4e": [{ "uid": account.uid, "timezone": timezone(&account.uid), "list": rows }],
    }))
}

#[cfg(test)]
mod tests {
    use super::super::catalog::Item;
    use super::super::store::merge;
    use super::*;

    fn catalog() -> Catalog {
        let item = |id: &str, name: &str, rank| Item {
            id: id.into(),
            name: name.into(),
            kind: "weapon".into(),
            rank,
            icon: String::new(),
        };
        Catalog::new(
            vec![vec![
                item("13505", "Primordial Jade Winged-Spear", 5),
                item("11301", "Cool Steel", 3),
            ]],
            0,
        )
    }

    const PAIMON_FILE: &str = r#"{"wish-uid":"700","wish-counter-setting":{},"wish-counter-standard":{"total":2,"pulls":[
        {"type":"weapon","code":"200","id":"cool_steel","time":"2025-01-01 10:00:00","pity":1},
        {"type":"weapon","code":"200","id":"primordial_jade_winged-spear","time":"2025-01-01 10:00:00","pity":2}]}}"#;

    #[test]
    fn a_paimon_backup_finds_its_account_and_ranks() {
        let imports = parse(PAIMON_FILE, "genshin", &catalog()).unwrap();
        assert_eq!(imports[0].uid.as_deref(), Some("700"));
        let (pool, pulls) = &imports[0].pools[0];
        assert_eq!(pool, "200");
        assert_eq!((pulls[0].rank, pulls[1].rank), (3, 5));
        assert!(pulls[1].id.is_none());
    }

    #[test]
    fn an_unknown_item_stops_a_paimon_import() {
        let error = parse(PAIMON_FILE, "genshin", &Catalog::default()).unwrap_err();
        assert!(error.to_string().contains("cool_steel"));
    }

    #[test]
    fn exports_come_back_without_doubles() {
        let import = parse(PAIMON_FILE, "genshin", &catalog()).unwrap().remove(0);
        let account = Account {
            game: "genshin".into(),
            uid: "700".into(),
            updated_at: 0,
            pools: import.pools.into_iter().collect(),
        };
        for file in [to_atelier(&account), to_uigf(&account).unwrap()] {
            let back = parse(&file.to_string(), "genshin", &catalog())
                .unwrap()
                .remove(0);
            assert_eq!(back.uid.as_deref(), Some("700"));
            let mut known = account.pools["200"].clone();
            assert_eq!(merge(&mut known, back.pools[0].1.clone()), 0);
            assert_eq!(known.len(), 2);
        }
    }

    #[test]
    fn both_character_banners_share_their_history_in_uigf() {
        let mut file = json!({
            "info": {"uid": "700"},
            "list": [{"gacha_type":"400", "time":"2025-01-01 10:00:00", "item_id":"11301"}]
        });
        let import = parse(&file.to_string(), "genshin", &catalog())
            .unwrap()
            .remove(0);
        assert_eq!(import.pools[0].0, "301");
        assert_eq!(import.pools[0].1[0].group.as_deref(), Some("400"));
        file["list"][0]["gacha_type"] = json!("999");
        assert!(parse(&file.to_string(), "genshin", &catalog()).is_err());
        file["list"][0]["gacha_type"] = json!("301");
        file["list"][0]["rank_type"] = json!("255");
        assert!(parse(&file.to_string(), "genshin", &catalog()).is_err());
    }

    #[test]
    fn foreign_files_are_refused() {
        for text in [
            "pas du json",
            "{}",
            r#"{"format":"atelier-pulls","account":{"game":"autre"}}"#,
        ] {
            assert!(parse(text, "genshin", &catalog()).is_err(), "{text}");
        }
    }
}
