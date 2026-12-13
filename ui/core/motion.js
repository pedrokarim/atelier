/* --- Mouvement ---------------------------------------------------------

  Toutes les animations lancées en JS passent par ici. Chacune explique un
  changement : d'où vient un élément, où il va, quelle valeur a changé.
  Durées et courbes : les jetons --dur-*, --ease-*, --move-* de core/styles/base.css.
  Animations réduites ou fenêtre cachée : l'état final, tout de suite. La
  règle CSS « prefers-reduced-motion » ne touche ni element.animate() ni
  les transitions de vue : d'où still() dans chaque fonction.
  Plan complet : ANIMATIONS.local.md (hors dépôt).
*/
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const tokenCache = new Map();

function token(name) {
  if (!tokenCache.has(name)) {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    tokenCache.set(name, raw.endsWith("ms") ? parseFloat(raw) : raw);
  }
  return tokenCache.get(name);
}

function still() {
  return reducedMotion.matches || document.visibilityState === "hidden";
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/* Résolue dès que `element` reçoit un premier enfant. */
function filled(element) {
  if (element.firstChild) return Promise.resolve();
  return new Promise((done) => {
    const watcher = new MutationObserver(() => { watcher.disconnect(); done(); });
    watcher.observe(element, { childList: true });
  });
}

function frames(kind) {
  const start = {
    rise: { transform: `translateY(${token("--move-sm")})` },
    drop: { transform: `translateY(-${token("--move-sm")})` },
    side: { transform: `translateX(${token("--move-md")})` },
    shrink: { transform: "scale(0.96)" },
  }[kind];
  return start
    ? [{ opacity: 0, ...start }, { opacity: 1, transform: "none" }]
    : [{ opacity: 0 }, { opacity: 1 }];
}

/* Entrée : depuis `kind` jusqu'à l'état normal de l'élément. */
function enter(element, kind = "rise", duration = token("--dur-base")) {
  if (!element || still()) return Promise.resolve();
  return element.animate(frames(kind), { duration, easing: token("--ease-out") }).finished.catch(() => {});
}

/* Sortie : plus aucun clic, l'entrée jouée à l'envers, invisible jusqu'au retrait. */
function leave(element, kind = "rise", duration = token("--dur-fast")) {
  if (!element) return Promise.resolve();
  element.inert = true;
  if (still()) return Promise.resolve();
  return element.animate(frames(kind).reverse(), { duration, easing: token("--ease-in"), fill: "forwards" })
    .finished.catch(() => {});
}

/* Depuis un état donné ({ transform: "…" }) jusqu'au style actuel. */
function from(element, keyframe, duration = token("--dur-move"), easing = token("--ease-move")) {
  if (!element || still()) return;
  element.animate([{ ...keyframe, offset: 0 }], { duration, easing });
}

/*
  Suivi d'un rendu à l'autre : les éléments à clé (`items`, par défaut
  [data-key]) glissent de leur ancienne place à la nouvelle. À prendre
  juste avant d'écrire, après l'attente des données.
*/
function snapshot(root, { items = "[data-key]" } = {}) {
  if (!root || still()) return null;
  const rows = new Map();
  for (const node of root.querySelectorAll(items)) {
    if (node.dataset.key && !rows.has(node.dataset.key)) rows.set(node.dataset.key, node.getBoundingClientRect());
  }
  return { rows, items };
}

function play(root, before, { enter: entering = "fade" } = {}) {
  if (!before || !root || still()) return;
  // shortcut: 60 animations au plus par rendu, hors écran ignoré ; revoir si une liste visible dépasse 60 lignes.
  let budget = 60;
  for (const node of root.querySelectorAll(before.items)) {
    const box = node.getBoundingClientRect();
    if (budget <= 0 || box.bottom < 0 || box.top > innerHeight) continue;
    const old = before.rows.get(node.dataset.key);
    if (!old) {
      if (entering && before.rows.size) { enter(node, entering, token("--dur-fast")); budget -= 1; }
      continue;
    }
    const dx = old.left - box.left;
    const dy = old.top - box.top;
    if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
      from(node, { transform: `translate(${dx}px, ${dy}px)` });
      budget -= 1;
    }
  }
}

/* Redessine `root` par `update()` (synchrone ou non), puis anime ce qui a bougé. */
async function swap(root, update, options = {}) {
  const before = snapshot(root, options);
  await update();
  play(root, before, options);
}

/*
  Transition de vue autour d'un changement du DOM (fenêtre principale).
  L'affichage reste figé tant que `update` n'a pas fini : aucune requête
  attendue dedans, 150 ms au plus. `types` choisit l'animation dans le CSS.
*/
let activeTransition = null;

function transition(update, types = []) {
  if (!document.startViewTransition || still()) return Promise.resolve().then(update);
  activeTransition?.skipTransition();
  const current = document.startViewTransition({ update, types });
  activeTransition = current;
  current.ready.catch(() => {});
  current.finished.catch(() => {}).finally(() => {
    if (activeTransition === current) activeTransition = null;
  });
  return current.updateCallbackDone;
}
