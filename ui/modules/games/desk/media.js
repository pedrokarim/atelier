/* --- Widget Média du bureau --------------------------------------------- */

/*
  Toutes les sources audio en cours (navigateur, Spotify, lecteur vidéo),
  lues dans les contrôles multimédias de Windows. Maquette : bureau.html.
  - Barre : la première source en grand, les autres en pastilles dessous ;
  - Pile : des cartes empilées qui s'écartent au survol ;
  - Disque : la pochette en rond, la progression en anneau.
  L'ordre suit le réglage : par ordre d'arrivée, ou la dernière qui joue.
  Un clic sur une autre source la met en tête, jusqu'à ce qu'elle parte.
*/

const mediaClock = (seconds) => {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const rest = `${Math.floor((total % 3600) / 60)}`.padStart(hours ? 2 : 1, "0") + `:${String(total % 60).padStart(2, "0")}`;
  return hours ? `${hours}:${rest}` : rest;
};
const isLive = (source) => source.playing && !source.duration;
const sinceText = (source) => new Date(source.arrived).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
/* Un direct n'a pas de durée : on dit depuis combien de temps il joue ici. */
function liveFor(source) {
  const seconds = (Date.now() - source.arrived) / 1000;
  return seconds < 60 ? "Commencé à l’instant" : `Écouté depuis ${T.duration(seconds)}`;
}

function mediaArt(source, cls) {
  return source.art
    ? `<img class="${cls}" src="${source.art}" alt="">`
    : `<span class="${cls} gd-m-noart">${source.icon ? `<img src="${source.icon}" alt="">` : T.icon("music", 28)}</span>`;
}
const appIcon = (source, cls) => (source.icon ? `<img class="${cls}" src="${source.icon}" alt="${esc(source.app)}">` : "");

function mediaState(source) {
  if (isLive(source)) return `<span class="gd-m-live">En direct</span><span>${esc(source.app)}</span>`;
  return `<b>${source.playing ? "Lecture" : "En pause"}</b><span>${esc(source.app)}</span>`;
}

function mediaControls(source) {
  return `<div class="gd-m-ctrl">
    <button type="button" data-media="previous" data-id="${esc(source.id)}" aria-label="Précédent">${T.icon("previous", 16)}</button>
    <button class="play" type="button" data-media="toggle" data-id="${esc(source.id)}" aria-label="${source.playing ? "Pause" : "Lecture"}">${T.icon(source.playing ? "pause" : "play", 16)}</button>
    <button type="button" data-media="next" data-id="${esc(source.id)}" aria-label="Suivant">${T.icon("next", 16)}</button>
  </div>`;
}

function mediaProgress(source) {
  if (isLive(source)) return `<div class="gd-m-progress"><div class="gd-m-times"><span>${esc(liveFor(source))}</span></div></div>`;
  const ratio = source.duration ? (source.position / source.duration) * 100 : 0;
  return `<div class="gd-m-progress"><div class="gd-m-bar"><i data-bar="${esc(source.id)}" style="width:${ratio}%"></i></div>
    <div class="gd-m-times"><span data-pos="${esc(source.id)}">${mediaClock(source.position)}</span><span>${source.duration ? mediaClock(source.duration) : ""}</span></div></div>`;
}

function barView(root, list) {
  const [first, ...rest] = list;
  root.innerHTML = `<div class="gd-media gd-m-barview goo">
    <div class="goo-shapes"></div>
    <div class="goo-content">
      <div class="gd-m-main" data-goo data-hit data-drag>
        <div class="gd-m-art">${mediaArt(first, "gd-m-cover")}${appIcon(first, "gd-m-app")}</div>
        <div class="gd-m-info">
          <div class="gd-m-state">${mediaState(first)}<span class="gd-m-order">arrivée à ${esc(sinceText(first))}</span></div>
          <div class="gd-m-title" title="${esc(first.title)}">${esc(first.title || "Sans titre")}</div>
          <div class="gd-m-artist">${esc(first.artist)}</div>
          <div class="gd-m-bottom">${mediaProgress(first)}${mediaControls(first)}</div>
        </div>
      </div>
      <div class="gd-m-others">${rest.map((source) => `<button class="gd-m-chip" type="button" data-goo data-hit data-front="${esc(source.id)}" title="Mettre en avant">
        ${source.icon ? `<img src="${source.icon}" alt="">` : T.icon("music", 16)}<span>${esc(source.title || source.app)}</span><small>${isLive(source) ? "en direct" : source.playing ? "lecture" : "en pause"}, depuis ${esc(sinceText(source))}</small></button>`).join("")}</div>
    </div></div>`;
  return T.goo(root.querySelector(".gd-media")).stop;
}

function stackView(root, list) {
  root.innerHTML = `<div class="gd-media gd-m-stack" data-hit data-drag>${list.map((source, index) => `
    <div class="gd-m-card gd-surface" data-front="${esc(source.id)}" data-depth="${index}" style="z-index:${20 - index}">
      <div class="gd-m-art">${mediaArt(source, "gd-m-cover")}${appIcon(source, "gd-m-app")}</div>
      <div class="gd-m-info"><div class="gd-m-state">${mediaState(source)}<span class="gd-m-order">${esc(sinceText(source))}</span></div>
        <div class="gd-m-title">${esc(source.title || "Sans titre")}</div><div class="gd-m-artist">${esc(source.artist)}</div>
        ${index === 0 ? `<div class="gd-m-bottom">${mediaProgress(source)}${mediaControls(source)}</div>` : ""}</div>
    </div>`).join("")}</div>`;
  const box = root.querySelector(".gd-m-stack");
  const cards = [...box.querySelectorAll(".gd-m-card")];
  // Repliée : chaque carte dépasse de 10 px au-dessus de celle de devant.
  // Dépliée : elles s'empilent avec 8 px d'écart, autant que la fenêtre le permet.
  const lay = (fan) => {
    box.classList.toggle("fanned", fan);
    const front = cards[0].offsetHeight;
    const room = innerHeight - 48;
    let stacked = 0;
    let shown = 0;
    cards.forEach((card, index) => {
      const fits = stacked + card.offsetHeight <= room;
      const y = fan ? -stacked : -(front - card.offsetHeight) - index * 10;
      card.style.transform = `translateY(${y}px)${fan ? "" : ` scale(${1 - index * 0.05})`}`;
      card.style.opacity = (fan ? fits : index < 3) ? 1 : 0;
      if (fits) shown += 1;
      stacked += card.offsetHeight + 8;
    });
    box.style.height = `${fan ? Math.min(room, stacked - 8) : front + Math.min(cards.length - 1, 2) * 10}px`;
    return shown;
  };
  box.addEventListener("pointerenter", () => lay(true));
  box.addEventListener("pointerleave", () => lay(false));
  requestAnimationFrame(() => lay(false));
}

function discView(root, list) {
  const [first, ...rest] = list;
  const ring = 2 * Math.PI * 62;
  const ratio = first.duration ? first.position / first.duration : 1;
  root.innerHTML = `<div class="gd-media gd-m-discview goo">
    <div class="goo-shapes"></div>
    <div class="goo-content">
      <div class="gd-m-disc" data-goo data-hit data-drag>
        <div class="gd-m-disc-art"><div class="${first.playing ? "playing" : ""}">${mediaArt(first, "gd-m-round")}</div>
          <svg viewBox="0 0 132 132" width="132" height="132" aria-hidden="true"><circle cx="66" cy="66" r="62" fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width="4"/>
          <circle cx="66" cy="66" r="62" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-dasharray="${ring}" stroke-dashoffset="${ring * (1 - ratio)}" data-ring="${esc(first.id)}"/></svg></div>
        <div class="gd-m-state">${mediaState(first)}</div>
        <div class="gd-m-title" title="${esc(first.title)}">${esc(first.title || "Sans titre")}</div>
        <div class="gd-m-artist">${esc(first.artist)}</div>
        ${mediaControls(first)}
      </div>
      <div class="gd-m-sats">${rest.map((source) => `<button class="gd-m-sat" type="button" data-goo data-hit data-front="${esc(source.id)}" title="${esc(source.title || source.app)}">${source.icon ? `<img src="${source.icon}" alt="">` : T.icon("music", 16)}</button>`).join("")}</div>
    </div></div>`;
  return T.goo(root.querySelector(".gd-media")).stop;
}

const MEDIA_FORMS = {
  bar: { view: barView, canvas: { width: 540, height: 460 } },
  stack: { view: stackView, canvas: { width: 480, height: 520 } },
  disc: { view: discView, canvas: { width: 340, height: 440 } },
};

/* Avance la lecture d'une seconde entre deux lectures de Windows. */
function tickMedia(root, sources) {
  for (const source of sources) {
    if (!source.playing || !source.duration) continue;
    source.position = Math.min(source.duration, source.position + 1);
    const ratio = source.position / source.duration;
    root.querySelectorAll(`[data-bar="${CSS.escape(source.id)}"]`).forEach((bar) => { bar.style.width = `${ratio * 100}%`; });
    root.querySelectorAll(`[data-pos="${CSS.escape(source.id)}"]`).forEach((text) => { text.textContent = mediaClock(source.position); });
    root.querySelectorAll(`[data-ring="${CSS.escape(source.id)}"]`).forEach((circle) => {
      circle.setAttribute("stroke-dashoffset", 2 * Math.PI * 62 * (1 - ratio));
    });
  }
}

T.deskWidget({
  id: "games.media",
  module: MODULE,
  title: "Média",
  canvas: (settings) => ({ ...(MEDIA_FORMS[settings.media] || MEDIA_FORMS.bar).canvas, anchor: "bottom-right" }),
  mount(root, ctx) {
    root.classList.add("gd-root", "gd-media-root");
    const state = { sources: [], form: null, front: null, settings: {}, signature: "" };
    let stop = null;

    function ordered() {
      const list = [...state.sources].sort(state.settings.mediaOrder === "latest"
        ? (a, b) => (b.playing - a.playing) || (b.started - a.started)
        : (a, b) => a.arrived - b.arrived);
      const front = list.findIndex((source) => source.id === state.front);
      if (front > 0) list.unshift(...list.splice(front, 1));
      else if (front < 0) state.front = null;
      return list;
    }

    async function draw(force = false) {
      const [sources, settings] = await Promise.all([ctx.request("media"), ctx.request("settings")]);
      state.sources = sources;
      state.settings = settings;
      const form = MEDIA_FORMS[settings.media] ? settings.media : "bar";
      if (form !== state.form) await ctx.resize({ ...MEDIA_FORMS[form].canvas, anchor: "bottom-right" });
      const list = ordered();
      // On ne redessine que si ce qu'on montre a changé : la progression
      // avance seule entre deux lectures.
      const signature = JSON.stringify([form, list.map((source) => [source.id, source.title, source.artist, source.playing, !!source.art])]);
      if (!force && signature === state.signature && form === state.form) return;
      state.form = form;
      state.signature = signature;
      stop?.();
      stop = null;
      if (!list.length) {
        root.innerHTML = `<div class="gd-media gd-m-empty gd-surface" data-hit data-drag>${T.icon("music", 16)}<span>Rien ne joue pour l’instant</span></div>`;
        return;
      }
      stop = MEDIA_FORMS[form].view(root, list) || null;
    }

    root.addEventListener("click", async (event) => {
      const command = event.target.closest("[data-media]");
      if (command) {
        try {
          await ctx.request("media.control", { id: command.dataset.id, action: command.dataset.media });
        } catch (error) {
          T.toast(T.sentence(error.message || error), "error");
        }
        setTimeout(() => draw(true), 350);
        return;
      }
      const front = event.target.closest("[data-front]");
      if (front && front.dataset.front !== ordered()[0]?.id) {
        state.front = front.dataset.front;
        draw(true);
      }
    });

    T.on("games.settings", () => draw(true));
    const poll = setInterval(() => draw().catch(() => {}), 2000);
    const tick = setInterval(() => tickMedia(root, state.sources), 1000);
    addEventListener("pagehide", () => { clearInterval(poll); clearInterval(tick); });
    draw(true).catch((error) => {
      root.innerHTML = `<div class="gd-media gd-surface gd-error" data-hit data-drag>${esc(T.sentence(error.message || error))}</div>`;
    });
  },
});
