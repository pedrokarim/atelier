use super::super::{stats, store, transfer};
use super::*;
use serde_json::{Value, json};
use std::cell::Cell;

fn row(seq: &str) -> Value {
    json!({"seqId":seq,"kind":"draw","charId":"chr_1","charName":"Nom","rarity":4,
        "poolId":"special_1","gachaTs":"1795742623179","isFree":false})
}

#[test]
fn free_draws_are_visible_but_never_reset_pity() {
    let mut pulls = vec![
        Pull {
            rank: 4,
            group: Some("a".into()),
            ..Pull::default()
        };
        5
    ];
    pulls[0].rank = 6;
    pulls[2].rank = 6;
    pulls[2].free = true;
    pulls[3].group = Some("b".into());
    pulls[4].group = Some("b".into());
    let pool = &POOLS[0];
    let state = stats::count(&pulls, pool, &Endfield);
    assert_eq!((state.top, state.second, state.marks[2].pity), (3, 3, 0));
    let mut catalog = Catalog::default();
    catalog.featured.insert("b".into(), "chr_1".into());
    let view = &views(pulls.clone(), pool, &catalog)[0];
    assert_eq!(view["featured"]["count"], 2);
    assert_eq!(view["featured"]["obtained"], false);
    assert_eq!(view["topCount"], 2);
    assert_eq!(views(pulls, &POOLS[4], &catalog).len(), 2);
}

#[test]
fn weapon_pity_counts_whole_batches() {
    let mut pulls = vec![
        Pull {
            rank: 4,
            ..Default::default()
        };
        40
    ];
    pulls[1].rank = 6;
    pulls[22].rank = 6;
    pulls[29].rank = 6;
    let state = weapon_counters(&pulls);
    assert_eq!(state.top, 1);
    assert_eq!(state.marks[22].pity, 2);
    assert_eq!(state.marks[29].pity, 2);
}

#[test]
fn backup_needs_one_matching_profile_on_the_same_server() {
    use super::super::model::Account;
    let data = json!({"server":"3","char":{"Special":{"list":[row("1")]}}});
    let import = backup(&data).unwrap();
    let mut saved = Account {
        uid: "s3r123".into(),
        pools: import.pools.clone().into_iter().collect(),
        ..Default::default()
    };
    assert_eq!(
        matching_account(&import, "3", std::slice::from_ref(&saved)).as_deref(),
        Some("s3r123")
    );
    assert!(matching_account(&import, "2", std::slice::from_ref(&saved)).is_none());
    let other = saved.clone();
    saved.uid = "s3r234".into();
    assert!(matching_account(&import, "3", &[other, saved]).is_none());
}

fn fetch(get: &dyn Fn(&str) -> Result<Value>) -> Fetched {
    let net = Net {
        get,
        post: &|_, _| unreachable!(),
        pause: &|_| {},
    };
    Endfield.fetch(
        &[json!({"server":"3","role":"42","token":"test+only"}).to_string()],
        &Known::new(),
        &net,
        &mut |_, _| true,
    )
}

#[test]
fn pagination_keeps_order_and_skips_rewards() {
    let calls = Cell::new(0);
    let result = fetch(&|url| {
        assert!(url.starts_with("https://ef-webview.gryphline.com/api/record/"));
        assert!(url.contains("token=test%2Bonly"));
        calls.set(calls.get() + 1);
        Ok(match calls.get() {
            1 => {
                json!({"code":0,"data":{"list":[row("3"),{"kind":"gift_intel_book","seqId":"2"}],"hasMore":true}})
            }
            2 => {
                assert!(url.ends_with("&seq_id=2"));
                json!({"code":0,"data":{"list":[row("1")],"hasMore":false}})
            }
            _ => json!({"code":0,"data":{"list":[],"hasMore":false}}),
        })
    });
    assert!(result.error.is_none() && result.link.is_none());
    assert_eq!(result.pools.len(), POOLS.len());
    assert_eq!(result.pools[0].1.len(), 2);
    assert_eq!(result.pools[0].1[0].id.as_deref(), Some("1"));
}

#[test]
fn partial_pages_and_error_urls_are_never_saved() {
    for repeat in [true, false] {
        let result = fetch(&|url| {
            if !repeat && url.contains("seq_id") {
                return Err(anyhow!("{url}"));
            }
            Ok(json!({"code":0,"data":{"list":[row("1")],"hasMore":true}}))
        });
        assert!(result.pools.is_empty() && result.link.is_none());
        assert!(!result.error.unwrap().contains("token"));
    }
}

#[test]
#[ignore = "sauvegarde personnelle, dossier portable"]
fn backup_round_trip() {
    assert!(crate::paths::is_portable());
    let raw = std::fs::read_to_string(std::env::var("ATELIER_ENDFIELD").unwrap()).unwrap();
    let mut data: Value = serde_json::from_str(&raw).unwrap();
    data["roleId"] = json!(std::env::var("ATELIER_ROLE").unwrap());
    let shared = crate::modules::games::Games::new().shared;
    let imported = super::super::import_text(&shared, &Endfield, &data.to_string()).unwrap();
    assert_eq!(imported["read"], 353);
    let again = super::super::import_text(&shared, &Endfield, &raw).unwrap();
    assert_eq!(again["added"], 0);
    let account = store::accounts("endfield").unwrap().remove(0);
    assert_eq!(account.total(), 353);
    let catalog = Catalog::load("endfield");
    let items = account
        .pools
        .values()
        .flatten()
        .map(|p| p.item.as_ref().unwrap())
        .collect::<std::collections::HashSet<_>>();
    println!(
        "{} objets, {} reconnus",
        items.len(),
        items.iter().filter(|id| catalog.item(id).is_some()).count()
    );
    let view = super::super::view(&shared, &json!({"game":"endfield"})).unwrap();
    for pool in view["pools"].as_array().unwrap() {
        println!(
            "{} : {}, pity {}, vedette {}",
            pool["id"], pool["total"], pool["top"], pool["featured"]
        );
    }
    let special = &view["pools"][0];
    assert_eq!(special["free"], 20);
    assert_eq!(special["top"], 22);
    assert_eq!(special["featured"]["count"], 20);
    let export = transfer::to_atelier(&account).to_string();
    let imported = transfer::parse(&export, "endfield", &catalog)
        .unwrap()
        .remove(0);
    assert_eq!(
        imported.pools,
        account.pools.into_iter().collect::<Vec<_>>()
    );
}

#[test]
#[ignore = "connexion interactive à SKPORT, lecture seule"]
fn live_history() {
    let stop = std::time::Instant::now();
    let session = login(|| stop.elapsed().as_secs() > 180).unwrap();
    let result = Endfield.fetch(
        &[session],
        &Known::new(),
        &super::super::net(),
        &mut |pool, n| {
            println!("{pool} {n}");
            true
        },
    );
    assert!(result.link.is_none());
    assert_eq!(result.error, None);
    assert_eq!(result.pools.len(), POOLS.len());
    let saved = std::env::var("ATELIER_ENDFIELD").ok();
    if let Some(path) = saved {
        let data = std::fs::read_to_string(path).unwrap();
        let data: Value = serde_json::from_str(&data).unwrap();
        let import = backup(&data).unwrap();
        let mut account = super::super::model::Account {
            game: "endfield".into(),
            uid: result.uid.unwrap(),
            ..Default::default()
        };
        for (pool, pulls) in result.pools {
            account.pools.insert(pool, pulls);
        }
        assert!(
            matching_account(
                &import,
                data["server"].as_str().unwrap(),
                std::slice::from_ref(&account)
            )
            .is_some()
        );
        let mut common = 0;
        for (pool, rows) in import.pools {
            let known = &account.pools[&pool];
            for row in rows {
                if let Some(api) = known.iter().find(|r| r.id == row.id) {
                    assert_eq!(
                        (&row.item, &row.time, row.free, row.rank),
                        (&api.item, &api.time, api.free, api.rank)
                    );
                    common += 1;
                }
            }
        }
        println!("{common} tirages communs");
        println!("Compte reconnu, {} tirages lus", account.total());
    }
}

#[test]
fn game_link_uses_the_matching_server_and_starts_at_page_one() {
    let net = Net {
        post: &|url, body| {
            assert_eq!(url, "https://u8.gryphline.com/game/role/v1/query_role_list");
            assert_eq!(body["token"], "a+b=");
            Ok(
                json!({"status":0,"data":{"roles":[{"serverId":"2","roleId":"99"},{"serverId":"3","roleId":"42"}]}}),
            )
        },
        get: &|url| {
            assert!(url.starts_with("https://ef-webview.gryphline.com/api/record/"));
            assert!(url.contains("token=a%2Bb%3D") && !url.contains("seq_id="));
            Ok(json!({"code":0,"data":{"list":[],"hasMore":false}}))
        },
        pause: &|_| {},
    };
    let link = Endfield
        .parse_link(
            "https://ef-webview.gryphline.com/api/record/char?seq_id=99&token=a%2Bb%3D&server_id=3",
        )
        .unwrap();
    let result = Endfield.fetch(&[link], &Known::new(), &net, &mut |_, _| true);
    assert_eq!(result.uid.as_deref(), Some("s3r42"));
    assert!(result.link.is_none() && result.error.is_none());
    assert_eq!(result.pools.len(), POOLS.len());
}

#[test]
#[ignore = "historique du jeu ouvert, lecture seule"]
fn live_cache() {
    let found = link::find();
    assert!(!found.links.is_empty());
    let result = Endfield.fetch(
        &found.links,
        &Known::new(),
        &super::super::net(),
        &mut |_, _| true,
    );
    assert_eq!(result.error, None);
    assert!(result.link.is_none());
    for (pool, rows) in result.pools {
        println!("{pool} {}", rows.len());
    }
}
