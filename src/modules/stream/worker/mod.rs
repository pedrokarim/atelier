//! Le fil de travail : tout ce qui interroge YouTube ou Spotify, une
//! recherche à la fois. `!sr` du chat, « Ajouter » de la page, imports de
//! playlists, recherche des titres Spotify importés quand ils approchent.
//!
//! Ni le fil EventSub, ni l'interface, ni le serveur d'OBS n'attendent le
//! réseau : ils déposent un travail ici.

mod library;

use std::sync::Arc;
use std::sync::mpsc::{Receiver, channel};

use super::commands::replies;
use super::commands::run::Chatter;
use super::effects::{change, live_view};
use super::outbox;
use super::playback;
use super::queue::model::{Channel, Requester};
use super::rules::Rules;
use super::session::now_ms;
use super::sources::{self, Input};
use super::state::{Exchange, Shared};
use super::track::Track;
use super::views;
use crate::ipc::Responder;
use crate::logging::log_line;

/// Où va un titre ajouté depuis la page.
pub enum Target {
    Queue,
    Playlist(u32),
}

pub enum Job {
    /// `!sr` du chat. `speak` : le délai anti-flood permet de répondre.
    ChatRequest {
        chatter: Chatter,
        text: String,
        exchange: Exchange,
        speak: bool,
    },
    /// « Ajouter » de la page, sans les règles du chat.
    PageAdd {
        target: Target,
        text: String,
        reply: Responder,
    },
    /// Import d'une playlist ou d'un album dans la playlist `playlist_id`,
    /// créée pour l'occasion si `created`.
    Import {
        playlist_id: u32,
        created: bool,
        text: String,
    },
    /// Vidéo à chercher, pochette à mettre en cache, pour un titre de
    /// playlist qui approche.
    Prepare { playlist_id: u32, item_id: u64 },
}

pub fn start(shared: &Arc<Shared>) {
    let (sender, receiver) = channel();
    *shared.worker.lock().unwrap() = Some(sender);
    let shared = shared.clone();
    let spawned = std::thread::Builder::new()
        .name("stream-worker".into())
        .spawn(move || run(&shared, receiver));
    if let Err(error) = spawned {
        log_line!("Twitch\u{a0}: fil de recherche non démarré\u{a0}: {error}");
    }
}

/// Dépose un travail. Sans fil (tests), il est abandonné : un `Responder`
/// abandonné répond par une erreur.
pub fn submit(shared: &Shared, job: Job) {
    if let Some(sender) = shared.worker.lock().unwrap().as_ref() {
        let _ = sender.send(job);
    }
}

/// Prépare les titres de la playlist active qui arrivent bientôt.
pub fn complete_upcoming(shared: &Shared) {
    let targets = shared.music.lock().unwrap().to_prepare(now_ms());
    for (playlist_id, item_id) in targets {
        if shared
            .inflight
            .lock()
            .unwrap()
            .insert((playlist_id, item_id))
        {
            submit(
                shared,
                Job::Prepare {
                    playlist_id,
                    item_id,
                },
            );
        }
    }
}

fn run(shared: &Shared, receiver: Receiver<Job>) {
    let mut pace = library::Pace::default();
    for job in receiver {
        match job {
            Job::ChatRequest {
                chatter,
                text,
                exchange,
                speak,
            } => {
                let answer = chat_request(shared, &chatter, &text);
                if speak {
                    outbox::reply(shared, &chatter.message_id, answer, exchange);
                } else {
                    shared.record(exchange);
                }
            }
            Job::PageAdd {
                target,
                text,
                reply,
            } => page_add(shared, target, &text, reply),
            Job::Import {
                playlist_id,
                created,
                text,
            } => library::import(shared, playlist_id, created, &text),
            Job::Prepare {
                playlist_id,
                item_id,
            } => {
                library::prepare(shared, &mut pace, playlist_id, item_id);
                shared
                    .inflight
                    .lock()
                    .unwrap()
                    .remove(&(playlist_id, item_id));
            }
        }
    }
}

/// Met la pochette en cache s'il le faut.
fn cache_cover(track: &mut Track) {
    if let Some(cover) = track.cover.as_mut()
        && cover.file.is_none()
    {
        cover.file = sources::fetch_cover(cover);
    }
}

/// Le titre d'un `!sr` ou d'un champ « Ajouter ». Le chat est soumis aux
/// réglages « mots » et « Spotify » ; le streamer non.
fn resolve(text: &str, rules: &Rules, from_chat: bool) -> Result<Track, String> {
    let input = sources::parse(text);
    match &input {
        Input::Rejected(refusal) => return Err(refusal.message()),
        Input::Empty => {
            return Err(
                "Ajoute un lien YouTube ou Spotify, ou des mots, après la commande.".into(),
            );
        }
        Input::YouTubePlaylist { .. }
        | Input::SpotifyPlaylist { .. }
        | Input::SpotifyAlbum { .. } => {
            return Err(
                "Un seul titre par demande\u{a0}: les playlists et les albums ne sont pas acceptés."
                    .into(),
            );
        }
        Input::Words(_) if from_chat && !rules.accept_search => {
            return Err("La recherche par mots est fermée\u{a0}: envoie un lien YouTube.".into());
        }
        Input::SpotifyTrack { .. } if from_chat && !rules.accept_spotify => {
            return Err("Les liens Spotify ne sont pas acceptés ici.".into());
        }
        Input::YouTube { video_id } if from_chat && rules.blocklist.blocks_video(video_id) => {
            return Err("Ce titre est sur la liste noire.".into());
        }
        _ => {}
    }
    let mut track = sources::resolve(&input).map_err(|refusal| refusal.message())?;
    cache_cover(&mut track);
    Ok(track)
}

/// Un `!sr` : recherche, règles, rangement. Rend la réponse du chat.
fn chat_request(shared: &Shared, chatter: &Chatter, text: &str) -> String {
    let track = match resolve(text, &shared.rules(), true) {
        Ok(track) => track,
        Err(refusal) => return refusal,
    };
    let now = now_ms();
    change(shared, |library, rules, fx| {
        if let Err(refusal) = library.admit(rules, &chatter.requester, Some(&track), now) {
            return refusal;
        }
        library.enqueue(rules, track, chatter.requester.clone(), Channel::Chat, now);
        let id = library.next_request_id - 1;
        fx.live = true;
        fx.save_queue = true;
        playback::kick(library, rules, now, fx);
        replies::added(library, id)
    })
}

/// Le streamer, tel qu'il apparaît comme demandeur d'un ajout de la page.
pub fn streamer(shared: &Shared) -> Requester {
    let account = shared.credentials.account();
    Requester {
        user_id: account.as_ref().map(|a| a.id.clone()).unwrap_or_default(),
        login: account
            .as_ref()
            .map(|a| a.login.clone())
            .unwrap_or_default(),
        display_name: account.map_or_else(|| "Streamer".into(), |a| a.display_name),
        rank: super::rules::Rank::Broadcaster,
    }
}

fn page_add(shared: &Shared, target: Target, text: &str, reply: Responder) {
    let track = match resolve(text, &shared.rules(), false) {
        Ok(track) => track,
        Err(refusal) => return reply.err(refusal),
    };
    let now = now_ms();
    match target {
        Target::Queue => {
            let requester = streamer(shared);
            change(shared, |library, rules, fx| {
                library.enqueue(rules, track, requester, Channel::Streamer, now);
                fx.live = true;
                fx.save_queue = true;
                playback::kick(library, rules, now, fx);
            });
            reply.ok(live_view(shared));
        }
        Target::Playlist(id) => {
            let added = change(shared, |library, _, fx| {
                let added = library.keep(&track, None, Some(id), now)?;
                fx.save_playlists = true;
                fx.playlists = true;
                fx.live = true;
                fx.complete = true;
                Ok::<_, String>(views::playlist(library, added))
            });
            match added {
                Ok(view) => reply.ok(view),
                Err(refusal) => reply.err(refusal),
            }
        }
    }
}
