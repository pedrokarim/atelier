//! Le catalogue des outils de l'assistant.
//!
//! Chaque outil est une requête qu'une page d'Atelier sait déjà faire : il
//! passe par le même `handle()` du module, donc par les mêmes vérifications.
//! Rien ici n'ouvre un fichier, ne lance un programme ni n'appelle le réseau.
//! Un outil absent de cette liste n'existe pas pour le modèle.

use std::sync::OnceLock;

use serde_json::{Map, Value, json};

/// Ce qu'un outil a le droit de faire, et donc ce qu'il demande avant.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    /// Lecture seule : appelé sans demander.
    Read,
    /// Modifie un réglage, réversible : confirmé, sauf « toujours autoriser ».
    Change,
    /// Irréversible : confirmé à chaque fois, sans exception.
    Destructive,
}

impl Level {
    pub fn id(self) -> &'static str {
        match self {
            Level::Read => "read",
            Level::Change => "change",
            Level::Destructive => "destructive",
        }
    }
}

pub struct Tool {
    /// Nom donné au modèle.
    pub name: &'static str,
    /// Module appelé ; « core » pour l'hôte.
    pub module: &'static str,
    pub method: &'static str,
    /// Libellé affiché dans la conversation et sur la carte de confirmation.
    pub label: &'static str,
    /// Description lue par le modèle, en anglais.
    pub description: &'static str,
    pub schema: Value,
    pub level: Level,
    /// Arguments du modèle → paramètres de la requête du module.
    pub prepare: fn(&Value) -> Value,
    /// Réponse du module → ce que lit le modèle (plus court).
    pub shape: fn(&Value, Value) -> Value,
}

fn same(arguments: &Value) -> Value {
    arguments.clone()
}

fn none(_: &Value) -> Value {
    json!({})
}

fn keep(_: &Value, result: Value) -> Value {
    result
}

fn object(properties: Value, required: &[&str]) -> Value {
    json!({
        "type": "object",
        "properties": properties,
        "required": required,
        "additionalProperties": false,
    })
}

fn date_schema() -> Value {
    json!({ "type": "string", "minLength": 10, "maxLength": 10, "description": "Local date, YYYY-MM-DD" })
}

/// Pages que l'assistant peut ouvrir dans la fenêtre principale.
pub const PAGES: &[&str] = &[
    "home",
    "settings",
    "screen-time/today",
    "screen-time/history",
    "screen-time/apps",
    "screen-time/budgets",
    "screen-time/settings",
    "system/overview",
    "system/processes",
    "performance/live",
    "performance/hardware",
    "storage/overview",
    "storage/projects",
    "storage/explore",
    "speech/read",
    "speech/settings",
];

/// Applications du catalogue dont le nom ou le chemin contient la recherche.
fn shape_find_app(arguments: &Value, result: Value) -> Value {
    let query = arguments
        .get("query")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_lowercase();
    let apps = result
        .get("apps")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let mut found: Vec<Value> = apps
        .iter()
        .filter(|(key, info)| {
            let text = |field: &str| {
                info.get(field)
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_lowercase()
            };
            key.to_lowercase().contains(&query)
                || text("name").contains(&query)
                || text("originalName").contains(&query)
        })
        .map(|(key, info)| {
            json!({
                "key": key,
                "name": info.get("name"),
                "hidden": info.get("hidden"),
            })
        })
        .collect();
    let total = found.len();
    found.truncate(15);
    json!({ "matches": found, "total": total })
}

/// La liste des processus, réduite à ce qui sert pour décider ou arrêter.
fn shape_processes(arguments: &Value, result: Value) -> Value {
    let query = arguments
        .get("query")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_lowercase();
    let groups = result
        .get("groups")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut shown: Vec<Value> = groups
        .iter()
        .filter(|group| {
            query.is_empty()
                || ["name", "key", "path"].iter().any(|field| {
                    group
                        .get(*field)
                        .and_then(Value::as_str)
                        .is_some_and(|text| text.to_lowercase().contains(&query))
                })
        })
        .map(|group| {
            let processes: Vec<Value> = group
                .get("processes")
                .and_then(Value::as_array)
                .map(|entries| {
                    entries
                        .iter()
                        .take(25)
                        .map(|entry| {
                            json!({
                                "pid": entry.get("pid"),
                                "started": entry.get("started"),
                                "privateBytes": entry.get("privateBytes"),
                                "windowed": entry.get("windowed"),
                                "protected": entry.get("protected"),
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();
            json!({
                "key": group.get("key"),
                "name": group.get("name"),
                "count": group.get("count"),
                "privateBytes": group.get("privateBytes"),
                "cpu": group.get("cpu"),
                "handles": group.get("handles"),
                "protected": group.get("protected"),
                "processes": processes,
            })
        })
        .collect();
    let total = shown.len();
    shown.truncate(30);
    json!({ "memory": result.get("memory"), "groups": shown, "totalGroups": total })
}

fn prepare_budget(arguments: &Value) -> Value {
    json!({
        "budget": {
            "app": arguments.get("app"),
            "minutes": arguments.get("minutes"),
            "metric": arguments.get("metric").and_then(Value::as_str).unwrap_or("active"),
            "action": arguments.get("action").and_then(Value::as_str).unwrap_or("notify"),
            "enabled": true,
        }
    })
}

fn prepare_key(arguments: &Value) -> Value {
    json!({ "key": arguments.get("app") })
}

fn prepare_range(arguments: &Value) -> Value {
    let mut params = Map::new();
    params.insert(
        "days".into(),
        arguments.get("days").cloned().unwrap_or(json!(7)),
    );
    if let Some(end) = arguments.get("end") {
        params.insert("date".into(), end.clone());
    }
    Value::Object(params)
}

fn prepare_stop(arguments: &Value) -> Value {
    json!({ "targets": arguments.get("targets") })
}

fn build() -> Vec<Tool> {
    vec![
        Tool {
            name: "find_app",
            module: "screen-time",
            method: "catalog",
            label: "Recherche d’une application",
            description: "Find applications known to Atelier by part of their name. Returns catalog keys: every other screen-time tool identifies an app by this key. Ask the user when several apps match.",
            schema: object(
                json!({ "query": { "type": "string", "minLength": 1, "maxLength": 80 } }),
                &["query"],
            ),
            level: Level::Read,
            prepare: none,
            shape: shape_find_app,
        },
        Tool {
            name: "screen_time_day",
            module: "screen-time",
            method: "day",
            label: "Lecture du temps d’écran d’une journée",
            description: "Screen time of one day: total, per-application durations, hours. Defaults to today.",
            schema: object(json!({ "date": date_schema() }), &[]),
            level: Level::Read,
            prepare: same,
            shape: keep,
        },
        Tool {
            name: "screen_time_range",
            module: "screen-time",
            method: "range",
            label: "Lecture de l’historique du temps d’écran",
            description: "Screen time over several days ending on `end` (default today): daily totals and per-application totals.",
            schema: object(
                json!({
                    "days": { "type": "integer", "minimum": 1, "maximum": 366 },
                    "end": date_schema(),
                }),
                &["days"],
            ),
            level: Level::Read,
            prepare: prepare_range,
            shape: keep,
        },
        Tool {
            name: "list_budgets",
            module: "screen-time",
            method: "budgets",
            label: "Lecture des budgets",
            description: "Daily time budgets per application, with today's consumption.",
            schema: object(json!({}), &[]),
            level: Level::Read,
            prepare: none,
            shape: keep,
        },
        Tool {
            name: "set_budget",
            module: "screen-time",
            method: "budget.save",
            label: "Définir un budget",
            description: "Create or replace the daily budget of an application. `metric`: active = foreground time with the user present (default), open = time the app is running. `action`: notify = warn then remind (default), close = warn, grace delay, then close the app.",
            schema: object(
                json!({
                    "app": { "type": "string", "minLength": 1, "description": "Catalog key from find_app" },
                    "minutes": { "type": "integer", "minimum": 1, "maximum": 1440 },
                    "metric": { "enum": ["active", "open"] },
                    "action": { "enum": ["notify", "close"] },
                }),
                &["app", "minutes"],
            ),
            level: Level::Change,
            prepare: prepare_budget,
            shape: keep,
        },
        Tool {
            name: "delete_budget",
            module: "screen-time",
            method: "budget.delete",
            label: "Supprimer un budget",
            description: "Remove the daily budget of an application.",
            schema: object(
                json!({ "app": { "type": "string", "minLength": 1 } }),
                &["app"],
            ),
            level: Level::Change,
            prepare: prepare_key,
            shape: keep,
        },
        Tool {
            name: "extend_budget",
            module: "screen-time",
            method: "extend",
            label: "Accorder du temps en plus",
            description: "Grant today's extra time to an application whose budget is exhausted: the same extension the budget notification offers.",
            schema: object(
                json!({ "app": { "type": "string", "minLength": 1 } }),
                &["app"],
            ),
            level: Level::Change,
            prepare: prepare_key,
            shape: keep,
        },
        Tool {
            name: "pause_tracking",
            module: "screen-time",
            method: "pause",
            label: "Suspendre ou reprendre le suivi",
            description: "Pause (true) or resume (false) screen-time tracking until changed again.",
            schema: object(json!({ "paused": { "type": "boolean" } }), &["paused"]),
            level: Level::Change,
            prepare: same,
            shape: keep,
        },
        Tool {
            name: "memory_overview",
            module: "system",
            method: "overview",
            label: "Lecture de la mémoire",
            description: "Memory use of the computer: breakdown, alerts, suspicious processes, the hungriest applications.",
            schema: object(json!({}), &[]),
            level: Level::Read,
            prepare: none,
            shape: keep,
        },
        Tool {
            name: "list_processes",
            module: "system",
            method: "processes",
            label: "Lecture des processus",
            description: "Running applications with their processes (pid, start time, memory, CPU). Optional filter on name or path. Needed before stop_processes.",
            schema: object(
                json!({ "query": { "type": "string", "maxLength": 80 } }),
                &[],
            ),
            level: Level::Read,
            prepare: none,
            shape: shape_processes,
        },
        Tool {
            name: "stop_processes",
            module: "system",
            method: "terminate",
            label: "Arrêter des processus",
            description: "Terminate processes by pid and start time, as listed by list_processes. Protected Windows and Atelier processes are refused. Unsaved work in them is lost.",
            schema: object(
                json!({
                    "targets": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 50,
                        "items": object(json!({
                            "pid": { "type": "integer", "minimum": 1 },
                            "started": { "type": "integer" },
                        }), &["pid"]),
                    },
                    "app_name": { "type": "string", "maxLength": 120, "description": "Name shown to the user in the confirmation" },
                }),
                &["targets", "app_name"],
            ),
            level: Level::Destructive,
            prepare: prepare_stop,
            shape: keep,
        },
        Tool {
            name: "performance_now",
            module: "performance",
            method: "live",
            label: "Lecture des performances",
            description: "Current CPU, GPU, memory, disk and network load, with what slows the computer down.",
            schema: object(json!({}), &[]),
            level: Level::Read,
            prepare: none,
            shape: keep,
        },
        Tool {
            name: "disk_volumes",
            module: "storage",
            method: "volumes",
            label: "Lecture des disques",
            description: "Disks and their free space.",
            schema: object(json!({}), &[]),
            level: Level::Read,
            prepare: none,
            shape: keep,
        },
        Tool {
            name: "storage_overview",
            module: "storage",
            method: "overview",
            label: "Lecture de l’espace disque",
            description: "What fills the disks: caches and folders that can be emptied, with their size.",
            schema: object(json!({}), &[]),
            level: Level::Read,
            prepare: none,
            shape: keep,
        },
        Tool {
            name: "board_layout",
            module: "core",
            method: "board.get",
            label: "Lecture de l’accueil",
            description: "The widgets on Atelier's home board, in order, with the catalog of every widget that can be placed (id, title, what it shows, allowed sizes) and the grid sizes (columns × rows of cells).",
            schema: object(json!({}), &[]),
            level: Level::Read,
            prepare: none,
            shape: keep,
        },
        Tool {
            name: "arrange_board",
            module: "core",
            method: "board.arrange",
            label: "Nouvelle disposition de l’accueil",
            description: "Replace the home board with these widgets, in reading order. Use only widget ids and sizes from board_layout. Widgets already on the board keep their settings; widgets left out are removed from the board (they stay in the catalog).",
            schema: object(
                json!({
                    "board": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 24,
                        "items": object(json!({
                            "widget": { "type": "string", "minLength": 1, "maxLength": 80 },
                            "size": { "type": "string", "minLength": 1, "maxLength": 4 },
                        }), &["widget", "size"]),
                    },
                }),
                &["board"],
            ),
            level: Level::Change,
            prepare: same,
            shape: keep,
        },
        Tool {
            name: "open_page",
            module: "core",
            method: "open",
            label: "Ouverture d’une page",
            description: "Show a page of Atelier to the user in the main window. For one application's screen-time page, give `app` with page screen-time/app.",
            schema: object(
                json!({
                    "page": { "enum": PAGES.iter().copied().chain(["screen-time/app"]).collect::<Vec<_>>() },
                    "app": { "type": "string", "minLength": 1 },
                }),
                &["page"],
            ),
            level: Level::Read,
            prepare: same,
            shape: keep,
        },
    ]
}

pub fn catalog() -> &'static [Tool] {
    static TOOLS: OnceLock<Vec<Tool>> = OnceLock::new();
    TOOLS.get_or_init(build)
}

pub fn find(name: &str) -> Option<&'static Tool> {
    catalog().iter().find(|tool| tool.name == name)
}

/// Retire ce qui ne sert à rien au modèle (icônes en base64) et coupe ce qui
/// est trop long, pour qu'une réponse ne remplisse pas son contexte.
pub fn trim(value: Value) -> Value {
    fn walk(value: Value) -> Value {
        match value {
            Value::Object(map) => Value::Object(
                map.into_iter()
                    .filter(|(key, _)| key != "icon" && key != "demo")
                    .map(|(key, item)| (key, walk(item)))
                    .collect(),
            ),
            Value::Array(items) => {
                let total = items.len();
                let mut kept: Vec<Value> = items.into_iter().take(40).map(walk).collect();
                if total > 40 {
                    kept.push(json!(format!("… {} autres éléments omis", total - 40)));
                }
                Value::Array(kept)
            }
            Value::String(text) if text.len() > 600 => {
                Value::String(format!("{}…", text.chars().take(300).collect::<String>()))
            }
            other => other,
        }
    }
    walk(value)
}

/// Le texte rendu au modèle, borné à environ 12 000 caractères.
pub fn render(value: &Value) -> String {
    let text = serde_json::to_string(value).unwrap_or_else(|_| "null".into());
    if text.len() <= 12_000 {
        return text;
    }
    let cut: String = text.chars().take(12_000).collect();
    format!("{cut}… [réponse tronquée : demander moins de données]")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_unique_and_valid_for_every_provider() {
        let mut names: Vec<&str> = catalog().iter().map(|tool| tool.name).collect();
        for name in &names {
            assert!(name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'));
            assert!(name.len() <= 64);
        }
        names.sort();
        names.dedup();
        assert_eq!(names.len(), catalog().len());
    }

    #[test]
    fn every_schema_is_a_closed_object() {
        for tool in catalog() {
            assert_eq!(tool.schema["type"], "object", "{}", tool.name);
            assert_eq!(tool.schema["additionalProperties"], false, "{}", tool.name);
        }
    }

    #[test]
    fn find_app_matches_on_name_and_key() {
        let catalog = json!({ "apps": {
            "c:\\steam\\steam.exe": { "name": "Steam", "icon": "data:..." },
            "c:\\discord\\discord.exe": { "name": "Discord" },
        }});
        let found = shape_find_app(&json!({ "query": "STEAM" }), catalog);
        assert_eq!(found["total"], 1);
        assert_eq!(found["matches"][0]["key"], "c:\\steam\\steam.exe");
    }

    #[test]
    fn budgets_get_safe_defaults() {
        let params = prepare_budget(&json!({ "app": "c:\\jeu.exe", "minutes": 90 }));
        assert_eq!(params["budget"]["metric"], "active");
        assert_eq!(params["budget"]["action"], "notify");
        assert_eq!(params["budget"]["enabled"], true);
    }

    #[test]
    fn trim_drops_icons_and_long_lists() {
        let trimmed = trim(json!({ "icon": "x", "list": (0..50).collect::<Vec<_>>() }));
        assert!(trimmed.get("icon").is_none());
        assert_eq!(trimmed["list"].as_array().unwrap().len(), 41);
    }
}
