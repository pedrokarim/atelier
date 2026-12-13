//! Le pont MCP qui donne les outils d'Atelier à Claude Code et à Codex.
//!
//! ```text
//! CLI --stdio MCP--> atelier.exe --mcp-bridge <port> --TCP 127.0.0.1--> Atelier en cours
//! ```
//!
//! Le second processus ne sait rien faire : il relaie. L'Atelier en cours
//! applique les mêmes vérifications qu'en mode API (schéma, niveau,
//! confirmation). Le port n'écoute que sur la boucle locale, le temps d'une
//! réponse, et chaque appel doit porter le jeton de cette réponse.

use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::JoinHandle;
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use serde_json::{Value, json};

/// Variable d'environnement qui porte le jeton jusqu'au processus relais.
pub const TOKEN_VARIABLE: &str = "ATELIER_BRIDGE_TOKEN";

pub type Executor = Arc<dyn Fn(&str, Value) -> Result<Value, String> + Send + Sync>;

/// Jeton aléatoire, tiré par le générateur du système.
pub fn random_token() -> String {
    use windows::Win32::Security::Cryptography::{
        BCRYPT_USE_SYSTEM_PREFERRED_RNG, BCryptGenRandom,
    };
    let mut bytes = [0u8; 24];
    let status = unsafe { BCryptGenRandom(None, &mut bytes, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    if status.is_err() {
        // Repli improbable : l'horloge et l'adresse du tampon.
        let seed = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|elapsed| elapsed.as_nanos())
            .unwrap_or_default()
            ^ (bytes.as_ptr() as u128);
        bytes[..16].copy_from_slice(&seed.to_le_bytes());
    }
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Le côté « Atelier en cours » : écoute le temps d'une réponse.
pub struct Bridge {
    pub port: u16,
    pub token: String,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Bridge {
    pub fn start(tools: Value, execute: Executor) -> Result<Bridge> {
        let listener = TcpListener::bind(("127.0.0.1", 0)).context("ouverture du pont local")?;
        let port = listener.local_addr()?.port();
        let token = random_token();
        let stop = Arc::new(AtomicBool::new(false));

        let thread = {
            let token = token.clone();
            let stop = stop.clone();
            std::thread::spawn(move || {
                for stream in listener.incoming() {
                    if stop.load(Ordering::SeqCst) {
                        break;
                    }
                    let Ok(stream) = stream else { continue };
                    let token = token.clone();
                    let tools = tools.clone();
                    let execute = execute.clone();
                    std::thread::spawn(move || {
                        let _ = serve(stream, &token, &tools, &execute);
                    });
                }
            })
        };

        Ok(Bridge {
            port,
            token,
            stop,
            thread: Some(thread),
        })
    }
}

impl Drop for Bridge {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        // Débloque `accept`.
        let _ = TcpStream::connect(("127.0.0.1", self.port));
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn serve(stream: TcpStream, token: &str, tools: &Value, execute: &Executor) -> Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let request: Value = serde_json::from_str(&line)?;

    let reply = if request.get("token").and_then(Value::as_str) != Some(token) {
        json!({ "ok": false, "error": "jeton refusé" })
    } else {
        match request.get("op").and_then(Value::as_str) {
            Some("list") => json!({ "ok": true, "result": tools }),
            Some("call") => {
                let name = request
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let arguments = request
                    .get("arguments")
                    .cloned()
                    .unwrap_or_else(|| json!({}));
                match execute(name, arguments) {
                    Ok(result) => json!({ "ok": true, "result": result }),
                    Err(error) => json!({ "ok": false, "error": error }),
                }
            }
            _ => json!({ "ok": false, "error": "opération inconnue" }),
        }
    };

    let mut stream = stream;
    writeln!(stream, "{reply}")?;
    Ok(())
}

/* --- Le processus relais, lancé par la CLI ------------------------------- */

fn ask(port: u16, token: &str, request: Value) -> Result<Value, String> {
    let mut request = request;
    request["token"] = json!(token);
    let mut stream = TcpStream::connect(("127.0.0.1", port))
        .map_err(|_| "Atelier ne répond plus".to_string())?;
    writeln!(stream, "{request}").map_err(|error| error.to_string())?;
    let mut line = String::new();
    BufReader::new(stream)
        .read_line(&mut line)
        .map_err(|error| error.to_string())?;
    let reply: Value = serde_json::from_str(&line).map_err(|error| error.to_string())?;
    if reply.get("ok") == Some(&Value::Bool(true)) {
        Ok(reply.get("result").cloned().unwrap_or(Value::Null))
    } else {
        Err(reply
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("erreur inconnue")
            .to_string())
    }
}

const PROTOCOLS: &[&str] = &["2025-06-18", "2025-03-26", "2024-11-05"];

/// Répond à un message JSON-RPC ; `None` pour une notification.
fn answer(port: u16, token: &str, message: &Value) -> Option<Value> {
    let id = message.get("id")?.clone();
    let method = message
        .get("method")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let params = message.get("params").cloned().unwrap_or(Value::Null);

    let result = match method {
        "initialize" => {
            let asked = params.get("protocolVersion").and_then(Value::as_str);
            let version = asked
                .filter(|version| PROTOCOLS.contains(version))
                .unwrap_or(PROTOCOLS[0]);
            Ok(json!({
                "protocolVersion": version,
                "capabilities": { "tools": {} },
                "serverInfo": { "name": "atelier", "version": env!("CARGO_PKG_VERSION") },
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => ask(port, token, json!({ "op": "list" }))
            .map(|tools| json!({ "tools": tools }))
            .map_err(|error| (-32603, error)),
        "tools/call" => {
            let name = params
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let arguments = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            let outcome = ask(
                port,
                token,
                json!({ "op": "call", "name": name, "arguments": arguments }),
            );
            Ok(match outcome {
                Ok(result) => json!({
                    "content": [{ "type": "text", "text": result.as_str().map(str::to_string).unwrap_or_else(|| result.to_string()) }],
                    "isError": false,
                }),
                Err(error) => json!({
                    "content": [{ "type": "text", "text": error }],
                    "isError": true,
                }),
            })
        }
        _ => Err((-32601, format!("méthode inconnue : {method}"))),
    };

    Some(match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err((code, message)) => {
            json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
        }
    })
}

/// `atelier.exe --mcp-bridge <port>` : serveur MCP sur l'entrée et la sortie
/// standard, une ligne JSON par message.
pub fn run_relay(port: &str) -> Result<()> {
    let port: u16 = port.parse().map_err(|_| anyhow!("port invalide"))?;
    let token = std::env::var(TOKEN_VARIABLE).map_err(|_| anyhow!("jeton absent"))?;
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let Ok(message) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if let Some(reply) = answer(port, &token, &message) {
            writeln!(stdout, "{reply}")?;
            stdout.flush()?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relays_calls_and_refuses_a_wrong_token() {
        let execute: Executor = Arc::new(|name: &str, arguments: Value| {
            if name == "echo" {
                Ok(json!(arguments["text"].as_str().unwrap_or_default()))
            } else {
                Err("outil inconnu".into())
            }
        });
        let bridge = Bridge::start(json!([{ "name": "echo" }]), execute).unwrap();

        let listed = answer(
            bridge.port,
            &bridge.token,
            &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }),
        )
        .unwrap();
        assert_eq!(listed["result"]["tools"][0]["name"], "echo");

        let called = answer(
            bridge.port,
            &bridge.token,
            &json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": { "name": "echo", "arguments": { "text": "bonjour" } } }),
        )
        .unwrap();
        assert_eq!(called["result"]["content"][0]["text"], "bonjour");
        assert_eq!(called["result"]["isError"], false);

        let refused = answer(
            bridge.port,
            "mauvais",
            &json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/list" }),
        )
        .unwrap();
        assert!(refused.get("error").is_some());

        assert!(
            answer(
                bridge.port,
                &bridge.token,
                &json!({ "jsonrpc": "2.0", "method": "notifications/initialized" })
            )
            .is_none()
        );
    }
}
