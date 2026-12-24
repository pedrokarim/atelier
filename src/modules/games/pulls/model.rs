//! Ce qu'on garde d'une invocation, quel que soit le jeu.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Une invocation.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Pull {
    /// Identifiant donné par le jeu. Absent d'un import de paimon.moe, et des
    /// jeux dont l'API n'en donne pas.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    /// `AAAA-MM-JJ HH:MM:SS`, à l'heure du serveur de jeu.
    pub time: String,
    /// Nom reçu, dans la langue de la source.
    pub name: String,
    /// Identifiant dans le catalogue du jeu, une fois l'objet reconnu.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item: Option<String>,
    /// `character`, `weapon`, ou vide si l'objet n'est pas reconnu.
    pub kind: String,
    /// Nombre d'étoiles ; 0 tant que l'objet n'est pas reconnu.
    pub rank: u8,
    /// Bannière d'origine quand plusieurs partagent la même pity.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
    /// D'où vient l'invocation : `api`, `paimon.moe`, `uigf`.
    pub source: String,
    /// Tirage offert hors des compteurs.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub free: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub banner: Option<String>,
}

/// Les invocations d'un compte, de la plus ancienne à la plus récente dans
/// chaque bannière.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Account {
    pub game: String,
    pub uid: String,
    /// Dernière récupération ou dernier import, en millisecondes.
    pub updated_at: i64,
    pub pools: BTreeMap<String, Vec<Pull>>,
}

impl Account {
    pub fn total(&self) -> usize {
        self.pools.values().map(Vec::len).sum()
    }
}
