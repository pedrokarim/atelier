//! Lecture du lien d’historique dans les journaux du jeu.

use super::Found;
use anyhow::{Result, anyhow};
use std::{path::Path, time::UNIX_EPOCH};

const START: &str = "https://aki-gm-resources-oversea.aki-game.net/aki/gacha/index.html#/record?";
const CLIENT: &str = "Client/Saved/Logs/Client.log";
const DEBUG: &str =
    "Client/Binaries/Win64/ThirdParty/KrPcSdk_Global/KRSDKRes/KRSDKWebView/debug.log";

pub(super) struct Link {
    pub url: String,
    pub uid: String,
    pub server: String,
    pub resources: String,
    pub record: String,
}

pub(super) fn parse(text: &str) -> Result<Link> {
    let wrong =
        || anyhow!("ce texte ne contient pas de lien d’historique mondial de Wuthering Waves");
    let text = text.trim().replace("https\\://", "https://");
    let url = text
        .split(|c: char| c.is_whitespace() || c == '"' || c == '\0')
        .next()
        .ok_or_else(wrong)?;
    let query = url.strip_prefix(START).ok_or_else(wrong)?;
    let get = |key: &str| -> Result<&str> {
        let mut values = query
            .split('&')
            .filter_map(|pair| pair.split_once('='))
            .filter(|(k, _)| *k == key);
        let (_, v) = values.next().ok_or_else(wrong)?;
        if values.next().is_some()
            || v.is_empty()
            || v.len() > 128
            || !v
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
        {
            return Err(wrong());
        }
        Ok(v)
    };
    let uid = get("player_id")?;
    if get("svr_area")? != "global" || uid.len() > 32 || !uid.bytes().all(|c| c.is_ascii_digit()) {
        return Err(wrong());
    }
    Ok(Link {
        url: url.into(),
        uid: uid.into(),
        server: get("svr_id")?.into(),
        resources: get("resources_id")?.into(),
        record: get("record_id")?.into(),
    })
}

fn latest(bytes: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(bytes);
    text.rmatch_indices(START)
        .find_map(|(offset, _)| parse(&text[offset..]).ok().map(|link| link.url))
}

pub(super) fn find(folder: &Path) -> Found {
    let mut found = Found::default();
    for relative in [CLIENT, DEBUG] {
        let path = folder.join(relative);
        let Ok(modified) = path.metadata().and_then(|m| m.modified()) else {
            continue;
        };
        let at = modified
            .duration_since(UNIX_EPOCH)
            .ok()
            .map(|d| d.as_millis() as i64);
        if !found.links.is_empty() && found.at >= at {
            continue;
        }
        let Ok(mut bytes) = std::fs::read(path) else {
            continue;
        };
        let mut link = latest(&bytes);
        if relative == CLIENT && link.is_none() {
            // Format du journal PC depuis juillet 2026. Le journal du SDK
            // et les anciennes versions du client écrivent directement du texte.
            for byte in &mut bytes {
                *byte ^= if *byte & 1 == 1 { 0xa5 } else { 0xef };
            }
            link = latest(&bytes);
        }
        if let Some(link) = link {
            found = Found {
                links: vec![link],
                at,
            };
        }
    }
    found
}
