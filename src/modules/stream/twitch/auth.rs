//! Connexion du compte Twitch par code d'appareil (Device Code Grant), puis
//! renouvellement, validation et révocation des jetons.
//!
//! ```text
//! POST /oauth2/device   → user_code, verification_uri (ouverte dans le navigateur)
//! POST /oauth2/token    → interrogé à l'intervalle donné, jusqu'à l'accord
//! POST /oauth2/token    grant_type=refresh_token : chaque jeton de
//!                       renouvellement ne sert qu'une fois
//! GET  /oauth2/validate au démarrage puis toutes les heures (exigé par Twitch)
//! POST /oauth2/revoke   à la déconnexion
//! ```
//!
//! Les jetons sont rangés chiffrés par DPAPI (`crate::secret`) dans
//! `modules/stream/account.json`, avec le profil du compte pour l'afficher
//! sans attendre le réseau.

use std::path::PathBuf;
use std::sync::Mutex;

use anyhow::{Context, Result, anyhow};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::helix::User;
use super::{AccessLost, CLIENT_ID, RESPONSE_LIMIT, SCOPES, TIMEOUT_MS, reason};
use crate::http;

const DEVICE_URL: &str = "https://id.twitch.tv/oauth2/device";
const TOKEN_URL: &str = "https://id.twitch.tv/oauth2/token";
const VALIDATE_URL: &str = "https://id.twitch.tv/oauth2/validate";
const REVOKE_URL: &str = "https://id.twitch.tv/oauth2/revoke";

const DEVICE_GRANT: &str = "urn:ietf:params:oauth:grant-type:device_code";

/// Une demande de connexion en cours : le code à saisir sur Twitch.
#[derive(Debug, Clone, PartialEq)]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

pub fn parse_device(value: &Value) -> Result<DeviceCode> {
    let text = |name: &str| {
        value[name]
            .as_str()
            .map(str::to_string)
            .ok_or_else(|| anyhow!("réponse de Twitch sans {name}"))
    };
    Ok(DeviceCode {
        device_code: text("device_code")?,
        user_code: text("user_code")?,
        verification_uri: text("verification_uri")?,
        expires_in: value["expires_in"].as_u64().unwrap_or(1800),
        interval: value["interval"].as_u64().unwrap_or(5).max(1),
    })
}

/// Demande un code d'appareil.
pub fn request_device() -> Result<DeviceCode> {
    let response = http::post_form(
        DEVICE_URL,
        "",
        &[("client_id", CLIENT_ID), ("scopes", SCOPES)],
        RESPONSE_LIMIT,
        TIMEOUT_MS,
    )?;
    if response.status != 200 {
        return Err(anyhow!(
            "Twitch a refusé la demande\u{a0}: {}",
            reason(&response)
        ));
    }
    parse_device(&response.json())
}

/// Jeton d'accès, jeton de renouvellement et échéance du premier.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tokens {
    pub access: String,
    pub refresh: String,
    /// Échéance du jeton d'accès, en millisecondes depuis l'époque.
    pub expires_at: i64,
}

pub fn parse_tokens(value: &Value, now_ms: i64) -> Result<Tokens> {
    let text = |name: &str| {
        value[name]
            .as_str()
            .filter(|text| !text.is_empty())
            .map(str::to_string)
            .ok_or_else(|| anyhow!("réponse de Twitch sans {name}"))
    };
    Ok(Tokens {
        access: text("access_token")?,
        refresh: text("refresh_token")?,
        expires_at: now_ms + value["expires_in"].as_i64().unwrap_or(3600) * 1000,
    })
}

/// Ce que rend une interrogation du point de jeton.
#[derive(Debug, PartialEq)]
pub enum Poll {
    Granted(Tokens),
    /// Le streamer n'a pas encore validé le code.
    Pending,
    /// Twitch demande d'espacer les interrogations.
    SlowDown,
    /// Code expiré ou déjà utilisé.
    Expired,
    /// Refus ou erreur : le message de Twitch.
    Failed(String),
}

pub fn parse_poll(status: u32, value: &Value, now_ms: i64) -> Poll {
    if status == 200 {
        return match parse_tokens(value, now_ms) {
            Ok(tokens) => Poll::Granted(tokens),
            Err(error) => Poll::Failed(error.to_string()),
        };
    }
    let message = value["message"].as_str().unwrap_or_default();
    match message {
        "authorization_pending" => Poll::Pending,
        "slow_down" => Poll::SlowDown,
        "invalid device code" | "expired_token" => Poll::Expired,
        "" => Poll::Failed(format!("code {status}")),
        other => Poll::Failed(other.to_string()),
    }
}

/// Interroge le point de jeton une fois.
pub fn poll(device_code: &str, now_ms: i64) -> Result<Poll> {
    let response = http::post_form(
        TOKEN_URL,
        "",
        &[
            ("client_id", CLIENT_ID),
            ("scopes", SCOPES),
            ("device_code", device_code),
            ("grant_type", DEVICE_GRANT),
        ],
        RESPONSE_LIMIT,
        TIMEOUT_MS,
    )?;
    Ok(parse_poll(response.status, &response.json(), now_ms))
}

/// Échange un jeton de renouvellement contre de nouveaux jetons. Un refus de
/// Twitch rend `AccessLost`.
fn refresh(refresh_token: &str, now_ms: i64) -> Result<Tokens> {
    let response = http::post_form(
        TOKEN_URL,
        "",
        &[
            ("client_id", CLIENT_ID),
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh_token),
        ],
        RESPONSE_LIMIT,
        TIMEOUT_MS,
    )?;
    match response.status {
        200 => parse_tokens(&response.json(), now_ms),
        400 | 401 => Err(AccessLost.into()),
        _ => Err(anyhow!(
            "renouvellement refusé\u{a0}: {}",
            reason(&response)
        )),
    }
}

/// Le jeton d'accès est-il encore accepté ?
pub fn validate(access: &str) -> Result<bool> {
    let response = http::send(
        "GET",
        VALIDATE_URL,
        &format!("Accept: application/json\r\nAuthorization: OAuth {access}\r\n"),
        None,
        RESPONSE_LIMIT,
        TIMEOUT_MS,
    )?;
    match response.status {
        200 => Ok(true),
        401 => Ok(false),
        _ => Err(anyhow!(
            "validation impossible\u{a0}: {}",
            reason(&response)
        )),
    }
}

/// Révoque le jeton d'accès auprès de Twitch.
pub fn revoke(access: &str) -> Result<()> {
    let response = http::post_form(
        REVOKE_URL,
        "",
        &[("client_id", CLIENT_ID), ("token", access)],
        RESPONSE_LIMIT,
        TIMEOUT_MS,
    )?;
    match response.status {
        200 => Ok(()),
        _ => Err(anyhow!("révocation refusée\u{a0}: {}", reason(&response))),
    }
}

/// Ce qui est écrit sur le disque : les jetons chiffrés, le profil en clair.
#[derive(Serialize, Deserialize)]
struct Stored {
    tokens: String,
    account: Option<User>,
}

fn path() -> Result<PathBuf> {
    Ok(crate::paths::module_dir(crate::modules::stream::ID)?.join("account.json"))
}

/// Les jetons du compte connecté, partagés entre les fils du module.
#[derive(Default)]
pub struct Credentials {
    tokens: Mutex<Option<Tokens>>,
    account: Mutex<Option<User>>,
    /// Un seul renouvellement à la fois : le jeton de renouvellement ne sert
    /// qu'une fois.
    renewing: Mutex<()>,
}

impl Credentials {
    /// Relit les jetons enregistrés. Illisibles (autre session Windows), ils
    /// sont ignorés : il faudra se reconnecter.
    pub fn load(&self) {
        let Ok(text) = path().and_then(|path| Ok(std::fs::read_to_string(path)?)) else {
            return;
        };
        let read = || -> Result<(Tokens, Option<User>)> {
            let stored: Stored = serde_json::from_str(&text)?;
            let tokens = serde_json::from_str(&crate::secret::unprotect(&stored.tokens)?)?;
            Ok((tokens, stored.account))
        };
        match read() {
            Ok((tokens, account)) => {
                *self.tokens.lock().unwrap() = Some(tokens);
                *self.account.lock().unwrap() = account;
            }
            Err(error) => {
                crate::logging::log_line!("jetons Twitch illisibles, ignorés\u{a0}: {error:#}")
            }
        }
    }

    fn save(&self) -> Result<()> {
        // Les tests ne touchent jamais aux données réelles de l'utilisateur.
        if cfg!(test) {
            return Ok(());
        }
        let Some(tokens) = self.tokens.lock().unwrap().clone() else {
            return Ok(());
        };
        let stored = Stored {
            tokens: crate::secret::protect(&serde_json::to_string(&tokens)?)?,
            account: self.account.lock().unwrap().clone(),
        };
        let text = serde_json::to_vec_pretty(&stored).context("sérialisation des jetons")?;
        crate::paths::write_atomic(&path()?, &text)
    }

    pub fn tokens(&self) -> Option<Tokens> {
        self.tokens.lock().unwrap().clone()
    }

    pub fn access(&self) -> Option<String> {
        self.tokens
            .lock()
            .unwrap()
            .as_ref()
            .map(|t| t.access.clone())
    }

    pub fn account(&self) -> Option<User> {
        self.account.lock().unwrap().clone()
    }

    pub fn store(&self, tokens: Tokens) -> Result<()> {
        *self.tokens.lock().unwrap() = Some(tokens);
        self.save()
    }

    pub fn set_account(&self, account: User) -> Result<()> {
        *self.account.lock().unwrap() = Some(account);
        self.save()
    }

    /// Oublie le compte et efface ses jetons du disque.
    pub fn clear(&self) {
        *self.tokens.lock().unwrap() = None;
        *self.account.lock().unwrap() = None;
        if cfg!(test) {
            return;
        }
        if let Ok(path) = path()
            && path.exists()
            && let Err(error) = std::fs::remove_file(&path)
        {
            crate::logging::log_line!("jetons Twitch non effacés\u{a0}: {error}");
        }
    }

    /// Renouvelle les jetons, sauf si un autre fil l'a déjà fait depuis que
    /// `stale` a servi. Rend le jeton d'accès à utiliser.
    pub fn renew(&self, stale: &str, now_ms: i64) -> Result<String> {
        let _turn = self.renewing.lock().unwrap();
        let Some(tokens) = self.tokens() else {
            return Err(AccessLost.into());
        };
        if tokens.access != stale {
            return Ok(tokens.access);
        }
        let fresh = refresh(&tokens.refresh, now_ms)?;
        let access = fresh.access.clone();
        self.store(fresh)?;
        crate::logging::log_line!("jetons Twitch renouvelés");
        Ok(access)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn reads_a_device_code() {
        let device = parse_device(&json!({
            "device_code": "ike3GM8QIdYZs43KdrWPIO36LofILoCyFEzjlQ91",
            "expires_in": 1800,
            "interval": 5,
            "user_code": "ABCDEFGH",
            "verification_uri": "https://www.twitch.tv/activate?public=true&device-code=ABCDEFGH"
        }))
        .unwrap();
        assert_eq!(device.user_code, "ABCDEFGH");
        assert_eq!(device.expires_in, 1800);
        assert_eq!(device.interval, 5);
        assert!(device.verification_uri.ends_with("device-code=ABCDEFGH"));
        assert!(parse_device(&json!({ "status": 400, "message": "invalid client" })).is_err());
    }

    #[test]
    fn reads_token_answers() {
        let granted = parse_poll(
            200,
            &json!({
                "access_token": "abc",
                "expires_in": 14400,
                "refresh_token": "def",
                "scope": ["user:read:chat"],
                "token_type": "bearer"
            }),
            1_000,
        );
        assert_eq!(
            granted,
            Poll::Granted(Tokens {
                access: "abc".into(),
                refresh: "def".into(),
                expires_at: 1_000 + 14_400_000,
            })
        );
        let answer =
            |message: &str| parse_poll(400, &json!({ "status": 400, "message": message }), 0);
        assert_eq!(answer("authorization_pending"), Poll::Pending);
        assert_eq!(answer("slow_down"), Poll::SlowDown);
        assert_eq!(answer("invalid device code"), Poll::Expired);
        assert_eq!(
            answer("access_denied"),
            Poll::Failed("access_denied".into())
        );
        assert_eq!(
            parse_poll(500, &Value::Null, 0),
            Poll::Failed("code 500".into())
        );
    }
}
