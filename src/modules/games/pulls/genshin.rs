//! Genshin Impact : l'historique des vœux.
//!
//! Le jeu ouvre son historique dans une page web dont l'adresse porte une clé
//! valable environ un jour. Cette adresse reste dans le cache de sa vue web.
//! L'API de cette page rend les vœux par vingt, du plus récent au plus ancien.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Result, anyhow};
use serde_json::Value;

use super::catalog::{Catalog, Item};
use super::model::Pull;
use super::provider::{Fetched, Found, Known, Net, Pool, Progress, Provider, Wording};
use crate::modules::games::library::Entry;

pub struct Genshin;

const PAGE_SIZE: usize = 20;
/// Écart entre deux pages : l'API refuse les rafales.
const PACE: Duration = Duration::from_millis(350);
const RETRIES: u32 = 5;
/// Liens essayés au plus, du plus récent au plus ancien.
const MAX_LINKS: usize = 5;

const POOLS: &[Pool] = &[
    Pool {
        id: "301",
        name: "Personnage",
        hard_top: 90,
        hard_second: 10,
        duel: Some("50/50"),
    },
    Pool {
        id: "302",
        name: "Arme",
        hard_top: 80,
        hard_second: 10,
        duel: Some("75/25"),
    },
    Pool {
        id: "500",
        name: "Chroniques",
        hard_top: 90,
        hard_second: 10,
        duel: None,
    },
    Pool {
        id: "200",
        name: "Permanente",
        hard_top: 90,
        hard_second: 10,
        duel: None,
    },
    Pool {
        id: "100",
        name: "Débutant",
        hard_top: 90,
        hard_second: 10,
        duel: None,
    },
];

/// Les 5 étoiles de la bannière permanente, et depuis quand : avant cette
/// date, l'objet n'a pu sortir ailleurs que comme vedette.
///
/// shortcut: liste tenue à la main, à compléter quand un 5 étoiles rejoint la
/// bannière permanente.
const STANDARD: &[(&str, &str)] = &[
    ("10000003", ""),           // Jean
    ("10000016", ""),           // Diluc
    ("10000035", ""),           // Qiqi
    ("10000041", ""),           // Mona
    ("10000042", ""),           // Keqing
    ("10000069", "2022-09-28"), // Tighnari
    ("10000079", "2023-04-12"), // Dehya
    ("10000109", "2025-03-26"), // Mizuki
    ("11501", ""),              // Rapace de Favonius
    ("11502", ""),              // Lame céleste
    ("12501", ""),              // Fierté céleste
    ("12502", ""),              // Mort-du-loup
    ("13502", ""),              // Épine céleste
    ("13505", ""),              // Lance de jade ailée
    ("14501", ""),              // Atlas céleste
    ("14502", ""),              // Prière perdue
    ("15501", ""),              // Harpe céleste
    ("15502", ""),              // Arc d'Amos
];

/// La vedette de la première bannière de Keqing, dans l'autre sens.
const KEQING_RATE_UP: (&str, &str) = ("2021-02-17", "2021-03-03");

/// Ce qu'une page a répondu quand ce n'est pas une liste.
enum PageError {
    /// Clé expirée ou refusée : un autre lien peut marcher.
    Key(String),
    Other(String),
}

impl PageError {
    fn text(self) -> String {
        match self {
            PageError::Key(text) | PageError::Other(text) => text,
        }
    }
}

fn host(link: &str) -> &str {
    link.strip_prefix("https://")
        .and_then(|rest| rest.split(['/', '?', '#']).next())
        .unwrap_or("")
}

fn query(link: &str) -> &str {
    link.split_once('?')
        .map_or("", |(_, rest)| rest.split('#').next().unwrap_or(""))
}

fn param<'a>(link: &'a str, name: &str) -> Option<&'a str> {
    query(link).split('&').find_map(|pair| {
        let (key, value) = pair.split_once('=')?;
        (key == name && !value.is_empty()).then_some(value)
    })
}

/// L'adresse d'une page. L'hôte est toujours celui de l'éditeur : la clé du
/// lien ne part jamais ailleurs, quoi qu'on ait collé.
fn page_url(link: &str, pool: &str, page: usize, end: &str) -> String {
    const REPLACED: &[&str] = &["gacha_type", "page", "size", "end_id", "lang", "begin_id"];
    let host = match param(link, "game_biz") {
        Some("hk4e_cn") => "public-operation-hk4e.mihoyo.com",
        _ => "public-operation-hk4e-sg.hoyoverse.com",
    };
    let kept: Vec<&str> = query(link)
        .split('&')
        .filter(|pair| {
            !pair.is_empty() && !REPLACED.contains(&pair.split('=').next().unwrap_or(""))
        })
        .collect();
    format!(
        "https://{host}/gacha_info/api/getGachaLog?{}&lang=en-us&gacha_type={pool}&page={page}&size={PAGE_SIZE}&end_id={end}",
        kept.join("&")
    )
}

fn read_page(
    link: &str,
    pool: &str,
    page: usize,
    end: &str,
    net: &Net,
) -> Result<Vec<Value>, PageError> {
    let url = page_url(link, pool, page, end);
    let mut attempt = 0;
    loop {
        let answer = (net.get)(&url);
        let code = answer
            .as_ref()
            .ok()
            .and_then(|json| json["retcode"].as_i64());
        match (answer, code) {
            (Ok(json), Some(0)) => {
                return json["data"]["list"].as_array().cloned().ok_or_else(|| {
                    PageError::Other("la réponse de HoYoverse n’a pas la forme attendue".into())
                });
            }
            (_, Some(-101)) => return Err(PageError::Key("le lien a expiré".into())),
            (_, Some(-100)) => return Err(PageError::Key("HoYoverse refuse ce lien".into())),
            // -110 : trop de demandes. Une coupure se retente de même.
            (_, Some(-110)) | (Err(_), _) if attempt < RETRIES => {
                attempt += 1;
                (net.pause)(Duration::from_secs(2 * u64::from(attempt)));
            }
            (Err(_), _) => return Err(PageError::Other("HoYoverse ne répond pas".into())),
            (_, code) => {
                return Err(PageError::Other(format!(
                    "HoYoverse a répondu une erreur ({})",
                    code.unwrap_or_default()
                )));
            }
        }
    }
}

fn to_pull(row: &Value) -> Pull {
    let text = |key: &str| row[key].as_str().unwrap_or("").to_string();
    Pull {
        id: Some(text("id")).filter(|id| !id.is_empty()),
        time: text("time"),
        name: text("name"),
        item: Some(text("item_id")).filter(|id| !id.is_empty()),
        kind: match text("item_type").as_str() {
            "Character" => "character".into(),
            "Weapon" => "weapon".into(),
            _ => String::new(),
        },
        rank: text("rank_type").parse().unwrap_or(0),
        group: Some(text("gacha_type")).filter(|group| !group.is_empty()),
        source: "api".into(),
        ..Pull::default()
    }
}

/// Les liens contenus dans un fichier du cache, dans l'ordre du fichier.
fn links_in(bytes: &[u8]) -> Vec<String> {
    const START: &[u8] = b"https://";
    let mut links = Vec::new();
    let mut at = 0;
    while let Some(offset) = bytes[at..]
        .windows(START.len())
        .position(|window| window == START)
    {
        let begin = at + offset;
        let length = bytes[begin..]
            .iter()
            .position(|byte| *byte <= b' ' || *byte >= 0x7f || *byte == b'"')
            .unwrap_or(bytes.len() - begin);
        at = begin + length.max(START.len());
        if let Ok(link) =
            Genshin.parse_link(&String::from_utf8_lossy(&bytes[begin..begin + length]))
        {
            links.push(link);
        }
    }
    links
}

/// Les fichiers de cache, du plus récent au plus ancien. Chaque version de la
/// vue web a son dossier ; les premières n'en avaient pas.
fn caches(folder: &Path) -> Vec<(PathBuf, SystemTime)> {
    let mut files: Vec<(PathBuf, SystemTime)> = ["GenshinImpact_Data", "YuanShen_Data"]
        .iter()
        .map(|data| folder.join(data).join("webCaches"))
        .flat_map(|root| {
            let versions = std::fs::read_dir(&root).into_iter().flatten().flatten();
            let mut roots: Vec<PathBuf> = versions.map(|version| version.path()).collect();
            roots.push(root);
            roots
        })
        .filter_map(|root| {
            let file = root.join("Cache").join("Cache_Data").join("data_2");
            let modified = file.metadata().ok()?.modified().ok()?;
            Some((file, modified))
        })
        .collect();
    files.sort_by_key(|(_, modified)| std::cmp::Reverse(*modified));
    files
}

impl Provider for Genshin {
    fn id(&self) -> &'static str {
        "genshin"
    }

    fn name(&self) -> &'static str {
        "Genshin Impact"
    }

    fn wording(&self) -> Wording {
        Wording {
            one: "vœu",
            many: "vœux",
            currency: "primo-gemmes",
            cost: 160,
            how: "Dans Genshin Impact, ouvrez Vœux, puis Historique, et attendez que la liste s’affiche.",
        }
    }

    fn pools(&self) -> &'static [Pool] {
        POOLS
    }

    fn matches(&self, entry: &Entry) -> bool {
        entry.direct.as_deref().is_some_and(|path| {
            let path = path.to_ascii_lowercase();
            path.ends_with("genshinimpact.exe") || path.ends_with("yuanshen.exe")
        })
    }

    fn find_links(&self, folder: &Path) -> Found {
        // Le premier cache qui contient un lien : une mise à jour du jeu peut
        // avoir créé un dossier neuf, encore vide.
        for (file, modified) in caches(folder) {
            let mut seen = HashSet::new();
            let links: Vec<String> = std::fs::read(&file)
                .map(|bytes| links_in(&bytes))
                .unwrap_or_default()
                .into_iter()
                .rev()
                .filter(|link| seen.insert(param(link, "authkey").unwrap_or("").to_string()))
                .take(MAX_LINKS)
                .collect();
            if !links.is_empty() {
                let at = modified
                    .duration_since(UNIX_EPOCH)
                    .ok()
                    .and_then(|age| i64::try_from(age.as_millis()).ok());
                return Found { links, at };
            }
        }
        Found::default()
    }

    fn parse_link(&self, text: &str) -> Result<String> {
        let wrong = || anyhow!("ce texte n’est pas un lien d’historique de vœux");
        let start = text.find("https://").ok_or_else(wrong)?;
        let link = text[start..]
            .split(|c: char| c.is_whitespace() || c == '"')
            .next()
            .unwrap_or("");
        let trusted = ["hoyoverse.com", "mihoyo.com", "yuanshen.com"]
            .iter()
            .any(|domain| host(link).ends_with(&format!(".{domain}")));
        if !trusted || param(link, "authkey").is_none() || !link.contains("gacha") {
            return Err(wrong());
        }
        Ok(link.to_string())
    }

    fn fetch(&self, links: &[String], known: &Known, net: &Net, progress: Progress) -> Fetched {
        let mut result = Fetched::default();
        let mut link = None;
        for candidate in links {
            match read_page(candidate, POOLS[0].id, 1, "0", net) {
                Ok(rows) => {
                    link = Some((candidate.clone(), rows));
                    result.error = None;
                    break;
                }
                Err(PageError::Key(text)) => result.error = Some(text),
                Err(PageError::Other(text)) => {
                    result.error = Some(text);
                    break;
                }
            }
        }
        let Some((link, first)) = link else {
            // Le journal garde quand même le lien essayé en premier.
            result.link = links.first().cloned();
            return result;
        };

        let mut first = Some(first);
        'pools: for pool in POOLS {
            let mut pulls: Vec<Pull> = Vec::new();
            let mut end = String::from("0");
            let mut cursors = HashSet::new();
            for page in 1.. {
                let response = first.take().map_or_else(
                    || {
                        (net.pause)(PACE);
                        read_page(&link, pool.id, page, &end, net)
                    },
                    Ok,
                );
                let rows = match response {
                    Ok(rows) => rows,
                    Err(error) => {
                        result.error = Some(error.text());
                        break 'pools;
                    }
                };
                let last = rows.len() < PAGE_SIZE;
                let mut met = false;
                for row in &rows {
                    let pull = to_pull(row);
                    let Some(uid) = row["uid"].as_str().filter(|uid| !uid.is_empty()) else {
                        result.error = Some("compte absent de la réponse de HoYoverse".into());
                        break 'pools;
                    };
                    if result.uid.get_or_insert_with(|| uid.to_string()) != uid {
                        result.error = Some("le compte a changé pendant la récupération".into());
                        break 'pools;
                    }
                    let Some(id) = &pull.id else {
                        result.error = Some("identifiant de vœu absent de la réponse".into());
                        break 'pools;
                    };
                    if known
                        .get(uid)
                        .and_then(|pools| pools.get(pool.id))
                        .is_some_and(|ids| ids.contains(id))
                    {
                        met = true;
                        break;
                    }
                    pulls.push(pull);
                }
                if !progress(pool.id, pulls.len()) {
                    result.error = Some("récupération arrêtée".into());
                    break 'pools;
                }
                let next = rows.last().and_then(|row| row["id"].as_str());
                match next {
                    Some(id) if !last && !met => {
                        if !cursors.insert(id.to_string()) {
                            result.error = Some("HoYoverse a renvoyé la même page".into());
                            break 'pools;
                        }
                        end = id.to_string();
                    }
                    _ => break,
                }
            }
            pulls.reverse();
            result.pools.push((pool.id.to_string(), pulls));
        }
        result.link = Some(link);
        result
    }

    fn catalog(&self, net: &Net) -> Result<Catalog> {
        ["fr", "en"]
            .iter()
            .map(|lang| {
                let mut items = Vec::new();
                for (path, kind) in [("avatar", "character"), ("weapon", "weapon")] {
                    let json = (net.get)(&format!("https://gi.yatta.moe/api/v2/{lang}/{path}"))?;
                    let list = json["data"]["items"]
                        .as_object()
                        .ok_or_else(|| anyhow!("catalogue de Genshin illisible"))?;
                    items.extend(list.iter().filter_map(|(id, row)| {
                        Some(Item {
                            id: id.clone(),
                            name: row["name"].as_str()?.to_string(),
                            kind: kind.into(),
                            rank: u8::try_from(row["rank"].as_u64()?).ok()?,
                            icon: row["icon"].as_str()?.to_string(),
                        })
                    }));
                }
                Ok(items)
            })
            .collect::<Result<_>>()
            .map(Catalog::fresh)
    }

    fn images(&self, item: &Item, slot: &str, _net: &Net) -> Vec<String> {
        let file = match slot {
            "splash" => item
                .icon
                .replace("UI_AvatarIcon_", "UI_Gacha_AvatarImg_")
                .replace("UI_EquipIcon_", "UI_Gacha_EquipIcon_"),
            _ => item.icon.clone(),
        };
        vec![
            format!("https://gi.yatta.moe/assets/UI/{file}.png"),
            format!("https://enka.network/ui/{file}.png"),
        ]
    }

    fn off_banner(&self, item: &str, time: &str) -> bool {
        if item == "10000042" && time >= KEQING_RATE_UP.0 && time < KEQING_RATE_UP.1 {
            return false;
        }
        STANDARD
            .iter()
            .any(|(id, since)| *id == item && time >= *since)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::cell::RefCell;

    const LINK: &str = "https://gs.hoyoverse.com/genshin/event/e20190909gacha-v3/index.html?authkey_ver=1&authkey=ab%2fc%3d&game_biz=hk4e_global&lang=fr#/log";

    /// Une API de `count` vœux par bannière, numérotés du plus ancien (1) au
    /// plus récent ; `fail` coupe la bannière donnée après sa première page.
    fn api(count: usize, fail: &'static str) -> impl Fn(&str) -> Result<Value> {
        move |url: &str| {
            if param(url, "authkey") == Some("old") {
                return Ok(json!({ "retcode": -101, "message": "authkey timeout" }));
            }
            let pool = param(url, "gacha_type").unwrap();
            let end: usize = param(url, "end_id").unwrap().parse().unwrap();
            if pool == fail && end != 0 {
                return Ok(json!({ "retcode": -1 }));
            }
            let from = if end == 0 { count } else { end - 1 };
            let list: Vec<Value> = (1..=from)
                .rev()
                .take(PAGE_SIZE)
                .map(|id| json!({ "uid": "700", "id": id.to_string(), "time": "2026-01-01 00:00:00", "rank_type": "3", "item_type": "Weapon", "gacha_type": pool }))
                .collect();
            Ok(json!({ "retcode": 0, "data": { "list": list } }))
        }
    }

    fn run(links: &[&str], known: &[&str], get: &dyn Fn(&str) -> Result<Value>) -> Fetched {
        let links: Vec<String> = links.iter().map(|link| link.to_string()).collect();
        let mut index = Known::new();
        index.entry("700".into()).or_default().insert(
            "301".into(),
            known.iter().map(|id| id.to_string()).collect(),
        );
        let net = Net {
            get,
            post: &|_, _| unreachable!(),
            pause: &|_| {},
        };
        Genshin.fetch(&links, &index, &net, &mut |_, _| true)
    }

    #[test]
    fn every_page_is_read_oldest_first() {
        let read = run(&[LINK], &[], &api(45, ""));
        assert!(read.error.is_none());
        assert_eq!(read.uid.as_deref(), Some("700"));
        assert_eq!(read.pools.len(), POOLS.len());
        let ids: Vec<&str> = read.pools[0]
            .1
            .iter()
            .filter_map(|p| p.id.as_deref())
            .collect();
        assert_eq!(ids.len(), 45);
        assert_eq!((ids[0], ids[44]), ("1", "45"));
    }

    #[test]
    fn a_later_read_stops_at_the_first_known_pull() {
        let calls = RefCell::new(0);
        let inner = api(45, "");
        let read = run(&[LINK], &["40"], &|url| {
            *calls.borrow_mut() += 1;
            inner(url)
        });
        assert_eq!(read.pools[0].1.len(), 5);
        assert_eq!(read.pools[1].1.len(), 45);
        assert_eq!(*calls.borrow(), 1 + 3 * (POOLS.len() - 1));
    }

    #[test]
    fn a_repeated_page_stops_without_saving_a_gap() {
        let read = run(&[LINK], &[], &|_| {
            api(45, "")(&page_url(LINK, "301", 1, "0"))
        });
        assert!(read.error.unwrap().contains("même page"));
        assert!(read.pools.is_empty());
    }

    #[test]
    fn another_accounts_ids_do_not_cut_the_read_short() {
        let read = run(&[LINK], &["2"], &|url| {
            let mut page = api(3, "")(url)?;
            for row in page["data"]["list"].as_array_mut().unwrap() {
                row["uid"] = json!("701");
            }
            Ok(page)
        });
        assert_eq!(read.pools[0].1.len(), 3);
    }

    #[test]
    fn a_pool_cut_halfway_is_left_out() {
        let read = run(&[LINK], &[], &api(45, "302"));
        assert!(read.error.is_some());
        assert_eq!(read.pools.len(), 1);
        assert_eq!(read.pools[0].0, "301");
    }

    #[test]
    fn an_expired_link_gives_way_to_the_next() {
        let old = LINK.replace("ab%2fc%3d", "old");
        let read = run(&[&old, LINK], &[], &api(3, ""));
        assert_eq!(read.link.as_deref(), Some(LINK));
        let read = run(&[&old], &[], &api(3, ""));
        assert_eq!(read.link.as_deref(), Some(old.as_str()));
        assert_eq!(read.error.as_deref(), Some("le lien a expiré"));
    }

    #[test]
    fn the_key_only_goes_to_the_publisher() {
        assert!(Genshin.parse_link(LINK).is_ok());
        assert!(Genshin.parse_link(&format!("  {LINK}\n suite")).is_ok());
        for wrong in [
            "https://hoyoverse.com.pirate.net/gacha?authkey=x",
            "https://pirate-hoyoverse.com/gacha?authkey=x",
            "https://gs.hoyoverse.com/gacha?lang=fr",
            "bonjour",
        ] {
            assert!(Genshin.parse_link(wrong).is_err(), "{wrong}");
        }
        let url = page_url(LINK, "301", 1, "0");
        assert!(url.starts_with("https://public-operation-hk4e-sg.hoyoverse.com/gacha_info/"));
        assert!(url.contains("authkey=ab%2fc%3d"));
        assert_eq!(url.matches("lang=").count(), 1);
    }

    #[test]
    fn links_are_found_in_binary_noise() {
        let mut bytes = vec![0u8, 200, 1];
        bytes.extend(b"1/0/https://example.com/x.png\0");
        bytes.extend(LINK.as_bytes());
        bytes.push(0);
        assert_eq!(links_in(&bytes), [LINK]);
    }

    #[test]
    fn standard_characters_lose_only_once_in_the_standard_pool() {
        assert!(Genshin.off_banner("10000016", "2025-12-03 07:31:15"));
        assert!(!Genshin.off_banner("10000069", "2022-08-25 12:00:00"));
        assert!(Genshin.off_banner("10000069", "2026-05-01 12:00:00"));
        assert!(!Genshin.off_banner("10000042", "2021-02-20 12:00:00"));
        assert!(!Genshin.off_banner("10000149", "2026-12-21 16:49:49"));
    }
}
