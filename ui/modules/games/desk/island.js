/* --- Île du bureau ------------------------------------------------------ */

/*
  Les raccourcis du bureau (maquette bureau.html), en trois formes :
  - Rail : collé au bord ; chaque bouton fait couler un panneau qui
    fusionne avec le rail ;
  - Île du haut : une pastille (l'heure, ce qui joue) qui s'ouvre au
    survol, des boutons s'en détachent ;
  - Bulle : un bouton rond, les raccourcis jaillissent en arc.
  Le rail et la bulle se posent au bord gauche ou droit (réglage).
*/

const islandButton = (tab, cls, extra = "") =>
  `<button class="${cls}" type="button" data-tab="${tab.id}" title="${esc(tab.label)}" aria-label="${esc(tab.label)}" aria-pressed="false"${extra}>${T.icon(tab.icon, 18)}</button>`;

/* Le panneau se centre sur le bouton qui l'ouvre, sans sortir de la fenêtre. */
function placePanel(panel, button) {
  const center = button.getBoundingClientRect().top + button.offsetHeight / 2;
  panel.style.maxHeight = `${innerHeight - 32}px`;
  const height = Math.min(panel.scrollHeight, innerHeight - 32);
  const top = Math.max(16, Math.min(center - height / 2, innerHeight - 16 - height));
  panel.style.top = `${top}px`;
  return { center, top, height };
}

/* Le panneau ouvert se redessine toutes les deux secondes. */
function panelRunner(ctx) {
  let timer = null;
  return {
    async show(box, tab) {
      clearInterval(timer);
      box.dataset.tab = tab;
      try {
        await PANELS[tab](box, ctx);
      } catch (error) {
        const title = ISLAND_TABS.find((item) => item.id === tab);
        box.innerHTML = `${panelTitle(title.icon, title.label)}<p class="isl-empty">${esc(T.sentence(error.message || error))}</p>`;
      }
      if (["media", "volume", "network", "time"].includes(tab)) {
        timer = setInterval(() => { if (box.dataset.tab === tab) PANELS[tab](box, ctx).catch(() => {}); }, 2000);
      }
    },
    stop() { clearInterval(timer); timer = null; },
  };
}

function railView(root, ctx, side) {
  root.innerHTML = `<div class="isl isl-rail goo" data-side="${side}">
    <div class="goo-shapes"></div>
    <div class="goo-content">
      <div class="isl-bar" data-goo data-hit>${ISLAND_TABS.map((tab, index) => `${index === 5 ? '<span class="isl-sep"></span>' : ""}${islandButton(tab, "isl-btn")}`).join("")}</div>
      <div class="isl-bridge" data-goo></div>
      <div class="isl-panel" data-goo data-hit><div class="isl-p-in"></div></div>
    </div></div>`;
  const island = root.querySelector(".isl");
  const bar = island.querySelector(".isl-bar");
  const panel = island.querySelector(".isl-panel");
  const bridge = island.querySelector(".isl-bridge");
  const runner = panelRunner(ctx);
  let open = null;
  let leave = null;

  const close = () => {
    open = null;
    runner.stop();
    panel.classList.remove("open");
    bridge.classList.remove("open");
    bar.querySelectorAll("[aria-pressed]").forEach((button) => button.setAttribute("aria-pressed", "false"));
  };
  bar.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-tab]");
    if (!button) return;
    if (open === button.dataset.tab) { close(); return; }
    open = button.dataset.tab;
    bar.querySelectorAll("[aria-pressed]").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    await runner.show(panel.querySelector(".isl-p-in"), open);
    const { center, top, height } = placePanel(panel, button);
    bridge.style.top = `${Math.min(Math.max(center - 13, top + 22), top + height - 48)}px`;
    panel.classList.add("open");
    bridge.classList.add("open");
  });
  // Partie depuis deux secondes, la souris ne reviendra pas : le panneau se replie.
  island.addEventListener("pointerleave", () => { leave = setTimeout(close, 2000); });
  island.addEventListener("pointerenter", () => clearTimeout(leave));
  return () => { runner.stop(); clearTimeout(leave); };
}

function topView(root, ctx) {
  const shortcuts = ISLAND_TABS.filter((tab) => !["games", "media"].includes(tab.id));
  root.innerHTML = `<div class="isl isl-top goo">
    <div class="goo-shapes"></div>
    <div class="goo-content">
      <div class="isl-pill" data-goo data-hit>
        <div class="isl-pill-closed"><span class="isl-clock"></span><span class="isl-now"></span></div>
        <div class="isl-pill-open"><div class="isl-p-in"></div></div>
      </div>
      <div class="isl-sats">${shortcuts.map((tab, index) => islandButton(tab, "isl-sat", ` data-goo data-hit style="transition-delay:${index * 40}ms"`)).join("")}</div>
    </div></div>`;
  const island = root.querySelector(".isl");
  const box = island.querySelector(".isl-p-in");
  const runner = panelRunner(ctx);
  let leave = null;

  async function closedLine() {
    island.querySelector(".isl-clock").textContent = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const sources = await ctx.request("media").catch(() => []);
    const playing = sources.find((source) => source.playing) || sources[0];
    island.querySelector(".isl-now").innerHTML = playing
      ? `${playing.icon ? `<img src="${playing.icon}" alt="">` : T.icon("music", 14)}<span>${esc(playing.title || playing.app)}</span>`
      : "";
  }
  async function show(tab) {
    island.querySelectorAll(".isl-sat").forEach((sat) => sat.setAttribute("aria-pressed", String(sat.dataset.tab === tab)));
    await runner.show(box, tab);
  }
  island.addEventListener("pointerenter", () => {
    clearTimeout(leave);
    if (island.classList.contains("open")) return;
    island.classList.add("open");
    show("media").catch(() => {});
  });
  island.addEventListener("pointerleave", () => {
    leave = setTimeout(() => { island.classList.remove("open"); runner.stop(); }, 400);
  });
  island.addEventListener("click", (event) => {
    const sat = event.target.closest(".isl-sat");
    if (sat) show(sat.dataset.tab).catch(() => {});
  });
  closedLine();
  const clock = setInterval(closedLine, 5000);
  return () => { runner.stop(); clearInterval(clock); clearTimeout(leave); };
}

function bubbleView(root, ctx, side) {
  root.innerHTML = `<div class="isl isl-bubble goo" data-side="${side}">
    <div class="goo-shapes"></div>
    <div class="goo-content">
      ${ISLAND_TABS.map((tab) => islandButton(tab, "isl-bub-sat", " data-goo data-hit")).join("")}
      <button class="isl-bub-main" type="button" data-goo data-hit aria-label="Raccourcis" aria-expanded="false">${T.icon("plus", 24)}</button>
      <span class="isl-bub-label"></span>
      <div class="isl-panel" data-goo data-hit><div class="isl-p-in"></div></div>
    </div></div>`;
  const island = root.querySelector(".isl");
  const main = island.querySelector(".isl-bub-main");
  const sats = [...island.querySelectorAll(".isl-bub-sat")];
  const label = island.querySelector(".isl-bub-label");
  const panel = island.querySelector(".isl-panel");
  const runner = panelRunner(ctx);
  const mirror = side === "left" ? -1 : 1;
  let open = false;

  const place = () => sats.forEach((sat, index) => {
    // Un arc de 180° autour du bouton, ouvert vers l'intérieur de l'écran.
    const angle = (90 + (index / (sats.length - 1)) * 180) * (Math.PI / 180);
    const radius = 112;
    sat.style.transitionDelay = `${(open ? index : sats.length - index) * 35}ms`;
    sat.style.transform = open
      ? `translate(${Math.cos(angle) * radius * mirror}px, ${-Math.sin(angle) * radius}px) scale(1)`
      : "translate(0, 0) scale(0.5)";
    sat.style.visibility = open ? "visible" : "";
  });
  const closePanel = () => { runner.stop(); panel.classList.remove("open"); };
  main.addEventListener("click", () => {
    if (panel.classList.contains("open")) { closePanel(); return; }
    open = !open;
    island.classList.toggle("open", open);
    main.setAttribute("aria-expanded", String(open));
    place();
  });
  for (const sat of sats) {
    sat.addEventListener("pointerenter", () => { label.textContent = sat.title; label.classList.add("on"); });
    sat.addEventListener("pointerleave", () => label.classList.remove("on"));
    sat.addEventListener("click", async () => {
      open = false;
      island.classList.remove("open");
      place();
      label.classList.remove("on");
      await runner.show(panel.querySelector(".isl-p-in"), sat.dataset.tab);
      placePanel(panel, main);
      panel.classList.add("open");
    });
  }
  place();
  return () => runner.stop();
}

const ISLAND_FORMS = {
  rail: { view: railView, canvas: (side) => ({ width: 460, height: 640, anchor: side }) },
  top: { view: topView, canvas: () => ({ width: 680, height: 380, anchor: "top" }) },
  bubble: { view: bubbleView, canvas: (side) => ({ width: 420, height: 600, anchor: side }) },
};

const islandSide = (settings) => (settings.islandSide === "left" ? "left" : "right");

T.deskWidget({
  id: "games.island",
  module: MODULE,
  title: "Île",
  canvas: (settings) => (ISLAND_FORMS[settings.island] || ISLAND_FORMS.rail).canvas(islandSide(settings)),
  mount(root, ctx) {
    root.classList.add("gd-root", "isl-root");
    let stop = null;
    let shown = "";
    async function draw() {
      const settings = await ctx.request("settings");
      const form = ISLAND_FORMS[settings.island] ? settings.island : "rail";
      const side = islandSide(settings);
      if (`${form}:${side}` === shown) return;
      await ctx.resize(ISLAND_FORMS[form].canvas(side));
      shown = `${form}:${side}`;
      stop?.();
      stop = ISLAND_FORMS[form].view(root, ctx, side) || null;
      const goo = T.goo(root.querySelector(".isl"));
      const previous = stop;
      stop = () => { previous?.(); goo.stop(); };
    }
    bindPanels(root, ctx, () => {
      const box = root.querySelector(".isl-p-in[data-tab]");
      if (box) PANELS[box.dataset.tab](box, ctx).catch(() => {});
    });
    T.on("games.settings", () => draw().catch(() => {}));
    draw().catch((error) => {
      root.innerHTML = `<div class="gd-surface gd-error" data-hit>${esc(T.sentence(error.message || error))}</div>`;
    });
  },
});
