//! L'exécution des commandes du chat. Les droits (rang minimal) sont
//! contrôlés avant, dans `chat.rs` ; chaque refus rend son motif.
//!
//! `!sr` est contrôlé ici pour ce qui tient au viewer (file fermée, délai,
//! limite), puis part sur le fil de travail pour la recherche : la réponse
//! vient de là.

use super::replies::{self, quote};
use super::{Command, Invocation};
use crate::modules::stream::effects::{Effects, change};
use crate::modules::stream::playback::{self, PlayerCommand};
use crate::modules::stream::queue::Library;
use crate::modules::stream::queue::model::{Actor, Outcome, Requester};
use crate::modules::stream::queue::requests;
use crate::modules::stream::rules::{Blocklist, Rules};
use crate::modules::stream::state::{Exchange, Shared};
use crate::modules::stream::text;
use crate::modules::stream::worker::{self, Job};

/// Le viewer qui a écrit la commande, et son message (pour y répondre).
#[derive(Debug, Clone)]
pub struct Chatter {
    pub requester: Requester,
    pub message_id: String,
}

impl Chatter {
    fn actor(&self) -> Actor {
        Actor::Chatter {
            login: self.requester.login.clone(),
            rank: self.requester.rank,
        }
    }
}

/// Ce que la commande répond.
#[derive(Debug, PartialEq, Eq)]
pub enum Answer {
    Now(String),
    /// La réponse viendra du fil de travail.
    Later,
}

/// Retire la `n`-ième demande la plus récente d'un viewer (1 = la
/// dernière), le titre en cours compris s'il est à lui. Rend le titre
/// retiré, ou le nombre de demandes qu'il a si `n` dépasse.
#[allow(clippy::too_many_arguments)]
pub fn remove_latest(
    library: &mut Library,
    rules: &Rules,
    user_id: &str,
    login: &str,
    n: usize,
    by: Actor,
    now: i64,
    fx: &mut Effects,
) -> Result<String, usize> {
    let mut candidates: Vec<Option<u64>> = requests::of_user(&library.requests, user_id, login)
        .iter()
        .map(|request| Some(request.id))
        .collect();
    let current_is_theirs = library
        .now
        .as_ref()
        .and_then(|now| now.request())
        .is_some_and(|request| {
            (!user_id.is_empty() && request.requester.user_id == user_id)
                || request.requester.login.eq_ignore_ascii_case(login)
        });
    if current_is_theirs {
        // `None` : le titre en cours, plus ancien que tout ce qui attend.
        candidates.push(None);
    }
    if n == 0 || n > candidates.len() {
        return Err(candidates.len());
    }
    fx.live = true;
    fx.save_queue = true;
    match candidates[n - 1] {
        Some(id) => Ok(requests::remove(&mut library.requests, id)
            .map(|request| request.track.label())
            .unwrap_or_default()),
        None => {
            let label = library
                .now
                .as_ref()
                .map(|now| now.track.label())
                .unwrap_or_default();
            playback::play_next(library, rules, Outcome::Removed { by: Some(by) }, now, fx);
            Ok(label)
        }
    }
}

/// `!promote <n | @viewer>` : une demande passe en tête, derrière celles qui
/// y sont déjà.
pub fn promote(library: &mut Library, argument: &str, fx: &mut Effects) -> String {
    let id = if let Some(position) = text::number(argument) {
        library
            .requests
            .get((position as usize).wrapping_sub(1))
            .map(|request| request.id)
    } else if let Some(login) = text::login(argument) {
        requests::of_user(&library.requests, "", &login)
            .last()
            .map(|request| request.id)
    } else {
        return "Précise une position ou un viewer\u{a0}: !promote 3 ou !promote @viewer.".into();
    };
    let Some(index) = id.and_then(|id| requests::promote(&mut library.requests, id)) else {
        return "Aucune demande ne correspond.".into();
    };
    fx.live = true;
    fx.save_queue = true;
    format!(
        "{} passe en position {}.",
        quote(&library.requests[index].track.label()),
        index + 1
    )
}

/// Modifie les règles, les enregistre et rend le résultat de `edit`.
fn edit_rules<R>(shared: &Shared, edit: impl FnOnce(&mut Blocklist) -> R) -> R {
    let mut rules = shared.rules.lock().unwrap();
    let result = edit(&mut rules.blocklist);
    if let Err(error) = rules.save() {
        crate::logging::log_line!("Twitch\u{a0}: règles non enregistrées\u{a0}: {error:#}");
    }
    result
}

/// Exécute une commande reconnue, droits déjà contrôlés.
pub fn execute(
    shared: &Shared,
    chatter: &Chatter,
    invocation: &Invocation,
    exchange: &Exchange,
    speak: bool,
    now: i64,
) -> Answer {
    let argument = invocation.argument.as_str();
    let requester = &chatter.requester;
    let rules = shared.rules();
    let answer = match invocation.command {
        Command::SongRequest => {
            if argument.is_empty() {
                return Answer::Now(
                    "Ajoute un lien YouTube ou Spotify, ou des mots, après la commande.".into(),
                );
            }
            let checked = shared
                .music
                .lock()
                .unwrap()
                .admit(&rules, requester, None, now);
            if let Err(refusal) = checked {
                return Answer::Now(refusal);
            }
            worker::submit(
                shared,
                Job::ChatRequest {
                    chatter: chatter.clone(),
                    text: argument.to_string(),
                    exchange: exchange.clone(),
                    speak,
                },
            );
            return Answer::Later;
        }
        Command::Open | Command::Close => {
            let open = invocation.command == Command::Open;
            change(shared, |library, _, fx| {
                library.open = open;
                fx.live = true;
                fx.save_queue = true;
            });
            if open {
                "Les demandes sont ouvertes.".into()
            } else {
                "Les demandes sont fermées\u{a0}; la musique continue.".into()
            }
        }
        Command::Clear => change(shared, |library, _, fx| {
            let count = library.requests.len();
            library.requests.clear();
            fx.live = true;
            fx.save_queue = true;
            match count {
                0 => "La file était déjà vide.".to_string(),
                1 => "File vidée (1 demande retirée).".to_string(),
                _ => format!("File vidée ({count} demandes retirées)."),
            }
        }),
        Command::Remove | Command::WrongSong => {
            let own = invocation.command == Command::WrongSong;
            let (user_id, login, rest) = if own {
                (requester.user_id.clone(), requester.login.clone(), argument)
            } else {
                let Some(login) = text::login(argument) else {
                    return Answer::Now("Précise le viewer\u{a0}: !sr remove @viewer.".into());
                };
                let rest = argument.split_once(' ').map_or("", |(_, rest)| rest);
                (String::new(), login, rest)
            };
            let n = text::number(rest).unwrap_or(1) as usize;
            let removed = change(shared, |library, rules, fx| {
                remove_latest(
                    library,
                    rules,
                    &user_id,
                    &login,
                    n,
                    chatter.actor(),
                    now,
                    fx,
                )
            });
            match (removed, own) {
                (Ok(label), _) => format!("{} retiré de la file.", quote(&label)),
                (Err(0), true) => "Tu n’as aucune demande en attente.".into(),
                (Err(0), false) => format!("@{login} n’a aucune demande en attente."),
                (Err(1), true) => "Tu n’as qu’une demande.".into(),
                (Err(count), true) => format!("Tu n’as que {count} demandes."),
                (Err(1), false) => format!("@{login} n’a qu’une demande."),
                (Err(count), false) => format!("@{login} n’a que {count} demandes."),
            }
        }
        Command::Queue => replies::queue(&shared.music.lock().unwrap()),
        Command::Position => replies::position(
            &shared.music.lock().unwrap(),
            &requester.user_id,
            &requester.login,
        ),
        Command::Song => replies::song(&shared.music.lock().unwrap()),
        Command::Skip => change(shared, |library, rules, fx| match &library.now {
            Some(now_playing) => {
                let label = now_playing.track.label();
                playback::skip(library, rules, chatter.actor(), now, fx);
                format!("{} passé.", quote(&label))
            }
            None => "Rien ne joue en ce moment.".into(),
        }),
        Command::Promote => change(shared, |library, _, fx| promote(library, argument, fx)),
        Command::Pause | Command::Play => {
            let pause = invocation.command == Command::Pause;
            change(shared, |library, _, fx| {
                if library.now.is_none() {
                    return "Rien ne joue en ce moment.".to_string();
                }
                fx.player.push(if pause {
                    PlayerCommand::Pause
                } else {
                    PlayerCommand::Play
                });
                if pause {
                    "Lecture en pause."
                } else {
                    "Lecture reprise."
                }
                .to_string()
            })
        }
        Command::Volume => match text::number(argument) {
            None if argument.is_empty() => {
                format!(
                    "Volume\u{a0}: {}\u{a0}%.",
                    shared.music.lock().unwrap().volume
                )
            }
            Some(volume) if volume <= 100 => {
                change(shared, |library, _, fx| {
                    playback::set_volume(library, volume as u8, fx)
                });
                format!("Volume réglé à {volume}\u{a0}%.")
            }
            _ => "Donne un volume de 0 à 100.".into(),
        },
        Command::SongBan => {
            let current = shared
                .music
                .lock()
                .unwrap()
                .now
                .as_ref()
                .map(|now| now.track.clone());
            let Some(track) = current.filter(|track| track.video_id.is_some()) else {
                return Answer::Now("Rien ne joue en ce moment.".into());
            };
            let video_id = track.video_id.clone().unwrap_or_default();
            edit_rules(shared, |blocklist| {
                Blocklist::add(&mut blocklist.video_ids, &video_id)
            });
            change(shared, |library, rules, fx| {
                let still = library
                    .now
                    .as_ref()
                    .is_some_and(|now| now.track.video_id == track.video_id);
                if still {
                    playback::play_next(
                        library,
                        rules,
                        Outcome::Removed {
                            by: Some(chatter.actor()),
                        },
                        now,
                        fx,
                    );
                }
            });
            format!(
                "{} mis en liste noire, titre suivant.",
                quote(&track.label())
            )
        }
        Command::SrBan | Command::SrUnban => {
            let Some(login) = text::login(argument) else {
                return Answer::Now("Précise le viewer\u{a0}: @viewer.".into());
            };
            if invocation.command == Command::SrUnban {
                return Answer::Now(if edit_rules(shared, |blocklist| blocklist.unban(&login)) {
                    format!("@{login} peut de nouveau demander des titres.")
                } else {
                    format!("@{login} n’était pas privé de song request.")
                });
            }
            let user_id = {
                let library = shared.music.lock().unwrap();
                requests::of_user(&library.requests, "", &login)
                    .first()
                    .map(|request| request.requester.user_id.clone())
                    .or_else(|| library.history.user_id_of(&login))
            };
            let banned = edit_rules(shared, |blocklist| {
                blocklist.ban(user_id.as_deref(), &login)
            });
            let removed = change(shared, |library, _, fx| {
                let before = library.requests.len();
                library
                    .requests
                    .retain(|request| !request.requester.login.eq_ignore_ascii_case(&login));
                fx.live = true;
                fx.save_queue = true;
                before - library.requests.len()
            });
            match (banned, removed) {
                (false, _) => format!("@{login} était déjà privé de song request."),
                (true, 0) => format!("@{login} est privé de song request."),
                (true, count) => {
                    let removed = if count == 1 {
                        "1 demande retirée".to_string()
                    } else {
                        format!("{count} demandes retirées")
                    };
                    format!("@{login} est privé de song request ({removed}).")
                }
            }
        }
        Command::Keep => change(shared, |library, _, fx| {
            let Some(current) = library.now.clone() else {
                return "Rien ne joue en ce moment.".to_string();
            };
            let requester = current.request().map(|request| request.requester.clone());
            match library.keep(&current.track, requester, None, now) {
                Ok(id) => {
                    fx.save_playlists = true;
                    fx.playlists = true;
                    let name = library
                        .playlists
                        .get(id)
                        .map(|playlist| playlist.name.clone())
                        .unwrap_or_default();
                    format!(
                        "{} ajouté à la playlist {}.",
                        quote(&current.track.label()),
                        quote(&name)
                    )
                }
                Err(refusal) => refusal,
            }
        }),
    };
    Answer::Now(answer)
}
