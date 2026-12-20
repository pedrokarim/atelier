//! Les règles d'admission d'une demande : ce qui tient au viewer (file
//! fermée, liste noire, délai, limite par rang, file pleine), puis au titre
//! (listes noires, durée, doublons). Les doublons comptent la file, le
//! titre en cours et l'historique récent, jamais la playlist.

use super::Library;
use super::model::{Requester, same_track};
use super::requests;
use crate::modules::stream::rules::{Duplicates, Rank, Rules};
use crate::modules::stream::track::Track;

impl Library {
    /// Les règles acceptent-elles cette demande ? Sans `track`, seulement ce
    /// qui tient au viewer (avant la recherche) ; avec, tout. Le streamer
    /// passe toujours.
    pub fn admit(
        &self,
        rules: &Rules,
        requester: &Requester,
        track: Option<&Track>,
        now: i64,
    ) -> Result<(), String> {
        let rank = requester.rank;
        if rank == Rank::Broadcaster {
            return Ok(());
        }
        if !self.open && rank < Rank::Moderator {
            return Err("Les demandes sont fermées pour le moment.".into());
        }
        if rules.blocklist.bans(&requester.user_id, &requester.login) {
            return Err("Tu ne peux plus demander de titres ici.".into());
        }
        if rank < Rank::Moderator
            && let Some(last) = self.last_request_at.get(&requester.user_id)
        {
            let ready_at = last + i64::from(rules.cooldown_s) * 1000;
            if now < ready_at {
                let seconds = (ready_at - now + 999) / 1000;
                return Err(format!(
                    "Attends encore {seconds}\u{a0}s avant ta prochaine demande."
                ));
            }
        }
        if let Some(limit) = rules.max_pending.for_rank(rank) {
            let pending =
                requests::of_user(&self.requests, &requester.user_id, &requester.login).len();
            if pending as u32 >= limit {
                return Err(match limit {
                    0 => "Les demandes ne sont pas ouvertes à ton rang.".into(),
                    1 => "Tu as déjà une demande en attente.".into(),
                    _ => format!("Tu as déjà {pending} demandes en attente ({limit} au plus)."),
                });
            }
        }
        if let Some(max) = rules.max_queue_len
            && self.requests.len() as u32 >= max
        {
            return Err(format!("La file est pleine ({max} titres au plus)."));
        }
        let Some(track) = track else {
            return Ok(());
        };
        if let Some(refusal) = rules.blocklist.refusal(track) {
            return Err(refusal);
        }
        if let Some(refusal) = track.duration_ms.and_then(|ms| rules.duration_refusal(ms)) {
            return Err(refusal);
        }
        if rules.duplicates == Duplicates::Refuse {
            if self
                .requests
                .iter()
                .any(|request| same_track(&request.track, track))
            {
                return Err("Ce titre est déjà dans la file.".into());
            }
            if self
                .now
                .as_ref()
                .is_some_and(|now| same_track(&now.track, track))
            {
                return Err("Ce titre passe en ce moment.".into());
            }
            let window = i64::from(rules.duplicate_window_min) * 60_000;
            if window > 0 && self.history.played_since(track, now - window) {
                return Err(format!(
                    "Ce titre est passé il y a moins de {}\u{a0}min.",
                    rules.duplicate_window_min
                ));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::{add, library, playlist, track, viewer};
    use crate::modules::stream::queue::model::{Outcome, Requester};
    use crate::modules::stream::rules::{BannedViewer, Duplicates, Rank, Rules};

    #[test]
    fn duplicates_are_refused_in_the_queue_now_playing_and_recent_history_never_the_playlist() {
        let mut library = library();
        let rules = Rules {
            cooldown_s: 0,
            ..Rules::default()
        };
        let someone = viewer("autre", Rank::Viewer);
        playlist(&mut library, &["p"], false);
        assert_eq!(
            library.admit(&rules, &someone, Some(&track("p")), 0),
            Ok(())
        );

        add(&mut library, &rules, "a", "un", 0);
        let refused = library.admit(&rules, &someone, Some(&track("a")), 0);
        assert_eq!(refused.unwrap_err(), "Ce titre est déjà dans la file.");
        library.advance(&rules, Outcome::Completed, 0);
        assert!(
            library
                .admit(&rules, &someone, Some(&track("a")), 0)
                .unwrap_err()
                .contains("en ce moment")
        );
        library.advance(&rules, Outcome::Completed, 10 * 60_000);
        assert!(
            library
                .admit(&rules, &someone, Some(&track("a")), 20 * 60_000)
                .unwrap_err()
                .contains("60\u{a0}min")
        );
        assert_eq!(
            library.admit(&rules, &someone, Some(&track("a")), 71 * 60_000),
            Ok(())
        );

        let allowed = Rules {
            duplicates: Duplicates::Allow,
            ..rules
        };
        assert_eq!(
            library.admit(&allowed, &someone, Some(&track("a")), 20 * 60_000),
            Ok(())
        );
    }

    #[test]
    fn admission_follows_the_rules_and_the_streamer_always_passes() {
        let mut library = library();
        let rules = Rules::default();
        let fan = viewer("fan", Rank::Viewer);
        add(&mut library, &rules, "a", "fan", 0);
        let early = library.admit(&rules, &fan, None, 10_000).unwrap_err();
        assert_eq!(
            early,
            "Attends encore 20\u{a0}s avant ta prochaine demande."
        );
        add(&mut library, &rules, "b", "fan", 40_000);
        let full = library.admit(&rules, &fan, None, 100_000).unwrap_err();
        assert_eq!(full, "Tu as déjà 2 demandes en attente (2 au plus).");
        let subscriber = Requester {
            rank: Rank::Subscriber,
            ..fan.clone()
        };
        assert_eq!(library.admit(&rules, &subscriber, None, 100_000), Ok(()));

        library.open = false;
        let closed = library
            .admit(&rules, &viewer("x", Rank::Vip), None, 0)
            .unwrap_err();
        assert_eq!(closed, "Les demandes sont fermées pour le moment.");
        assert_eq!(
            library.admit(&rules, &viewer("m", Rank::Moderator), None, 0),
            Ok(())
        );
        library.open = true;

        let mut strict = rules.clone();
        strict.blocklist.words.push("Nightcore".into());
        strict.blocklist.viewers.push(BannedViewer {
            user_id: None,
            login: "troll".into(),
        });
        strict.max_queue_len = Some(2);
        let other = viewer("other", Rank::Viewer);
        assert!(
            library
                .admit(&strict, &other, None, 0)
                .unwrap_err()
                .contains("pleine")
        );
        strict.max_queue_len = None;
        let mut loud = track("z");
        loud.title = "Song (NIGHTCORE édit)".into();
        assert_eq!(
            library.admit(&strict, &other, Some(&loud), 0).unwrap_err(),
            "Ce titre contient un mot interdit."
        );
        let mut long = track("y");
        long.duration_ms = Some(361_000);
        assert!(
            library
                .admit(&strict, &other, Some(&long), 0)
                .unwrap_err()
                .starts_with("Titre trop long")
        );
        assert!(
            library
                .admit(&strict, &viewer("Troll", Rank::Viewer), None, 0)
                .is_err()
        );
        let streamer = viewer("chaine", Rank::Broadcaster);
        assert_eq!(library.admit(&strict, &streamer, Some(&long), 0), Ok(()));
    }
}
