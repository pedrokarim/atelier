//! L'ordre de la file des demandes : les demandes placées en tête d'abord,
//! dans leur ordre d'arrivée, puis les autres. La position affichée est
//! l'index plus un, jamais enregistrée.

use super::model::Request;

/// Nombre de demandes placées en tête.
fn priority_count(requests: &[Request]) -> usize {
    requests
        .iter()
        .take_while(|request| request.priority)
        .count()
}

/// Range une demande : derrière les demandes en tête si elle est
/// prioritaire, en fin de file sinon. Rend son index.
pub fn insert(requests: &mut Vec<Request>, request: Request) -> usize {
    let at = if request.priority {
        priority_count(requests)
    } else {
        requests.len()
    };
    requests.insert(at, request);
    at
}

/// Place une demande en tête, derrière celles qui y sont déjà. Rend son
/// nouvel index.
pub fn promote(requests: &mut Vec<Request>, id: u64) -> Option<usize> {
    let index = requests.iter().position(|request| request.id == id)?;
    if requests[index].priority {
        return Some(index);
    }
    let mut request = requests.remove(index);
    request.priority = true;
    Some(insert(requests, request))
}

/// Déplace une demande à la position `to` (1…n). Posée parmi les demandes
/// en tête, elle le devient ; posée plus bas, elle ne l'est plus.
pub fn move_to(requests: &mut Vec<Request>, id: u64, to: usize) -> bool {
    let Some(index) = requests.iter().position(|request| request.id == id) else {
        return false;
    };
    let mut request = requests.remove(index);
    let at = to.saturating_sub(1).min(requests.len());
    request.priority = at < priority_count(requests);
    requests.insert(at, request);
    true
}

pub fn remove(requests: &mut Vec<Request>, id: u64) -> Option<Request> {
    let index = requests.iter().position(|request| request.id == id)?;
    Some(requests.remove(index))
}

/// Les demandes en attente d'un viewer, de la plus récente à la plus
/// ancienne.
pub fn of_user<'a>(requests: &'a [Request], user_id: &str, login: &str) -> Vec<&'a Request> {
    let mut mine: Vec<&Request> = requests
        .iter()
        .filter(|request| {
            (!user_id.is_empty() && request.requester.user_id == user_id)
                || (!login.is_empty() && request.requester.login.eq_ignore_ascii_case(login))
        })
        .collect();
    mine.sort_by_key(|request| std::cmp::Reverse((request.requested_at, request.id)));
    mine
}
