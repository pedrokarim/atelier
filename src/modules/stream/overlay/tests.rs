use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};

use super::http::{self, Request};
use super::*;

/// Chaque fichier de `ui/modules/stream/obs/` est servi : page à la racine
/// ou fichier commun sous `/obs/`.
#[test]
fn every_obs_file_is_served() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("ui/modules/stream/obs");
    for entry in std::fs::read_dir(dir).unwrap() {
        let entry = entry.unwrap();
        if entry.file_type().unwrap().is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let page = format!("/{}", name.trim_end_matches(".html"));
        let served = PAGES.iter().any(|(path, _)| *path == page)
            || SHARED_FILES.iter().any(|(file, _)| *file == name);
        assert!(served, "ui/modules/stream/obs/{name} n'est pas servi");
    }
}

/// Envoie `raw` à un serveur d'une requête et rend ce qu'il a lu.
fn parse(raw: &'static [u8]) -> Request {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    let client = std::thread::spawn(move || {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream.write_all(raw).unwrap();
        let mut answer = String::new();
        let _ = stream.read_to_string(&mut answer);
        answer
    });
    let (stream, _) = listener.accept().unwrap();
    let request = http::read(&stream).unwrap();
    http::status(&stream, 204).unwrap();
    drop(stream);
    assert!(
        client
            .join()
            .unwrap()
            .starts_with("HTTP/1.1 204 No Content\r\n")
    );
    request
}

#[test]
fn reads_a_request_with_its_query_and_body() {
    let request = parse(
        b"POST /player/state?x=1 HTTP/1.1\r\nHost: localhost:47823\r\nContent-Length: 13\r\n\r\n{\"state\":\"a\"}",
    );
    assert_eq!(request.method, "POST");
    assert_eq!(request.path, "/player/state");
    assert_eq!(request.param("x"), Some("1"));
    assert_eq!(request.body, b"{\"state\":\"a\"}");

    let request =
        parse(b"GET /queue?theme=light&count=5 HTTP/1.1\r\nHost: localhost:47823\r\n\r\n");
    assert_eq!(request.path, "/queue");
    assert_eq!(request.param("count"), Some("5"));
    assert_eq!(request.param("player"), None);
}

#[test]
fn only_local_pages_may_talk_to_the_server() {
    let request = |headers: &[(&str, &str)]| Request {
        headers: headers
            .iter()
            .map(|(key, value)| (key.to_string(), value.to_string()))
            .collect(),
        ..Request::default()
    };
    assert!(http::local(&request(&[("Host", "localhost:47823")]), 47823));
    assert!(http::local(
        &request(&[
            ("Host", "127.0.0.1:47823"),
            ("Origin", "http://localhost:47823")
        ]),
        47823
    ));
    assert!(!http::local(
        &request(&[("Host", "evil.example:47823")]),
        47823
    ));
    assert!(!http::local(
        &request(&[
            ("Host", "localhost:47823"),
            ("Origin", "https://evil.example")
        ]),
        47823
    ));
    assert!(!http::local(&request(&[]), 47823));
}

#[test]
fn file_names_never_leave_the_cache_folder() {
    assert!(plain_name("yt-dQw4w9WgXcQ.jpg"));
    assert!(!plain_name("../config.json"));
    assert!(!plain_name("..\\config.json"));
    assert!(!plain_name(".hidden"));
    assert!(!plain_name(""));
    assert_eq!(http::content_type("obs.css"), "text/css; charset=utf-8");
    assert_eq!(http::content_type("geist.woff2"), "font/woff2");
}

#[test]
fn only_the_last_player_opened_receives_commands() {
    use crate::modules::stream::playback::PlayerCommand;
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    let pair = || {
        let client = TcpStream::connect(("127.0.0.1", port)).unwrap();
        (client, listener.accept().unwrap().0)
    };
    let (mut first, first_side) = pair();
    let (mut second, second_side) = pair();
    let events = Events::default();
    events.add(
        first_side,
        Some("a".into()),
        &[("live", serde_json::json!({ "open": true }))],
    );
    events.add(
        second_side,
        Some("b".into()),
        &[("live", serde_json::json!({ "open": true }))],
    );
    events.standby_others("b");
    events.command("a", &PlayerCommand::Pause);
    events.command("b", &PlayerCommand::Play);
    events.broadcast("live", &serde_json::json!({ "open": false }));
    assert_eq!(events.len(), 2);
    events.close_all();

    let read = |stream: &mut TcpStream| {
        let mut text = String::new();
        let _ = stream.read_to_string(&mut text);
        text
    };
    let (first, second) = (read(&mut first), read(&mut second));
    assert!(first.starts_with("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream"));
    assert!(first.contains("event: command\ndata: {\"action\":\"standby\"}\n\n"));
    assert!(!first.contains("pause"));
    assert!(second.contains("data: {\"action\":\"play\"}"));
    assert!(!second.contains("standby"));
    assert!(second.contains("event: live\ndata: {\"open\":false}\n\n"));
}
