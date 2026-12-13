# Les modules

[Retour au README](../../README.md) · [English](README.en.md)

Chaque module a deux moitiés : un dossier ici, côté Rust, et un dossier du même nom dans `ui/modules/`, côté page.

| Module | Dossier | Page |
| --- | --- | --- |
| [Temps d'écran](screen_time/README.md) | `screen_time/` | `ui/modules/screen-time/` |
| [Système](system/README.md) | `system/` | `ui/modules/system/` |
| [Performances](performance/README.md) | `performance/` | `ui/modules/performance/` |
| [Stockage](storage/README.md) | `storage/` | `ui/modules/storage/` |
| [Synthèse vocale](speech/README.md) | `speech/` | `ui/modules/speech/` |
| [Assistant](assistant/README.md) | `assistant/` | `ui/modules/assistant/` |
| [Jeux](games/README.md) | `games/` | `ui/modules/games/` |

## Ajouter un module

L'hôte fournit tout le reste : grille d'accueil, catalogue des widgets,
tailles, épinglage sur le bureau, notifications, thème clair ou sombre,
persistance de la disposition. Un module n'écrit que ce qui lui est propre.
Exemple : un widget de bourse.

**1. La moitié Rust** : `src/modules/markets.rs`

```rust
use serde_json::{Value, json};
use super::Module;
use crate::ipc::Responder;

pub struct Markets;

impl Module for Markets {
    fn id(&self) -> &'static str { "markets" }

    fn script(&self) -> &'static str {
        crate::ui_files!("modules/markets/module.js")
    }

    fn handle(&self, method: &str, params: Value, reply: Responder) {
        match method {
            // Le répondeur peut partir dans un autre fil : l'interface ne
            // se fige pas pendant la requête réseau.
            "quote" => {
                let symbol = params["symbol"].as_str().unwrap_or("AAPL").to_string();
                std::thread::spawn(move || {
                    let price = 0.0; // appel au service de cotation
                    reply.ok(json!({ "symbol": symbol, "price": price }));
                });
            }
            other => reply.err(format!("méthode inconnue : {other}")),
        }
    }
}
```

**2. La moitié page** : `ui/modules/markets/module.js`

```js
Atelier.module({ id: "markets", name: "Bourse", icon: "chart", pages: [] });

Atelier.widget({
  id: "markets.quote",
  module: "markets",
  title: "Bourse",
  description: "Le cours d'une action, mis à jour toutes les 30 secondes.",
  icon: "chart",
  sizes: ["s", "m"],
  refresh: 30,
  async render(el, ctx) {
    const quote = await ctx.request("quote", { symbol: "AAPL" });
    el.innerHTML = `<div class="w-hero">${quote.price}</div>
                    <div class="w-sub">${ctx.escape(quote.symbol)}</div>`;
  },
});
```

Un module qui grandit se coupe en fichiers, dans son dossier : `style.css`
pour ses styles (rendus par `style()`), `format.js` pour sa mise en forme,
`pages/` et `widgets/` pour le reste. `ui_files!` les colle dans l'ordre
donné et ils partagent la même portée, sans `import`. `module.js`, qui
déclare les pages et les widgets, vient en dernier. Un fichier ne dépasse
pas 400 lignes (voir [Contribuer](../../CONTRIBUTING.md#taille-des-fichiers-et-code-partagé)).

**3. L'inscription** : `pub mod markets;` et une ligne dans `registry()`, dans
`src/modules/mod.rs`.

Le widget apparaît alors dans **Ajouter un widget**, change de taille et
s'épingle sur le bureau. Un module peut aussi :

| Besoin | Moyen |
| --- | --- |
| Des pages dans la barre latérale | `pages: [{ id, title, icon, render(root, ctx) }]` |
| Un travail de fond permanent | `Module::start`, sur son propre fil |
| Prévenir l'utilisateur | `ModuleContext.host.notify(Notice { … })`, boutons inclus |
| Pousser une mise à jour aux pages | `host.broadcast("markets.update", …)`, et `events` côté widget |
| Poser des widgets au premier lancement | `Module::default_widgets` |
| Ranger ses données | `paths::module_dir("markets")` |

Contrat complet : en tête de `ui/core/registry.js` côté page, `src/modules/mod.rs` côté
Rust. Les icônes disponibles sont celles de la bibliothèque Lucide déclarées
dans `ui/core/icons.js`.
