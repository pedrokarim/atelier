//! Lien de l’historique ouvert en jeu. Le curseur dans le cache peut
//! désigner une page ancienne. On repart toujours de la première page.

use super::Found;
use super::Net;
use super::history::Session;
use anyhow::{Result, anyhow, ensure};
use serde_json::json;
use std::time::UNIX_EPOCH;

const ROOT: &str = "https://ef-webview.gryphline.com/api/record/";
const ROLES: &str = "https://u8.gryphline.com/game/role/v1/query_role_list";

pub(super) struct Link {
    server: String,
    token: String,
}

fn invalid() -> anyhow::Error {
    anyhow!("lien d’historique Endfield invalide. Copiez l’adresse complète depuis le jeu")
}

fn decode(value: &str) -> Result<String> {
    let mut bytes = value.bytes();
    let mut decoded = String::new();
    while let Some(c) = bytes.next() {
        let c = if c == b'%' {
            let mut hex = || {
                bytes
                    .next()
                    .and_then(|b| char::from(b).to_digit(16))
                    .ok_or_else(invalid)
            };
            (hex()? * 16 + hex()?) as u8
        } else {
            c
        };
        if !c.is_ascii_alphanumeric() && !matches!(c, b'+' | b'/' | b'=' | b'_' | b'-' | b'.') {
            return Err(invalid());
        }
        decoded.push(c.into());
    }
    Ok(decoded)
}

pub(super) fn parse(text: &str) -> Result<Link> {
    let text = text.trim();
    if text.len() > 16384 || text.contains('#') || !text.bytes().all(|c| c.is_ascii_graphic()) {
        return Err(invalid());
    }
    let (path, query) = text
        .strip_prefix(ROOT)
        .and_then(|s| s.split_once('?'))
        .ok_or_else(invalid)?;
    if !matches!(path, "char" | "weapon" | "weapon/pool") {
        return Err(invalid());
    }
    let param = |name| {
        let mut values = query
            .split('&')
            .filter_map(|s| s.split_once('='))
            .filter_map(|(key, value)| (key == name).then_some(value));
        let value = values
            .next()
            .filter(|v| !v.is_empty())
            .ok_or_else(invalid)?;
        if values.next().is_some() {
            return Err(invalid());
        }
        Ok(value)
    };
    let server = param("server_id")?;
    let token = decode(param("token")?)?;
    if server.len() > 4 || !server.bytes().all(|b| b.is_ascii_digit()) || token.len() >= 8192 {
        return Err(invalid());
    }
    Ok(Link {
        server: server.to_owned(),
        token,
    })
}

/// Seul le serveur est inscrit dans le lien. Gryphline donne l’identifiant
/// du joueur pour ce serveur, comme dans la fenêtre SKPORT.
impl Link {
    pub(super) fn session(self, net: &Net) -> Result<Session> {
        let response = (net.post)(ROLES, &json!({"token":self.token}))
            .map_err(|_| anyhow!("le serveur de Gryphline ne répond pas"))?;
        ensure!(
            response["status"] == 0,
            "lien expiré ou refusé par Gryphline. Rouvrez l’historique des recrutements en jeu"
        );
        let mut roles = response["data"]["roles"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|role| role["serverId"] == self.server);
        let role = roles
            .next()
            .and_then(|role| role["roleId"].as_str())
            .filter(|_| roles.next().is_none())
            .ok_or_else(|| anyhow!("impossible d’identifier le joueur sur ce serveur"))?;
        let session = Session {
            role: role.to_owned(),
            server: self.server,
            token: self.token,
        };
        ensure!(session.valid(), "profil Endfield invalide");
        Ok(session)
    }
}

fn latest(bytes: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(bytes);
    text.rmatch_indices(ROOT).find_map(|(offset, _)| {
        let url = text[offset..]
            .split(|c: char| !c.is_ascii_graphic() || c == '"')
            .next()?;
        parse(url).ok().map(|_| url.to_string())
    })
}

pub(super) fn find() -> Found {
    let Some(base) = dirs::data_local_dir() else {
        return Found::default();
    };
    let path = base.join("PlatformProcess/Cache/data_1");
    let Ok(bytes) = std::fs::read(&path) else {
        return Found::default();
    };
    let at = path
        .metadata()
        .and_then(|m| m.modified())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|age| age.as_millis() as i64);
    Found {
        at,
        links: latest(&bytes).into_iter().collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn latest_complete_link_keeps_the_base64_token() {
        let old = format!("{ROOT}char?token=old&server_id=3");
        let current = format!("{ROOT}char?seq_id=44&token=A%2bb%2F%3D&server_id=3");
        let data = format!("{old}\0{current}\0{ROOT}char?token=incomplete");
        let url = latest(data.as_bytes()).unwrap();
        assert_eq!(parse(&url).unwrap().token, "A+b/=");
    }

    #[test]
    fn unrelated_or_ambiguous_urls_are_rejected() {
        for url in [
            "https://ef-webview.gryphline.com.example/api/record/char?token=a&server_id=3",
            "https://ef-webview.gryphline.com/api/record/char?token=a&server_id=3&token=b",
            "https://ef-webview.gryphline.com/api/record/char?token=%0a&server_id=3",
            "https://ef-webview.gryphline.com/api/record/char?token=x&server_id=3#end",
        ] {
            assert!(parse(url).is_err());
        }
    }
}
