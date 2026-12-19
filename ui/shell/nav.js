"use strict";

const A = Atelier;
const $ = (id) => document.getElementById(id);
const boot = A.boot;

document.documentElement.style.setProperty("--cell", `${boot.cell}px`);
document.documentElement.style.setProperty("--board-gap", `${boot.gap}px`);

/* --- Navigation ---------------------------------------------------------- */

let currentRoute = null;
let cleanups = [];

function parseRoute(route) {
  const [path, query] = String(route || "home").split("?");
  return { path, params: Object.fromEntries(new URLSearchParams(query || "")) };
}

function navItems() {
  const items = [{ route: "home", label: "Accueil", icon: "home" }];
  for (const module of A.modules.values()) {
    const pages = module.pages.filter((page) => !page.hidden);
    if (!pages.length) continue;
    items.push({ group: module.name });
    for (const page of pages) {
      items.push({ route: `${module.id}/${page.id}`, label: page.title, icon: page.icon || module.icon || "grid", color: module.color });
    }
  }
  return items;
}

// Une route courte, donnée par un module, désigne d'abord une de ses pages :
// « settings » dans l'assistant mène à ses réglages, pas à ceux d'Atelier.
function moduleRoute(moduleId, next) {
  if (next.includes("/")) return next;
  if (A.modules.get(moduleId)?.pages.some((page) => page.id === next)) return `${moduleId}/${next}`;
  return next === "home" || next === "settings" ? next : `${moduleId}/${next}`;
}

function renderNav() {
  const nav = $("nav");
  nav.innerHTML = "";
  for (const item of navItems()) {
    if (item.group) {
      nav.insertAdjacentHTML("beforeend", `<div class="nav-group">${A.escape(item.group)}</div>`);
      continue;
    }
    const button = document.createElement("button");
    button.className = "nav-item";
    button.dataset.route = item.route;
    button.dataset.tip = item.label;
    if (item.color) button.style.setProperty("--mod", `var(--hue-${item.color})`);
    button.innerHTML = `${A.icon(item.icon, 18)}<span>${A.escape(item.label)}</span>`;
    nav.appendChild(button);
  }
  $("navSettings").innerHTML = `${A.icon("settings", 18)}<span>Réglages</span>`;
  $("navSettings").dataset.tip = "Réglages";

  document.querySelectorAll(".nav-item").forEach((button) =>
    button.addEventListener("click", () => navigate(button.dataset.route)));
}

// La barre de titre rappelle où l'on est : la page de module garde son
// module en tête, avec sa couleur.
function showWhere(path) {
  const where = $("titleWhere");
  where.style.removeProperty("--mod");
  if (path === "home" || path === "settings" || path === "lab" || path === "welcome") {
    const label = { home: "Accueil", settings: "Réglages", lab: "Laboratoire", welcome: boot.onboarding ? "Bienvenue" : "Modules" }[path];
    where.innerHTML = `<span><b>${label}</b></span>`;
    return;
  }
  const [moduleId, pageId] = path.split("/");
  const module = A.modules.get(moduleId);
  if (!module) { where.innerHTML = ""; return; }
  const page = module.pages.find((candidate) => candidate.id === pageId);
  if (module.color) where.style.setProperty("--mod", `var(--hue-${module.color})`);
  where.innerHTML = `${A.icon(module.icon || "grid", 16)}<span>${A.escape(module.name)}${page ? `${A.sep}<b>${A.escape(page.title)}</b>` : ""}</span>`;
}

const navIndicator = document.createElement("i");
navIndicator.className = "nav-indicator";
navIndicator.setAttribute("aria-hidden", "true");

/* L'entrée de la page ouverte reste lisible : la liste défile pour la sortir
   du fondu des bords (40 px) quand le menu est plus haut que la fenêtre. */
function revealNavItem(item) {
  const list = $("sideScroll");
  const box = item.getBoundingClientRect();
  const frame = list.getBoundingClientRect();
  const room = 48;
  if (box.bottom > frame.bottom - room) list.scrollTop += box.bottom - (frame.bottom - room);
  else if (box.top < frame.top + room && list.scrollTop > 0) list.scrollTop -= frame.top + room - box.top;
}

/* La pastille glisse de l'ancienne entrée à la nouvelle. Elle reste sous les
   libellés : son entrée passe sous les autres le temps du trajet, sinon
   la pastille recouvrirait les entrées qu'elle traverse. */
function slideIndicator(active, from) {
  const to = navIndicator.getBoundingClientRect();
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if ((!dx && !dy) || A.motion.still() || from.width !== to.width) return;
  active.style.zIndex = "0";
  const animation = navIndicator.animate(
    [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
    { duration: A.motion.token("--dur-move"), easing: A.motion.token("--ease-move") },
  );
  const reset = () => { active.style.zIndex = ""; };
  animation.finished.then(reset, reset);
}

function markCurrent(path) {
  showWhere(path);
  const active = [...document.querySelectorAll(".nav-item")].find((button) => button.dataset.route === path);
  const from = navIndicator.isConnected ? navIndicator.getBoundingClientRect() : null;
  if (active) {
    active.prepend(navIndicator);
    revealNavItem(active);
    if (from) slideIndicator(active, from);
  } else navIndicator.remove();
  // Une page cachée (fiche d'application) éclaire l'entrée de son module.
  document.querySelectorAll(".nav-item").forEach((button) => {
    const route = button.dataset.route;
    const active = route === path;
    button.setAttribute("aria-current", active ? "page" : "false");
  });
}

function runCleanups() {
  for (const cleanup of cleanups) {
    try { cleanup(); } catch (error) { console.error(error); }
  }
  cleanups = [];
  A.hideTooltip();
  A.closePopover();
}

async function navigate(route, params) {
  const target = params ? A.routeString(route, params) : route;
  const { path, params: query } = parseRoute(target);
  runCleanups();
  // La page d'où l'on vient : le contexte que l'assistant reçoit.
  if (currentRoute && !currentRoute.startsWith("assistant/")) A.previousRoute = currentRoute;
  const first = currentRoute === null;
  currentRoute = target;
  A.emit("route", target);

  const page = $("page");
  // Chaque navigation reçoit son propre conteneur. Une page quittée peut
  // encore finir un rafraîchissement en cours (une requête lente) : elle écrit
  // alors dans un conteneur qui n'est plus affiché, sans écraser la nouvelle.
  const view = document.createElement("div");
  let rendering = null;
  const swapIn = async () => {
    markCurrent(path);
    page.replaceChildren(view);
    $("scroll").scrollTop = 0;
    rendering = mountPage(view, path, query);
    // L'image d'arrivée attend le premier contenu, 150 ms au plus ; au-delà,
    // elle montre l'attente, et le contenu remplacera l'orbe.
    await Promise.race([A.motion.filled(view), A.motion.wait(150)]);
  };
  if (first) await swapIn();
  else await A.motion.transition(swapIn).catch(() => {});
  return rendering;
}

async function mountPage(view, path, query) {
  const page = $("page");
  if (path === "home") return renderHome(view);
  if (path === "settings") return renderSettings(view);
  if (path === "lab") return renderLab(view, query.module);
  if (path === "welcome") return renderWelcome(view);

  const [moduleId, pageId] = path.split("/");
  const module = A.modules.get(moduleId);
  const definition = module && module.pages.find((candidate) => candidate.id === pageId);
  if (!definition) {
    view.innerHTML = `<div class="empty">${A.icon("alert", 28)}Cette page n’existe pas.</div>`;
    return;
  }

  // Tant que la page n'a rien écrit (elle attend ses données), une orbe dit
  // qu'elle charge. Elle vit à côté du conteneur, pour qu'aucune page n'ait
  // à l'effacer elle-même.
  const waiting = document.createElement("div");
  waiting.innerHTML = A.loading(`Chargement de «\u00a0${definition.title}\u00a0»…`);
  page.append(waiting);
  const watcher = new MutationObserver(() => { if (view.firstChild) settle(); });
  function settle() {
    watcher.disconnect();
    waiting.remove();
  }
  watcher.observe(view, { childList: true });

  // Les graphiques d'une page prennent la couleur de son module (var(--mod)).
  if (module.color) view.style.setProperty("--mod", `var(--hue-${module.color})`);

  const ctx = {
    params: query,
    request: (method, args) => A.request(moduleId, method, args),
    navigate: (next, args) => navigate(moduleRoute(moduleId, next), args),
    // Une page déjà quittée ne démarre plus rien : ses minuteries et ses
    // abonnements iraient dans la liste de la page suivante.
    every(seconds, fn) {
      if (!view.isConnected) return;
      const timer = setInterval(fn, seconds * 1000);
      cleanups.push(() => clearInterval(timer));
    },
    onCleanup(fn) {
      if (view.isConnected) cleanups.push(fn);
      else fn();
    },
    on(event, fn) {
      const off = A.on(event, fn);
      if (view.isConnected) cleanups.push(off);
      else off();
    },
  };

  try {
    const cleanup = await definition.render(view, ctx);
    // Une page quittée avant la fin de son rendu garde ses minuteries pour
    // elle : on les arrête tout de suite.
    if (typeof cleanup === "function") {
      if (view.isConnected) cleanups.push(cleanup);
      else cleanup();
    }
  } catch (error) {
    if (!view.isConnected) {
      console.error(error);
      return;
    }
    view.innerHTML = `<div class="empty">${A.icon("alert", 28)}${A.escape(error.message || error)}</div>`;
  } finally {
    settle();
  }
}

A.navigate = (route) => navigate(route);
