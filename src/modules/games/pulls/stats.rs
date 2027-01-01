//! La pity et le tirage au sort, calculés sur l'historique gardé.

use serde_json::{Value, json};

use super::catalog::Catalog;
use super::model::Pull;
use super::provider::{Pool, Provider};

/// Ce qu'est devenu le tirage au sort entre la vedette et un autre objet.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Duel {
    Won,
    Lost,
    /// La vedette était promise : le tirage précédent avait été perdu.
    Guaranteed,
    /// Première vedette de l'historique : rien ne dit si elle était promise.
    Unknown,
}

impl Duel {
    fn key(self) -> &'static str {
        match self {
            Duel::Won => "won",
            Duel::Lost => "lost",
            Duel::Guaranteed => "guaranteed",
            Duel::Unknown => "unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Mark {
    /// Rang de l'invocation depuis la précédente de même rang.
    pub pity: u32,
    /// Faux pour la première : l'historique commence peut-être après elle, la
    /// vraie pity est au moins celle-ci.
    pub exact: bool,
    pub duel: Option<Duel>,
}

#[derive(Debug, Default)]
pub struct Counters {
    pub marks: Vec<Mark>,
    /// Invocations depuis le dernier objet de chaque rang.
    pub top: u32,
    pub second: u32,
    pub top_exact: bool,
    /// La prochaine vedette est promise ; `None` si l'historique ne le dit pas.
    pub promised: Option<bool>,
}

pub fn count(pulls: &[Pull], pool: &Pool, provider: &dyn Provider) -> Counters {
    let top_rank = provider.top_rank();
    let mut state = Counters::default();
    let mut second_exact = false;
    for pull in pulls {
        if pull.free {
            state.marks.push(Mark {
                pity: 0,
                exact: false,
                duel: None,
            });
            continue;
        }
        state.top += 1;
        state.second += 1;
        let mut mark = Mark {
            pity: 0,
            exact: true,
            duel: None,
        };
        if pull.rank == top_rank {
            mark.pity = state.top;
            mark.exact = state.top_exact;
            if provider.resets_top(pool, pull) {
                state.top = 0;
                state.top_exact = true;
            }
            if provider.resets_second() {
                state.second = 0;
                second_exact = true;
            }
            if pool.duel.is_some()
                && let Some(item) = &pull.item
            {
                let off = provider.off_banner(item, &pull.time);
                mark.duel = Some(match (off, state.promised) {
                    (true, _) => Duel::Lost,
                    (false, Some(true)) => Duel::Guaranteed,
                    (false, Some(false)) => Duel::Won,
                    (false, None) => Duel::Unknown,
                });
                state.promised = Some(off);
            } else if pool.duel.is_some() {
                mark.duel = Some(Duel::Unknown);
                state.promised = None;
            }
        } else if pull.rank == top_rank - 1 {
            mark.pity = state.second;
            mark.exact = second_exact;
            state.second = 0;
            second_exact = true;
        }
        state.marks.push(mark);
    }
    state
}

fn average(marks: impl Iterator<Item = Mark>) -> Option<f64> {
    let exact: Vec<u32> = marks
        .filter(|mark| mark.exact)
        .map(|mark| mark.pity)
        .collect();
    (!exact.is_empty()).then(|| f64::from(exact.iter().sum::<u32>()) / exact.len() as f64)
}

/// Une bannière pour la page : ses compteurs, puis chaque invocation avec sa
/// pity, de la plus ancienne à la plus récente.
pub fn view(pulls: &[Pull], pool: &Pool, provider: &dyn Provider, catalog: &Catalog) -> Value {
    let state = count(pulls, pool, provider);
    with_counters(pulls, pool, provider, catalog, &state)
}

pub(super) fn with_counters(
    pulls: &[Pull],
    pool: &Pool,
    provider: &dyn Provider,
    catalog: &Catalog,
    state: &Counters,
) -> Value {
    let top_rank = provider.top_rank();
    let of_rank = |rank: u8, resets_only: bool| {
        pulls
            .iter()
            .zip(&state.marks)
            .filter(move |(pull, _)| {
                pull.rank == rank && (!resets_only || provider.resets_top(pool, pull))
            })
            .map(|(_, mark)| *mark)
    };
    let duels = |wanted: Duel| {
        state
            .marks
            .iter()
            .filter(|mark| mark.duel == Some(wanted))
            .count()
    };
    json!({
        "id": pool.id,
        "name": pool.name,
        "hardTop": pool.hard_top,
        "hardSecond": pool.hard_second,
        "secondOrBetter": provider.resets_second(),
        "finished": provider.finished(pool, pulls),
        "unitCost": provider.unit_cost(pool),
        "duel": pool.duel,
        "total": pulls.len(),
        "free": pulls.iter().filter(|pull| pull.free).count(),
        "top": state.top,
        "topExact": state.top_exact,
        "second": state.second,
        "promised": state.promised,
        "topCount": of_rank(top_rank, false).count(),
        "secondCount": of_rank(top_rank - 1, false).count(),
        "topAverage": average(of_rank(top_rank, true)),
        "secondAverage": average(of_rank(top_rank - 1, false)),
        "won": duels(Duel::Won),
        "lost": duels(Duel::Lost),
        "pulls": pulls.iter().zip(&state.marks).map(|(pull, mark)| {
            let item = pull.item.as_deref().and_then(|id| catalog.item(id));
            json!({
                "item": pull.item,
                "free": pull.free,
                "resetsTop": provider.resets_top(pool, pull),
                "banner": pull.banner,
                "name": item.filter(|item| !item.name.is_empty()).map_or(pull.name.as_str(), |item| item.name.as_str()),
                "kind": pull.kind,
                "rank": pull.rank,
                "time": pull.time,
                "pity": mark.pity,
                "exact": mark.exact,
                "duel": mark.duel.map(Duel::key),
            })
        }).collect::<Vec<_>>(),
    })
}

#[cfg(test)]
mod tests {
    use super::super::genshin::Genshin;
    use super::*;

    const DILUC: &str = "10000016";
    const VARESA: &str = "10000111";

    fn pulls(list: &[(u8, &str)]) -> Vec<Pull> {
        list.iter()
            .map(|(rank, item)| Pull {
                rank: *rank,
                item: Some(item.to_string()),
                time: "2026-01-01 00:00:00".into(),
                ..Pull::default()
            })
            .collect()
    }

    #[test]
    fn a_loss_promises_the_next_featured_one() {
        let list = pulls(&[
            (5, VARESA),
            (3, "x"),
            (5, DILUC),
            (5, VARESA),
            (3, "x"),
            (3, "x"),
            (5, VARESA),
            (5, DILUC),
            (3, "x"),
        ]);
        let state = count(&list, &Genshin.pools()[0], &Genshin);
        let fives: Vec<(u32, bool, Duel)> = state
            .marks
            .iter()
            .filter_map(|mark| Some((mark.pity, mark.exact, mark.duel?)))
            .collect();
        assert_eq!(
            fives,
            [
                (1, false, Duel::Unknown),
                (2, true, Duel::Lost),
                (1, true, Duel::Guaranteed),
                (3, true, Duel::Won),
                (1, true, Duel::Lost),
            ]
        );
        assert_eq!((state.top, state.promised), (1, Some(true)));
    }

    #[test]
    fn a_missing_item_cannot_confirm_a_win_or_a_guarantee() {
        let mut list = pulls(&[(5, VARESA), (5, "x"), (5, VARESA)]);
        list[1].item = None;
        let state = count(&list, &Genshin.pools()[0], &Genshin);
        assert_eq!(state.marks[1].duel, Some(Duel::Unknown));
        assert_eq!(state.marks[2].duel, Some(Duel::Unknown));
    }

    #[test]
    fn a_pool_without_draw_has_no_duel() {
        let list = pulls(&[(5, DILUC), (4, "y"), (3, "x")]);
        let state = count(&list, &Genshin.pools()[3], &Genshin);
        assert!(state.marks.iter().all(|mark| mark.duel.is_none()));
        assert_eq!((state.top, state.second, state.promised), (2, 1, None));
    }

    #[test]
    fn an_uncertain_pity_stays_out_of_the_average() {
        let list = pulls(&[(3, "x"), (5, DILUC), (3, "x"), (3, "x"), (5, DILUC)]);
        let state = count(&list, &Genshin.pools()[3], &Genshin);
        let fives = state.marks.iter().copied().filter(|mark| mark.pity > 0);
        assert_eq!(average(fives), Some(3.0));
    }
}
