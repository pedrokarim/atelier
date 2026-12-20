//! API Helix de Twitch : profil du compte, abonnement EventSub, messages dans
//! le chat.
//!
//! Chaque appel porte le jeton du compte et le Client ID. Une réponse 401
//! renouvelle le jeton une fois, puis l'appel repart.

use anyhow::{Result, anyhow};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::auth::Credentials;
use super::{AccessLost, CLIENT_ID, RESPONSE_LIMIT, TIMEOUT_MS, reason};
use crate::http::{self, Response};

const API: &str = "https://api.twitch.tv/helix";

/// Le compte connecté, tel que la page l'affiche.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct User {
    pub id: String,
    pub login: String,
    pub display_name: String,
    pub avatar_url: String,
    /// `partner`, `affiliate` ou vide.
    pub broadcaster_type: String,
}

pub fn parse_user(value: &Value) -> Result<User> {
    let user = &value["data"][0];
    let text = |name: &str| user[name].as_str().unwrap_or_default().to_string();
    let id = text("id");
    if id.is_empty() {
        return Err(anyhow!("profil Twitch introuvable"));
    }
    Ok(User {
        id,
        login: text("login"),
        display_name: text("display_name"),
        avatar_url: text("profile_image_url"),
        broadcaster_type: text("broadcaster_type"),
    })
}

fn authorization(access: &str) -> String {
    format!("Authorization: Bearer {access}\r\nClient-Id: {CLIENT_ID}\r\n")
}

/// Appelle Helix avec le jeton du compte : `GET` sans corps, `POST` avec un
/// corps JSON. Une réponse 401 renouvelle le jeton et relance l'appel une
/// fois.
fn call(credentials: &Credentials, path: &str, body: Option<&Value>) -> Result<Response> {
    let url = format!("{API}{path}");
    let bytes = body.map(serde_json::to_vec).transpose()?;
    let once = |access: &str| match &bytes {
        Some(bytes) => http::post_json(
            &url,
            &authorization(access),
            bytes,
            RESPONSE_LIMIT,
            TIMEOUT_MS,
        ),
        None => http::send(
            "GET",
            &url,
            &format!("Accept: application/json\r\n{}", authorization(access)),
            None,
            RESPONSE_LIMIT,
            TIMEOUT_MS,
        ),
    };
    let access = credentials.access().ok_or(AccessLost)?;
    let response = once(&access)?;
    if response.status != 401 {
        return Ok(response);
    }
    let access = credentials.renew(&access, chrono::Utc::now().timestamp_millis())?;
    let response = once(&access)?;
    if response.status == 401 {
        return Err(AccessLost.into());
    }
    Ok(response)
}

/// Le profil du compte connecté.
pub fn current_user(credentials: &Credentials) -> Result<User> {
    let response = call(credentials, "/users", None)?;
    if response.status != 200 {
        return Err(anyhow!(
            "profil Twitch illisible\u{a0}: {}",
            reason(&response)
        ));
    }
    parse_user(&response.json())
}

/// Abonne la session EventSub aux messages du chat de la chaîne `user_id`,
/// lus par ce même compte.
pub fn subscribe_chat(credentials: &Credentials, session_id: &str, user_id: &str) -> Result<()> {
    let body = json!({
        "type": "channel.chat.message",
        "version": "1",
        "condition": { "broadcaster_user_id": user_id, "user_id": user_id },
        "transport": { "method": "websocket", "session_id": session_id },
    });
    let response = call(credentials, "/eventsub/subscriptions", Some(&body))?;
    match response.status {
        202 => Ok(()),
        _ => Err(anyhow!(
            "abonnement au chat refusé\u{a0}: {}",
            reason(&response)
        )),
    }
}

/// Écrit dans le chat de la chaîne `user_id`, sous ce même compte ; en
/// réponse au message `parent_id` s'il est donné.
pub fn send_message(
    credentials: &Credentials,
    user_id: &str,
    text: &str,
    parent_id: Option<&str>,
) -> Result<()> {
    let mut body = json!({
        "broadcaster_id": user_id,
        "sender_id": user_id,
        "message": text,
    });
    if let Some(parent_id) = parent_id {
        body["reply_parent_message_id"] = json!(parent_id);
    }
    let response = call(credentials, "/chat/messages", Some(&body))?;
    if response.status != 200 {
        return Err(anyhow!("message refusé\u{a0}: {}", reason(&response)));
    }
    let sent = &response.json()["data"][0];
    if sent["is_sent"].as_bool() == Some(false) {
        let why = sent["drop_reason"]["message"]
            .as_str()
            .unwrap_or("sans raison donnée");
        return Err(anyhow!("message écarté par Twitch\u{a0}: {why}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_profile() {
        let user = parse_user(&json!({
            "data": [{
                "id": "141981764",
                "login": "twitchdev",
                "display_name": "TwitchDev",
                "type": "",
                "broadcaster_type": "partner",
                "description": "",
                "profile_image_url": "https://static-cdn.jtvnw.net/a.png",
                "offline_image_url": "",
                "created_at": "2016-12-14T20:32:28Z"
            }]
        }))
        .unwrap();
        assert_eq!(user.display_name, "TwitchDev");
        assert_eq!(user.avatar_url, "https://static-cdn.jtvnw.net/a.png");
        let value = json!(user);
        assert_eq!(value["avatarUrl"], "https://static-cdn.jtvnw.net/a.png");
        assert_eq!(value["broadcasterType"], "partner");
        assert!(parse_user(&json!({ "data": [] })).is_err());
    }
}
