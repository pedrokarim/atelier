"use strict";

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

const Atelier = (() => {
  const boot = window.ATELIER_BOOT || {};
  const pending = new Map();
  const listeners = new Map();
  const modules = new Map();
  const widgets = new Map();
  const failures = [];
  // Modules désactivés dans Réglages : connus pour la liste, absents ailleurs.
  const disabledIds = new Set(boot.disabled || []);
  const dormantModules = new Map();
  let nextRequest = 1;

  /* --- Dialogue avec l'hôte --------------------------------------------- */

  function request(target, method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = nextRequest++;
      pending.set(id, { resolve, reject });
      window.chrome.webview.postMessage(
        JSON.stringify({ kind: "request", id, target, method, params }));
    });
  }

  function resolve(id, ok, value) {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (ok) entry.resolve(value);
    else entry.reject(new Error(value));
  }

  function on(event, handler) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(handler);
    return () => listeners.get(event).delete(handler);
  }

  function emit(event, payload) {
    for (const handler of listeners.get(event) || []) {
      try { handler(payload); } catch (error) { console.error(error); }
    }
  }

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

  /* --- Mise en forme ----------------------------------------------------- */

  const NBSP = " ";

  function escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[c]);
  }

  /* « 1 h 05 », « 12 min », « 40 s ». */
  function duration(seconds) {
    const total = Math.max(0, Math.round(seconds || 0));
    if (total < 60) return `${total}${NBSP}s`;
    const minutes = Math.floor(total / 60);
    if (minutes < 60) return `${minutes}${NBSP}min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours}${NBSP}h${NBSP}${String(rest).padStart(2, "0")}` : `${hours}${NBSP}h`;
  }

  /* Même chose en HTML, unités en retrait : pour les grands chiffres. */
  function durationHtml(seconds) {
    const total = Math.max(0, Math.round(seconds || 0));
    const unit = (text) => `<span class="unit">${text}</span>`;
    if (total < 60) return `${total}${unit("s")}`;
    const minutes = Math.floor(total / 60);
    if (minutes < 60) return `${minutes}${unit("min")}`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return `${hours}${unit("h")}${rest ? String(rest).padStart(2, "0") : ""}`;
  }

  /* Secondes depuis minuit, en heure lisible : « 15:57 ». */
  function clock(daySeconds) {
    const total = Math.max(0, Math.round(daySeconds));
    const hours = Math.floor(total / 3600) % 25;
    const minutes = Math.floor((total % 3600) / 60);
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  function parseDate(text) {
    const [year, month, day] = text.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function isoDate(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function addDays(text, days) {
    const date = parseDate(text);
    date.setDate(date.getDate() + days);
    return isoDate(date);
  }

  const formatters = {
    long: new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }),
    short: new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }),
    weekday: new Intl.DateTimeFormat("fr-FR", { weekday: "short" }),
    weekdayLong: new Intl.DateTimeFormat("fr-FR", { weekday: "long" }),
  };

  function dateLabel(text, style = "long") {
    return formatters[style].format(parseDate(text));
  }

  function capitalize(text) {
    return text ? text[0].toUpperCase() + text.slice(1) : text;
  }

  /* Variation relative, signée, avec espace insécable avant « % ». */
  function delta(current, reference) {
    if (!reference) return null;
    const change = Math.round(((current - reference) / reference) * 100);
    return { change, text: `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change)}${NBSP}%` };
  }

  /* --- Tailles, pourcentages, messages ----------------------------------- */

  const decimalFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
  const integerFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

  function scaledBytes(value) {
    const units = ["octets", "Ko", "Mo", "Go", "To"];
    let amount = Math.max(0, value || 0);
    let unit = 0;
    while (amount >= 1024 && unit < units.length - 1) {
      amount /= 1024;
      unit += 1;
    }
    const digits = unit >= 3 && amount < 100 ? 1 : 0;
    return { text: amount.toFixed(digits).replace(".", ","), unit: units[unit] };
  }

  /* « 7,3 Go », « 512 Mo ». */
  function bytes(value) {
    const { text, unit } = scaledBytes(value);
    return `${text}${NBSP}${unit}`;
  }

  /* Même chose, unité en retrait : pour les grands chiffres. */
  function bytesHtml(value) {
    const { text, unit } = scaledBytes(value);
    return `${text}<span class="unit">${unit}</span>`;
  }

  /* « 4,2 % », « 37 % ». */
  function percent(value) {
    return `${value >= 10 ? integerFormat.format(value) : decimalFormat.format(value)}${NBSP}%`;
  }

  /* Message d'erreur de l'hôte, en phrase : majuscule initiale, point final. */
  function sentence(text) {
    const value = String(text || "").trim();
    if (!value) return "";
    return capitalize(value) + (/[.!?]$/.test(value) ? "" : ".");
  }

  /* En-tête d'une page : titre, chapeau, actions à droite. */
  function pageHead(title, lede, actions = "") {
    return `
    <div class="page-head">
      <div class="titles">
        <h1 class="page-title">${title}</h1>
        ${lede ? `<p class="page-lede">${lede}</p>` : ""}
      </div>
      <div class="page-actions">${actions}</div>
    </div>`;
  }

  /*
    Réglages enregistrés dès qu'ils changent, sans bouton « Enregistrer » :
    case, choix et liste tout de suite, champ de texte après une pause de
    frappe (700 ms) ou à la sortie du champ, mot de passe à la sortie
    seulement. `save()` lit le formulaire et l'envoie. Une erreur créée par
    invalidInput() (saisie à corriger, champ déjà marqué) reste dans l'état
    de l'en-tête ; les autres partent aussi en toast. Les éléments sous
    [data-autosave="off"] gardent leur propre traitement. L'état s'affiche
    dans le .save-state que saveState() pose dans l'en-tête de la page.
  */
  function saveState() {
    return '<span class="save-state" aria-live="polite"></span>';
  }

  function invalidInput(message) {
    const error = new Error(message);
    error.invalid = true;
    return error;
  }

  function autosave(root, save) {
    let timer = 0;
    let dirty = false;
    let queue = Promise.resolve();
    const typed = (target) => target.matches('textarea, input:not([type]), input[type="text"], input[type="number"], input[type="search"], input[type="url"]');
    const skipped = (target) => Boolean(target.closest('[data-autosave="off"]'));

    function show(text, kind = "", detail = "") {
      const node = root.querySelector(".save-state");
      if (!node) return;
      node.dataset.kind = kind;
      node.title = detail;
      node.innerHTML = `${kind === "ok" ? icon("check", 14) : kind === "error" ? icon("alert", 14) : ""}<span>${escape(text)}</span>`;
    }

    function flush() {
      clearTimeout(timer);
      dirty = false;
      queue = queue.then(async () => {
        show("Enregistrement…");
        try {
          await save();
          show("Enregistré", "ok");
        } catch (error) {
          const message = sentence(error.message || error);
          show(error.invalid ? `À corriger${NBSP}: ${message}` : "Non enregistré", "error", message);
          if (!error.invalid) toast(message, "error");
        }
      });
      return queue;
    }

    root.addEventListener("input", (event) => {
      if (skipped(event.target) || !typed(event.target)) return;
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(flush, 700);
    });
    root.addEventListener("change", (event) => {
      if (skipped(event.target)) return;
      // Un champ de texte déjà enregistré après la pause n'a rien de neuf à sa sortie.
      if (typed(event.target) && !dirty) return;
      flush();
    });
    return { flush };
  }

  /* --- Icônes ------------------------------------------------------------ */

  /*
    Les icônes viennent du jeu choisi dans Réglages › Apparence, généré par
    scripts/icons/generate.py dans ui/vendor/icon-sets.js. Le code demande un
    concept (« trash »), jamais un nom de bibliothèque. Chaque <svg> garde son
    concept dans data-icon : un changement de jeu les redessine sur place,
    dans toutes les fenêtres, sans recharger la page.
  */
  const NO_ICONS = { default: "", sets: {} };

  function iconSets() {
    return window.ATELIER_ICONS || NO_ICONS;
  }

  function activeIconSet() {
    const { sets, default: fallback } = iconSets();
    const chosen = document.documentElement.dataset.icons;
    return sets[chosen] ? chosen : fallback;
  }

  function shapeOf(setId, name) {
    const set = iconSets().sets[setId];
    if (!set || !set.icons[name]) return null;
    return { body: set.icons[name], viewBox: set.frames[name] || set.viewBox };
  }

  function svg(shape, size, attributes) {
    const { body, viewBox } = shape || { body: "", viewBox: "0 0 24 24" };
    return `<svg width="${size}" height="${size}" viewBox="${viewBox}" fill="none" focusable="false"${attributes}>${body}</svg>`;
  }

  /* Un concept absent du jeu choisi se dessine dans le jeu par défaut. */
  function icon(name, size = 16, extra = "") {
    const shape = shapeOf(activeIconSet(), name) || shapeOf(iconSets().default, name);
    const hidden = /aria-label|role=/.test(extra) ? "" : ' aria-hidden="true"';
    return svg(shape, size, ` data-icon="${name}"${hidden}${extra ? ` ${extra}` : ""}`);
  }

  /* Une icône d'un jeu donné, pour l'aperçu des réglages : elle ne suit pas le jeu actif. */
  function iconFrom(setId, name, size = 16) {
    return svg(shapeOf(setId, name), size, ' aria-hidden="true"');
  }

  /* Le logo d'une marque (ui/vendor/brands.js), avec son nom pour les lecteurs d'écran. */
  function brand(id, size = 20) {
    const logo = (window.ATELIER_BRANDS || {})[id];
    if (!logo) return "";
    return `<svg class="brand-logo" width="${size}" height="${size}" viewBox="${logo.viewBox}" fill="${logo.fill}" role="img" aria-label="${logo.label}" focusable="false">${logo.body}</svg>`;
  }

  /*
    Marque d'un matériel d'après son nom (« NVIDIA GeForce RTX 4070 Laptop
    GPU », « Samsung SSD 990 PRO », « VG249Q3R »…) : la table est dans
    vendor/hardware-vendors.js. `vendorOf` rend la fiche ou null, `vendor`
    le logo prêt à poser (vide si la marque est inconnue).
  */
  function vendorOf(text) {
    const name = String(text || "");
    if (!name) return null;
    return (window.ATELIER_VENDORS || []).find((entry) => entry.match.some((pattern) => pattern.test(name))) || null;
  }

  function vendor(text, size = 16) {
    const entry = vendorOf(text);
    if (!entry) return "";
    if (entry.image) {
      return `<img class="brand-logo" src="${entry.image}" width="${size}" height="${size}" alt="${escape(entry.label)}" draggable="false">`;
    }
    return `<svg class="brand-logo" width="${size}" height="${size}" viewBox="${entry.viewBox}" fill="${entry.fill}" role="img" aria-label="${escape(entry.label)}" focusable="false">${entry.body}</svg>`;
  }

  function setIcons(id) {
    if (!iconSets().sets[id]) id = iconSets().default;
    if (document.documentElement.dataset.icons === id) return;
    document.documentElement.dataset.icons = id;
    document.querySelectorAll("svg[data-icon]").forEach((element) => {
      const shape = shapeOf(id, element.dataset.icon) || shapeOf(iconSets().default, element.dataset.icon);
      if (!shape) return;
      element.setAttribute("viewBox", shape.viewBox);
      element.innerHTML = shape.body;
    });
  }

  /*
    Petits éléments dessinés plutôt que des caractères Unicode, dont le rendu
    varie d'une police à l'autre : séparateur entre deux informations, et
    marque d'une valeur absente.
  */
  const sep = '<span class="sep" aria-hidden="true"></span>';
  // Calculée à chaque lecture : au chargement du noyau, les icônes ne sont pas encore là.
  const noneMark = () => `<span class="none" aria-label="aucune donnée">${icon("minus", 14)}</span>`;

  /* --- Noms et icônes des applications ----------------------------------- */

  /*
    Ceux du module Temps d'écran, s'il est présent : ses clés sont le chemin
    de l'exécutable en minuscules. À défaut, le nom de l'exécutable et une
    initiale. `item` : { key, name }.
  */
  const appCatalog = { apps: {}, at: 0, loading: null };

  async function ensureApps() {
    if (Date.now() - appCatalog.at < 60000) return;
    if (!appCatalog.loading) {
      appCatalog.loading = request("screen-time", "catalog")
        .then((result) => { appCatalog.apps = result.apps || {}; })
        .catch(() => { appCatalog.apps = {}; })
        .finally(() => { appCatalog.at = Date.now(); appCatalog.loading = null; });
    }
    await appCatalog.loading;
  }

  function appName(item) {
    const info = item.key && appCatalog.apps[item.key];
    return (info && info.name) || item.name;
  }

  function appIcon(item, size = "") {
    const info = item.key && appCatalog.apps[item.key];
    const cls = `app-icon${size ? ` ${size}` : ""}`;
    if (info && info.icon) return `<img class="${cls}" src="${info.icon}" alt="" />`;
    return `<span class="${cls} placeholder">${escape(appName(item).charAt(0).toUpperCase())}</span>`;
  }

  /* --- Infobulle --------------------------------------------------------- */

  let tooltipNode = null;

  function tooltipElement() {
    if (!tooltipNode) {
      tooltipNode = document.createElement("div");
      tooltipNode.className = "tooltip";
      document.body.appendChild(tooltipNode);
    }
    return tooltipNode;
  }

  function showTooltip(html, x, y) {
    const node = tooltipElement();
    node.innerHTML = html;
    node.classList.add("visible");
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    let left = x + 14;
    let top = y + 14;
    if (left + width > window.innerWidth - 8) left = x - width - 14;
    if (top + height > window.innerHeight - 8) top = y - height - 14;
    node.style.left = `${Math.max(8, left)}px`;
    node.style.top = `${Math.max(8, top)}px`;
  }

  function hideTooltip() {
    if (tooltipNode) tooltipNode.classList.remove("visible");
  }

  /* Attache une infobulle ; `content` peut être une fonction (évaluée au survol). */
  function tip(element, content) {
    element.addEventListener("mousemove", (event) => {
      const html = typeof content === "function" ? content(event) : content;
      if (html) showTooltip(html, event.clientX, event.clientY);
      else hideTooltip();
    });
    element.addEventListener("mouseleave", hideTooltip);
  }

  /* --- Menus ------------------------------------------------------------- */

  let openPopover = null;

  function closePopover() {
    if (openPopover) {
      openPopover.node.remove();
      if (openPopover.anchor) openPopover.anchor.setAttribute("aria-expanded", "false");
      openPopover = null;
    }
  }

  /*
    Menu contextuel. `items` : { label, icon, action, danger, checked } ou
    "separator", ou { label: "…", heading: true }, ou { sizes, current, choose }.
  */
  function popover(anchor, items) {
    closePopover();
    const node = document.createElement("div");
    node.className = "popover";
    node.setAttribute("role", "menu");

    for (const item of items) {
      if (item === "separator") {
        node.insertAdjacentHTML("beforeend", '<div class="popover-sep"></div>');
      } else if (item.heading) {
        node.insertAdjacentHTML("beforeend", `<div class="popover-label">${escape(item.label)}</div>`);
      } else if (item.sizes) {
        const row = document.createElement("div");
        row.className = "popover-sizes";
        for (const size of item.sizes) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = sizeLabel(size);
          button.title = sizeName(size);
          button.setAttribute("aria-pressed", String(size === item.current));
          button.addEventListener("click", () => { closePopover(); item.choose(size); });
          row.appendChild(button);
        }
        node.appendChild(row);
      } else {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `popover-item${item.danger ? " danger" : ""}`;
        button.innerHTML = `${item.icon ? icon(item.icon, 15) : ""}<span>${escape(item.label)}</span>${item.checked ? `<span class="check">${icon("check", 15)}</span>` : ""}`;
        button.addEventListener("click", () => { closePopover(); item.action(); });
        node.appendChild(button);
      }
    }

    document.body.appendChild(node);
    const rect = anchor.getBoundingClientRect();
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    let left = rect.right - width;
    let top = rect.bottom + 4;
    if (left < 8) left = Math.min(rect.left, window.innerWidth - width - 8);
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4);
    node.style.left = `${Math.max(8, left)}px`;
    node.style.top = `${top}px`;
    node.dataset.side = top < rect.top ? "above" : "below";

    anchor.setAttribute("aria-expanded", "true");
    openPopover = { node, anchor };
    const first = node.querySelector("button");
    if (first) first.focus({ preventScroll: true });
  }

  document.addEventListener("mousedown", (event) => {
    if (openPopover && !openPopover.node.contains(event.target) && event.target !== openPopover.anchor && !openPopover.anchor.contains(event.target)) {
      closePopover();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && openPopover) {
      event.stopPropagation();
      closePopover();
    }
  }, true);
  window.addEventListener("blur", () => { closePopover(); hideTooltip(); });

  function sizeLabel(size) {
    return { s: "S", m: "M", l: "L", w: "XL" }[size] || size.toUpperCase();
  }

  function sizeName(size) {
    return { s: "Petit", m: "Moyen", l: "Grand", w: "Bandeau" }[size] || size;
  }

  /* --- Boîtes de dialogue ------------------------------------------------ */

  /*
    Ouvre une boîte de dialogue. `build(body, close)` remplit le corps ;
    `actions` : [{ label, primary, danger, ghost, run(close) }].
  */
  function dialog({ title, subtitle, wide, build, actions = [] }) {
    const backdrop = document.createElement("div");
    backdrop.className = "backdrop";
    backdrop.innerHTML = `
      <div class="modal${wide ? " wide" : ""}" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div class="modal-title">${escape(title)}</div>
          ${subtitle ? `<div class="modal-sub">${escape(subtitle)}</div>` : ""}
        </div>
        <div class="modal-body"></div>
        <div class="modal-actions"></div>
      </div>`;
    const body = backdrop.querySelector(".modal-body");
    const footer = backdrop.querySelector(".modal-actions");

    // Le dialogue s'efface là où il était ; l'action confirmée n'attend pas.
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKey, true);
      Promise.all([
        leave(backdrop.firstElementChild, "rise"),
        leave(backdrop, "fade"),
      ]).then(() => backdrop.remove());
    };
    const onKey = (event) => {
      if (event.key === "Escape") { event.stopPropagation(); close(); }
    };
    document.addEventListener("keydown", onKey, true);
    backdrop.addEventListener("mousedown", (event) => { if (event.target === backdrop) close(); });

    for (const action of actions) {
      if (action.spacer) {
        footer.insertAdjacentHTML("beforeend", '<div class="spacer"></div>');
        continue;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = `btn${action.primary ? " btn-primary" : ""}${action.danger ? " btn-danger" : ""}${action.ghost ? " btn-ghost" : ""}`;
      button.innerHTML = `${action.icon ? icon(action.icon, 15) : ""}${escape(action.label)}`;
      button.addEventListener("click", () => action.run ? action.run(close) : close());
      footer.appendChild(button);
    }
    if (!actions.length) footer.remove();

    if (build) build(body, close);
    document.body.appendChild(backdrop);
    const focusable = body.querySelector("input, select, button") || footer.querySelector(".btn-primary");
    if (focusable) focusable.focus();
    return close;
  }

  function confirm(title, body, label = "Confirmer", danger = true) {
    return new Promise((done) => {
      dialog({
        title,
        build: (root) => { root.innerHTML = `<div style="color:var(--text-2);white-space:pre-wrap">${escape(body)}</div>`; },
        actions: [
          { label: "Annuler", ghost: true, run: (close) => { close(); done(false); } },
          { label, primary: !danger, danger, run: (close) => { close(); done(true); } },
        ],
      });
    });
  }

  /* --- Mouvement ---------------------------------------------------------

    Toutes les animations lancées en JS passent par ici. Chacune explique un
    changement : d'où vient un élément, où il va, quelle valeur a changé.
    Durées et courbes : les jetons --dur-*, --ease-*, --move-* de core.css.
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

  /* --- Mouvements des données (maquettes validées en décembre 2026) -----

    Un widget ou une page qui se rafraîchit ne réécrit pas ses valeurs : il
    les fait bouger. Les fonctions ci-dessous changent un élément déjà en
    place ; le gabarit, lui, n'est écrit qu'une fois.
  */
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  /* Anime un nombre de sa valeur affichée vers `to` ; `format` rend le HTML. */
  function tween(element, to, { format = (value) => Math.round(value), duration = 700, from: start } = {}) {
    const origin = start ?? Number(element.dataset.value ?? to);
    element.dataset.value = to;
    cancelAnimationFrame(element._tween);
    if (still() || origin === to) {
      element.innerHTML = format(to);
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      element.innerHTML = format(origin + (to - origin) * easeOut(t));
      if (t < 1) element._tween = requestAnimationFrame(step);
    };
    element._tween = requestAnimationFrame(step);
  }

  /*
    Chiffres qui roulent : chaque chiffre est une colonne 0–9 qui glisse
    jusqu'au bon. Les autres caractères (h, espace, virgule) restent fixes.
    Le gabarit n'est refait que si la forme du texte change.
  */
  function roll(element, text) {
    const chars = [...String(text)];
    const digit = (c) => /\d/.test(c);
    const old = element._roll || [];
    if (old.length !== chars.length || old.some((c, i) => digit(c) !== digit(chars[i]) || (!digit(c) && c !== chars[i]))) {
      element.classList.add("rolling");
      element.innerHTML = chars.map((c) => digit(c)
        ? `<span class="roll" aria-hidden="true"><span class="roll-col">${"0123456789".split("").map((d) => `<span>${d}</span>`).join("")}</span></span>`
        : `<span class="roll-fix" aria-hidden="true">${c === " " ? "&#8239;" : escape(c)}</span>`).join("");
      // Première pose : les colonnes sont placées sans glisser.
      element.querySelectorAll(".roll-col").forEach((col) => { col.style.transition = "none"; });
      requestAnimationFrame(() => element.querySelectorAll(".roll-col").forEach((col) => { col.style.transition = ""; }));
    }
    element.setAttribute("aria-label", text);
    element.setAttribute("role", "img");
    const cols = element.querySelectorAll(".roll-col");
    let index = 0;
    for (const c of chars) {
      if (digit(c)) cols[index++].style.transform = `translateY(${-Number(c) * 10}%)`;
    }
    element._roll = chars;
  }

  /* Lance `fn` la première fois que l'élément entre à l'écran. */
  function onEnter(element, fn, threshold = 0.25) {
    if (!("IntersectionObserver" in window) || still()) return fn();
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        fn();
      }
    }, { threshold });
    observer.observe(element);
    return () => observer.disconnect();
  }

  /*
    Boucle d'animation, arrêtée quand la fenêtre est cachée ou réduite.
    Retourne la fonction qui l'arrête : à passer à onCleanup.
  */
  function loop(fn, interval = 0) {
    let last = 0;
    let raf = 0;
    let running = true;
    const frame = (now) => {
      if (!running) return;
      if (!interval || now - last >= interval) {
        fn(now, now - last);
        last = now;
      }
      raf = requestAnimationFrame(frame);
    };
    const visibility = () => {
      cancelAnimationFrame(raf);
      if (document.visibilityState === "visible" && running) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", visibility);
    raf = requestAnimationFrame(frame);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", visibility);
    };
  }

  /* Réordonne des éléments (`apply` déplace les nœuds) en les faisant glisser. */
  function reorder(items, apply) {
    const before = new Map([...items].map((element) => [element, element.getBoundingClientRect()]));
    apply();
    if (still()) return;
    for (const element of items) {
      const a = before.get(element);
      const b = element.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (!dx && !dy) continue;
      element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
        { duration: 420, easing: token("--ease-out") });
    }
  }

  /* Trace un chemin SVG du début à la fin. */
  function draw(path, duration = 900, delay = 0) {
    const length = path.getTotalLength();
    path.style.strokeDasharray = length;
    path.style.strokeDashoffset = 0;
    if (still()) return;
    path.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }],
      { duration, delay, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "backwards" });
  }

  /* Fait entrer des éléments l'un après l'autre (montée de 8 px, fondu). */
  function stagger(nodes, { step = 40, duration = 420, y = 8 } = {}) {
    if (still()) return;
    [...nodes].forEach((node, index) => node.animate(
      [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: "none" }],
      { duration, delay: index * step, easing: token("--ease-out"), fill: "backwards" },
    ));
  }

  /* Pose un calque absolu sur `item`, dans le repère de `container`. */
  function placeOn(marker, item, container) {
    const box = item.getBoundingClientRect();
    const base = container.getBoundingClientRect();
    marker.style.transform = `translate(${box.left - base.left + container.scrollLeft}px, ${box.top - base.top + container.scrollTop}px)`;
    marker.style.width = `${box.width}px`;
    marker.style.height = `${box.height}px`;
  }

  /*
    Fond qui suit la souris : un seul calque glisse d'une entrée (`selector`)
    à l'autre au lieu d'un fond qui s'allume sur chacune. `container` est
    positionné ; ses entrées passent au-dessus du calque (z-index: 1).
  */
  function trail(container, selector) {
    const marker = document.createElement("span");
    marker.className = "trail";
    marker.setAttribute("aria-hidden", "true");
    container.prepend(marker);
    container.addEventListener("pointerover", (event) => {
      const item = event.target.closest(selector);
      if (!item || !container.contains(item) || item.matches("[aria-current='page']")) {
        marker.classList.remove("on");
        return;
      }
      marker.classList.toggle("jump", !marker.classList.contains("on"));
      placeOn(marker, item, container);
      marker.classList.add("on");
    });
    container.addEventListener("pointerleave", () => marker.classList.remove("on"));
    // La liste change de taille ou défile : le fond, posé sur l'ancienne
    // ligne, garderait une largeur périmée. Il s'efface et se replie.
    const reset = () => {
      marker.classList.remove("on");
      marker.style.width = marker.style.height = "0px";
    };
    new ResizeObserver(reset).observe(container);
    container.closest(".scroll")?.addEventListener("scroll", reset, { passive: true });
    return marker;
  }

  /*
    Choix segmenté : le fond du bouton actif glisse vers le bouton choisi.
    Posé tout seul sur chaque .segmented qui entre dans la page ; il suit
    les changements d'aria-pressed.
  */
  function glide(segmented) {
    if (segmented._glide) return;
    const marker = document.createElement("span");
    marker.className = "seg-glide";
    marker.setAttribute("aria-hidden", "true");
    segmented.prepend(marker);
    segmented.classList.add("glides");
    const place = (jump) => {
      const active = segmented.querySelector('button[aria-pressed="true"]');
      marker.hidden = !active;
      if (!active) return;
      marker.classList.toggle("jump", jump || still());
      marker.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
      marker.style.width = `${active.offsetWidth}px`;
      marker.style.height = `${active.offsetHeight}px`;
    };
    new MutationObserver(() => place(false))
      .observe(segmented, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
    new ResizeObserver(() => place(true)).observe(segmented);
    segmented._glide = place;
    place(true);
  }

  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(".segmented")) glide(node);
        else if (node.firstElementChild) node.querySelectorAll(".segmented").forEach(glide);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  /*
    Une ligne qui part glisse un peu, s'efface, puis sa hauteur se referme ;
    elle est ensuite retirée. La promesse se résout une fois la ligne retirée.
    Un délai de secours la retire même si la fenêtre ne dessine plus et que
    l'animation ne finit jamais.
  */
  function collapse(element, delay = 0) {
    return new Promise((done) => {
      if (!element) return done();
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        element.remove();
        done();
      };
      if (still()) return finish();
      const computed = getComputedStyle(element);
      const height = `${element.offsetHeight}px`;
      const box = { paddingTop: computed.paddingTop, paddingBottom: computed.paddingBottom, marginTop: computed.marginTop, marginBottom: computed.marginBottom };
      element.style.overflow = "hidden";
      element.style.pointerEvents = "none";
      element.animate([
        { height, opacity: 1, transform: "none", ...box },
        { height, opacity: 0, transform: "translateX(12px)", ...box, offset: 0.45 },
        { height: "0px", opacity: 0, transform: "translateX(12px)", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", marginBottom: "0px" },
      ], { duration: 460, delay, easing: token("--ease-move"), fill: "forwards" }).onfinish = finish;
      setTimeout(finish, delay + 600);
    });
  }

  /* Une ligne qui arrive s'ouvre depuis une hauteur nulle, puis apparaît. */
  function grow(element) {
    if (!element || still()) return;
    const height = `${element.offsetHeight}px`;
    element.style.overflow = "hidden";
    element.animate([
      { height: "0px", opacity: 0 },
      { height, opacity: 0, offset: 0.5 },
      { height, opacity: 1 },
    ], { duration: 420, easing: token("--ease-out") }).onfinish = () => { element.style.overflow = ""; };
  }

  const motion = {
    still, token, wait, filled, enter, leave, from, snapshot, play, swap, transition,
    tween, roll, onEnter, loop, reorder, draw, stagger, trail, glide, placeOn, collapse, grow,
  };

  /*
    Toasts, à la manière de Sonner (github.com/emilkowalski/sonner, MIT) :
    empilés en éventail en bas à droite, le plus récent devant ; la pile se
    déplie au survol ou au focus. Chaque toast se ferme seul (4 s, 7 s pour
    une erreur) ; l'anneau autour de la croix montre le temps qui reste, et
    le compte s'arrête tant que la souris est sur la pile ou que la fenêtre
    est cachée. Fermeture aussi à la croix, ou en le glissant vers la droite.
    Aucun départ n'attend la fin d'une animation : un toast part même si la
    fenêtre ne dessine plus.

    toast(text, kind = "info" | "success" | "warning" | "error", options) rend
    { dismiss(), node }. Options :
      duration   en ms ; 0 : le toast reste jusqu'à ce qu'on le ferme ;
      action     { label, run } : un bouton à côté du texte ;
      actions    [{ label, primary, run }] : une rangée de boutons sous le texte ;
      title      ligne en gras au-dessus du texte ;
      media      HTML posé à la place de l'icône (une image d'application) ;
      note       ligne discrète sous le texte (un compte à rebours) ;
      id         un toast de même identifiant est remplacé sur place ;
      onDismiss  appelé quand le toast part, avec « close », « swipe »,
                 « timeout » ou « action ».
    La pile sert aussi aux notifications du bureau (ui/notice.html).
  */
  const TOAST_GAP = 8;
  const TOAST_PEEK = 14;
  const TOAST_VISIBLE = 3;
  const toastList = [];
  let toastHost = null;
  let toastsExpanded = false;
  let toastsPaused = false;

  function toastContainer() {
    if (toastHost?.isConnected) return toastHost;
    toastHost = document.createElement("section");
    toastHost.className = "toasts";
    toastHost.setAttribute("aria-label", "Notifications");
    toastHost.setAttribute("aria-live", "polite");
    document.body.appendChild(toastHost);
    const expand = (on) => {
      if (toastsExpanded === on) return;
      toastsExpanded = on;
      toastHost.classList.toggle("expanded", on);
      layoutToasts();
      syncToastTimers();
    };
    // Le survol se juge sur le cadre de la pile, pas sur les toasts : dépliée,
    // la pile couvre toute la zone qu'elle couvrait repliée. Jugé sur les
    // toasts, le bandeau d'un toast du dessous faisait boucler la pile : il
    // déclenchait le dépliage, montait, laissait la souris dans l'écart entre
    // deux toasts, et la pile se repliait sous elle.
    toastHost.addEventListener("pointerenter", () => expand(true));
    toastHost.addEventListener("pointerleave", () => expand(false));
    toastHost.addEventListener("focusin", () => expand(true));
    toastHost.addEventListener("focusout", (event) => {
      if (!toastHost.contains(event.relatedTarget)) expand(false);
    });
    document.addEventListener("visibilitychange", syncToastTimers);
    return toastHost;
  }

  /* Place chaque toast : en éventail derrière le plus récent, ou les uns au-dessus des autres. */
  function layoutToasts() {
    if (!toastHost) return;
    const live = toastList.filter((item) => !item.leaving);
    const front = live[live.length - 1];
    const frontHeight = front ? front.height : 0;
    let offset = 0;
    let height = 0;
    live.slice().reverse().forEach((item, index) => {
      const node = item.node;
      node.dataset.index = index;
      node.classList.toggle("behind", index > 0);
      node.hidden = false;
      if (toastsExpanded) {
        node.style.setProperty("--y", `${-offset}px`);
        node.style.setProperty("--s", "1");
        node.style.height = `${item.height}px`;
        node.style.opacity = "1";
        offset += item.height + TOAST_GAP;
        height = offset - TOAST_GAP;
      } else {
        node.style.setProperty("--y", `${-index * TOAST_PEEK}px`);
        node.style.setProperty("--s", String(1 - index * 0.05));
        node.style.height = `${index ? frontHeight : item.height}px`;
        node.style.opacity = index < TOAST_VISIBLE ? "1" : "0";
        height = frontHeight + Math.min(index, TOAST_VISIBLE - 1) * TOAST_PEEK;
      }
      node.style.zIndex = String(100 - index);
      node.style.pointerEvents = index < TOAST_VISIBLE || toastsExpanded ? "" : "none";
    });
    toastHost.style.height = `${height}px`;
    // La page qui héberge la pile en est prévenue : la fenêtre des
    // notifications du bureau suit sa hauteur.
    toastHost.dispatchEvent(new CustomEvent("toasts:layout", { bubbles: true, detail: { height, count: live.length } }));
  }

  function syncToastTimers() {
    const paused = toastsExpanded || document.visibilityState === "hidden";
    if (paused === toastsPaused) return;
    toastsPaused = paused;
    toastHost?.classList.toggle("paused", paused);
    const now = performance.now();
    for (const item of toastList) {
      if (item.leaving) continue;
      if (paused) {
        clearTimeout(item.timer);
        item.remaining -= now - item.started;
      } else {
        item.started = now;
        if (item.duration) item.timer = setTimeout(() => dismissToast(item, "down", "timeout"), Math.max(0, item.remaining));
      }
    }
  }

  function dismissToast(item, direction = "down", reason = "close") {
    if (item.leaving) return;
    item.leaving = true;
    clearTimeout(item.timer);
    item.onDismiss?.(reason);
    item.node.classList.add("leaving", `leaving-${direction}`);
    item.node.inert = true;
    layoutToasts();
    setTimeout(() => {
      item.observer?.disconnect();
      item.node.remove();
      toastList.splice(toastList.indexOf(item), 1);
      if (!toastList.length) {
        toastsExpanded = false;
        toastHost?.classList.remove("expanded");
        syncToastTimers();
      }
      layoutToasts();
    }, still() ? 0 : 320);
  }

  /* Glisser vers la droite ferme le toast ; relâché trop tôt, il revient. */
  function swipeToast(item) {
    const node = item.node;
    node.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest("button, a")) return;
      const startX = event.clientX;
      const startTime = performance.now();
      let dx = 0;
      node.setPointerCapture(event.pointerId);
      node.classList.add("swiping");
      const move = (moveEvent) => {
        // Vers la gauche, il résiste.
        const raw = moveEvent.clientX - startX;
        dx = raw > 0 ? raw : raw / 6;
        node.style.setProperty("--x", `${dx}px`);
      };
      const up = () => {
        node.removeEventListener("pointermove", move);
        node.classList.remove("swiping");
        const speed = dx / Math.max(1, performance.now() - startTime);
        if (dx > 60 || speed > 0.45) dismissToast(item, "right", "swipe");
        else node.style.setProperty("--x", "0px");
      };
      node.addEventListener("pointermove", move);
      node.addEventListener("pointerup", up, { once: true });
      node.addEventListener("pointercancel", up, { once: true });
    });
  }

  /* Contenu d'un toast : icône ou image, titre, texte, note, boutons, croix. */
  function fillToast(item, text, kind, options) {
    const { node } = item;
    node.className = `toast ${kind}`;
    node.setAttribute("role", kind === "error" || kind === "warning" ? "alert" : "status");
    node.style.setProperty("--duration", `${item.duration}ms`);
    const glyph = kind === "error" || kind === "warning" ? "alert" : kind === "success" ? "check" : "info";
    node.innerHTML = `
      <div class="toast-content">
        ${options.media ? `<span class="toast-media">${options.media}</span>` : `<span class="toast-icon">${icon(glyph, 16)}</span>`}
        <div class="toast-text">
          ${options.title ? '<div class="toast-title"></div>' : ""}
          <div class="toast-body"></div>
          ${options.note !== undefined ? '<div class="toast-note"></div>' : ""}
          ${options.actions?.length ? '<div class="toast-actions"></div>' : ""}
        </div>
        ${options.action ? '<button class="btn toast-action" type="button"></button>' : ""}
        <button class="toast-close" type="button" aria-label="Fermer" title="Fermer">
          ${item.duration ? '<svg class="toast-ring" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="12" pathLength="100"></circle></svg>' : ""}
          ${icon("x", 12)}
        </button>
      </div>`;
    if (options.title) {
      const title = node.querySelector(".toast-title");
      title.textContent = options.title;
      title.title = options.title;
    }
    node.querySelector(".toast-body").textContent = text;
    if (options.note !== undefined) node.querySelector(".toast-note").textContent = options.note;
    const buttons = [
      ...(options.action ? [{ ...options.action, element: node.querySelector(".toast-action") }] : []),
      ...(options.actions || []).map((action) => {
        const element = document.createElement("button");
        element.type = "button";
        element.className = `btn${action.primary ? " btn-primary" : ""}`;
        node.querySelector(".toast-actions").appendChild(element);
        return { ...action, element };
      }),
    ];
    for (const action of buttons) {
      action.element.textContent = action.label;
      action.element.addEventListener("click", () => {
        action.run?.();
        dismissToast(item, "down", "action");
      });
    }
    node.querySelector(".toast-close").addEventListener("click", () => dismissToast(item));

    // La hauteur suit le contenu : un compte à rebours qui s'affiche, une
    // police qui finit de charger.
    item.observer?.disconnect();
    const content = node.querySelector(".toast-content");
    item.observer = new ResizeObserver(() => {
      const height = content.offsetHeight;
      if (height && height !== item.height && !item.leaving) {
        item.height = height;
        layoutToasts();
      }
    });
    item.observer.observe(content);
  }

  function toast(text, kind = "info", options = {}) {
    const host = toastContainer();
    const duration = options.duration ?? (kind === "error" ? 7000 : 4000);

    // Même identifiant : le toast change sur place, sans repasser par l'entrée.
    const existing = options.id && toastList.find((entry) => entry.id === options.id && !entry.leaving);
    if (existing) {
      clearTimeout(existing.timer);
      existing.duration = duration;
      existing.remaining = duration;
      existing.started = performance.now();
      existing.onDismiss = options.onDismiss;
      fillToast(existing, text, kind, options);
      if (duration && !toastsPaused) existing.timer = setTimeout(() => dismissToast(existing, "down", "timeout"), duration);
      return { dismiss: () => dismissToast(existing), node: existing.node };
    }

    const node = document.createElement("div");
    const item = {
      node, id: options.id, duration, height: 0, remaining: duration,
      started: performance.now(), timer: 0, leaving: false, onDismiss: options.onDismiss,
    };
    fillToast(item, text, kind, options);
    swipeToast(item);

    // Mesure de la hauteur naturelle, puis entrée par le bas.
    node.classList.add("entering");
    host.appendChild(node);
    item.height = node.offsetHeight;
    toastList.push(item);
    // Au-delà de six, le plus ancien de ceux qui partent seuls s'en va tout de suite.
    const live = toastList.filter((entry) => !entry.leaving);
    const timed = live.filter((entry) => entry.duration);
    if (live.length > 6 && timed.length) dismissToast(timed[0], "down", "timeout");
    layoutToasts();
    requestAnimationFrame(() => requestAnimationFrame(() => node.classList.remove("entering")));
    if (duration) {
      if (toastsPaused) item.remaining = duration;
      else item.timer = setTimeout(() => dismissToast(item, "down", "timeout"), duration);
    }
    return { dismiss: () => dismissToast(item), node };
  }

  /*
    Remplit un widget avec autant de lignes que sa hauteur en accueille, puis
    « et N autres » (sauf `more: false`, pour un classement qui s'arrête à ce
    qui tient). Le nombre de lignes est mesuré, jamais fixé à l'avance.
    Options : `gap` (px), `more`, `listClass`. Renvoie les lignes affichées.
  */
  function fitRows(el, rows, renderRow, options = {}) {
    const gap = options.gap === undefined ? "" : ` style="gap:${options.gap}px"`;
    const listClass = options.listClass ? ` ${options.listClass}` : "";
    el.innerHTML = `<div class="w-list${listClass}"${gap}></div><div class="w-foot"></div>`;
    const list = el.firstElementChild;
    const foot = el.lastElementChild;
    const overflowing = () => el.scrollHeight > el.clientHeight + 0.5;
    const more = options.more !== false;
    const setFoot = (shown) => {
      const rest = more ? rows.length - shown : 0;
      foot.hidden = rest <= 0;
      foot.textContent = rest > 0 ? `et ${rest}${NBSP}autre${rest > 1 ? "s" : ""}` : "";
    };

    let shown = 0;
    for (const row of rows) {
      list.insertAdjacentHTML("beforeend", renderRow(row));
      setFoot(shown + 1);
      if (overflowing()) {
        list.lastElementChild.remove();
        break;
      }
      shown += 1;
    }
    setFoot(shown);
    // La mention « et N autres » peut elle-même manquer de place.
    while (shown > 0 && overflowing()) {
      list.lastElementChild.remove();
      shown -= 1;
      setFoot(shown);
    }
    return rows.slice(0, shown);
  }

  /* --- Montage d'un widget ----------------------------------------------- */

  /*
    Monte une instance de widget dans `frame` (élément .widget). Retourne un
    objet { refresh(), destroy() }.
  */
  function mountWidget(frame, instance, options = {}) {
    const definition = widgets.get(instance.widget);
    const body = frame.querySelector(".widget-body");
    const title = frame.querySelector(".widget-title");

    if (!definition) {
      title.textContent = "Widget indisponible";
      body.innerHTML = `<div class="widget-error">Le widget « ${escape(instance.widget)} » n’existe plus. Son module a peut-être été retiré.</div>`;
      return { refresh() {}, destroy() {} };
    }

    title.textContent = definition.title;
    title.title = definition.title;
    // Les tracés d'un widget prennent la couleur de son module (var(--mod)).
    const color = modules.get(definition.module)?.color;
    if (color) frame.style.setProperty("--mod", `var(--hue-${color})`);
    const head = frame.querySelector(".widget-head");
    head.querySelector(".widget-glyph")?.remove();
    head.insertAdjacentHTML("afterbegin",
      `<span class="widget-glyph">${icon(definition.icon || "grid", 13)}</span>`);
    let destroyed = false;
    let busy = false;

    /* `state` survit aux rafraîchissements : un widget animé y garde ses
       éléments au premier rendu, puis ne change que les valeurs. */
    const cleanups = [];
    const ctx = {
      instance,
      state: {},
      // Arrête une boucle ou un abonnement quand le widget est retiré.
      onCleanup: (fn) => (destroyed ? fn() : cleanups.push(fn)),
      size: instance.size,
      settings: instance.settings || {},
      request: (method, params) => request(definition.module, method, params),
      open: (route, params) => request("core", "open", { page: routeString(route, params) }),
      tip,
      escape,
      icon,
      duration,
      durationHtml,
      ...options.context,
    };

    async function refresh() {
      if (destroyed || busy) return;
      busy = true;
      try {
        await definition.render(body, ctx);
      } catch (error) {
        // Le gabarit est effacé : le prochain rendu repart de zéro.
        for (const key of Object.keys(ctx.state)) delete ctx.state[key];
        body.innerHTML = `<div class="widget-error">${escape(error.message || error)}</div>`;
      } finally {
        busy = false;
      }
    }

    body.innerHTML = '<div class="skeleton" style="height:38px;width:60%"></div><div class="skeleton" style="height:12px;width:40%;margin-top:10px"></div>';
    refresh();
    const timer = definition.refresh > 0 ? setInterval(refresh, definition.refresh * 1000) : null;
    // Événements diffusés par l'hôte qui appellent un nouveau rendu.
    const unsubscribers = (definition.events || []).map((name) => on(name, refresh));

    return {
      refresh,
      destroy() {
        destroyed = true;
        if (timer) clearInterval(timer);
        unsubscribers.forEach((unsubscribe) => unsubscribe());
        cleanups.splice(0).forEach((fn) => { try { fn(); } catch (error) { console.error(error); } });
      },
    };
  }

  /* Une route : « module/page », avec paramètres facultatifs en « ?clé=valeur ». */
  function routeString(route, params) {
    if (!params) return route;
    const query = new URLSearchParams(params).toString();
    return query ? `${route}?${query}` : route;
  }

  /* --- Audit d'intégrité de la mise en page ------------------------------ */

  /*
    Mesure la page rendue et renvoie la liste des défauts visibles :
    défilement horizontal, élément qui sort de son conteneur ou que son cadre
    rogne, blocs voisins qui se chevauchent, texte coupé net ou tronqué sans
    infobulle, fenêtre flottante qui sort de l'écran, texte écrasé (un ou
    deux mots par ligne), texte qui sort de sa boîte, contraste insuffisant.

    Utilisé par `scripts/audit/audit.py`, et appelable à la main depuis les
    outils de développement : `Atelier.audit()`.
  */
  /* « rgb(…) », « rgba(…) » ou « color(srgb …) » (sortie de color-mix) → [r, g, b, a], r, g, b de 0 à 255. */
  function parseColor(text) {
    let match = text.match(/^rgba?\(([^)]+)\)$/);
    if (match) {
      const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
    }
    match = text.match(/^color\(srgb ([^)]+)\)$/);
    if (match) {
      const parts = match[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return [parts[0] * 255, parts[1] * 255, parts[2] * 255, parts.length > 3 ? parts[3] : 1];
    }
    return null;
  }

  function blend(top, bottom) {
    const alpha = top[3];
    return [0, 1, 2].map((index) => top[index] * alpha + bottom[index] * (1 - alpha)).concat(1);
  }

  function luminance(color) {
    const [r, g, b] = color.slice(0, 3).map((value) => {
      const channel = value / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /*
    Contraste entre la couleur du texte d'un élément et le fond sur lequel il
    est posé (fonds superposés compris). Null quand le fond est une image, un
    dégradé, ou reste transparent jusqu'en haut (un widget sur le bureau).
  */
  function contrastOf(element) {
    const style = getComputedStyle(element);
    const text = parseColor(style.color);
    if (!text) return null;
    let opacity = 1;
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const nodeStyle = getComputedStyle(node);
      opacity *= Number(nodeStyle.opacity);
      if (nodeStyle.backgroundImage !== "none") return null;
      const background = parseColor(nodeStyle.backgroundColor);
      if (!background) return null;
      if (background[3] > 0) layers.push(background);
      if (background[3] >= 1) break;
    }
    if (!layers.length || layers[layers.length - 1][3] < 1) return null;
    // Caché exprès par un parent (le texte des toasts sous la pile) : rien à lire.
    if (opacity === 0) return null;
    let ground = layers.pop();
    while (layers.length) ground = blend(layers.pop(), ground);
    const ink = blend([text[0], text[1], text[2], text[3] * opacity], ground);
    const [light, dark] = [luminance(ink), luminance(ground)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  }

  function audit(root = document.body) {
    const TOLERANCE = 1;
    const issues = [];

    const describe = (element) => {
      const parts = [];
      for (let node = element; node && node !== document.body && parts.length < 4; node = node.parentElement) {
        let part = node.tagName.toLowerCase();
        if (node.id) part += `#${node.id}`;
        const classes = [...node.classList].slice(0, 2);
        if (classes.length) part += `.${classes.join(".")}`;
        parts.unshift(part);
      }
      const text = (element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
      return text ? `${parts.join(" > ")} « ${text} »` : parts.join(" > ");
    };

    const rectOf = (element) => {
      const r = element.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };

    const add = (kind, element, detail, other) => {
      // Un seul signalement par élément et par nature : les descendants d'un
      // élément déjà signalé héritent du même défaut.
      for (let node = element.parentElement; node; node = node.parentElement) {
        if (node.auditFlag === kind) return;
      }
      element.auditFlag = kind;
      issues.push({
        kind,
        element: describe(element),
        rect: rectOf(element),
        detail,
        other: other ? describe(other) : undefined,
      });
    };

    const isVisible = (element) => {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      // Un parent transparent cache tout ce qu'il contient (le texte des toasts sous la pile).
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (Number(getComputedStyle(parent).opacity) === 0) return false;
      }
      const r = element.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5;
    };

    // Les dessins SVG ont leur propre géométrie ; les infobulles et menus
    // flottent volontairement par-dessus le reste.
    const skip = (element) =>
      (element.closest("svg") && element.tagName.toLowerCase() !== "svg") ||
      element.closest(".tooltip:not(.visible)") ||
      // Les chiffres cachés d'un nombre qui roule sont masqués par construction.
      element.closest(".roll-col");

    const floating = (element) => ["absolute", "fixed"].includes(getComputedStyle(element).position);

    for (const node of document.querySelectorAll("*")) node.auditFlag = undefined;

    // 1. Défilement horizontal de la page.
    const page = document.scrollingElement || document.documentElement;
    if (page.scrollWidth > page.clientWidth + TOLERANCE) {
      issues.push({ kind: "défilement horizontal", element: "page", detail: `${page.scrollWidth} px de contenu pour ${page.clientWidth} px de fenêtre` });
    }

    const elements = [...root.querySelectorAll("*")].filter((element) => !skip(element) && isVisible(element));

    for (const element of elements) {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const parent = element.parentElement;

      // 2. Sortie du conteneur direct (flux normal uniquement).
      const bleeds = style.getPropertyValue("--audit-bleed").trim() === "1";
      if (parent && parent !== document.documentElement && !floating(element) && style.display !== "contents" && !bleeds) {
        const outer = parent.getBoundingClientRect();
        const parentStyle = getComputedStyle(parent);
        const scrollsX = ["auto", "scroll"].includes(parentStyle.overflowX);
        const scrollsY = ["auto", "scroll"].includes(parentStyle.overflowY);
        const overX = !scrollsX && (box.left < outer.left - TOLERANCE || box.right > outer.right + TOLERANCE);
        const overY = !scrollsY && (box.top < outer.top - TOLERANCE || box.bottom > outer.bottom + TOLERANCE);
        if (overX || overY) {
          const dx = Math.max(outer.left - box.left, box.right - outer.right, 0);
          const dy = Math.max(outer.top - box.top, box.bottom - outer.bottom, 0);
          add("sort de son conteneur", element, `dépasse de ${Math.round(Math.max(dx, dy))} px`, parent);
        }
      }

      // 3. Contenu rogné par un ancêtre qui masque ce qui dépasse.
      for (let ancestor = parent; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
        const ancestorStyle = getComputedStyle(ancestor);
        const clipX = ["hidden", "clip"].includes(ancestorStyle.overflowX);
        const clipY = ["hidden", "clip"].includes(ancestorStyle.overflowY);
        if (!clipX && !clipY && ancestorStyle.overflowX === "visible" && ancestorStyle.overflowY === "visible") continue;
        const frame = ancestor.getBoundingClientRect();
        const cutX = clipX && (box.left < frame.left - TOLERANCE || box.right > frame.right + TOLERANCE);
        const cutY = clipY && (box.top < frame.top - TOLERANCE || box.bottom > frame.bottom + TOLERANCE);
        if (cutX || cutY) add("rogné par son cadre", element, "une partie n'est pas visible", ancestor);
        break;
      }

      // 4. Texte coupé net, ou tronqué sans le texte complet en infobulle.
      if (element.scrollWidth > element.clientWidth + TOLERANCE && style.overflowX !== "visible" && element.children.length === 0) {
        if (style.textOverflow === "ellipsis") {
          if (!element.closest("[title]")) add("tronqué sans infobulle", element, "le texte complet n'est lisible nulle part");
        } else if (!["auto", "scroll"].includes(style.overflowX)) {
          add("texte coupé", element, `${element.scrollWidth} px de texte pour ${element.clientWidth} px`);
        }
      }

      // 5. Blocs voisins qui se chevauchent.
      const children = [...element.children].filter((child) => !skip(child) && !floating(child) && isVisible(child));
      if (children.length >= 2 && children.length <= 120) {
        // Un élément en ligne qui passe à la ligne a un rectangle englobant
        // trompeur : on compare ses lignes une à une.
        const boxes = children.map((child) =>
          getComputedStyle(child).display === "inline" ? [...child.getClientRects()] : [child.getBoundingClientRect()]);
        for (let i = 0; i < children.length; i++) {
          for (let j = i + 1; j < children.length; j++) {
            let worst = null;
            for (const a of boxes[i]) {
              for (const b of boxes[j]) {
                const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (overlapX > TOLERANCE && overlapY > TOLERANCE) worst = [overlapX, overlapY];
              }
            }
            if (worst) {
              add("chevauchement", children[j], `recouvre ${Math.round(worst[0])} × ${Math.round(worst[1])} px`, children[i]);
            }
          }
        }
      }
    }

    // 7 à 9 portent sur le texte lui-même, ligne par ligne : la boîte d'un
    // paragraphe peut tenir dans son parent alors que ses mots en sortent, ou
    // qu'il ne lui reste que la place d'un mot par ligne.
    const blockOf = (node) => {
      for (let element = node.parentElement; element; element = element.parentElement) {
        const display = getComputedStyle(element).display;
        if (!display.startsWith("inline") && display !== "contents") return element;
      }
      return document.body;
    };
    const blocks = new Map();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => (node.textContent.trim() && node.parentElement && !skip(node.parentElement) && isVisible(node.parentElement)
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const block = blockOf(node);
      if (!blocks.has(block)) blocks.set(block, []);
      blocks.get(block).push(node);
    }

    const range = document.createRange();
    for (const [block, nodes] of blocks) {
      const blockStyle = getComputedStyle(block);
      const frame = block.getBoundingClientRect();
      const lines = new Map();
      let characters = 0;
      let spill = 0;
      let left = Infinity;
      let right = -Infinity;
      for (const node of nodes) {
        characters += node.textContent.trim().length;
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.width < 0.5) continue;
          const top = Math.round(rect.top);
          lines.set(top, Math.max(lines.get(top) || 0, rect.right));
          left = Math.min(left, rect.left);
          right = Math.max(right, rect.right);
          spill = Math.max(spill, rect.right - frame.right, frame.left - rect.left);
        }
      }

      // 7. Texte écrasé : la place d'un ou deux mots par ligne.
      if (lines.size >= 3 && characters / lines.size < 14 && blockStyle.whiteSpace !== "nowrap") {
        add("texte écrasé", block, `${lines.size} lignes de ${Math.round(characters / lines.size)} caractères en moyenne, ${Math.round(frame.width)} px de large`);
      }

      // 8. Texte qui sort de sa boîte sans être masqué (le point 4 couvre le
      // texte masqué).
      const bleeds = blockStyle.getPropertyValue("--audit-bleed").trim() === "1";
      // 4 px de marge : l'espace qui finit une ligne compte dans le
      // rectangle du texte et dépasse parfois d'un ou deux pixels.
      if (spill > 4 && blockStyle.overflowX === "visible" && !bleeds) {
        // Un ancêtre qui masque ce qui dépasse le coupe net, sans points de
        // suspension : le texte n'est plus lisible en entier.
        let clipper = null;
        for (let ancestor = block.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
          const overflow = getComputedStyle(ancestor).overflowX;
          if (overflow === "visible") continue;
          if (["hidden", "clip"].includes(overflow)) clipper = ancestor;
          break;
        }
        const cut = clipper && (() => {
          const box = clipper.getBoundingClientRect();
          return right > box.right + TOLERANCE || left < box.left - TOLERANCE;
        })();
        if (cut) add("texte coupé", block, `${Math.round(spill)} px de texte masqués par son cadre, sans points de suspension`, clipper);
        else add("texte qui déborde", block, `${Math.round(spill)} px de texte hors de sa boîte`);
      }

      // 9. Contraste du texte sur son fond (WCAG AA : 4,5:1, 3:1 en grand),
      // élément par élément : un <b> ou un <span> a souvent sa propre couleur.
      for (const element of new Set(nodes.map((node) => node.parentElement))) {
        if (element.closest(":disabled, [aria-disabled='true']")) continue;
        const contrast = contrastOf(element);
        if (!contrast) continue;
        const style = getComputedStyle(element);
        const size = parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        const needed = large ? 3 : 4.5;
        if (contrast < needed - 0.05) add("contraste insuffisant", element, `${contrast.toFixed(2)}:1 pour ${needed}:1 attendu`);
      }
    }

    // 6. Fenêtres flottantes ouvertes : entièrement à l'écran.
    for (const element of document.querySelectorAll(".popover, .modal, .toast, .tooltip.visible")) {
      if (!isVisible(element)) continue;
      const r = element.getBoundingClientRect();
      if (r.left < -TOLERANCE || r.top < -TOLERANCE || r.right > innerWidth + TOLERANCE || r.bottom > innerHeight + TOLERANCE) {
        add("hors de l'écran", element, `${Math.round(r.right)} × ${Math.round(r.bottom)} pour une fenêtre de ${innerWidth} × ${innerHeight}`);
      }
    }

    for (const node of document.querySelectorAll("*")) node.auditFlag = undefined;
    return issues;
  }

  /* --- Orbes de chargement ---------------------------------------------- */

  /*
    <atelier-orb state="searching" size="64" label="Lecture des processus…">
    dessine une des neuf orbes de thinking-orbs (ui/vendor/thinking-orbs.js).
    Le moteur a deux réglages, 64 et 20 px ; une autre taille prend le plus
    proche et l'agrandit. L'encre suit le thème d'Atelier. Toutes les orbes
    partagent une horloge et une seule boucle d'animation, qui s'arrête quand
    aucune n'est visible ; « réduire les animations » donne une image fixe.
  */
  const ORB_STATES = {
    working: "Travail en cours…",
    searching: "Recherche en cours…",
    solving: "Analyse en cours…",
    listening: "Écoute en cours…",
    connecting: "Connexion en cours…",
    weaving: "Assemblage en cours…",
    composing: "Rédaction en cours…",
    breathing: "Réflexion en cours…",
    shaping: "Préparation en cours…",
  };
  const orbsOnScreen = new Set();
  let orbFrame = 0;

  function orbTick() {
    orbFrame = 0;
    if (!orbsOnScreen.size) return;
    const seconds = performance.now() / 1000;
    for (const orb of orbsOnScreen) orb.paint(seconds);
    if (!reducedMotion.matches) orbFrame = requestAnimationFrame(orbTick);
  }

  function orbWake() {
    if (!orbFrame && orbsOnScreen.size && document.visibilityState !== "hidden") {
      orbFrame = requestAnimationFrame(orbTick);
    }
  }
  document.addEventListener("visibilitychange", orbWake);
  reducedMotion.addEventListener("change", orbWake);

  const orbVisibility = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) orbsOnScreen.add(entry.target);
      else orbsOnScreen.delete(entry.target);
    }
    orbWake();
  });

  class OrbElement extends HTMLElement {
    static get observedAttributes() { return ["state", "size", "label"]; }

    connectedCallback() {
      if (!this.canvas) {
        this.canvas = document.createElement("canvas");
        this.appendChild(this.canvas);
      }
      this.setup();
      orbVisibility.observe(this);
    }

    disconnectedCallback() {
      orbVisibility.unobserve(this);
      orbsOnScreen.delete(this);
    }

    attributeChangedCallback() {
      if (this.canvas) this.setup();
    }

    setup() {
      const state = ORB_STATES[this.getAttribute("state")] ? this.getAttribute("state") : "working";
      const size = Math.max(12, Number(this.getAttribute("size")) || 20);
      const ratio = Math.min(2, devicePixelRatio || 1);
      const engine = window.ThinkingOrbs;
      this.setAttribute("role", "img");
      this.setAttribute("aria-label", this.getAttribute("label") || ORB_STATES[state]);
      this.style.width = this.style.height = `${size}px`;
      this.canvas.width = this.canvas.height = Math.round(size * ratio);
      this.ratio = ratio;
      this.size = size;
      if (!engine) return;
      const preset = engine.resolvePreset(state, size >= 40 ? 64 : 20);
      this.draw = engine.MODE_DRAWS[preset.mode];
      this.speed = preset.speed;
      this.opts = preset.opts;
      // Une image tout de suite, même hors de l'écran ou animations réduites.
      this.paint(reducedMotion.matches ? 0.6 / this.speed : performance.now() / 1000);
    }

    paint(seconds) {
      if (!this.draw) return;
      const context = this.canvas.getContext("2d");
      context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      context.clearRect(0, 0, this.size, this.size);
      const dark = document.documentElement.dataset.theme !== "light";
      this.draw(context, this.size, seconds * this.speed, dark, this.opts);
    }
  }
  customElements.define("atelier-orb", OrbElement);

  /** Une orbe, en HTML, à poser dans un gabarit. */
  function orb(state = "working", size = 20, label = "") {
    return `<atelier-orb state="${escape(state)}" size="${Number(size) || 20}"${label ? ` label="${escape(label)}"` : ""}></atelier-orb>`;
  }

  /**
   * Un chargement de bloc : orbe et phrase. N'apparaît qu'après 150 ms, pour
   * qu'un chargement rapide ne clignote pas.
   */
  function loading(text = "Chargement…", state = "working", size = 64) {
    return `<div class="loading" role="status">${orb(state, size, text)}<span>${escape(text)}</span></div>`;
  }

  /* Palette et jeu d'icônes, choisis dans Réglages › Apparence ; l'hôte les
     pousse à toutes les fenêtres ouvertes. */
  function setAppearance({ palette, icons, compactSidebar } = {}) {
    if (palette) document.documentElement.dataset.palette = palette;
    if (icons) setIcons(icons);
    if (typeof compactSidebar === "boolean") document.documentElement.dataset.sidebar = compactSidebar ? "compact" : "full";
    emit("appearance", { palette: document.documentElement.dataset.palette, icons: activeIconSet() });
  }

  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    // Une orbe arrêtée (animations réduites) se repeint dans le nouveau thème.
    document.querySelectorAll("atelier-orb").forEach((element) => element.setup());
    emit("theme", dark);
  }

  return {
    boot,
    request,
    resolve,
    on,
    emit,
    module,
    widget,
    motion,
    modules,
    dormantModules,
    assist,
    assistFor,
    widgets,
    failures,
    moduleFailed,
    escape,
    duration,
    durationHtml,
    clock,
    parseDate,
    isoDate,
    addDays,
    dateLabel,
    capitalize,
    delta,
    bytes,
    bytesHtml,
    percent,
    sentence,
    pageHead,
    saveState,
    invalidInput,
    autosave,
    icon,
    sep,
    get none() { return noneMark(); },
    ensureApps,
    appName,
    appIcon,
    tip,
    showTooltip,
    hideTooltip,
    popover,
    closePopover,
    sizeLabel,
    sizeName,
    dialog,
    confirm,
    toast,
    mountWidget,
    fitRows,
    audit,
    routeString,
    setTheme,
    setAppearance,
    iconFrom,
    brand,
    vendor,
    vendorOf,
    iconSets,
    activeIconSet,
    orb,
    loading,
    ORB_STATES,
    NBSP,
    /* Remplacée par la fenêtre principale. */
    navigate() {},
  };
})();

window.Atelier = Atelier;
