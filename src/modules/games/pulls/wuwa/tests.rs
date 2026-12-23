use super::super::{catalog::Catalog, genshin::Genshin, stats, store, transfer};
use super::*;
use serde_json::Value;
use std::cell::Cell;

const LINK: &str = "https://aki-gm-resources-oversea.aki-game.net/aki/gacha/index.html#/record?player_id=600000001&svr_area=global&record_id=test&resources_id=resource&svr_id=server";

fn row(number: u64, rank: u8) -> Value {
    json!({"num":number,"cardPoolType":1,"playerId":"600000001","name":"Objet","qualityLevel":rank,"count":1,"time":"2026-07-12T23:15:17Z"})
}

#[test]
fn links_are_bound_to_the_game() {
    assert_eq!(Wuwa.parse_link(LINK).unwrap(), LINK);
    for broken in [
        LINK.replace("aki-game.net", "example.org"),
        LINK.replace("global", "cn"),
        LINK.replace("record_id=", "missing="),
        format!("{LINK}&player_id=7"),
    ] {
        assert!(Wuwa.parse_link(&broken).is_err());
    }
}

#[test]
fn every_banner_is_queried_and_a_failure_keeps_finished_pools() {
    let calls = Cell::new(0);
    let send = |url: &str, body: &Value| {
        assert_eq!(url, API);
        assert_eq!(body["cardPoolId"], "resource");
        calls.set(calls.get() + 1);
        assert_eq!(body["cardPoolType"], calls.get().to_string());
        Ok(json!({"code":0,"data":[]}))
    };
    let mut net = Net {
        get: &|_| unreachable!(),
        post: &send,
        pause: &|_| {},
    };
    let read = Wuwa.fetch(&[LINK.into()], &Known::new(), &net, &mut |_, _| true);
    assert_eq!(read.pools.len(), 13);
    net.post = &|_, body| {
        Ok(if body["cardPoolType"] == "3" {
            json!({"code":7,"message":"test"})
        } else {
            json!({"code":0,"data":[]})
        })
    };
    let read = Wuwa.fetch(&[LINK.into()], &Known::new(), &net, &mut |_, _| true);
    assert_eq!(read.pools.len(), 2);
    assert!(!read.error.unwrap().contains("test"));
    let stopped = Wuwa.fetch(&[LINK.into()], &Known::new(), &net, &mut |_, _| false);
    assert_eq!(stopped.pools.len(), 1);
    assert!(stopped.error.is_some());
}

#[test]
fn both_sources_keep_the_same_order_for_a_ten_pull() {
    let mut rows: Vec<_> = (1..=10)
        .map(|i| row(i, if i == 3 { 4 } else { 3 }))
        .collect();
    rows.reverse();
    let tracker = json!({"pulls":rows});
    for r in &mut rows {
        r["time"] = json!("2026-07-13 00:15:17")
    }
    let kuro = json!({"playerId":"600000001","banners":{"1":rows}});
    let parse = |value: Value| {
        transfer::parse(&value.to_string(), "wuwa", &Catalog::default())
            .unwrap()
            .remove(0)
            .pools
            .remove(0)
            .1
    };
    let mut pulls = parse(tracker);
    let game = parse(kuro);
    for (a, b) in pulls.iter().zip(&game) {
        assert_eq!((&a.time, a.rank), (&b.time, b.rank));
    }
    assert_eq!(store::merge(&mut pulls, game), 0);
    assert_eq!(pulls.len(), 10);
    assert_eq!(pulls[2].rank, 4);
    let account = super::super::model::Account {
        game: "wuwa".into(),
        uid: "600000001".into(),
        pools: [("1".into(), pulls.clone())].into(),
        ..Default::default()
    };
    assert_eq!(parse(transfer::to_atelier(&account)), pulls);
}

#[test]
fn only_wuwa_resets_the_lower_counter_on_a_five_star() {
    let pulls = [4, 3, 5, 3].map(|rank| Pull {
        rank,
        ..Default::default()
    });
    let state = stats::count(&pulls, &POOLS[0], &Wuwa);
    assert_eq!((state.top, state.second), (1, 1));
    assert_eq!(
        stats::count(&pulls, &Genshin.pools()[0], &Genshin).second,
        3
    );
    assert!(Wuwa.finished(&POOLS[5], &pulls));
    assert!(!Wuwa.finished(&POOLS[0], &pulls));
}

#[test]
fn invalid_or_mixed_data_cannot_join_another_account() {
    let mut other = row(1, 4);
    other["playerId"] = json!("500000002");
    let file = json!({"pulls":[row(1,5),other]});
    let data = imports(&file).unwrap();
    assert_eq!(data.len(), 2);
    assert_eq!(data[0].pools[0].1[0].time, "2026-07-12 18:15:17");
    assert!(imports(&json!({"pulls":[row(1,3),row(1,5)]})).is_err());
    assert!(history::page("2", &[row(1, 5)]).is_err());
}

/// Les deux sauvegardes restent sur le PC. Le test écrit seulement dans
/// une copie portable et compare toutes les positions, y compris les doublons.
#[test]
#[ignore = "sauvegardes locales de WuWa Tracker et de Kuro"]
fn saved_histories_agree() {
    assert!(crate::paths::is_portable());
    let file = |name: &str| std::fs::read_to_string(std::env::var(name).unwrap()).unwrap();
    let shared = crate::modules::games::Games::new().shared;
    let tracker = file("ATELIER_WUWA_TRACKER");
    let raw = file("ATELIER_WUWA_API");
    let expected: Value = serde_json::from_str(&file("ATELIER_WUWA_REFERENCE")).unwrap();
    let uid = expected["playerId"].as_str().unwrap();
    let result = super::super::import_text(&shared, &Wuwa, &tracker).unwrap();
    assert_eq!(result["read"], result["added"]);
    let second = super::super::import_text(&shared, &Wuwa, &raw).unwrap();
    assert_eq!(second["added"], 0);
    let account = store::load("wuwa", uid).unwrap().unwrap();
    for pool in POOLS {
        let pulls = &account.pools[pool.id];
        let reference = expected["pools"][pool.id].as_array().unwrap();
        assert_eq!(pulls.len(), reference.len());
        let marks = stats::count(pulls, pool, &Wuwa);
        for ((pull, mark), row) in pulls.iter().zip(&marks.marks).zip(reference) {
            assert_eq!(pull.time, row["time"]);
            assert_eq!(pull.item.as_deref(), row["item"].as_str());
            assert_eq!(pull.rank, row["rank"]);
            if pull.rank >= 4 {
                assert_eq!(
                    mark.pity,
                    row[if pull.rank == 5 { "pity5" } else { "pity4" }]
                );
            }
        }
        let counts = &expected["counters"][pool.id];
        assert_eq!(marks.top, counts["since5"]);
        assert_eq!(marks.second, counts["since4OrBetter"]);
    }
    println!(
        "{} tirages, dont {} communs",
        account.total(),
        second["read"]
    );
}
