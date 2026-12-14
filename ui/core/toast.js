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
  item.node.classList.remove("fresh", "updated");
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
  node.className = `toast ${kind}${item.leaving ? " leaving" : ""}`;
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
  // La coche se trace (core/styles/toasts.css) : longueur de chaque trait ramenée à 1.
  for (const shape of node.querySelectorAll(".toast-icon svg :is(path, polyline, circle)")) shape.setAttribute("pathLength", "1");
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

/* Pose une classe d'animation le temps qu'elle se joue : un nœud redessiné
   plus tard (même identifiant) ne rejoue pas l'entrée. */
function flagToast(node, name, ms) {
  if (still()) return;
  node.classList.remove(name);
  void node.offsetWidth;
  node.classList.add(name);
  clearTimeout(node[`${name}Timer`]);
  node[`${name}Timer`] = setTimeout(() => node.classList.remove(name), ms);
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
    flagToast(existing.node, "updated", 520);
    layoutToasts();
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
  if (!still()) flagToast(node, "fresh", 1100);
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
