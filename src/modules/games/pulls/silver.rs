//! Import des révélations de Silver Palace.
use anyhow::{Result, anyhow, ensure};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, NaiveDateTime};
use serde_json::Value;
use std::{collections::BTreeMap, path::Path};

use super::{
    catalog::{Catalog, Item},
    model::{Account, Pull},
    provider::{Fetched, Found, Known, Net, Pool, Progress, Provider, Wording},
    transfer::Import,
};
use crate::modules::games::library::Entry;

pub struct Silver;

mod assets;
pub(super) use assets::{local_catalog, local_image};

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

// Les anciens fichiers sans identifiant utilisent le libellé de la bannière.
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

pub(super) fn numeric_id(uid: &str) -> bool {
    !uid.is_empty() && uid.len() <= 32 && uid.bytes().all(|b| b.is_ascii_digit())
}

/// Sauvegarde chronologique par compte ou pages locales d’une bannière.
pub fn imports(data: &Value) -> Result<Vec<Import>> {
    if data.get("pages").is_some() {
        return Ok(vec![pages(data, None)?]);
    }
    let histories = data["histories"]
        .as_object()
        .ok_or_else(|| anyhow!("sauvegarde locale de Silver Palace attendue"))?;
    let mut imports = Vec::new();
    for (uid, history) in histories {
        ensure!(numeric_id(uid), "identifiant de joueur absent ou invalide");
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

const MAX_PAGES: usize = 1000;

// Le jeu ne garantit le nombre de pages que dans la première réponse.
fn page_count(first: &Value) -> Result<usize> {
    let count = first["data"]["total_page"]
        .as_u64()
        .filter(|n| *n <= MAX_PAGES as u64)
        .ok_or_else(|| anyhow!("nombre de pages invalide"))?;
    Ok(count.max(1) as usize)
}

fn pages(file: &Value, number: Option<&str>) -> Result<Import> {
    let source = if number.is_some() {
        "spt"
    } else {
        "silver_file"
    };
    let uid = file["uid"]
        .as_str()
        .filter(|id| numeric_id(id))
        .ok_or_else(|| anyhow!("identifiant de joueur invalide"))?;
    let offset = file["offset"]
        .as_i64()
        .filter(|v| (-86400..=86400).contains(v))
        .ok_or_else(|| anyhow!("décalage UTC en secondes absent ou invalide"))?;
    let pages = file["pages"]
        .as_array()
        .filter(|p| (1..=MAX_PAGES).contains(&p.len()))
        .ok_or_else(|| anyhow!("liste de pages invalide"))?;
    ensure!(
        page_count(&pages[0])? == pages.len(),
        "historique incomplet"
    );
    let mut pulls = Vec::new();
    let mut id = number;
    for (index, reply) in pages.iter().enumerate() {
        let page = index + 1;
        let data = &reply["data"];
        ensure!(
            reply["code"] == 0 && data["incomplete"] != true && data["current_page"] == page,
            "page absente, incomplète ou dans le désordre"
        );
        let rows = data["log_data"]
            .as_array()
            .filter(|r| !r.is_empty())
            .ok_or_else(|| anyhow!("page vide dans l’historique"))?;
        for row in rows {
            let field = |k: &str| row[k].as_str().ok_or_else(|| anyhow!("champ {k} absent"));
            let label = row["pool_type_name"]
                .as_str()
                .map(str::trim)
                .filter(|s| !s.is_empty());
            if number.is_none() {
                let pool = banner(label.unwrap_or_default())?;
                ensure!(*id.get_or_insert(pool.id) == pool.id, "bannières mélangées");
            }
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
            let mut item = pull(
                field("item_name")?,
                field("item_type_name")?,
                level,
                utc.format(DATE).to_string(),
                source,
            )?;
            if number.is_some() {
                item.banner = label.map(str::to_owned);
            }
            pulls.push(item);
        }
    }
    pulls.reverse();
    let pool = id.ok_or_else(|| anyhow!("bannière absente"))?;
    Ok(Import {
        source,
        uid: Some(uid.into()),
        pools: vec![(pool.into(), pulls)],
    })
}

#[derive(serde::Deserialize)]
struct Session {
    host: String,
    uid: String,
    offset: i64,
    keys: BTreeMap<String, String>,
}

fn decode(text: &str) -> Result<Session> {
    let invalid = || anyhow!("code SPT1 incomplet ou invalide");
    ensure!(text.len() <= 65536, "code SPT1 trop long");
    let payload = text.trim().strip_prefix("SPT1.").ok_or_else(invalid)?;
    let bytes = URL_SAFE_NO_PAD
        .decode(payload.trim_end_matches('='))
        .map_err(|_| invalid())?;
    let session: Session = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
    let region = session
        .host
        .strip_prefix("pd-")
        .and_then(|s| s.strip_suffix("-gacha.silverpalacegame.com"))
        .ok_or_else(invalid)?;
    ensure!(
        !region.is_empty()
            && region.len() <= 54
            && region
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-'),
        "serveur Silver Palace invalide"
    );
    ensure!(
        numeric_id(&session.uid) && (-86400..=86400).contains(&session.offset),
        "compte ou fuseau horaire invalide"
    );
    ensure!(
        (1..=32).contains(&session.keys.len()),
        "nombre de bannières invalide"
    );
    for (id, key) in &session.keys {
        ensure!(
            numeric_id(id)
                && !key.is_empty()
                && key
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"-._~+/=".contains(&c)),
            "clé de bannière invalide"
        );
    }
    Ok(session)
}

const EXPIRED: &str = "clé refusée ou expirée, utilisez un nouveau code SPT1";

fn request_page(url: &str, key: &str) -> Result<Value> {
    let headers = format!(
        "Authorization: Bearer {key}\r\nAccept: application/json\r\nAccept-Language: fr-FR,fr;q=0.9\r\n"
    );
    let reply = crate::http::get_direct_with(url, &headers, 512 * 1024)
        .map_err(|_| anyhow!("connexion au serveur de Silver Palace impossible"))?;
    ensure!(!matches!(reply.status, 401 | 403), "{EXPIRED}");
    ensure!(
        reply.status == 200,
        "Silver Palace a répondu HTTP {}",
        reply.status
    );
    serde_json::from_slice(&reply.body).map_err(|_| anyhow!("réponse de Silver Palace illisible"))
}

fn collect_pages(
    session: &Session,
    number: &str,
    key: &str,
    progress: Progress,
    get: &mut impl FnMut(&str, &str) -> Result<Value>,
) -> Result<Vec<Pull>> {
    let mut replies = Vec::new();
    let mut cursor = String::new();
    let mut seen = std::collections::HashSet::new();
    let mut read = 0;
    let mut total = 0;
    for page in 1..=MAX_PAGES {
        let query = crate::http::form(&[
            ("page", &page.to_string()),
            ("cursor", &cursor),
            ("t", &super::now_ms().to_string()),
        ]);
        let url = format!(
            "https://{}/server/index.php/gacha/get_list?{query}",
            session.host
        );
        let reply = get(&url, key)?;
        ensure!(reply["code"] == 0, "{EXPIRED}");
        let data = &reply["data"];
        if page == 1 {
            total = page_count(&reply)?;
        }
        ensure!(
            data["current_page"] == page && data["incomplete"] != true,
            "page incomplète ou dans le désordre"
        );
        let rows = data["log_data"]
            .as_array()
            .ok_or_else(|| anyhow!("historique illisible"))?;
        if page == 1 && total == 1 && rows.is_empty() {
            ensure!(progress(number, 0), "lecture interrompue");
            return Ok(Vec::new());
        }
        ensure!(
            !rows.is_empty(),
            "page {page} sur {total} vide dans l’historique"
        );
        read += rows.len();
        ensure!(progress(number, read), "lecture interrompue");
        if page < total {
            cursor = data["next_cursor"]
                .as_str()
                .filter(|s| !s.is_empty() && s.len() <= 1024)
                .ok_or_else(|| anyhow!("curseur absent après la page {page} sur {total}"))?
                .to_owned();
            ensure!(
                seen.insert(cursor.clone()),
                "curseur répété après la page {page} sur {total}"
            );
        }
        replies.push(reply);
        if page == total {
            break;
        }
    }
    let file = serde_json::json!({"uid":session.uid,"offset":session.offset,"pages": Value::Array(replies)});
    Ok(pages(&file, Some(number))?.pools.remove(0).1)
}

fn retrieve(
    text: &str,
    progress: Progress,
    mut get: impl FnMut(&str, &str) -> Result<Value>,
) -> Fetched {
    let mut result = Fetched::default();
    let session = match decode(text) {
        Ok(session) => session,
        Err(error) => {
            return Fetched {
                error: Some(error.to_string()),
                ..result
            };
        }
    };
    result.uid = Some(session.uid.clone());
    let mut errors = Vec::new();
    for (number, key) in &session.keys {
        let mut cancelled = false;
        let mut report = |id: &str, count| {
            cancelled = !progress(id, count);
            !cancelled
        };
        match collect_pages(&session, number, key, &mut report, &mut get) {
            Ok(pulls) => result.pools.push((number.clone(), pulls)),
            Err(error) => errors.push(format!("bannière {number} – {error}")),
        }
        if cancelled {
            break;
        }
    }
    if !errors.is_empty() {
        result.error = Some(errors.join(" · "));
    }
    result
}

fn rules(number: &str, pulls: &[Pull]) -> Option<&'static Pool> {
    match number {
        "1001" => Some(&POOLS[2]),
        "2001" => Some(&POOLS[0]),
        _ => pulls
            .iter()
            .rev()
            .find_map(|p| banner(p.banner.as_deref()?).ok()),
    }
}

// Rattache une ancienne catégorie à son numéro sans confondre deux bannières
// portant le même nom. Les anciennes données restent intactes en cas de doute.
pub(super) fn reconcile(account: &mut Account, incoming: &mut [(String, Vec<Pull>)]) {
    let mut matches = BTreeMap::<&str, std::collections::BTreeSet<String>>::new();
    for (number, pulls) in account
        .pools
        .iter()
        .chain(incoming.iter().map(|(k, v)| (k, v)))
    {
        if numeric_id(number)
            && let Some(pool) = rules(number, pulls)
        {
            matches.entry(pool.id).or_default().insert(number.clone());
        }
    }
    for (legacy, ids) in matches {
        if ids.len() != 1 {
            continue;
        }
        let number = ids.first().unwrap();
        if let Some(old) = account.pools.remove(legacy) {
            let target = account.pools.entry(number.clone()).or_default();
            super::store::merge(target, old);
        }
        for (id, pulls) in incoming.iter_mut() {
            if id == legacy {
                id.clone_from(number);
            }
            if id == number
                && let Some(existing) = account.pools.get_mut(id)
                && let Some(label) = pulls.iter().find_map(|p| p.banner.as_ref())
            {
                for item in existing.iter_mut().filter(|p| p.banner.is_none()) {
                    item.banner = Some(label.clone());
                }
            }
        }
    }
}

pub(super) fn numbered_views(account: &Account, catalog: &Catalog) -> Vec<Value> {
    let unknown = pool("", "", 0);
    account
        .pools
        .iter()
        .filter(|(id, _)| numeric_id(id))
        .map(|(number, pulls)| {
            let known = rules(number, pulls);
            let mut resolved = pulls.clone();
            for pull in &mut resolved {
                catalog.resolve(pull);
            }
            let mut view =
                super::stats::view(&resolved, known.unwrap_or(&unknown), &Silver, catalog);
            let name = known
                .map(|p| p.name)
                .or_else(|| pulls.iter().rev().find_map(|p| p.banner.as_deref()));
            view["id"] = Value::String(number.clone());
            view["name"] = Value::String(match name {
                Some(label) => format!("{label} · {number}"),
                None => format!("Bannière {number}"),
            });
            view["received"] = Value::Bool(true);
            view
        })
        .collect()
}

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
            how: "Collez votre code SPT1 ou importez une sauvegarde JSON.",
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
    fn parse_link(&self, text: &str) -> Result<String> {
        decode(text)?;
        Ok(text.trim().into())
    }
    fn fetch(&self, links: &[String], _: &Known, _: &Net, progress: Progress) -> Fetched {
        retrieve(
            links.first().map_or("", String::as_str),
            progress,
            request_page,
        )
    }
    fn catalog(&self, _: &Net) -> Result<Catalog> {
        local_catalog()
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

    fn sample(host: &str, keys: Value) -> String {
        let data = json!({"uid":"123","host":host,"offset":3600,"keys":keys});
        format!("SPT1.{}", URL_SAFE_NO_PAD.encode(data.to_string()))
    }

    const HOST: &str = "pd-release-eu-gacha.silverpalacegame.com";

    #[test]
    fn only_game_hosts_and_clean_keys() {
        for text in [
            sample(
                "pd-x-gacha.silverpalacegame.com.evil.test",
                json!({"1":"a"}),
            ),
            sample("pd-x.test/abc-gacha.silverpalacegame.com", json!({"1":"a"})),
            sample(HOST, json!({"1":"a\r\nX: b"})),
            sample(HOST, json!({})),
        ] {
            assert!(Silver.parse_link(&text).is_err());
        }
    }

    #[test]
    fn session_reads_each_banner_in_order() {
        let text = sample(HOST, json!({"1":"first","2":"second"}));
        let mut calls = 0;
        let result = retrieve(&text, &mut |_, _| true, |url, key| {
            let index = calls % 2 + 1;
            assert_eq!(key, if calls < 2 { "first" } else { "second" });
            let cursor = if index == 1 { "" } else { "28757324262" };
            assert!(url.starts_with(&format!(
                "https://{HOST}/server/index.php/gacha/get_list?page={index}&cursor={cursor}&t="
            )));
            calls += 1;
            let mut reply = page(index);
            reply["data"]["next_cursor"] = json!("28757324262");
            if key == "second" {
                reply["data"]["log_data"][0]["pool_type_name"] = json!("Monologue permanent");
            }
            Ok(reply)
        });
        assert_eq!(result.error, None);
        assert!(result.link.is_none());
        assert_eq!(calls, 4);
        assert_eq!(result.pools.len(), 2);
        assert_eq!(result.pools[0].1[0].name, "2");
        assert_eq!(result.pools[1].0, "2");
    }

    #[test]
    fn rejects_incomplete_and_cancelled_reads() {
        let text = sample(HOST, json!({"1":"first"}));
        for cancel in [true, false] {
            let result = retrieve(&text, &mut |_, _| !cancel, |_, _| Ok(page(1)));
            assert!(result.pools.is_empty());
            assert!(result.error.is_some());
        }
    }

    #[test]
    fn first_page_sets_total_for_the_whole_banner() {
        let text = sample(HOST, json!({"1":"first"}));
        let mut index = 0;
        let result = retrieve(&text, &mut |_, _| true, |_, _| {
            index += 1;
            let mut reply = page(index);
            let data = &mut reply["data"];
            if index == 1 {
                data["total_page"] = json!(6);
            } else if index == 2 {
                data.as_object_mut().unwrap().remove("total_page");
            } else {
                data["total_page"] = json!(0);
            }
            data["next_cursor"] = json!(index.to_string());
            let row = data["log_data"][0].clone();
            data["log_data"] = Value::Array(vec![row; 5]);
            Ok(reply)
        });
        assert_eq!(result.error, None);
        assert_eq!(index, 6);
        assert_eq!(result.pools[0].1.len(), 30);
        assert_eq!(result.pools[0].1[0].name, "6");
    }

    #[test]
    fn empty_intermediate_page_does_not_save_a_partial_banner() {
        let text = sample(HOST, json!({"1":"first"}));
        let mut index = 0;
        let result = retrieve(&text, &mut |_, _| true, |_, _| {
            index += 1;
            let mut reply = page(index);
            if index == 1 {
                reply["data"]["next_cursor"] = json!("2");
            } else {
                reply["data"]["log_data"] = json!([]);
            }
            Ok(reply)
        });
        assert!(result.pools.is_empty());
        assert!(result.error.unwrap().contains("page 2 sur 2"));
    }

    #[test]
    fn local_images_resolve_old_pulls_and_aliases() {
        let catalog = assets::read_catalog(br#"[{"id":"1501","name":"Cendrillon","aliases":["Cinderella"],"kind":"character","rank":5}]"#).unwrap();
        let mut account = Account::default();
        account.pools.insert(
            "2001".into(),
            vec![Pull {
                name: "Cinderella".into(),
                rank: 5,
                ..Pull::default()
            }],
        );
        let views = numbered_views(&account, &catalog);
        assert_eq!(views[0]["pulls"][0]["item"], "1501");
        assert_eq!(views[0]["pulls"][0]["name"], "Cendrillon");
        assert!(account.pools["2001"][0].item.is_none());
        assert!(local_image("../test", "icon").is_err());
    }

    fn single(label: &str) -> Value {
        let mut reply = page(1);
        let data = &mut reply["data"];
        data["total_page"] = json!(1);
        data["log_data"][0]["pool_type_name"] = json!(label);
        reply
    }

    fn empty_banner() -> Value {
        json!({"code":0,"data":{"current_page":1,"total_page":0,"log_data":[]}})
    }

    #[test]
    fn five_numbers_survive_unknown_and_empty_banners() {
        let text = sample(
            HOST,
            json!({"1001":"a","1002":"b","2001":"c","3001":"d","4001":"e"}),
        );
        let result = retrieve(&text, &mut |_, _| true, |_, key| {
            Ok(match key {
                "a" => single("Répertoire permanent"),
                "b" => empty_banner(),
                "c" => single("Répertoire limité"),
                "d" => single("Monologue limité"),
                _ => single("Découverte"),
            })
        });
        assert_eq!(result.error, None);
        let account = Account {
            game: "silver".into(),
            uid: "123".into(),
            pools: result.pools.into_iter().collect(),
            ..Account::default()
        };
        let views = numbered_views(&account, &Catalog::default());
        assert_eq!(views.len(), 5);
        assert_eq!(views[1]["total"], 0);
        assert_eq!(views[1]["received"], true);
        assert_eq!(views[4]["name"], "Découverte · 4001");
        assert_eq!(views[4]["hardTop"], 0);
        assert_eq!(views[3]["hardTop"], 80);
    }

    #[test]
    fn failure_is_local_but_cancel_stops_the_session() {
        let text = sample(HOST, json!({"1001":"a","1002":"b","4001":"c"}));
        let result = retrieve(&text, &mut |_, _| true, |_, key| {
            Ok(if key == "b" {
                json!({"code":1})
            } else {
                empty_banner()
            })
        });
        assert_eq!(result.pools.len(), 2);
        assert_eq!(result.pools[1].0, "4001");
        assert!(result.error.unwrap().contains("1002"));
        let mut calls = 0;
        let result = retrieve(&text, &mut |_, _| false, |_, _| {
            calls += 1;
            Ok(empty_banner())
        });
        assert_eq!(calls, 1);
        assert!(result.pools.is_empty());
    }

    #[test]
    fn empty_account_round_trips() {
        let mut account = Account {
            game: "silver".into(),
            uid: "123".into(),
            ..Account::default()
        };
        account.pools.insert("4001".into(), vec![]);
        let text = super::super::transfer::to_atelier(&account).to_string();
        let data = super::super::transfer::parse(&text, "silver", &Catalog::default()).unwrap();
        assert_eq!(data[0].pools[0], ("4001".to_string(), vec![]));
    }

    #[test]
    fn legacy_history_merges_once_and_survives_empty_refresh() {
        let mut account = Account::default();
        let mut incoming = Vec::new();
        for (number, label, size) in [
            ("1001", "Répertoire permanent", 51),
            ("2001", "Répertoire limité", 30),
            ("3001", "Monologue limité", 22),
        ] {
            let item = pull("A", "Personnage", 4, "2026-12-14 01:00:00".into(), "spt").unwrap();
            account
                .pools
                .insert(banner(label).unwrap().id.into(), vec![item.clone(); size]);
            incoming.push((
                number.into(),
                vec![
                    Pull {
                        banner: Some(label.into()),
                        ..item
                    };
                    size
                ],
            ));
        }
        reconcile(&mut account, &mut incoming);
        for (id, pulls) in incoming {
            let known = account.pools.get_mut(&id).unwrap();
            assert_eq!(super::super::store::merge(known, pulls), 0);
            assert_eq!(super::super::store::merge(known, Vec::new()), 0);
        }
        assert_eq!(account.total(), 103);
        assert_eq!(account.pools.len(), 3);
        assert_eq!(
            rules("3001", &account.pools["3001"]).unwrap().id,
            "limited_monologue"
        );
    }
}
