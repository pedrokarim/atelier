//! Le contrat d'un jeu à invocations.
//!
//! Ajouter un jeu : écrire un fichier qui implémente `Provider`, puis
//! l'inscrire dans `PROVIDERS`. Le stockage, la fusion, les statistiques, le
//! journal, l'import, l'export et la page ne changent pas.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::Duration;

use anyhow::Result;
use serde_json::Value;

use super::catalog::{Catalog, Item};
use super::endfield::Endfield;
use super::genshin::Genshin;
use super::model::Pull;
use super::silver::Silver;
use super::wuwa::Wuwa;
use crate::modules::games::library::Entry;

/// Les jeux pris en charge, dans l'ordre d'affichage.
pub static PROVIDERS: &[&dyn Provider] = &[&Genshin, &Wuwa, &Endfield, &Silver];

pub fn find(id: &str) -> Option<&'static dyn Provider> {
    PROVIDERS
        .iter()
        .copied()
        .find(|provider| provider.id() == id)
}

/// Une bannière, au sens du compteur : les types qui partagent leur pity n'en
/// font qu'une.
pub struct Pool {
    pub id: &'static str,
    pub name: &'static str,
    /// Invocations au plus avant un objet de rang maximal, puis du rang
    /// d'en dessous.
    pub hard_top: u32,
    pub hard_second: u32,
    /// Le tirage au sort entre l'objet en vedette et un autre (`50/50`).
    pub duel: Option<&'static str>,
}

/// Les mots et les chiffres d'un jeu, pour la page.
pub struct Wording {
    pub one: &'static str,
    pub many: &'static str,
    pub currency: &'static str,
    pub cost: u32,
    /// Où ouvrir l'historique dans le jeu, pour que le lien existe.
    pub how: &'static str,
}

/// Les liens trouvés sur le disque, le plus récent d'abord.
#[derive(Default)]
pub struct Found {
    pub links: Vec<String>,
    /// Dernière écriture du fichier qui les contient, en millisecondes.
    pub at: Option<i64>,
}

/// Le réseau vu par un fournisseur ; les tests en donnent un faux.
pub struct Net<'a> {
    pub get: &'a dyn Fn(&str) -> Result<Value>,
    pub post: &'a dyn Fn(&str, &Value) -> Result<Value>,
    pub pause: &'a dyn Fn(Duration),
}

/// Ce qu'une récupération a lu. Une bannière lue à moitié n'y figure pas :
/// l'enregistrer laisserait un trou que la lecture suivante ne verrait pas.
#[derive(Default)]
pub struct Fetched {
    /// Le lien qui a répondu.
    pub link: Option<String>,
    pub uid: Option<String>,
    /// Bannière et invocations, de la plus ancienne à la plus récente.
    pub pools: Vec<(String, Vec<Pull>)>,
    pub error: Option<String>,
}

/// Appelé après chaque page : bannière, invocations lues dans celle-ci. Rend
/// faux pour arrêter.
pub type Progress<'a> = &'a mut dyn FnMut(&str, usize) -> bool;

/// Un identifiant ne marque la fin de la lecture que pour son compte et sa bannière.
pub type Known = HashMap<String, HashMap<String, HashSet<String>>>;

pub trait Provider: Sync {
    /// Identifiant stable, repris dans les noms de fichiers.
    fn id(&self) -> &'static str;
    fn name(&self) -> &'static str;
    fn wording(&self) -> Wording;
    fn pools(&self) -> &'static [Pool];
    /// Nombre d'étoiles du rang maximal.
    fn top_rank(&self) -> u8 {
        5
    }

    /// Le rang maximal remet-il aussi à zéro le compteur du rang inférieur ?
    fn resets_second(&self) -> bool {
        false
    }

    fn resets_top(&self, _pool: &Pool, _pull: &Pull) -> bool {
        true
    }

    fn unit_cost(&self, _pool: &Pool) -> u32 {
        self.wording().cost
    }

    /// Certaines bannières de débutant se ferment après un seul lot.
    fn finished(&self, _pool: &Pool, _pulls: &[Pull]) -> bool {
        false
    }

    /// La fiche de la bibliothèque est-elle ce jeu ?
    fn matches(&self, entry: &Entry) -> bool;
    /// Cherche les liens d'historique dans le dossier du jeu.
    fn find_links(&self, folder: &Path) -> Found;
    /// Extrait le lien d'un texte collé, et refuse ce qui n'en est pas un.
    fn parse_link(&self, text: &str) -> Result<String>;
    /// Lit l'historique. S'arrête, dans chaque bannière, à la première
    /// invocation de `known`.
    fn fetch(&self, links: &[String], known: &Known, net: &Net, progress: Progress) -> Fetched;

    /// Télécharge le catalogue des objets : la première langue nomme, les
    /// suivantes ne servent qu'à reconnaître.
    fn catalog(&self, net: &Net) -> Result<Catalog>;
    /// Adresses d'une image, par préférence. `slot` : `icon` ou `splash`.
    fn images(&self, item: &Item, slot: &str, net: &Net) -> Vec<String>;

    /// Un objet de rang maximal obtenu à la place de la vedette ?
    fn off_banner(&self, item: &str, time: &str) -> bool;
}
