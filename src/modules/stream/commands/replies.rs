//! Les phrases du chat qui décrivent la file : `!song`, `!queue`,
//! `!position`, la réponse à un `!sr` accepté.

use crate::modules::stream::queue::Library;
use crate::modules::stream::queue::model::Source;
use crate::modules::stream::queue::requests;
use crate::modules::stream::text;

/// Combien de titres à venir `!queue` cite.
const QUEUE_PREVIEW: usize = 3;

/// « «  Titre  » », pour citer un titre dans une phrase.
pub fn quote(label: &str) -> String {
    format!("«\u{a0}{label}\u{a0}»")
}

/// `!song` : ce qui joue, playlist comprise.
pub fn song(library: &Library) -> String {
    let Some(now) = &library.now else {
        return "Rien ne joue en ce moment.".into();
    };
    let link = now
        .track
        .video_id
        .as_deref()
        .map(|id| format!(" https://youtu.be/{id}"))
        .unwrap_or_default();
    match &now.source {
        Source::Request { request } => format!(
            "En cours\u{a0}: {}, demandé par {}.{link}",
            now.track.label(),
            request.requester.display_name
        ),
        Source::Playlist { playlist_id, .. } => {
            let name = library
                .playlists
                .get(*playlist_id)
                .map(|playlist| format!(" (playlist {})", quote(&playlist.name)))
                .unwrap_or_default();
            format!("En cours\u{a0}: {}{name}.{link}", now.track.label())
        }
    }
}

/// `!queue` : les trois prochains titres et la longueur de la file.
pub fn queue(library: &Library) -> String {
    if library.requests.is_empty() {
        return match library.playlists.active() {
            Some(playlist) => format!(
                "Aucune demande en attente\u{a0}; la playlist {} tourne.",
                quote(&playlist.name)
            ),
            None => "Aucune demande en attente.".into(),
        };
    }
    let next: Vec<String> = library
        .requests
        .iter()
        .take(QUEUE_PREVIEW)
        .map(|request| request.track.label())
        .collect();
    let count = library.requests.len();
    let more = if count > QUEUE_PREVIEW { "…" } else { "." };
    let noun = if count == 1 { "demande" } else { "demandes" };
    format!("{count} {noun} en attente\u{a0}: {}{more}", next.join(", "))
}

/// `!position` : les demandes en attente du viewer, dans l'ordre de
/// passage, avec l'attente estimée.
pub fn position(library: &Library, user_id: &str, login: &str) -> String {
    let mine = requests::of_user(&library.requests, user_id, login);
    if mine.is_empty() {
        return "Tu n’as aucune demande en attente.".into();
    }
    let mut places: Vec<usize> = mine
        .iter()
        .filter_map(|request| {
            library
                .requests
                .iter()
                .position(|item| item.id == request.id)
        })
        .collect();
    places.sort_unstable();
    let parts: Vec<String> = places
        .iter()
        .map(|index| {
            format!(
                "position {} (dans {})",
                index + 1,
                text::wait(library.wait_before(*index))
            )
        })
        .collect();
    let noun = if parts.len() == 1 {
        "Ta demande"
    } else {
        "Tes demandes"
    };
    format!("{noun}\u{a0}: {}.", parts.join(", "))
}

/// La réponse à une demande acceptée : sa position et l'attente, ou le
/// départ immédiat.
pub fn added(library: &Library, request_id: u64) -> String {
    if let Some(now) = &library.now
        && now
            .request()
            .is_some_and(|request| request.id == request_id)
    {
        return format!("C’est parti\u{a0}: {}.", quote(&now.track.label()));
    }
    let Some(index) = library
        .requests
        .iter()
        .position(|request| request.id == request_id)
    else {
        return "Demande ajoutée.".into();
    };
    format!(
        "Ajouté en position {}\u{a0}: {}, dans {} environ.",
        index + 1,
        quote(&library.requests[index].track.label()),
        text::wait(library.wait_before(index))
    )
}
