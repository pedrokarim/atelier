//! L'historique des demandes : chaque récupération et chaque import, réussis
//! ou non, avec le lien utilisé. Un lien expiré y reste.
//!
//! Le lien ouvre l'historique du compte tant qu'il est valable : il est
//! chiffré pour la session Windows, et n'entre ni dans `atelier.log` ni dans
//! un export.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;

use anyhow::{Context, Result, anyhow};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

// Un import et une récupération peuvent terminer sur deux fils différents.
// Chaque modification couvre la lecture du journal et son remplacement.
static WRITING: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Count {
    pub read: usize,
    pub added: usize,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Request {
    pub id: u64,
    pub game: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uid: Option<String>,
    /// En millisecondes.
    pub at: i64,
    /// `game` (lien trouvé sur le disque), `link` (lien collé), ou la source
    /// d'un import : `paimon.moe`, `uigf`, `atelier`.
    pub source: String,
    /// `running`, `complete`, `partial` ou `failed`.
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub pools: BTreeMap<String, Count>,
    /// Chiffré par DPAPI.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
}

fn path() -> Result<PathBuf> {
    Ok(super::dir()?.join("requests.json"))
}

pub fn load() -> Result<Vec<Request>> {
    let path = path()?;
    match std::fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str(&text)
            .with_context(|| format!("le journal {} est illisible", path.display())),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(error).with_context(|| format!("lecture de {}", path.display())),
    }
}

/// Inscrit une demande et rend son numéro. `requests` ne se vide jamais.
pub fn open(mut request: Request) -> Result<Request> {
    let _writing = WRITING.lock().unwrap();
    let mut list = load()?;
    request.id = list.iter().map(|known| known.id).max().unwrap_or(0) + 1;
    list.push(request.clone());
    crate::paths::write_atomic(&path()?, &serde_json::to_vec_pretty(&list)?)?;
    Ok(request)
}

/// Remplace une demande par ce qu'elle est devenue.
pub fn close(request: &Request) -> Result<()> {
    let _writing = WRITING.lock().unwrap();
    let mut list = load()?;
    let place = list
        .iter_mut()
        .find(|known| known.id == request.id)
        .ok_or_else(|| anyhow!("demande inconnue"))?;
    *place = request.clone();
    crate::paths::write_atomic(&path()?, &serde_json::to_vec_pretty(&list)?)
}

/// Le lien d'une demande, déchiffré.
pub fn link(id: u64) -> Result<String> {
    let request = load()?
        .into_iter()
        .find(|request| request.id == id)
        .ok_or_else(|| anyhow!("demande inconnue"))?;
    let stored = request
        .link
        .ok_or_else(|| anyhow!("cette demande n’a pas de lien"))?;
    crate::secret::unprotect(&stored)
}

/// Les demandes d'un jeu pour la page, la plus récente d'abord, sans leur
/// lien. Une demande restée ouverte alors que rien ne tourne a été interrompue.
pub fn view(game: &str, running: bool) -> Result<Vec<Value>> {
    let mut list = load()?;
    list.retain(|request| request.game == game);
    list.reverse();
    Ok(list
        .iter()
        .enumerate()
        .map(|(index, request)| {
            let live = running && index == 0;
            let status = match request.status.as_str() {
                "running" if !live => "interrupted",
                status => status,
            };
            json!({
                "id": request.id,
                "at": request.at,
                "source": request.source,
                "status": status,
                "error": request.error,
                "read": request.pools.values().map(|count| count.read).sum::<usize>(),
                "added": request.pools.values().map(|count| count.added).sum::<usize>(),
                "hasLink": request.link.is_some(),
            })
        })
        .collect())
}
