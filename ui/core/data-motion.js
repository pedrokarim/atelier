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

/*
  Fantômes : une copie figée de chaque élément visible, posée à sa place
  (position fixe), s'efface pendant que l'original est masqué ou retiré tout
  de suite. Les voisins peuvent glisser en même temps (reorder) : rien
  n'attend la fin de la sortie. La copie reste à côté de l'original, pour
  garder les styles qui dépendent de ses parents.
*/
function ghost(nodes, duration = 120) {
  if (still()) return;
  for (const node of nodes) {
    const box = node.getBoundingClientRect();
    if (!node.isConnected || !box.width || !box.height || box.bottom < 0 || box.top > innerHeight) continue;
    const copy = node.cloneNode(true);
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach((inner) => inner.removeAttribute("id"));
    copy.inert = true;
    copy.setAttribute("aria-hidden", "true");
    Object.assign(copy.style, {
      position: "fixed", left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`,
      margin: "0", pointerEvents: "none", zIndex: "1",
    });
    node.after(copy);
    // Courbe qui chute d'emblée : la copie est presque effacée quand les
    // voisins arrivent sur elle, aucun texte ne passe sur un autre.
    copy.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(0.98)" }], { duration, easing: token("--ease-out"), fill: "forwards" })
      .finished.then(() => copy.remove(), () => copy.remove());
  }
}

/*
  Une liste qui raccourcit d'un coup (filtre, recherche) ferait remonter le
  défilement de la page, et les lignes qui glissent passeraient sur ce qui
  les précède. holdHeight() fige la hauteur de `host` ; release(), appelé
  une fois les lignes masquées, la ramène en douceur à celle du contenu.
*/
function holdHeight(host) {
  const old = host.offsetHeight;
  host.style.minHeight = `${old}px`;
  return function release() {
    const rows = [...host.children].filter((child) => !child.hidden && child.offsetParent);
    const base = rows[0]?.offsetParent === host ? 0 : host.offsetTop;
    const natural = rows.length
      ? Math.max(...rows.map((child) => child.offsetTop + child.offsetHeight)) - base + parseFloat(getComputedStyle(host).paddingBottom)
      : 0;
    host.style.minHeight = "";
    if (natural < old && !still()) host.animate([{ minHeight: `${old}px` }, { minHeight: `${natural}px` }], { duration: 420, easing: token("--ease-out") });
  };
}

/*
  Masquer après la sortie, montrer avec une entrée. Un show() pendant la
  sortie l'annule : l'élément reste, sans clignoter. `kind` peut être une
  fonction, appelée une fois l'élément affiché (pour mesurer où il s'ouvre).
*/
function hide(element, kind = "rise", duration = undefined) {
  if (!element || element.hidden) return Promise.resolve();
  const ticket = (element.motionTicket = (element.motionTicket || 0) + 1);
  return leave(element, kind, duration).then(() => {
    if (element.motionTicket !== ticket) return;
    element.hidden = true;
    element.inert = false;
    element.getAnimations().forEach((animation) => animation.cancel());
  });
}

function show(element, kind = "rise", duration = undefined) {
  if (!element) return;
  element.motionTicket = (element.motionTicket || 0) + 1;
  const appearing = element.hidden || element.inert;
  element.getAnimations().forEach((animation) => animation.cancel());
  element.inert = false;
  element.hidden = false;
  const resolved = typeof kind === "function" ? kind() : kind;
  if (appearing) enter(element, resolved, duration);
}

const motion = {
  still, token, wait, filled, enter, leave, from, snapshot, play, swap, transition,
  tween, roll, onEnter, loop, reorder, draw, stagger, trail, glide, placeOn, collapse, grow, ghost, hide, show, holdHeight,
};
