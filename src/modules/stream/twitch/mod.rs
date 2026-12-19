//! Ce qui parle à Twitch : la connexion du compte (`auth`), l'API Helix
//! (`helix`) et la WebSocket EventSub (`eventsub`).
//!
//! L'application Twitch d'Atelier est déclarée en client **public** : son
//! Client ID est embarqué dans le binaire, et il n'y a aucun secret.

pub mod auth;
pub mod eventsub;
pub mod helix;

use std::fmt;

use crate::http::Response;

/// Client ID de l'application Twitch d'Atelier (client public, sans secret).
pub const CLIENT_ID: &str = "pmvl9kx05qrvv6r0wale3jdpys2a0q";

/// Droits demandés au streamer : lire et écrire dans le chat, lire et gérer
/// les récompenses de points de chaîne (étape 4).
pub const SCOPES: &str =
    "user:read:chat user:write:chat channel:read:redemptions channel:manage:redemptions";

/// Taille au plus d'une réponse de Twitch.
const RESPONSE_LIMIT: usize = 256 * 1024;

/// Délai d'envoi et de réception d'une requête, en millisecondes.
const TIMEOUT_MS: i32 = 15_000;

/// Twitch n'accepte plus les jetons de ce compte : jeton de renouvellement
/// refusé, expiré ou révoqué. Il faut relancer la connexion.
#[derive(Debug)]
pub struct AccessLost;

impl fmt::Display for AccessLost {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("Twitch n’accepte plus la connexion de ce compte")
    }
}

impl std::error::Error for AccessLost {}

/// L'erreur, ou l'une de ses causes, est-elle `AccessLost` ?
pub fn is_access_lost(error: &anyhow::Error) -> bool {
    error.chain().any(|cause| cause.is::<AccessLost>())
}

/// Le message d'erreur d'une réponse de Twitch (`{"status", "message"}`), ou
/// son code à défaut.
fn reason(response: &Response) -> String {
    match response.json()["message"].as_str() {
        Some(message) if !message.is_empty() => format!("{message} ({})", response.status),
        _ => format!("code {}", response.status),
    }
}
