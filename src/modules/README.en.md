# Modules

[Back to the README](../../README.en.md) · [Français](README.md)

Each module has two halves: a folder here, on the Rust side, and a script in
`ui/modules/`, on the page side.

| Module | Folder | Page |
| --- | --- | --- |
| [Screen time](screen_time/README.en.md) | `screen_time/` | `ui/modules/screen-time.js` |
| [System](system/README.en.md) | `system/` | `ui/modules/system.js` |
| [Performance](performance/README.en.md) | `performance/` | `ui/modules/performance.js` |
| [Storage](storage/README.en.md) | `storage/` | `ui/modules/storage.js` |
| [Text to speech](speech/README.en.md) | `speech/` | `ui/modules/speech.js` |

## Adding a module

The host provides everything else: the home grid, the widget catalog, sizes,
pinning to the desktop, notifications, light and dark themes, saving the
layout. A module only writes what belongs to it. Example: a stock market
widget.

**1. The Rust half**: `src/modules/markets.rs`

```rust
use serde_json::{Value, json};
use super::Module;
use crate::ipc::Responder;

pub struct Markets;

impl Module for Markets {
    fn id(&self) -> &'static str { "markets" }

    fn script(&self) -> &'static str {
        include_str!("../../ui/modules/markets.js")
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

The responder can move to another thread: the interface does not freeze
during the network request.

**2. The page half**: `ui/modules/markets.js`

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

**3. Registration**: `pub mod markets;` and one line in `registry()`, in
`src/modules/mod.rs`.

The widget then shows up in *Ajouter un widget* (add a widget), changes size
and pins to the desktop. A module can also:

| Need | How |
| --- | --- |
| Pages in the sidebar | `pages: [{ id, title, icon, render(root, ctx) }]` |
| A permanent background task | `Module::start`, on its own thread |
| Notify the user | `ModuleContext.host.notify(Notice { … })`, buttons included |
| Push an update to the pages | `host.broadcast("markets.update", …)`, and `events` on the widget side |
| Place widgets on first launch | `Module::default_widgets` |
| Store its data | `paths::module_dir("markets")` |

Full contract: at the top of `ui/core.js` on the page side, `src/modules/mod.rs`
on the Rust side. The available icons are the Lucide ones declared in
`ui/core.js`.

The code comments and UI strings stay in French, as in the rest of the
project (see [Contributing](../../CONTRIBUTING.en.md#conventions)).
