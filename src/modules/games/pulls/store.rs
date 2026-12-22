//! L'historique d'un compte, sur le disque.
//!
//! Le jeu efface ses invocations au bout d'un an : ce fichier est ensuite le
//! seul à les connaître. Une fusion n'en retire donc jamais, un fichier
//! illisible arrête tout au lieu d'être remplacé, et chaque jour où
//! l'historique change, sa version de la veille est mise de côté.

use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;

use anyhow::{Context, Result, anyhow};

use super::model::{Account, Pull};

/// Copies gardées par compte, une par jour de changement.
const BACKUPS: usize = 30;

fn accounts_dir() -> Result<PathBuf> {
    Ok(super::dir()?.join("accounts"))
}

/// Un identifiant de compte entre dans un nom de fichier : chiffres et lettres
/// seulement.
fn file_name(game: &str, uid: &str) -> Result<String> {
    if uid.is_empty() || uid.len() > 32 || !uid.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(anyhow!("identifiant de compte invalide"));
    }
    Ok(format!("{game}-{uid}"))
}

/// Les comptes connus d'un jeu, le plus récemment mis à jour d'abord.
pub fn accounts(game: &str) -> Result<Vec<Account>> {
    let prefix = format!("{game}-");
    let mut list = Vec::new();
    let Ok(files) = std::fs::read_dir(accounts_dir()?) else {
        return Ok(list);
    };
    for file in files.flatten() {
        let name = file.file_name().to_string_lossy().to_string();
        let uid = name
            .strip_prefix(&prefix)
            .and_then(|rest| rest.strip_suffix(".json"));
        if let Some(uid) = uid {
            list.extend(load(game, uid)?);
        }
    }
    list.sort_by_key(|account| std::cmp::Reverse(account.updated_at));
    Ok(list)
}

/// Un compte ; `None` s'il n'a pas encore de fichier. Un fichier illisible est
/// une erreur : le prendre pour un compte vide l'écraserait.
pub fn load(game: &str, uid: &str) -> Result<Option<Account>> {
    let path = accounts_dir()?.join(format!("{}.json", file_name(game, uid)?));
    match std::fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str(&text).map(Some).with_context(|| {
            format!(
                "l’historique {} est illisible ; une copie est dans le dossier backups",
                path.display()
            )
        }),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error).with_context(|| format!("lecture de {}", path.display())),
    }
}

pub fn save(account: &Account) -> Result<()> {
    let name = file_name(&account.game, &account.uid)?;
    let path = accounts_dir()?.join(format!("{name}.json"));
    if path.is_file() {
        back_up(&name, &path)?;
    }
    crate::paths::write_atomic(&path, &serde_json::to_vec(account)?)
}

/// Copie l'historique avant le premier changement du jour.
fn back_up(name: &str, path: &std::path::Path) -> Result<()> {
    let dir = super::dir()?.join("backups");
    std::fs::create_dir_all(&dir).context("création du dossier des copies")?;
    let today = dir.join(format!(
        "{name}-{}.json",
        chrono::Local::now().format("%Y-%m-%d")
    ));
    if today.is_file() {
        return Ok(());
    }
    std::fs::copy(path, &today).context("copie de l’historique")?;
    let mut copies: Vec<PathBuf> = std::fs::read_dir(&dir)?
        .flatten()
        .filter(|file| {
            file.file_name()
                .to_string_lossy()
                .starts_with(&format!("{name}-"))
        })
        .map(|file| file.path())
        .collect();
    copies.sort();
    let extra = copies.len().saturating_sub(BACKUPS);
    for old in &copies[..extra] {
        let _ = std::fs::remove_file(old);
    }
    Ok(())
}

/// Ajoute à `known` ce que `incoming` a de nouveau, et rend le nombre
/// d'invocations gagnées. Les deux vont de la plus ancienne à la plus récente.
///
/// Une invocation avec identifiant se reconnaît à lui. Sans identifiant, seul
/// le nombre d'invocations à la même seconde compte : un tirage par dix
/// partage son heure, et deux objets identiques peuvent y figurer. Pour chaque
/// seconde, on garde donc le plus grand nombre vu, et une invocation à
/// identifiant prend la place d'une qui n'en a pas.
pub fn merge(known: &mut Vec<Pull>, incoming: Vec<Pull>) -> usize {
    let before = known.len();
    let mut ids: HashSet<String> = known.iter().filter_map(|pull| pull.id.clone()).collect();
    let mut incoming_ids = HashSet::new();
    let mut times: BTreeMap<String, (Vec<Pull>, Vec<Pull>)> = BTreeMap::new();
    for pull in known.drain(..) {
        times.entry(pull.time.clone()).or_default().0.push(pull);
    }
    for pull in incoming {
        if let Some(id) = &pull.id
            && !incoming_ids.insert(id.clone())
        {
            continue;
        }
        times.entry(pull.time.clone()).or_default().1.push(pull);
    }

    for (_, (old, new)) in times {
        if new.is_empty() {
            known.extend(old);
            continue;
        }
        // Partir du tirage le plus complet. Deux objets identiques de ce
        // tirage sont distincts, même si un seul a un identifiant.
        let prefer_old = old.len() >= new.len();
        let want = old.len().max(new.len());
        let (mut real, mut loose): (Vec<Pull>, Vec<Pull>) =
            old.into_iter().partition(|pull| pull.id.is_some());
        let (new_real, new_loose): (Vec<Pull>, Vec<Pull>) =
            new.into_iter().partition(|pull| pull.id.is_some());
        let split = real.len();
        if !prefer_old {
            loose = new_loose;
        }
        real.extend(
            new_real
                .into_iter()
                .filter(|pull| ids.insert(pull.id.clone().unwrap())),
        );
        let missing = if prefer_old {
            &real[split..]
        } else {
            &real[..split]
        };
        for pull in missing {
            if !prefer_old && incoming_ids.contains(pull.id.as_ref().unwrap()) {
                continue;
            }
            if let Some(index) = loose.iter().position(|other| same_item(other, pull)) {
                loose.remove(index);
            }
        }
        loose.truncate(want.saturating_sub(real.len()));
        real.sort_by(|a, b| id_order(a).cmp(&id_order(b)));
        known.extend(loose);
        known.extend(real);
    }
    known.len().saturating_sub(before)
}

fn same_item(a: &Pull, b: &Pull) -> bool {
    match (&a.item, &b.item) {
        (Some(a), Some(b)) => a == b,
        _ => a.name == b.name,
    }
}

/// Les identifiants sont des nombres trop longs pour un entier : à longueur
/// égale, l'ordre du texte est celui des nombres.
fn id_order(pull: &Pull) -> (usize, &str) {
    let id = pull.id.as_deref().unwrap_or("");
    (id.len(), id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pull(id: &str, time: &str, name: &str) -> Pull {
        Pull {
            id: (!id.is_empty()).then(|| id.to_string()),
            time: time.into(),
            name: name.into(),
            ..Pull::default()
        }
    }

    fn names(list: &[Pull]) -> Vec<&str> {
        list.iter().map(|pull| pull.name.as_str()).collect()
    }

    #[test]
    fn reading_the_same_history_twice_adds_nothing() {
        let read = vec![
            pull("1", "t1", "A"),
            pull("2", "t1", "A"),
            pull("3", "t2", "B"),
        ];
        let mut known = Vec::new();
        assert_eq!(merge(&mut known, read.clone()), 3);
        assert_eq!(merge(&mut known, read.clone()), 0);
        assert_eq!(known, read);
    }

    #[test]
    fn an_import_only_brings_what_the_game_forgot() {
        let mut known = vec![pull("5", "t2", "B"), pull("6", "t2", "C")];
        let import = vec![
            pull("", "t1", "A"),
            pull("", "t2", "B"),
            pull("", "t2", "C"),
        ];
        assert_eq!(merge(&mut known, import), 1);
        assert_eq!(names(&known), ["A", "B", "C"]);
        assert_eq!(known[1].id.as_deref(), Some("5"));
    }

    #[test]
    fn the_game_replaces_an_import_without_doubling_it() {
        let mut known = vec![
            pull("", "t1", "A"),
            pull("", "t2", "B"),
            pull("", "t2", "C"),
        ];
        // Le jeu a déjà effacé la moitié du tirage de t2.
        assert_eq!(merge(&mut known, vec![pull("6", "t2", "C")]), 0);
        assert_eq!(names(&known), ["A", "B", "C"]);
        assert_eq!(known[2].id.as_deref(), Some("6"));
    }

    #[test]
    fn two_identical_imports_without_ids_stay_single() {
        let import = vec![pull("", "t1", "A"), pull("", "t1", "A")];
        let mut known = Vec::new();
        assert_eq!(merge(&mut known, import.clone()), 2);
        assert_eq!(merge(&mut known, import), 0);
    }

    #[test]
    fn a_partial_match_keeps_both_identical_wishes_on_later_syncs() {
        let import = vec![pull("", "t1", "A"), pull("", "t1", "A")];
        let mut known = import.clone();
        merge(&mut known, vec![pull("2", "t1", "A")]);
        let saved = known.clone();
        assert_eq!(saved.len(), 2);
        for read in [vec![], import, saved.clone(), vec![pull("2", "t1", "A")]] {
            assert_eq!(merge(&mut known, read), 0);
            assert_eq!(known, saved);
        }
    }

    #[test]
    fn a_pull_never_disappears() {
        let mut known = vec![pull("1", "t1", "A"), pull("2", "t2", "B")];
        assert_eq!(merge(&mut known, vec![pull("3", "t3", "C")]), 1);
        assert_eq!(names(&known), ["A", "B", "C"]);
    }

    #[test]
    fn account_names_stay_in_their_folder() {
        assert!(file_name("genshin", "700000001").is_ok());
        for wrong in ["", "../x", "a/b", "a.b"] {
            assert!(file_name("genshin", wrong).is_err(), "{wrong}");
        }
    }
}
