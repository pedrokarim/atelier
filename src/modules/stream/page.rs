//! Les requêtes des pages du module sur la file, les playlists,
//! l'historique et les règles (contrat de l'étape 3). Les erreurs sont des
//! phrases affichables telles quelles.
//!
//! Appelé sur le fil de l'interface : rien ici n'attend le réseau. Les
//! ajouts et les imports partent sur le fil de travail.

use std::sync::Arc;

use serde_json::{Value, json};

use super::effects::{Effects, change, live_view, playlists_view};
use super::overlay;
use super::playback::{self, PlayerCommand};
use super::queue::Library;
use super::queue::history::PAGE;
use super::queue::model::{Actor, Channel, Outcome};
use super::queue::requests;
use super::rules::{Blocklist, Rules};
use super::session::now_ms;
use super::state::Shared;
use super::views;
use super::worker::{self, Job, Target};
use crate::ipc::Responder;

fn number(params: &Value, name: &str) -> Option<u64> {
    params.get(name).and_then(Value::as_u64)
}

fn text(params: &Value, name: &str) -> String {
    params
        .get(name)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn id(params: &Value) -> Result<u32, String> {
    number(params, "id")
        .and_then(|id| u32::try_from(id).ok())
        .ok_or_else(|| "Playlist introuvable.".to_string())
}

/// Change la file et répond avec la vue Live.
fn on_live(
    shared: &Shared,
    reply: Responder,
    work: impl FnOnce(&mut Library, &Rules, &mut Effects),
) {
    change(shared, work);
    reply.ok(live_view(shared));
}

/// Change une playlist et répond avec sa vue, ou par la phrase du refus.
fn on_playlist(
    shared: &Shared,
    reply: Responder,
    id: u32,
    work: impl FnOnce(&mut Library, &mut Effects) -> Result<(), String>,
) {
    let view = change(shared, |library, _, fx| {
        work(library, fx)?;
        fx.save_playlists = true;
        fx.playlists = true;
        fx.live = true;
        views::playlist(library, id).ok_or_else(|| "Playlist introuvable.".to_string())
    });
    match view {
        Ok(view) => reply.ok(view),
        Err(refusal) => reply.err(refusal),
    }
}

/// Répond à une requête de page de l'étape 3.
pub fn handle(shared: &Arc<Shared>, method: &str, params: &Value, reply: Responder) {
    let now = now_ms();
    let streamer = Actor::Streamer;
    match method {
        "live" => reply.ok(live_view(shared)),
        "queue.setOpen" => {
            let open = params.get("open").and_then(Value::as_bool).unwrap_or(false);
            on_live(shared, reply, |library, _, fx| {
                library.open = open;
                fx.live = true;
                fx.save_queue = true;
            });
        }
        "queue.add" => worker::submit(
            shared,
            Job::PageAdd {
                target: Target::Queue,
                text: text(params, "text"),
                reply,
            },
        ),
        "queue.remove" => {
            let id = number(params, "id").unwrap_or_default();
            on_live(shared, reply, |library, rules, fx| {
                fx.live = true;
                fx.save_queue = true;
                let current = library
                    .now
                    .as_ref()
                    .and_then(|now| now.request())
                    .is_some_and(|request| request.id == id);
                if current {
                    playback::play_next(
                        library,
                        rules,
                        Outcome::Removed { by: Some(streamer) },
                        now,
                        fx,
                    );
                } else {
                    requests::remove(&mut library.requests, id);
                }
            });
        }
        "queue.move" => {
            let (id, to) = (
                number(params, "id").unwrap_or_default(),
                number(params, "to").unwrap_or(1),
            );
            on_live(shared, reply, |library, _, fx| {
                requests::move_to(&mut library.requests, id, to as usize);
                fx.live = true;
                fx.save_queue = true;
            });
        }
        "queue.promote" => {
            let id = number(params, "id").unwrap_or_default();
            on_live(shared, reply, |library, _, fx| {
                requests::promote(&mut library.requests, id);
                fx.live = true;
                fx.save_queue = true;
            });
        }
        "queue.clear" => on_live(shared, reply, |library, _, fx| {
            library.requests.clear();
            fx.live = true;
            fx.save_queue = true;
        }),
        "player.skip" => on_live(shared, reply, |library, rules, fx| {
            playback::skip(library, rules, streamer, now, fx)
        }),
        "player.pause" | "player.play" => {
            let command = if method == "player.pause" {
                PlayerCommand::Pause
            } else {
                PlayerCommand::Play
            };
            on_live(shared, reply, |library, rules, fx| {
                if library.now.is_some() {
                    fx.player.push(command);
                } else {
                    playback::kick(library, rules, now, fx);
                }
            });
        }
        "player.volume" => {
            let volume = number(params, "volume").unwrap_or(50).min(100) as u8;
            on_live(shared, reply, |library, _, fx| {
                playback::set_volume(library, volume, fx)
            });
        }
        "playlists" => reply.ok(playlists_view(shared)),
        "playlist" => match id(params)
            .ok()
            .and_then(|id| views::playlist(&shared.music.lock().unwrap(), id))
        {
            Some(view) => reply.ok(view),
            None => reply.err("Playlist introuvable."),
        },
        "playlist.create" => {
            let name = text(params, "name");
            let name = if name.is_empty() {
                "Nouvelle playlist".to_string()
            } else {
                name
            };
            let id = shared.music.lock().unwrap().playlists.create(&name);
            on_playlist(shared, reply, id, |_, _| Ok(()));
        }
        "playlist.rename" => {
            let (id, name) = (id(params).unwrap_or_default(), text(params, "name"));
            on_playlist(shared, reply, id, |library, _| {
                if name.is_empty() {
                    return Err("Donnez un nom à la playlist.".into());
                }
                let playlist = library
                    .playlists
                    .get_mut(id)
                    .ok_or("Playlist introuvable.")?;
                playlist.name = name;
                Ok(())
            });
        }
        "playlist.delete" | "playlist.activate" => {
            let target = id(params).ok();
            change(shared, |library, rules, fx| {
                if method == "playlist.delete" {
                    target.map(|id| library.playlists.delete(id));
                } else {
                    library.playlists.active =
                        target.filter(|id| library.playlists.get(*id).is_some());
                    fx.complete = true;
                    playback::kick(library, rules, now, fx);
                }
                fx.save_playlists = true;
                fx.playlists = true;
                fx.live = true;
            });
            reply.ok(playlists_view(shared));
        }
        "playlist.shuffle" => {
            let id = id(params).unwrap_or_default();
            let shuffle = params
                .get("shuffle")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            on_playlist(shared, reply, id, |library, fx| {
                let Library { playlists, rng, .. } = library;
                playlists
                    .get_mut(id)
                    .ok_or("Playlist introuvable.")?
                    .set_shuffle(shuffle, rng);
                fx.complete = true;
                Ok(())
            });
        }
        "playlist.add" => match id(params) {
            Ok(id) => worker::submit(
                shared,
                Job::PageAdd {
                    target: Target::Playlist(id),
                    text: text(params, "text"),
                    reply,
                },
            ),
            Err(refusal) => reply.err(refusal),
        },
        "playlist.remove" | "playlist.move" => {
            let id = id(params).unwrap_or_default();
            let item = number(params, "itemId").unwrap_or_default();
            let to = number(params, "to").unwrap_or(1) as usize;
            on_playlist(shared, reply, id, |library, fx| {
                let playlist = library
                    .playlists
                    .get_mut(id)
                    .ok_or("Playlist introuvable.")?;
                let done = if method == "playlist.remove" {
                    playlist.remove(item).is_some()
                } else {
                    playlist.move_item(item, to)
                };
                fx.complete = true;
                done.then_some(())
                    .ok_or_else(|| "Ce titre n’est plus dans la playlist.".into())
            });
        }
        "playlist.import" => {
            let given = id(params).ok();
            let playlist_id = match given {
                Some(id) if shared.music.lock().unwrap().playlists.get(id).is_some() => id,
                Some(_) => return reply.err("Playlist introuvable."),
                None => shared
                    .music
                    .lock()
                    .unwrap()
                    .playlists
                    .create("Import en cours"),
            };
            worker::submit(
                shared,
                Job::Import {
                    playlist_id,
                    created: given.is_none(),
                    text: text(params, "text"),
                },
            );
            if given.is_none() {
                super::effects::publish_playlists(shared);
            }
            reply.ok(json!({ "playlistId": playlist_id }));
        }
        "history" => {
            let session = number(params, "sessionId").and_then(|id| u32::try_from(id).ok());
            let before = number(params, "before");
            let limit = number(params, "limit").map_or(PAGE, |limit| limit.min(500) as usize);
            let library = shared.music.lock().unwrap();
            let (entries, more) = library.history.page(session, before, limit);
            reply.ok(json!({
                "sessions": library.history.sessions(now),
                "entries": entries,
                "more": more,
            }));
        }
        "history.requeue" | "history.keep" | "history.ban" => {
            history_action(shared, method, params, reply)
        }
        "rules" => reply.ok(shared.rules()),
        "rules.set" => set_rules(shared, params, reply),
        "skins" | "skins.set" => super::skins::request(shared, method, params, reply),
        other => reply.err(format!("méthode inconnue\u{a0}: {other}")),
    }
}

fn set_rules(shared: &Arc<Shared>, params: &Value, reply: Responder) {
    let Ok(mut rules) =
        serde_json::from_value::<Rules>(params.get("rules").cloned().unwrap_or_default())
    else {
        return reply.err("Règles illisibles.");
    };
    if let Err(refusal) = rules.normalize() {
        return reply.err(refusal);
    }
    let port = shared.rules().overlay_port;
    *shared.rules.lock().unwrap() = rules.clone();
    if let Err(error) = rules.save() {
        return reply.err(format!("Règles non enregistrées\u{a0}: {error:#}"));
    }
    if rules.overlay_port != port {
        overlay::start(shared, rules.overlay_port);
    }
    super::effects::publish_live(shared);
    reply.ok(rules);
}

/// Les actions sur une ligne de l'historique.
fn history_action(shared: &Shared, method: &str, params: &Value, reply: Responder) {
    let now = now_ms();
    let Some(entry) = number(params, "entryId")
        .and_then(|id| shared.music.lock().unwrap().history.get(id).cloned())
    else {
        return reply.err("Ce titre n’est plus dans l’historique.");
    };
    match method {
        "history.requeue" => {
            let requester = worker::streamer(shared);
            on_live(shared, reply, |library, rules, fx| {
                library.enqueue(rules, entry.track, requester, Channel::Streamer, now);
                fx.live = true;
                fx.save_queue = true;
                playback::kick(library, rules, now, fx);
            });
        }
        "history.keep" => {
            let playlist = number(params, "playlistId").and_then(|id| u32::try_from(id).ok());
            let kept = change(shared, |library, _, fx| {
                let id = library.keep(&entry.track, entry.requester.clone(), playlist, now)?;
                fx.save_playlists = true;
                fx.playlists = true;
                fx.live = true;
                let playlist = library.playlists.get(id).ok_or("Playlist introuvable.")?;
                Ok::<_, String>(views::playlist_summary(library, playlist))
            });
            match kept {
                Ok(summary) => reply.ok(summary),
                Err(refusal) => reply.err(refusal),
            }
        }
        _ => {
            let what = text(params, "what");
            let banned = {
                let mut rules = shared.rules.lock().unwrap();
                let blocklist = &mut rules.blocklist;
                let done = match (what.as_str(), &entry.track, &entry.requester) {
                    ("video", track, _) if track.video_id.is_some() => Ok(Blocklist::add(
                        &mut blocklist.video_ids,
                        track.video_id.as_deref().unwrap_or_default(),
                    )),
                    ("channel", track, _) if track.channel_id.is_some() => Ok(Blocklist::add(
                        &mut blocklist.channel_ids,
                        track.channel_id.as_deref().unwrap_or_default(),
                    )),
                    ("viewer", _, Some(requester)) => {
                        Ok(blocklist.ban(Some(&requester.user_id), &requester.login))
                    }
                    ("viewer", _, None) => Err("Ce titre ne vient pas d’une demande."),
                    ("channel", _, _) => Err("La chaîne de ce titre n’est pas connue."),
                    _ => Err("Rien à mettre en liste noire."),
                };
                done.map(|_| rules.save().map(|()| rules.clone()))
            };
            match banned {
                Ok(Ok(rules)) => {
                    super::effects::publish_live(shared);
                    reply.ok(rules)
                }
                Ok(Err(error)) => reply.err(format!("Règles non enregistrées\u{a0}: {error:#}")),
                Err(refusal) => reply.err(refusal),
            }
        }
    }
}
