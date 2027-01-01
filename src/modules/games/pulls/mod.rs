//! Les invocations : l'historique des tirages d'un jeu, gardé pour toujours.
//!
//! - **Contrat d'un jeu** (`provider.rs`) et ses implémentations
//!   (`genshin.rs`, `wuwa/`, `endfield/`) : trouver le lien, lire l’historique, nommer les objets.
//! - **Commun à tous** : le stockage et la fusion (`store.rs`), le catalogue
//!   et les images (`catalog.rs`), la pity (`stats.rs`), l'historique des
//!   demandes (`journal.rs`), l'import et l'export (`transfer.rs`).
//!
//! Rien ne part ailleurs que chez l'éditeur du jeu. Les catalogues d'objets et
//! d'images se téléchargent sans rien dire du compte.

mod catalog;
mod endfield;
mod genshin;
mod journal;
mod model;
mod provider;
mod script;
mod silver;
mod stats;
mod store;
mod transfer;
mod wuwa;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use anyhow::{Context, Result, anyhow};
use serde_json::{Value, json};

use self::catalog::{Catalog, Gate};
use self::journal::{Count, Request};
use self::model::{Account, Pull};
use self::provider::{Fetched, Found, Known, Net, PROVIDERS, Provider};
use super::{Shared, detect, now_ms, string_param};
use crate::logging::log_line;

const JSON_LIMIT: usize = 16 * 1024 * 1024;

/// L'état partagé des invocations.
#[derive(Default)]
pub struct Pulls {
    /// Récupération en cours : le jeu, la bannière et le nombre lu.
    progress: Mutex<Option<Value>>,
    running: AtomicBool,
    cancelled: AtomicBool,
    refreshing: AtomicBool,
    /// Une seule écriture d'historique à la fois.
    writing: Mutex<()>,
    images: Gate,
}

fn dir() -> Result<PathBuf> {
    Ok(super::data_dir()?.join("pulls"))
}

fn get_json(url: &str) -> Result<Value> {
    let bytes = crate::http::get_direct(url, "application/json", JSON_LIMIT)?;
    serde_json::from_slice(&bytes).context("réponse illisible")
}

fn net() -> Net<'static> {
    Net {
        get: &get_json,
        post: &|url, payload| {
            let reply =
                crate::http::post_json_direct(url, &serde_json::to_vec(payload)?, JSON_LIMIT)?;
            if reply.status != 200 {
                return Err(anyhow!("erreur HTTP {}", reply.status));
            }
            Ok(reply.json())
        },
        pause: &std::thread::sleep,
    }
}

fn provider(params: &Value) -> Result<&'static dyn Provider> {
    provider::find(&string_param(params, "game")?)
        .ok_or_else(|| anyhow!("ce jeu n’a pas d’historique d’invocations dans Atelier"))
}

/// Les liens d'un jeu, cherchés dans chacune de ses installations.
fn find_links(shared: &Shared, provider: &dyn Provider) -> Found {
    if provider.id() == "endfield" {
        return provider.find_links(Path::new(""));
    }
    shared
        .library()
        .iter()
        .filter(|entry| provider.matches(entry))
        .filter_map(detect::game_folder)
        .map(|folder| provider.find_links(Path::new(&folder)))
        .max_by_key(|found| found.at)
        .unwrap_or_default()
}

/// Les jeux à montrer : installés, ou dont un historique est gardé.
fn games(shared: &Shared) -> Result<Value> {
    let library = shared.library();
    let mut list = Vec::new();
    for provider in PROVIDERS {
        let entry = library.iter().find(|entry| provider.matches(entry));
        let accounts = store::accounts(provider.id())?;
        let total: usize = accounts.iter().map(Account::total).sum();
        if entry.is_some() || total > 0 || (provider.id() == "silver" && !accounts.is_empty()) {
            list.push(json!({
                "id": provider.id(),
                "name": provider.name(),
                "entry": entry.map(|entry| entry.id.clone()),
                "art": entry.map(|entry| &entry.art),
                "total": total,
            }));
        }
    }
    Ok(json!(list))
}

fn view(shared: &Arc<Shared>, params: &Value) -> Result<Value> {
    let provider = provider(params)?;
    let accounts = store::accounts(provider.id())?;
    let wanted = params.get("uid").and_then(Value::as_str);
    let account = accounts
        .iter()
        .find(|account| Some(account.uid.as_str()) == wanted)
        .or(accounts.first());
    let catalog = Catalog::load(provider.id());

    let mut unknown = false;
    let empty = Account::default();
    let mut pools: Vec<Value> = provider
        .pools()
        .iter()
        .flat_map(|pool| {
            let mut pulls = account
                .unwrap_or(&empty)
                .pools
                .get(pool.id)
                .cloned()
                .unwrap_or_default();
            for pull in &mut pulls {
                catalog.resolve(pull);
                unknown |= pull
                    .item
                    .as_deref()
                    .is_none_or(|id| catalog.item(id).is_none());
            }
            if provider.id() == "endfield" {
                endfield::views(pulls, pool, &catalog)
            } else {
                vec![stats::view(&pulls, pool, provider, &catalog)]
            }
        })
        .collect();
    if provider.id() == "silver"
        && let Some(account) = account
    {
        pools.extend(silver::numbered_views(account, &catalog));
    }
    if provider.id() != "silver" && account.is_some() && catalog.stale(unknown) {
        refresh_catalog(shared, provider);
    }

    let wording = provider.wording();
    let progress = shared.pulls.progress.lock().unwrap().clone();
    let running = progress
        .as_ref()
        .is_some_and(|state| state["game"] == provider.id());
    Ok(json!({
        "game": provider.id(),
        "script": if shared.demo.is_none() { script::saved(provider.id()) } else { None },
        "name": provider.name(),
        "one": wording.one,
        "many": wording.many,
        "currency": wording.currency,
        "how": wording.how,
        "topRank": provider.top_rank(),
        "uid": account.map(|account| &account.uid),
        "updatedAt": account.map(|account| account.updated_at),
        "accounts": accounts.iter().map(|account| json!({
            "uid": account.uid, "total": account.total(),
        })).collect::<Vec<_>>(),
        "progress": progress,
        "pools": pools,
        "requests": journal::view(provider.id(), running)?,
    }))
}

/// Relit le catalogue en fond ; la page se redessine à la fin.
fn refresh_catalog(shared: &Arc<Shared>, provider: &'static dyn Provider) {
    if shared.demo.is_some() || shared.pulls.refreshing.swap(true, Ordering::SeqCst) {
        return;
    }
    let shared = shared.clone();
    std::thread::spawn(move || {
        let result = Catalog::refresh(provider, &net());
        shared.pulls.refreshing.store(false, Ordering::SeqCst);
        match result {
            Ok(_) => shared.broadcast("games.pulls", json!({ "game": provider.id() })),
            Err(error) => log_line!("catalogue de {} non relu : {error:#}", provider.name()),
        }
    });
}

/// Le catalogue à jour, avant d'enregistrer. Sans réseau, l'ancien : les
/// objets inconnus gardent ce que le jeu en a dit.
fn fresh_catalog(shared: &Shared, provider: &dyn Provider, unknown: bool) -> Catalog {
    let catalog = Catalog::load(provider.id());
    if provider.id() == "silver" || shared.demo.is_some() || !catalog.stale(unknown) {
        return catalog;
    }
    Catalog::refresh(provider, &net()).unwrap_or_else(|error| {
        log_line!("catalogue de {} non relu : {error:#}", provider.name());
        catalog
    })
}

/// Fusionne des invocations dans un compte et l'enregistre.
fn record(
    shared: &Shared,
    game: &str,
    uid: &str,
    mut pools: Vec<(String, Vec<Pull>)>,
    request: &mut Request,
) -> Result<()> {
    let _writing = shared.pulls.writing.lock().unwrap();
    let mut account = store::load(game, uid)?.unwrap_or_else(|| Account {
        game: game.into(),
        uid: uid.into(),
        ..Account::default()
    });
    if game == "silver" {
        silver::reconcile(&mut account, &mut pools);
    }
    let mut counts = std::collections::BTreeMap::<String, Count>::new();
    for (pool, pulls) in pools {
        let read = pulls.len();
        let added = store::merge(account.pools.entry(pool.clone()).or_default(), pulls);
        let count = counts.entry(pool).or_default();
        count.read += read;
        count.added += added;
    }
    account.updated_at = now_ms();
    store::save(&account)?;
    request.pools = counts;
    request.uid = Some(uid.into());
    Ok(())
}

/// Démarre une récupération sur son propre fil. La demande entre au journal
/// avant la première requête, même sans lien.
fn start_fetch(shared: &Arc<Shared>, params: &Value) -> Result<Value> {
    let provider = provider(params)?;
    if shared.demo.is_some() {
        return Err(anyhow!("la récupération est coupée en démonstration"));
    }
    if provider.id() == "silver" && params["link"].as_str().is_none() {
        return Err(anyhow!("{}", provider.wording().how));
    }
    // Un lien collé, ou celui d'une ancienne demande qu'on relance.
    let given = match params.get("request").and_then(Value::as_u64) {
        Some(id) => Some(provider.parse_link(&journal::link(id)?)?),
        None => params
            .get("link")
            .and_then(Value::as_str)
            .map(|text| provider.parse_link(text))
            .transpose()?,
    };
    let full = params["full"].as_bool().unwrap_or(false);
    let skport = provider.id() == "endfield" && given.is_none() && params["source"] == "skport";
    if shared.pulls.running.swap(true, Ordering::SeqCst) {
        return Err(anyhow!("une récupération est déjà en cours"));
    }
    shared.pulls.cancelled.store(false, Ordering::SeqCst);
    *shared.pulls.progress.lock().unwrap() = Some(json!({ "game": provider.id(), "read": 0 }));

    let shared = shared.clone();
    std::thread::spawn(move || {
        let outcome = fetch(&shared, provider, given, full, skport);
        *shared.pulls.progress.lock().unwrap() = None;
        shared.pulls.running.store(false, Ordering::SeqCst);
        let done = match outcome {
            Ok(request) => json!({
                "game": provider.id(),
                "uid": request.uid,
                "status": request.status,
                "error": request.error,
                "added": request.pools.values().map(|count| count.added).sum::<usize>(),
            }),
            Err(error) => {
                log_line!("invocations de {} : {error:#}", provider.name());
                json!({ "game": provider.id(), "status": "failed", "error": format!("{error:#}"), "added": 0 })
            }
        };
        shared.broadcast("games.pulls.done", done);
    });
    Ok(json!({ "started": true }))
}

fn fetch(
    shared: &Shared,
    provider: &'static dyn Provider,
    given: Option<String>,
    full: bool,
    skport: bool,
) -> Result<Request> {
    let source = if provider.id() == "silver" {
        "spt"
    } else if skport {
        "skport"
    } else if given.is_some() {
        "link"
    } else {
        "game"
    };
    let links = match given {
        Some(link) => vec![link],
        None if skport => Vec::new(),
        None => find_links(shared, provider).links,
    };
    let mut request = journal::open(Request {
        game: provider.id().into(),
        at: now_ms(),
        source: source.into(),
        status: "running".into(),
        link: links
            .first()
            .filter(|_| !matches!(provider.id(), "endfield" | "silver"))
            .map(|link| crate::secret::protect(link))
            .transpose()?,
        ..Request::default()
    })?;

    // Le jeton de compte ne passe jamais dans le journal des liens de jeu.
    let result = if skport {
        endfield::login(|| {
            shared.pulls.cancelled.load(Ordering::SeqCst) || shared.stopping.load(Ordering::Relaxed)
        })
        .and_then(|session| read_and_record(shared, provider, &[session], full, &mut request))
    } else {
        read_and_record(shared, provider, &links, full, &mut request)
    };
    if let Err(error) = &result {
        request.error = Some(format!("{error:#}"));
    }
    request.status = match (&request.error, request.pools.is_empty()) {
        (None, _) => "complete",
        (Some(_), false) => "partial",
        (Some(_), true) => "failed",
    }
    .into();
    journal::close(&request)?;
    Ok(request)
}

fn read_and_record(
    shared: &Shared,
    provider: &'static dyn Provider,
    links: &[String],
    full: bool,
    request: &mut Request,
) -> Result<()> {
    if links.is_empty() {
        if provider.id() == "endfield" {
            return Err(anyhow!("aucun lien trouvé dans le cache d’Endfield"));
        }
        return Err(anyhow!("aucun lien trouvé dans les fichiers du jeu"));
    }
    let mut known = Known::new();
    if !full && provider.id() != "silver" {
        for account in store::accounts(provider.id())? {
            let pools = known.entry(account.uid).or_default();
            for (pool, pulls) in account.pools {
                pools.insert(pool, pulls.into_iter().filter_map(|pull| pull.id).collect());
            }
        }
    }

    let mut before = 0;
    let mut current = (String::new(), 0);
    let fetched: Fetched = provider.fetch(links, &known, &net(), &mut |pool, read| {
        if current.0 != pool {
            before += current.1;
            current = (pool.to_string(), 0);
        }
        current.1 = read;
        let name = provider
            .pools()
            .iter()
            .find(|known| known.id == pool)
            .map_or(pool, |known| known.name);
        let progress = json!({ "game": provider.id(), "pool": name, "read": before + read });
        *shared.pulls.progress.lock().unwrap() = Some(progress.clone());
        shared.broadcast("games.pulls.progress", progress);
        !shared.pulls.cancelled.load(Ordering::SeqCst) && !shared.stopping.load(Ordering::Relaxed)
    });

    if let Some(link) = &fetched.link {
        request.link = Some(crate::secret::protect(link)?);
    }
    request.error = fetched.error;
    let mut pools = fetched.pools;
    if pools.is_empty() {
        return Ok(());
    }
    let Some(uid) = fetched.uid else {
        // Un compte sans la moindre invocation : rien à enregistrer.
        return Ok(());
    };
    let unknown = pools
        .iter()
        .flat_map(|(_, pulls)| pulls)
        .any(|pull| pull.item.is_none());
    let catalog = fresh_catalog(shared, provider, unknown);
    for pull in pools.iter_mut().flat_map(|(_, pulls)| pulls) {
        catalog.resolve(pull);
    }
    record(shared, provider.id(), &uid, pools, request)
}

fn import(shared: &Shared, params: &Value) -> Result<Value> {
    let provider = provider(params)?;
    let filter = crate::dialogs::Filter {
        label: "Historiques (JSON)",
        patterns: "*.json",
    };
    let Some(path) = crate::dialogs::open_file("Importer un historique", &[filter]) else {
        return Ok(Value::Null);
    };
    let text = std::fs::read_to_string(&path).context("lecture du fichier")?;
    import_text(shared, provider, &text)
}

fn import_text(shared: &Shared, provider: &'static dyn Provider, text: &str) -> Result<Value> {
    let catalog = fresh_catalog(shared, provider, true);
    let imports = transfer::parse(text, provider.id(), &catalog)?;
    let accounts = store::accounts(provider.id())?;
    let mut selected = None;
    let single = imports.len() == 1;
    let (mut read, mut added) = (0, 0);
    for import in imports {
        // Un fichier sans compte va au seul compte connu.
        let uid = if import.source == "gryphline" && import.uid.is_none() {
            let raw: Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))?;
            endfield::matching_account(&import, raw["server"].as_str().unwrap_or_default(), &accounts)
                .ok_or_else(|| anyhow!("cette sauvegarde ne précise pas le joueur. Récupérez d’abord les tirages avec SKPORT pour reconnaître le compte"))?
        } else {
            match (import.uid, accounts.as_slice()) {
                (Some(uid), _) => uid,
                (None, [only]) => only.uid.clone(),
                _ => {
                    return Err(anyhow!(
                        "ce fichier ne dit pas à quel compte il appartient ; récupérez d’abord l’historique depuis le jeu"
                    ));
                }
            }
        };
        let mut request = journal::open(Request {
            game: provider.id().into(),
            at: now_ms(),
            source: import.source.into(),
            status: "running".into(),
            ..Request::default()
        })?;
        let result = record(shared, provider.id(), &uid, import.pools, &mut request);
        request.status = if result.is_ok() { "complete" } else { "failed" }.into();
        request.error = result.as_ref().err().map(|error| format!("{error:#}"));
        journal::close(&request)?;
        result?;
        if single {
            selected = Some(uid);
        }
        for Count { read: r, added: a } in request.pools.values() {
            read += r;
            added += a;
        }
    }
    shared.broadcast(
        "games.pulls",
        json!({ "game": provider.id(), "uid": selected }),
    );
    Ok(json!({ "read": read, "added": added }))
}

fn export(params: &Value) -> Result<Value> {
    let provider = provider(params)?;
    let mut account = store::load(provider.id(), &string_param(params, "uid")?)?
        .ok_or_else(|| anyhow!("aucun historique à exporter"))?;
    let catalog = Catalog::load(provider.id());
    for pull in account.pools.values_mut().flatten() {
        catalog.resolve(pull);
    }
    let format = string_param(params, "format")?;
    let content = match format.as_str() {
        "uigf" if provider.id() == "genshin" => transfer::to_uigf(&account)?,
        "atelier" => transfer::to_atelier(&account),
        _ => return Err(anyhow!("format inconnu : {format}")),
    };
    let name = format!(
        "{}-{format}-{}.json",
        provider.id(),
        chrono::Local::now().format("%Y-%m-%d")
    );
    let filter = crate::dialogs::Filter {
        label: "JSON",
        patterns: "*.json",
    };
    let Some(path) = crate::dialogs::save_file("Exporter l’historique", filter, &name, "json")
    else {
        return Ok(Value::Null);
    };
    std::fs::write(&path, serde_json::to_vec_pretty(&content)?)
        .with_context(|| format!("écriture de {path}"))?;
    Ok(json!({ "path": path }))
}

/// Les méthodes `pulls.*` du module Jeux.
pub fn dispatch(shared: &Arc<Shared>, method: &str, params: &Value) -> Result<Value> {
    match method {
        "pulls.games" => games(shared),
        "pulls.view" => view(shared, params),
        "pulls.fetch" => start_fetch(shared, params),
        "pulls.cancel" => {
            shared.pulls.cancelled.store(true, Ordering::SeqCst);
            Ok(Value::Null)
        }
        "pulls.link" => {
            let id = params["request"]
                .as_u64()
                .ok_or_else(|| anyhow!("demande manquante"))?;
            Ok(json!(journal::link(id)?))
        }
        "pulls.import" => import(shared, params),
        "pulls.pickScript" | "pulls.runScript" if shared.demo.is_some() => {
            Err(anyhow!("scripts indisponibles en démonstration"))
        }
        "pulls.pickScript" => script::pick(provider(params)?.id()),
        "pulls.runScript" => script::run(provider(params)?.id()),
        "pulls.export" => export(params),
        "pulls.image" => {
            let provider = provider(params)?;
            // Le catalogue est relu à chaque image : quelques centaines d'objets.
            Ok(json!(catalog::image(
                provider,
                &Catalog::load(provider.id()),
                &string_param(params, "item")?,
                &string_param(params, "slot")?,
                &shared.pulls.images,
                shared.demo.is_none(),
            )?))
        }
        "pulls.folder" => {
            let dir = dir()?;
            std::fs::create_dir_all(&dir).context("création du dossier")?;
            crate::shell::open(&dir)?;
            Ok(Value::Null)
        }
        _ => Err(anyhow!("méthode inconnue : {method}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Reprend une vraie sauvegarde de paimon.moe, puis une réponse brute de
    /// l'API, et compare chaque pity à celle que paimon.moe avait calculée.
    /// Écrit dans le dossier des données : lancer une copie de l'exécutable de
    /// test à côté d'un dossier `data`, pour que tout reste dedans.
    #[test]
    #[ignore = "réseau et fichiers personnels"]
    fn a_real_backup_keeps_its_pity() {
        assert!(crate::paths::is_portable(), "un dossier `data` est attendu");
        let file = |name: &str| std::fs::read_to_string(std::env::var(name).unwrap()).unwrap();
        let catalog = Catalog::refresh(&genshin::Genshin, &net()).unwrap();
        let backup = file("ATELIER_PAIMON");
        let import = transfer::parse(&backup, "genshin", &catalog)
            .unwrap()
            .remove(0);
        let mut account = Account {
            game: "genshin".into(),
            uid: import.uid.unwrap(),
            updated_at: now_ms(),
            ..Account::default()
        };
        for (pool, pulls) in import.pools {
            store::merge(account.pools.entry(pool).or_default(), pulls);
        }
        let imported = account.total();

        let raw: Value = serde_json::from_str(&file("ATELIER_API")).unwrap();
        for (pool, rows) in raw["banners"].as_object().unwrap() {
            let text = |value: &Value| value.as_str().unwrap_or("").to_string();
            let mut pulls: Vec<Pull> = rows
                .as_array()
                .unwrap()
                .iter()
                .rev()
                .map(|row| Pull {
                    id: Some(text(&row["id"])),
                    time: text(&row["time"]),
                    name: text(&row["name"]),
                    rank: text(&row["rank_type"]).parse().unwrap(),
                    group: Some(text(&row["gacha_type"])),
                    source: "api".into(),
                    ..Pull::default()
                })
                .collect();
            for pull in &mut pulls {
                catalog.resolve(pull);
                assert!(pull.item.is_some(), "objet inconnu : {}", pull.name);
            }
            store::merge(account.pools.entry(pool.clone()).or_default(), pulls);
        }
        assert_eq!(account.total(), imported, "l'API n'a rien doublé");

        let backup: Value = serde_json::from_str(&backup).unwrap();
        for (key, pool) in [("character-event", 0), ("weapon-event", 1), ("standard", 3)] {
            let pool = &genshin::Genshin.pools()[pool];
            let pulls = &account.pools[pool.id];
            let state = stats::count(pulls, pool, &genshin::Genshin);
            let rows = backup[format!("wish-counter-{key}")]["pulls"]
                .as_array()
                .unwrap();
            assert_eq!(rows.len(), pulls.len());
            for ((row, pull), mark) in rows.iter().zip(pulls).zip(&state.marks) {
                assert_eq!(row["time"], pull.time.as_str());
                if pull.rank > 3 && mark.exact {
                    assert_eq!(row["pity"], mark.pity, "{} {}", pull.name, pull.time);
                }
            }
            println!(
                "{} : {} vœux, pity {} et {}",
                pool.name,
                pulls.len(),
                state.top,
                state.second
            );
        }
        store::save(&account).unwrap();
    }
}
