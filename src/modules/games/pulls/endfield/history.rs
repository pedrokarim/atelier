//! Même décodage pour le JSON sauvegardé et les pages de Gryphline.

use anyhow::{Result, anyhow, ensure};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashSet;
use std::time::Duration;

use super::super::transfer::Import;
use super::{Fetched, Known, Net, POOLS, Progress, Pull, valid_id};

#[derive(Deserialize)]
pub(super) struct Session {
    pub server: String,
    pub role: String,
    pub token: String,
}

fn digits(s: &str) -> bool {
    !s.is_empty() && s.len() <= 20 && s.bytes().all(|b| b.is_ascii_digit())
}

impl Session {
    pub fn valid(&self) -> bool {
        digits(&self.server)
            && self.server.len() <= 4
            && digits(&self.role)
            && !self.token.is_empty()
            && self.token.len() < 8192
    }
}

fn account(server: &str, role: &str) -> String {
    format!("s{server}r{role}")
}

fn field<'a>(row: &'a Value, key: &str) -> Result<&'a str> {
    row[key]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| anyhow!("champ {key} absent dans l’historique d’Endfield"))
}

fn list(page: &Value) -> Result<&[Value]> {
    ensure!(
        page["error"].is_null(),
        "cette sauvegarde contient une erreur de lecture"
    );
    Ok(page["list"]
        .as_array()
        .ok_or_else(|| anyhow!("liste de tirages d’Endfield absente"))?)
}

fn draw(row: &Value, weapon: bool) -> Result<Option<Pull>> {
    if field(row, "kind")? != "draw" {
        return Ok(None);
    }
    let id = field(row, "seqId")?;
    let item = field(row, if weapon { "weaponId" } else { "charId" })?;
    let rank = row["rarity"].as_u64().unwrap_or_default();
    ensure!(
        digits(id) && valid_id(item) && (4..=6).contains(&rank),
        "tirage d’Endfield invalide"
    );
    let time = field(row, "gachaTs")?
        .parse()
        .ok()
        .and_then(chrono::DateTime::from_timestamp_millis)
        .ok_or_else(|| anyhow!("date de tirage invalide"))?;
    Ok(Some(Pull {
        id: Some(id.into()),
        time: time.format("%Y-%m-%d %H:%M:%S").to_string(),
        name: field(row, if weapon { "weaponName" } else { "charName" })?.into(),
        item: Some(item.into()),
        kind: if weapon { "weapon" } else { "character" }.into(),
        rank: rank as u8,
        group: Some(field(row, "poolId")?.into()),
        banner: row["poolName"].as_str().map(str::to_owned),
        free: row["isFree"].as_bool().unwrap_or(false),
        source: "api".into(),
    }))
}

pub(in super::super) fn backup(json: &Value) -> Result<Import> {
    let server = field(json, "server")?;
    ensure!(
        digits(server) && server.len() <= 4,
        "serveur d’Endfield invalide"
    );
    let role = json["roleId"].as_str();
    ensure!(role.is_none_or(digits), "identifiant de joueur invalide");
    let mut pools = Vec::new();
    for pool in POOLS {
        let weapon = pool.id == "Weapon";
        let page = if weapon {
            &json["weapon"]
        } else {
            &json["char"][pool.id]
        };
        if page.is_null() {
            continue;
        }
        let mut pulls = Vec::new();
        for row in list(page)?.iter().rev() {
            if let Some(pull) = draw(row, weapon)? {
                pulls.push(pull);
            }
        }
        pools.push((pool.id.into(), pulls));
    }
    Ok(Import {
        source: "gryphline",
        uid: role.map(|id| account(server, id)),
        pools,
    })
}

/// Une ancienne sauvegarde sans identifiant doit partager des tirages avec un
/// seul profil du même serveur. Un numéro de séquence seul ne suffit pas.
pub(in super::super) fn matching_account(
    import: &Import,
    server: &str,
    accounts: &[super::super::model::Account],
) -> Option<String> {
    let prefix = format!("s{server}r");
    let mut matches = accounts.iter().filter(|account| {
        account.uid.starts_with(&prefix)
            && import.pools.iter().any(|(key, rows)| {
                let Some(saved) = account.pools.get(key) else {
                    return false;
                };
                let ids: HashSet<_> = saved.iter().map(|p| (&p.id, &p.time, &p.item)).collect();
                rows.iter()
                    .any(|p| ids.contains(&(&p.id, &p.time, &p.item)))
            })
    });
    let first = matches.next()?;
    matches.next().is_none().then(|| first.uid.clone())
}

pub(super) fn read(
    links: &[String],
    known: &Known,
    net: &Net,
    progress: Progress,
    result: &mut Fetched,
) -> Result<()> {
    let raw = links
        .first()
        .ok_or_else(|| anyhow!("aucun lien Endfield trouvé"))?;
    let session = if raw.starts_with('{') {
        serde_json::from_str(raw)
            .ok()
            .filter(Session::valid)
            .ok_or_else(|| anyhow!("session SKPORT absente"))?
    } else {
        super::link::parse(raw)?.session(net)?
    };
    let uid = account(&session.server, &session.role);
    let known = known.get(&uid);
    result.uid = Some(uid);
    let mut first = true;
    for pool in POOLS {
        let weapon = pool.id == "Weapon";
        let endpoint = if weapon { "weapon" } else { "char" };
        let pool_type = format!("E_CharacterGachaPoolType_{}", pool.id);
        let mut cursor = String::new();
        let mut seen = HashSet::new();
        let mut pulls = Vec::new();
        let existing = known.and_then(|m| m.get(pool.id));
        loop {
            let mut query = vec![
                ("token", session.token.as_str()),
                ("server_id", &session.server),
                ("lang", "fr-fr"),
            ];
            if !weapon {
                query.push(("pool_type", &pool_type));
            }
            if !cursor.is_empty() {
                query.push(("seq_id", &cursor));
            }
            if !first {
                (net.pause)(Duration::from_millis(350));
            }
            first = false;
            let url = format!(
                "https://ef-webview.gryphline.com/api/record/{endpoint}?{}",
                crate::http::form(&query)
            );
            let reply =
                (net.get)(&url).map_err(|_| anyhow!("le serveur de Gryphline ne répond pas"))?;
            ensure!(
                reply["code"] == 0,
                "Gryphline a refusé la demande. Rouvrez l’historique en jeu ou reconnectez-vous à SKPORT"
            );
            let page = &reply["data"];
            let rows = list(page)?;
            let mut reached = false;
            for row in rows {
                if let Some(pull) = draw(row, weapon)? {
                    reached |= existing.is_some_and(|ids| ids.contains(pull.id.as_ref().unwrap()));
                    pulls.push(pull);
                }
            }
            ensure!(progress(pool.id, pulls.len()), "récupération arrêtée");
            let more = page["hasMore"]
                .as_bool()
                .ok_or_else(|| anyhow!("pagination d’Endfield absente"))?;
            if !more || reached {
                break;
            }
            cursor = field(
                rows.last().ok_or_else(|| anyhow!("page d’Endfield vide"))?,
                "seqId",
            )?
            .to_owned();
            ensure!(
                digits(&cursor) && seen.insert(cursor.clone()),
                "pagination d’Endfield bloquée"
            );
        }
        pulls.reverse();
        result.pools.push((pool.id.into(), pulls));
    }
    Ok(())
}
