//! HTTP/1.1 minimal, écrit à la main : une requête par connexion, réponse
//! puis fermeture. Assez pour les pages d'OBS ; rien de plus.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;

use anyhow::{Result, anyhow};

/// Taille au plus de l'en-tête d'une requête.
const HEAD_LIMIT: usize = 16 * 1024;
/// Taille au plus d'un corps (`POST /player/…`).
const BODY_LIMIT: usize = 64 * 1024;

#[derive(Debug, Default)]
pub struct Request {
    pub method: String,
    pub path: String,
    pub query: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Request {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.as_str())
    }

    /// La valeur d'un paramètre de la chaîne de requête, telle quelle.
    pub fn param(&self, name: &str) -> Option<&str> {
        self.query.split('&').find_map(|pair| {
            let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
            (key == name).then_some(value)
        })
    }
}

/// Lit une requête : ligne de requête, en-têtes, corps selon
/// `Content-Length`.
pub fn read(stream: &TcpStream) -> Result<Request> {
    let mut reader = BufReader::new(stream.take((HEAD_LIMIT + BODY_LIMIT) as u64));
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let mut parts = line.split_whitespace();
    let method = parts
        .next()
        .ok_or_else(|| anyhow!("requête vide"))?
        .to_string();
    let target = parts.next().ok_or_else(|| anyhow!("requête sans chemin"))?;
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let mut request = Request {
        method,
        path: path.to_string(),
        query: query.to_string(),
        ..Request::default()
    };

    let mut head = line.len();
    loop {
        let mut line = String::new();
        let read = reader.read_line(&mut line)?;
        head += read;
        if head > HEAD_LIMIT {
            return Err(anyhow!("en-tête trop long"));
        }
        let line = line.trim_end();
        if read == 0 || line.is_empty() {
            break;
        }
        if let Some((key, value)) = line.split_once(':') {
            request
                .headers
                .push((key.trim().to_string(), value.trim().to_string()));
        }
    }

    let length: usize = request
        .header("Content-Length")
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    if length > BODY_LIMIT {
        return Err(anyhow!("corps trop long"));
    }
    request.body = vec![0; length];
    reader.read_exact(&mut request.body)?;
    Ok(request)
}

fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        _ => "Error",
    }
}

/// Une réponse complète, puis la connexion se ferme.
pub fn respond(
    mut stream: &TcpStream,
    status: u16,
    content_type: &str,
    cache: &str,
    body: &[u8],
) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 {status} {}\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {}\r\n\
         Cache-Control: {cache}\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Connection: close\r\n\r\n",
        reason(status),
        body.len()
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()
}

/// Une réponse sans corps utile.
pub fn status(stream: &TcpStream, status: u16) -> std::io::Result<()> {
    let body = if status == 204 { "" } else { reason(status) };
    respond(
        stream,
        status,
        "text/plain; charset=utf-8",
        "no-store",
        body.as_bytes(),
    )
}

/// Le type d'un fichier servi, d'après son extension.
pub fn content_type(name: &str) -> &'static str {
    match name.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}

/// L'hôte et l'origine de la requête sont-ils ceux du serveur local ? Écarte
/// une page web ordinaire qui viserait le port (rebinding DNS, formulaire
/// posté d'ailleurs).
pub fn local(request: &Request, port: u16) -> bool {
    let hosts = [format!("localhost:{port}"), format!("127.0.0.1:{port}")];
    let host_ok = request
        .header("Host")
        .is_some_and(|host| hosts.iter().any(|known| host.eq_ignore_ascii_case(known)));
    let origin_ok = request.header("Origin").is_none_or(|origin| {
        hosts
            .iter()
            .any(|known| origin.eq_ignore_ascii_case(&format!("http://{known}")))
    });
    host_ok && origin_ok
}
