//! Requêtes HTTPS, par WinHTTP : la pile réseau de Windows, avec ses
//! certificats et son proxy. Aucune dépendance de plus dans le binaire.
//!
//! La WebSocket (`crate::websocket`) part de la même requête ouverte
//! (`Opened`) et ferme ses poignées par le même `Handle`.

use std::ffi::c_void;

use anyhow::{Result, anyhow};
use windows::Win32::Networking::WinHttp::{
    INTERNET_DEFAULT_HTTPS_PORT, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_FLAG_SECURE,
    WINHTTP_OPTION_REDIRECT_POLICY, WINHTTP_OPTION_REDIRECT_POLICY_NEVER,
    WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE, WinHttpCloseHandle, WinHttpConnect,
    WinHttpOpen, WinHttpOpenRequest, WinHttpQueryDataAvailable, WinHttpQueryHeaders,
    WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption,
    WinHttpSetTimeouts,
};
use windows::core::PCWSTR;

use crate::to_wide;

/// Délais de résolution, connexion, envoi et réception, en millisecondes.
pub const TIMEOUT_MS: i32 = 30_000;

/// Poignée WinHTTP fermée quoi qu'il arrive.
pub struct Handle(pub *mut c_void);

impl Handle {
    pub fn new(raw: *mut c_void, what: &str) -> Result<Handle> {
        if raw.is_null() {
            Err(anyhow!(
                "{what} impossible ({})",
                windows::core::Error::from_thread()
            ))
        } else {
            Ok(Handle(raw))
        }
    }
}

impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            let _ = WinHttpCloseHandle(self.0);
        }
    }
}

/// Session, connexion et requête HTTPS prêtes à partir. Les champs se
/// ferment dans l'ordre de leur déclaration : la requête d'abord.
pub struct Opened {
    pub request: Handle,
    pub connection: Handle,
    pub session: Handle,
}

impl Opened {
    /// Prépare une requête `verb` vers `https://host:port/path`. `timeout_ms`
    /// borne l'envoi et la réception ; la résolution et la connexion ont
    /// `TIMEOUT_MS`.
    pub fn new(verb: &str, host: &str, port: u16, path: &str, timeout_ms: i32) -> Result<Opened> {
        let agent = to_wide(&format!("Atelier/{}", env!("CARGO_PKG_VERSION")));
        let host_wide = to_wide(host);
        let path_wide = to_wide(path);
        let verb = to_wide(verb);

        unsafe {
            let session = Handle::new(
                WinHttpOpen(
                    PCWSTR(agent.as_ptr()),
                    WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
                    PCWSTR::null(),
                    PCWSTR::null(),
                    0,
                ),
                "ouverture de la session réseau",
            )?;
            WinHttpSetTimeouts(session.0, TIMEOUT_MS, TIMEOUT_MS, timeout_ms, timeout_ms)?;

            let connection = Handle::new(
                WinHttpConnect(session.0, PCWSTR(host_wide.as_ptr()), port, 0),
                "connexion",
            )?;

            let request = Handle::new(
                WinHttpOpenRequest(
                    connection.0,
                    PCWSTR(verb.as_ptr()),
                    PCWSTR(path_wide.as_ptr()),
                    PCWSTR::null(),
                    PCWSTR::null(),
                    std::ptr::null(),
                    WINHTTP_FLAG_SECURE,
                ),
                "préparation de la requête",
            )?;

            Ok(Opened {
                request,
                connection,
                session,
            })
        }
    }
}

/// Code HTTP de la réponse reçue par une requête.
pub fn status(request: &Handle) -> Result<u32> {
    let mut status = 0u32;
    let mut size = size_of::<u32>() as u32;
    unsafe {
        WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some(&mut status as *mut u32 as *mut c_void),
            &mut size,
            std::ptr::null_mut(),
        )?;
    }
    Ok(status)
}

/// Sépare `https://hôte/chemin` en hôte et chemin. Seul HTTPS est accepté.
fn split_url(url: &str) -> Result<(&str, &str)> {
    let rest = url
        .strip_prefix("https://")
        .ok_or_else(|| anyhow!("adresse non sécurisée refusée : {url}"))?;
    Ok(match rest.find('/') {
        Some(index) => (&rest[..index], &rest[index..]),
        None => (rest, "/"),
    })
}

/// Télécharge `url` en entier, redirections suivies. Au-delà de `limit`
/// octets, la réponse est refusée.
pub fn get(url: &str, accept: &str, limit: usize) -> Result<Vec<u8>> {
    get_with(url, "", accept, limit)
}

/// Comme `get`, avec des en-têtes en plus (`Nom: valeur\r\n` chacun).
pub fn get_with(url: &str, headers: &str, accept: &str, limit: usize) -> Result<Vec<u8>> {
    download(url, headers, accept, limit, true)
}

/// Une adresse qui contient une clé ne doit pas suivre de redirection.
pub fn get_direct(url: &str, accept: &str, limit: usize) -> Result<Vec<u8>> {
    download(url, "", accept, limit, false)
}

/// Envoie les en-têtes uniquement au serveur demandé.
pub fn get_direct_with(url: &str, headers: &str, limit: usize) -> Result<Response> {
    send_request("GET", url, headers, None, limit, TIMEOUT_MS, false)
}

fn download(
    url: &str,
    headers: &str,
    accept: &str,
    limit: usize,
    redirect: bool,
) -> Result<Vec<u8>> {
    let host = split_url(url)?.0.to_string();
    let response = send_request(
        "GET",
        url,
        &format!("Accept: {accept}\r\n{headers}"),
        None,
        limit,
        TIMEOUT_MS,
        redirect,
    )?;
    if response.status != 200 {
        return Err(anyhow!("{host} a répondu {}", response.status));
    }
    Ok(response.body)
}

/// Réponse brute : le code HTTP et le corps, quel que soit le code.
pub struct Response {
    pub status: u32,
    pub body: Vec<u8>,
}

impl Response {
    /// Le corps lu comme du JSON ; `Null` s'il n'en est pas.
    pub fn json(&self) -> serde_json::Value {
        serde_json::from_slice(&self.body).unwrap_or(serde_json::Value::Null)
    }
}

/// Envoie un corps JSON et rend la réponse telle quelle, erreurs HTTP
/// comprises : l'appelant lit le message d'erreur du service. `headers` est
/// une suite de lignes `Nom: valeur\r\n`.
pub fn post_json(
    url: &str,
    headers: &str,
    body: &[u8],
    limit: usize,
    timeout_ms: i32,
) -> Result<Response> {
    post_json_request(url, headers, body, limit, timeout_ms, true)
}

/// Une requête contenant un lien d’accès reste sur le serveur de départ.
pub fn post_json_direct(url: &str, body: &[u8], limit: usize) -> Result<Response> {
    post_json_request(url, "", body, limit, TIMEOUT_MS, false)
}

fn post_json_request(
    url: &str,
    headers: &str,
    body: &[u8],
    limit: usize,
    timeout_ms: i32,
    redirect: bool,
) -> Result<Response> {
    let headers =
        format!("Content-Type: application/json\r\nAccept: application/json\r\n{headers}");
    send_request(
        "POST",
        url,
        &headers,
        Some(body),
        limit,
        timeout_ms,
        redirect,
    )
}

/// Envoie un formulaire (`application/x-www-form-urlencoded`) et rend la
/// réponse telle quelle, erreurs HTTP comprises.
pub fn post_form(
    url: &str,
    headers: &str,
    pairs: &[(&str, &str)],
    limit: usize,
    timeout_ms: i32,
) -> Result<Response> {
    let headers = format!(
        "Content-Type: application/x-www-form-urlencoded\r\nAccept: application/json\r\n{headers}"
    );
    let body = form(pairs);
    send(
        "POST",
        url,
        &headers,
        Some(body.as_bytes()),
        limit,
        timeout_ms,
    )
}

/// Encode des paires `nom=valeur` pour un corps
/// `application/x-www-form-urlencoded`.
pub fn form(pairs: &[(&str, &str)]) -> String {
    fn encode(text: &str, out: &mut String) {
        for byte in text.bytes() {
            match byte {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                    out.push(byte as char)
                }
                b' ' => out.push('+'),
                _ => out.push_str(&format!("%{byte:02X}")),
            }
        }
    }
    let mut out = String::new();
    for (index, (name, value)) in pairs.iter().enumerate() {
        if index > 0 {
            out.push('&');
        }
        encode(name, &mut out);
        out.push('=');
        encode(value, &mut out);
    }
    out
}

/// Envoie une requête et rend la réponse telle quelle, quel que soit son code
/// (202, 401…). `headers` est une suite de lignes `Nom: valeur\r\n`.
pub fn send(
    verb: &str,
    url: &str,
    headers: &str,
    body: Option<&[u8]>,
    limit: usize,
    timeout_ms: i32,
) -> Result<Response> {
    send_request(verb, url, headers, body, limit, timeout_ms, true)
}

fn send_request(
    verb: &str,
    url: &str,
    headers: &str,
    body: Option<&[u8]>,
    limit: usize,
    timeout_ms: i32,
    redirect: bool,
) -> Result<Response> {
    let (host, path) = split_url(url)?;
    let headers: Vec<u16> = headers.encode_utf16().collect();
    let opened = Opened::new(verb, host, INTERNET_DEFAULT_HTTPS_PORT, path, timeout_ms)?;
    let request = opened.request.0;

    unsafe {
        if !redirect {
            WinHttpSetOption(
                Some(request),
                WINHTTP_OPTION_REDIRECT_POLICY,
                Some(&WINHTTP_OPTION_REDIRECT_POLICY_NEVER.to_ne_bytes()),
            )?;
        }
        let (data, length) = match body {
            Some(bytes) => (Some(bytes.as_ptr() as *const c_void), bytes.len() as u32),
            None => (None, 0),
        };
        WinHttpSendRequest(request, Some(&headers), data, length, length, 0)
            .map_err(|error| anyhow!("{host} injoignable ({error})"))?;
        WinHttpReceiveResponse(request, std::ptr::null_mut())
            .map_err(|error| anyhow!("{host} n’a pas répondu ({error})"))?;
        let status = self::status(&opened.request)?;

        let mut body = Vec::new();
        loop {
            let mut available = 0u32;
            WinHttpQueryDataAvailable(request, &mut available)?;
            if available == 0 {
                break;
            }
            let start = body.len();
            if start + available as usize > limit {
                return Err(anyhow!("réponse trop volumineuse"));
            }
            body.resize(start + available as usize, 0);
            let mut read = 0u32;
            WinHttpReadData(
                request,
                body[start..].as_mut_ptr() as *mut c_void,
                available,
                &mut read,
            )?;
            body.truncate(start + read as usize);
        }

        Ok(Response { status, body })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_https_urls_only() {
        assert_eq!(
            split_url("https://api.github.com/repos/a/b").unwrap(),
            ("api.github.com", "/repos/a/b")
        );
        assert_eq!(
            split_url("https://exemple.fr").unwrap(),
            ("exemple.fr", "/")
        );
        assert!(split_url("http://exemple.fr/").is_err());
    }

    #[test]
    fn encodes_forms() {
        assert_eq!(
            form(&[
                ("scopes", "user:read:chat user:write:chat"),
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
                ("é", "a&b=c"),
            ]),
            "scopes=user%3Aread%3Achat+user%3Awrite%3Achat\
             &grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code\
             &%C3%A9=a%26b%3Dc"
        );
    }
}
