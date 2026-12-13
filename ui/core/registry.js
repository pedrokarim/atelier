/*
  Noyau commun à toutes les pages : dialogue avec l'hôte, registre des
  modules et des widgets, mise en forme, et petits composants (infobulle,
  menus, boîtes de dialogue).

  Le contrat d'un widget, côté page :

    Atelier.widget({
      id: "markets.quote",          // préfixé par l'identifiant du module
      module: "markets",
      title: "Bourse",
      description: "Cours d'une action, mis à jour en continu.",
      sizes: ["s", "m", "l"],       // tailles proposées ; la première est la taille par défaut
      refresh: 30,                  // secondes entre deux rendus (0 : jamais)
      events: ["markets.update"],   // événements de l'hôte qui provoquent un rendu
      async render(el, ctx) {       // appelé au montage puis à chaque rafraîchissement
        const quote = await ctx.request("quote", { symbol: "AAPL" });
        el.innerHTML = `…`;
      },
    });

  `ctx` offre : `size`, `settings`, `request(method, params)` (vers la moitié
  Rust du module), `open(route, params)` (ouvre une page dans la fenêtre
  principale) et `tip(element, html)` (infobulle).
*/

/* --- Registre ---------------------------------------------------------- */

function module(definition) {
  const entry = { pages: [], ...definition };
  (disabledIds.has(definition.id) ? dormantModules : modules).set(definition.id, entry);
}

function widget(definition) {
  if (disabledIds.has(definition.module || String(definition.id).split(".")[0])) return;
  widgets.set(definition.id, {
    sizes: ["m"],
    refresh: 0,
    ...definition,
  });
}

/* Voile plein écran d'un module, ouvert par l'hôte dans sa propre fenêtre
   (le lanceur de jeux). `mount(root, ctx)` rend `{ open, closed, destroy }` ;
   `ctx` offre `request(method, params)` et `close()`. */
const overlays = new Map();

function overlay(definition) {
  if (disabledIds.has(definition.module || String(definition.id).split(".")[0])) return;
  overlays.set(definition.id, definition);
}

/* Widget libre du bureau (île, média, étagère de jeux) : pas de carte ni de
   grille, une fenêtre transparente où le widget dessine sa surface. Il ne
   paraît ni sur l'accueil ni dans le catalogue ; on le pose depuis les
   réglages de son module.

     Atelier.deskWidget({
       id: "games.shelf", module: "games", title: "Jeux",
       canvas(settings) {            // taille de la fenêtre, assez grande pour ce qui se déplie
         return { width: 900, height: 480, anchor: "bottom-left" };
       },
       mount(root, ctx) { … return { update(settings), destroy() }; },
     });

   Les éléments marqués `data-hit` reçoivent les clics ; ailleurs, ils
   passent au bureau. Ceux marqués `data-drag` déplacent la fenêtre. */
const deskWidgets = new Map();

function deskWidget(definition) {
  if (disabledIds.has(definition.module || String(definition.id).split(".")[0])) return;
  deskWidgets.set(definition.id, definition);
}

/* Ce que l'assistant propose sur une page : `{ suggestions, context }`.
   Un module le déclare dans sa définition (`assist`, au niveau du module ou
   d'une page) ; les pages de l'application passent par `assist(route, …)`. */
const assists = new Map();

function assist(route, definition) {
  assists.set(route, definition);
}

function assistFor(route) {
  const path = String(route || "home").split("?")[0];
  if (assists.has(path)) return assists.get(path);
  const [moduleId, pageId] = path.split("/");
  const owner = modules.get(moduleId);
  const page = owner && owner.pages.find((candidate) => candidate.id === pageId);
  return (page && page.assist) || (owner && owner.assist) || null;
}

function moduleFailed(id, error) {
  console.error(`module ${id}`, error);
  failures.push({ id, message: String(error && error.message || error) });
}
