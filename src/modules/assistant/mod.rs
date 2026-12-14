//! Module « Assistant » : piloter Atelier en langage courant.
//!
//! L'assistant ne fait rien qu'une page d'Atelier ne sache déjà faire : ses
//! outils (`tools.rs`) appellent les requêtes des modules, après vérification
//! des arguments. Une modification demande confirmation dans l'interface,
//! sauf si l'utilisateur l'a autorisée une fois pour toutes ; un arrêt de
//! processus la demande toujours. Désactivé, il n'envoie rien nulle part.

mod bridge;
mod config;
mod provider;
mod schema;
mod tools;

use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use anyhow::{Result, anyhow};
use serde::Serialize;
use serde_json::{Value, json};

use crate::ipc::{HostSender, Responder};
use crate::logging::log_line;
use crate::modules::{Module, ModuleContext};

use config::{Config, Provider};
use provider::Cli;
use tools::{Level, Tool};

pub use bridge::run_relay;

pub const ID: &str = "assistant";
/// Délai laissé à l'utilisateur pour confirmer une action.
const CONFIRM_TIMEOUT: Duration = Duration::from_secs(180);
/// Délai de réponse d'un module.
const MODULE_TIMEOUT: Duration = Duration::from_secs(90);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    id: u64,
    /// `user`, `assistant`, `tool`, `error` ou `stopped` (réponse arrêtée).
    kind: &'static str,
    text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    tool: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    level: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    arguments: Option<Value>,
    /// Outil : `waiting` (confirmation), `running`, `done`, `refused`, `failed`.
    #[serde(skip_serializing_if = "Option::is_none")]
    status: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    detail: Option<String>,
    /// Début : envoi du message, ou lancement de l'action (après l'accord).
    at: i64,
    /// Outil fini : durée de l'exécution, en millisecondes.
    #[serde(skip_serializing_if = "Option::is_none")]
    took: Option<i64>,
}

#[derive(Default)]
struct State {
    config: Config,
    entries: Vec<Entry>,
    next_id: u64,
    busy: bool,
    cancel: bool,
    /// Outil en attente de confirmation, et la décision une fois prise.
    waiting: Option<u64>,
    decision: Option<(bool, bool)>,
    /// Historique propre à chaque API, avec ses blocs de réflexion.
    claude_history: Vec<Value>,
    openai_history: Vec<Value>,
    started: Option<Instant>,
}

type Caller = Box<dyn Fn(&Tool, Value) -> Result<Value, String> + Send + Sync>;

struct Inner {
    state: Mutex<State>,
    decided: Condvar,
    host: OnceLock<HostSender>,
    /// Appel d'un module ; remplacé dans les tests.
    caller: Caller,
}

pub struct Assistant {
    inner: Arc<Inner>,
}

fn now_ms() -> i64 {
    chrono::Local::now().timestamp_millis()
}

fn conversation_path() -> Result<std::path::PathBuf> {
    Ok(crate::paths::module_dir(ID)?.join("conversation.json"))
}

/// Le dossier de l'utilisateur, tel qu'il apparaît dans les chemins rendus en
/// JSON (barres doublées) et dans les clés du catalogue (minuscules).
fn profile_forms() -> Vec<(String, &'static str)> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };
    let home = home.display().to_string();
    vec![
        (home.replace('\\', "\\\\"), "%USERPROFILE%"),
        (home, "%USERPROFILE%"),
    ]
}

fn replace_ignoring_case(text: &str, from: &str, to: &str) -> String {
    if from.is_empty() {
        return text.to_string();
    }
    let lower = text.to_lowercase();
    let needle = from.to_lowercase();
    // Les minuscules gardent ici la longueur : chemins Windows en ASCII.
    if lower.len() != text.len() {
        return text.replace(from, to);
    }
    let mut out = String::with_capacity(text.len());
    let mut last = 0;
    for (index, _) in lower.match_indices(&needle) {
        out.push_str(&text[last..index]);
        out.push_str(to);
        last = index + needle.len();
    }
    out.push_str(&text[last..]);
    out
}

fn hide_profile(text: &str) -> String {
    profile_forms()
        .iter()
        .fold(text.to_string(), |text, (from, to)| {
            replace_ignoring_case(&text, from, to)
        })
}

/// Remet le vrai dossier dans les arguments du modèle. Les clés du catalogue
/// sont en minuscules.
fn reveal_profile(value: Value) -> Value {
    let Some(home) = dirs::home_dir() else {
        return value;
    };
    let home = home.display().to_string().to_lowercase();
    match value {
        Value::String(text) => Value::String(replace_ignoring_case(&text, "%USERPROFILE%", &home)),
        Value::Array(items) => Value::Array(items.into_iter().map(reveal_profile).collect()),
        Value::Object(map) => Value::Object(
            map.into_iter()
                .map(|(key, item)| (key, reveal_profile(item)))
                .collect(),
        ),
        other => other,
    }
}

impl Inner {
    fn broadcast(&self) {
        if let Some(host) = self.host.get() {
            host.broadcast("assistant.update", self.snapshot());
        }
    }

    fn snapshot(&self) -> Value {
        let state = self.state.lock().unwrap();
        let config = &state.config;
        json!({
            "enabled": config.enabled,
            "provider": config.provider,
            "claudeModel": config.claude_model,
            "openaiModel": config.openai_model,
            "cliModel": config.cli_model,
            "effort": config.effort,
            "readOnly": config.read_only,
            "hidePaths": config.hide_paths,
            "botShape": config.bot_shape,
            "botMaterial": config.bot_material,
            "alwaysAllow": config.always_allow,
            "hasClaudeKey": config.claude_key.is_some(),
            "hasOpenaiKey": config.openai_key.is_some(),
            "entries": state.entries,
            "busy": state.busy,
            "waiting": state.waiting,
            "startedAt": state.started.map(|started| now_ms() - started.elapsed().as_millis() as i64),
            "tools": tools::catalog().iter().map(|tool| json!({
                "name": tool.name,
                "label": tool.label,
                "level": tool.level.id(),
            })).collect::<Vec<_>>(),
        })
    }

    fn push(&self, entry: Entry) -> u64 {
        let id = {
            let mut state = self.state.lock().unwrap();
            state.next_id += 1;
            let id = state.next_id;
            state.entries.push(Entry { id, ..entry });
            id
        };
        self.broadcast();
        id
    }

    fn update(&self, id: u64, status: &'static str, detail: Option<String>) {
        {
            let mut state = self.state.lock().unwrap();
            if let Some(entry) = state.entries.iter_mut().find(|entry| entry.id == id) {
                // L'action commence après l'accord ; sa durée se compte de là.
                if status == "running" {
                    entry.at = now_ms();
                } else if entry.status == Some("running") {
                    entry.took = Some(now_ms() - entry.at);
                }
                entry.status = Some(status);
                if detail.is_some() {
                    entry.detail = detail;
                }
            }
        }
        self.broadcast();
    }

    fn save_conversation(&self) {
        let entries = self.state.lock().unwrap().entries.clone();
        let result = conversation_path().and_then(|path| {
            crate::paths::write_atomic(&path, &serde_json::to_vec(&entries).unwrap_or_default())
        });
        if let Err(error) = result {
            log_line!("conversation de l'assistant non enregistrée : {error:#}");
        }
    }

    /// Un appel d'outil demandé par le modèle : vérification, confirmation,
    /// exécution. Rend le texte destiné au modèle.
    fn execute(&self, name: &str, arguments: Value) -> Result<String, String> {
        let tool = tools::find(name).ok_or_else(|| format!("outil inconnu : {name}"))?;
        let arguments = if arguments.is_null() {
            json!({})
        } else {
            arguments
        };
        schema::validate(&tool.schema, &arguments)
            .map_err(|error| format!("arguments refusés ({error})"))?;

        let (read_only, allowed, hide_paths) = {
            let state = self.state.lock().unwrap();
            (
                state.config.read_only,
                state.config.always_allow.contains(tool.name),
                state.config.hide_paths,
            )
        };
        let arguments = if hide_paths {
            reveal_profile(arguments)
        } else {
            arguments
        };
        let confirm = match tool.level {
            Level::Read => false,
            Level::Change => !allowed,
            Level::Destructive => true,
        };

        let entry = self.push(Entry {
            id: 0,
            kind: "tool",
            text: tool.label.to_string(),
            tool: Some(tool.name),
            level: Some(tool.level.id()),
            arguments: Some(arguments.clone()),
            status: Some(if confirm { "waiting" } else { "running" }),
            detail: None,
            at: now_ms(),
            took: None,
        });

        if tool.level != Level::Read && read_only {
            self.update(entry, "refused", Some("Mode lecture seule".into()));
            return Err(
                "L'assistant est en lecture seule : cette action est désactivée dans ses réglages."
                    .into(),
            );
        }

        if confirm {
            let (approve, always) = self.wait_decision(entry);
            if !approve {
                self.update(entry, "refused", None);
                return Err("L'utilisateur a refusé cette action.".into());
            }
            if always && tool.level == Level::Change {
                let mut state = self.state.lock().unwrap();
                state.config.always_allow.insert(tool.name.to_string());
                let _ = state.config.save();
            }
            self.update(entry, "running", None);
        }

        let params = (tool.prepare)(&arguments);
        match (self.caller)(tool, params) {
            Ok(result) => {
                if tool.level != Level::Read {
                    log_line!("assistant : {} ({})", tool.label, arguments);
                }
                self.update(entry, "done", None);
                let text = tools::render(&tools::trim((tool.shape)(&arguments, result)));
                Ok(if hide_paths {
                    hide_profile(&text)
                } else {
                    text
                })
            }
            Err(error) => {
                self.update(entry, "failed", Some(error.clone()));
                Err(error)
            }
        }
    }

    fn wait_decision(&self, entry: u64) -> (bool, bool) {
        let mut state = self.state.lock().unwrap();
        state.waiting = Some(entry);
        state.decision = None;
        drop(state);
        self.broadcast();

        let deadline = Instant::now() + CONFIRM_TIMEOUT;
        let mut state = self.state.lock().unwrap();
        while state.decision.is_none() && !state.cancel {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            state = self.decided.wait_timeout(state, left).unwrap().0;
        }
        let decision = state.decision.take().unwrap_or((false, false));
        state.waiting = None;
        decision
    }

    fn decide(&self, entry: u64, approve: bool, always: bool) -> Result<()> {
        let mut state = self.state.lock().unwrap();
        if state.waiting != Some(entry) {
            return Err(anyhow!("cette action n'attend plus de réponse"));
        }
        state.decision = Some((approve, always));
        self.decided.notify_all();
        Ok(())
    }

    /// La conversation en texte, pour une CLI qui démarre sans mémoire.
    fn transcript(&self, message: &str) -> String {
        let state = self.state.lock().unwrap();
        let earlier: Vec<String> = state
            .entries
            .iter()
            .rev()
            .skip(1)
            .filter(|entry| entry.kind == "user" || entry.kind == "assistant")
            .take(16)
            .map(|entry| {
                format!(
                    "{}: {}",
                    if entry.kind == "user" {
                        "User"
                    } else {
                        "Assistant"
                    },
                    entry.text
                )
            })
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        if earlier.is_empty() {
            message.to_string()
        } else {
            format!(
                "Conversation so far:\n{}\n\nNew message from the user:\n{message}",
                earlier.join("\n")
            )
        }
    }

    /// Rejoue la conversation affichée dans l'historique d'une API vide :
    /// après un redémarrage, ou un changement de fournisseur.
    fn seed(history: &mut Vec<Value>, entries: &[Entry]) {
        if !history.is_empty() {
            return;
        }
        for entry in entries.iter().rev().skip(1).rev() {
            match entry.kind {
                "user" => history.push(json!({ "role": "user", "content": entry.text })),
                "assistant" => history.push(json!({ "role": "assistant", "content": entry.text })),
                _ => {}
            }
        }
        // Les rôles alternent, en commençant et en finissant par l'utilisateur
        // et l'assistant : le nouveau message de l'utilisateur suit.
        history.dedup_by(|next, previous| next["role"] == previous["role"]);
        while history
            .first()
            .is_some_and(|item| item["role"] == "assistant")
        {
            history.remove(0);
        }
        if history.last().is_some_and(|item| item["role"] == "user") {
            history.pop();
        }
    }

    fn turn(self: &Arc<Self>, message: String) {
        let started = Instant::now();
        let config = self.state.lock().unwrap().config.clone();
        let inner = self.clone();
        let execute = move |name: &str, arguments: Value| inner.execute(name, arguments);
        let say_inner = self.clone();
        let say = move |text: &str| {
            say_inner.push(Entry {
                id: 0,
                kind: "assistant",
                text: text.to_string(),
                tool: None,
                level: None,
                arguments: None,
                status: None,
                detail: None,
                at: now_ms(),
                took: None,
            });
        };
        let cancel_inner = self.clone();
        let cancelled = move || cancel_inner.state.lock().unwrap().cancel;

        let outcome: Result<String> = match config.provider {
            Provider::ClaudeApi | Provider::OpenaiApi => (|| {
                let key = config.key(config.provider)?;
                let mut history = {
                    let mut state = self.state.lock().unwrap();
                    let entries = state.entries.clone();
                    let history = if config.provider == Provider::ClaudeApi {
                        &mut state.claude_history
                    } else {
                        &mut state.openai_history
                    };
                    Self::seed(history, &entries);
                    std::mem::take(history)
                };
                let result = if config.provider == Provider::ClaudeApi {
                    provider::claude_api(
                        &config,
                        &key,
                        &mut history,
                        message.clone(),
                        &execute,
                        &say,
                        &cancelled,
                    )
                } else {
                    provider::openai_api(
                        &config,
                        &key,
                        &mut history,
                        message.clone(),
                        &execute,
                        &say,
                        &cancelled,
                    )
                };
                let mut state = self.state.lock().unwrap();
                if result.is_ok() {
                    if config.provider == Provider::ClaudeApi {
                        state.claude_history = history;
                    } else {
                        state.openai_history = history;
                    }
                }
                result
            })(),
            Provider::ClaudeCli | Provider::CodexCli => (|| {
                let cli = if config.provider == Provider::ClaudeCli {
                    Cli::Claude
                } else {
                    Cli::Codex
                };
                let executor: bridge::Executor = {
                    let inner = self.clone();
                    Arc::new(move |name: &str, arguments: Value| {
                        inner.execute(name, arguments).map(Value::String)
                    })
                };
                let bridge = bridge::Bridge::start(provider::tool_list_for_mcp(), executor)?;
                let workdir = crate::paths::module_dir(ID)?.join("cli");
                let prompt = self.transcript(&message);
                provider::cli(cli, &config, &workdir, &bridge, &prompt, &cancelled)
            })(),
        };

        let elapsed = started.elapsed().as_secs();
        match outcome {
            Ok(text) if !text.trim().is_empty() => say(&text),
            Ok(_) => {}
            Err(error) => {
                let cancelled = self.state.lock().unwrap().cancel;
                self.push(Entry {
                    id: 0,
                    kind: if cancelled { "stopped" } else { "error" },
                    text: if cancelled {
                        "Réponse arrêtée.".into()
                    } else {
                        format!("{error:#}")
                    },
                    tool: None,
                    level: None,
                    arguments: None,
                    status: None,
                    detail: None,
                    at: now_ms(),
                    took: None,
                });
                if !cancelled {
                    log_line!("assistant : échec après {elapsed} s : {error:#}");
                }
            }
        }

        {
            let mut state = self.state.lock().unwrap();
            state.busy = false;
            state.cancel = false;
            state.started = None;
        }
        self.save_conversation();
        self.broadcast();
    }

    fn send(self: &Arc<Self>, text: &str, context: &str) -> Result<()> {
        let text = text.trim();
        if text.is_empty() {
            return Err(anyhow!("message vide"));
        }
        if text.chars().count() > 4000 {
            return Err(anyhow!("message trop long (4 000 caractères au plus)"));
        }
        {
            let mut state = self.state.lock().unwrap();
            if !state.config.enabled {
                return Err(anyhow!(
                    "l'assistant est désactivé : l'activer dans ses réglages"
                ));
            }
            if state.busy {
                return Err(anyhow!("une réponse est déjà en cours"));
            }
            state.busy = true;
            state.cancel = false;
            state.started = Some(Instant::now());
        }
        self.push(Entry {
            id: 0,
            kind: "user",
            text: text.to_string(),
            tool: None,
            level: None,
            arguments: None,
            status: None,
            detail: None,
            at: now_ms(),
            took: None,
        });

        let hide = self.state.lock().unwrap().config.hide_paths;
        let now = chrono::Local::now().format("%A %Y-%m-%d %H:%M");
        let context = if context.trim().is_empty() {
            "Atelier main window"
        } else {
            context.trim()
        };
        let mut message = format!("[{now}; page open: {context}]\n{text}");
        if hide {
            message = hide_profile(&message);
        }
        let inner = self.clone();
        std::thread::spawn(move || inner.turn(message));
        Ok(())
    }

    fn save_settings(&self, params: &Value) -> Result<()> {
        let mut state = self.state.lock().unwrap();
        // La mascotte se change même pendant une réponse : elle ne touche pas à l'échange.
        let look_only = params.as_object().is_some_and(|map| {
            map.keys()
                .all(|key| key == "botShape" || key == "botMaterial")
        });
        if state.busy && !look_only {
            return Err(anyhow!("attendre la fin de la réponse en cours"));
        }
        let mut config = state.config.clone();
        let text = |name: &str| {
            params
                .get(name)
                .and_then(Value::as_str)
                .map(|value| value.trim().to_string())
        };
        let flag = |name: &str| params.get(name).and_then(Value::as_bool);

        if let Some(enabled) = flag("enabled") {
            config.enabled = enabled;
        }
        if let Some(value) = params.get("provider") {
            config.provider = serde_json::from_value(value.clone())
                .map_err(|_| anyhow!("branchement inconnu"))?;
        }
        if let Some(model) = text("claudeModel") {
            config.claude_model = if model.is_empty() {
                Config::default().claude_model
            } else {
                model
            };
        }
        if let Some(model) = text("openaiModel") {
            config.openai_model = model;
        }
        if let Some(model) = text("cliModel") {
            config.cli_model = model;
        }
        if let Some(effort) = text("effort") {
            if !["low", "medium", "high"].contains(&effort.as_str()) {
                return Err(anyhow!("niveau d'effort inconnu"));
            }
            config.effort = effort;
        }
        if let Some(read_only) = flag("readOnly") {
            config.read_only = read_only;
        }
        if let Some(hide) = flag("hidePaths") {
            config.hide_paths = hide;
        }
        if let Some(shape) = text("botShape") {
            if !config::BOT_SHAPES.contains(&shape.as_str()) {
                return Err(anyhow!("forme de mascotte inconnue"));
            }
            config.bot_shape = shape;
        }
        if let Some(material) = text("botMaterial") {
            if !config::BOT_MATERIALS.contains(&material.as_str()) {
                return Err(anyhow!("matière de mascotte inconnue"));
            }
            config.bot_material = material;
        }
        if let Some(allowed) = params.get("alwaysAllow").and_then(Value::as_array) {
            config.always_allow = allowed
                .iter()
                .filter_map(Value::as_str)
                .filter(|name| tools::find(name).is_some_and(|tool| tool.level == Level::Change))
                .map(str::to_string)
                .collect();
        }
        for (field, provider) in [
            ("claudeKey", Provider::ClaudeApi),
            ("openaiKey", Provider::OpenaiApi),
        ] {
            if let Some(key) = text(field) {
                let stored = if key.is_empty() {
                    None
                } else {
                    Some(config::secret::protect(&key)?)
                };
                match provider {
                    Provider::ClaudeApi => config.claude_key = stored,
                    _ => config.openai_key = stored,
                }
            }
        }

        if config.provider != state.config.provider {
            state.claude_history.clear();
            state.openai_history.clear();
        }
        config.save()?;
        state.config = config;
        Ok(())
    }

    fn clear(&self) -> Result<()> {
        let mut state = self.state.lock().unwrap();
        if state.busy {
            return Err(anyhow!("attendre la fin de la réponse en cours"));
        }
        state.entries.clear();
        state.claude_history.clear();
        state.openai_history.clear();
        drop(state);
        self.save_conversation();
        Ok(())
    }
}

/// Appel réel : l'hôte pour « core », sinon le module, par son `handle()`.
fn call_module(host: &OnceLock<HostSender>, tool: &Tool, params: Value) -> Result<Value, String> {
    if tool.module == "core" && tool.method == "open" {
        let page = params.get("page").and_then(Value::as_str).unwrap_or("home");
        let route = match params.get("app").and_then(Value::as_str) {
            Some(key) if page == "screen-time/app" => {
                let encoded: String = key
                    .bytes()
                    .map(|byte| match byte {
                        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => {
                            (byte as char).to_string()
                        }
                        _ => format!("%{byte:02X}"),
                    })
                    .collect();
                format!("screen-time/app?key={encoded}")
            }
            _ => page.to_string(),
        };
        let host = host.get().ok_or("Atelier n'est pas prêt")?;
        host.open(&route);
        return Ok(json!({ "opened": route }));
    }

    if tool.module == "core" {
        let host = host.get().ok_or("Atelier n'est pas prêt")?;
        return host.call(tool.method, params, MODULE_TIMEOUT);
    }

    let module = crate::app::modules()
        .iter()
        .find(|module| module.id() == tool.module)
        .ok_or_else(|| format!("module {} absent", tool.module))?;
    let (responder, answer) = Responder::channel();
    module.handle(tool.method, params, responder);
    answer
        .recv_timeout(MODULE_TIMEOUT)
        .map_err(|_| "le module n'a pas répondu à temps".to_string())?
}

impl Assistant {
    pub fn new() -> Self {
        let host = OnceLock::new();
        let entries: Vec<Value> = conversation_path()
            .ok()
            .and_then(|path| std::fs::read(path).ok())
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let mut state = State {
            config: Config::load(),
            ..State::default()
        };
        // La conversation enregistrée revient en texte seul.
        for value in entries {
            let kind = match value.get("kind").and_then(Value::as_str) {
                Some("user") => "user",
                Some("assistant") => "assistant",
                Some("error") => "error",
                Some("stopped") => "stopped",
                _ => continue,
            };
            state.next_id += 1;
            state.entries.push(Entry {
                id: state.next_id,
                kind,
                text: value
                    .get("text")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
                tool: None,
                level: None,
                arguments: None,
                status: None,
                detail: None,
                at: value.get("at").and_then(Value::as_i64).unwrap_or_default(),
                took: None,
            });
        }

        let inner = Arc::new_cyclic(|weak: &std::sync::Weak<Inner>| {
            let weak = weak.clone();
            Inner {
                state: Mutex::new(state),
                decided: Condvar::new(),
                host,
                caller: Box::new(move |tool, params| {
                    let inner = weak.upgrade().ok_or("Atelier se ferme")?;
                    call_module(&inner.host, tool, params)
                }),
            }
        });
        Self { inner }
    }
}

impl Module for Assistant {
    fn id(&self) -> &'static str {
        ID
    }

    fn script(&self) -> &'static str {
        crate::ui_files!(
            "modules/assistant/setup.js",
            "modules/assistant/mascot.js",
            "modules/assistant/detect.js",
            "modules/assistant/activity.js",
            "modules/assistant/markdown.js",
            "modules/assistant/conversation.js",
            "modules/assistant/thread.js",
            "modules/assistant/pages/chat.js",
            "modules/assistant/pages/settings.js",
            "modules/assistant/panel.js",
            "modules/assistant/module.js",
        )
    }

    fn style(&self) -> &'static str {
        crate::ui_files!("modules/assistant/style.css")
    }

    fn start(&self, context: ModuleContext) {
        let _ = self.inner.host.set(context.host);
    }

    fn handle(&self, method: &str, params: Value, reply: Responder) {
        let inner = &self.inner;
        match method {
            "state" => reply.ok(inner.snapshot()),
            "detect" => {
                // `--version` peut prendre quelques secondes : hors du fil de l'interface.
                std::thread::spawn(move || {
                    reply.ok(json!({
                        "claude": provider::version(Cli::Claude),
                        "codex": provider::version(Cli::Codex),
                        "codexModel": config::codex_default_model(),
                    }));
                });
            }
            "send" => {
                let text = params
                    .get("text")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let context = params
                    .get("context")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                reply.result(inner.send(text, context).map(|_| inner.snapshot()));
            }
            "confirm" => {
                let entry = params
                    .get("entry")
                    .and_then(Value::as_u64)
                    .unwrap_or_default();
                let approve = params
                    .get("approve")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
                let always = params
                    .get("always")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
                reply.result(inner.decide(entry, approve, always).map(|_| Value::Null));
            }
            "cancel" => {
                {
                    let mut state = inner.state.lock().unwrap();
                    if state.busy {
                        state.cancel = true;
                    }
                }
                inner.decided.notify_all();
                reply.ok(Value::Null);
            }
            "clear" => {
                let result = inner.clear();
                inner.broadcast();
                reply.result(result.map(|_| inner.snapshot()));
            }
            "settings.save" => {
                let result = inner.save_settings(&params);
                inner.broadcast();
                reply.result(result.map(|_| inner.snapshot()));
            }
            _ => reply.err(format!("méthode inconnue : {method}")),
        }
    }

    fn stop(&self) {
        let mut state = self.inner.state.lock().unwrap();
        state.cancel = true;
        self.inner.decided.notify_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn inner(config: Config) -> Arc<Inner> {
        Arc::new(Inner {
            state: Mutex::new(State {
                config,
                ..State::default()
            }),
            decided: Condvar::new(),
            host: OnceLock::new(),
            caller: Box::new(|tool, params| Ok(json!({ "called": tool.name, "params": params }))),
        })
    }

    #[test]
    fn reads_run_without_confirmation() {
        let inner = inner(Config::default());
        let text = inner.execute("list_budgets", json!({})).unwrap();
        assert!(text.contains("list_budgets"));
        assert_eq!(inner.state.lock().unwrap().entries[0].status, Some("done"));
    }

    #[test]
    fn invalid_arguments_never_reach_a_module() {
        let inner = inner(Config::default());
        assert!(
            inner
                .execute("set_budget", json!({ "app": "x", "minutes": 0 }))
                .is_err()
        );
        assert!(
            inner
                .execute(
                    "set_budget",
                    json!({ "app": "x", "minutes": 5, "path": "c:\\" })
                )
                .is_err()
        );
        assert!(inner.execute("delete_everything", json!({})).is_err());
        assert!(inner.state.lock().unwrap().entries.is_empty());
    }

    #[test]
    fn mascot_changes_during_an_answer() {
        let inner = inner(Config::default());
        inner.state.lock().unwrap().busy = true;
        assert!(
            inner
                .save_settings(&json!({ "botShape": "cat", "botMaterial": "plastic" }))
                .is_ok()
        );
        assert!(inner.save_settings(&json!({ "enabled": true })).is_err());
        inner.state.lock().unwrap().busy = false;
        assert!(
            inner
                .save_settings(&json!({ "botShape": "dragon" }))
                .is_err()
        );
        let state = inner.state.lock().unwrap();
        assert_eq!(state.config.bot_shape, "cat");
        assert_eq!(state.config.bot_material, "plastic");
    }

    #[test]
    fn read_only_refuses_changes() {
        let inner = inner(Config {
            read_only: true,
            ..Config::default()
        });
        let error = inner
            .execute("pause_tracking", json!({ "paused": true }))
            .unwrap_err();
        assert!(error.contains("lecture seule"));
        assert_eq!(
            inner.state.lock().unwrap().entries[0].status,
            Some("refused")
        );
    }

    #[test]
    fn changes_wait_for_the_user() {
        let inner = inner(Config::default());
        let worker = {
            let inner = inner.clone();
            std::thread::spawn(move || {
                inner.execute("set_budget", json!({ "app": "c:\\jeu.exe", "minutes": 60 }))
            })
        };
        let entry = loop {
            if let Some(entry) = inner.state.lock().unwrap().waiting {
                break entry;
            }
            std::thread::sleep(Duration::from_millis(10));
        };
        inner.decide(entry, true, true).unwrap();
        let text = worker.join().unwrap().unwrap();
        assert!(text.contains("\"budget\""));
        // « Toujours autoriser » : le budget suivant passe sans attendre.
        assert!(
            inner
                .state
                .lock()
                .unwrap()
                .config
                .always_allow
                .contains("set_budget")
        );
        assert!(
            inner
                .execute("set_budget", json!({ "app": "c:\\jeu.exe", "minutes": 30 }))
                .is_ok()
        );
    }

    #[test]
    fn refusal_and_destructive_actions() {
        let mut config = Config::default();
        config.always_allow.insert("stop_processes".into());
        let inner = inner(config);
        let worker = {
            let inner = inner.clone();
            std::thread::spawn(move || {
                inner.execute(
                    "stop_processes",
                    json!({ "targets": [{ "pid": 42 }], "app_name": "adb" }),
                )
            })
        };
        // Un arrêt demande toujours, même « toujours autorisé ».
        let entry = loop {
            if let Some(entry) = inner.state.lock().unwrap().waiting {
                break entry;
            }
            std::thread::sleep(Duration::from_millis(10));
        };
        inner.decide(entry, false, false).unwrap();
        assert!(worker.join().unwrap().unwrap_err().contains("refusé"));
    }

    #[test]
    fn profile_folder_is_hidden_then_restored() {
        let Some(home) = dirs::home_dir() else { return };
        let key = format!("{}\\jeux\\jeu.exe", home.display()).to_lowercase();
        let rendered = serde_json::to_string(&json!({ "key": key })).unwrap();
        let hidden = hide_profile(&rendered);
        assert!(hidden.contains("%USERPROFILE%"), "{hidden}");
        let back: Value = serde_json::from_str(&hidden).unwrap();
        assert_eq!(reveal_profile(back)["key"], key);
    }

    #[test]
    fn seeded_history_alternates_roles() {
        let entry = |kind: &'static str, text: &str| Entry {
            id: 0,
            kind,
            text: text.into(),
            tool: None,
            level: None,
            arguments: None,
            status: None,
            detail: None,
            at: 0,
            took: None,
        };
        let entries = vec![
            entry("assistant", "x"),
            entry("user", "a"),
            entry("user", "b"),
            entry("assistant", "c"),
            entry("user", "d"),
            entry("user", "now"),
        ];
        let mut history = Vec::new();
        Inner::seed(&mut history, &entries);
        let roles: Vec<&str> = history
            .iter()
            .map(|item| item["role"].as_str().unwrap())
            .collect();
        assert_eq!(roles, ["user", "assistant"]);
    }
}
