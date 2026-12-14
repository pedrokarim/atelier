/* --- Île du bureau : les panneaux --------------------------------------- */

/* Communs aux trois formes de l'île. Chaque panneau a son rendu
   (`render(box, ctx)`, rappelé toutes les deux secondes tant qu'il est
   ouvert) et répond à ses clics par `bindPanels`. */
const ISLAND_TABS = [
  { id: "games", icon: "gamepad", label: "Jeux" },
  { id: "media", icon: "music", label: "Lecture en cours" },
  { id: "volume", icon: "speaker", label: "Son" },
  { id: "network", icon: "wifi", label: "Réseau" },
  { id: "time", icon: "clock", label: "Temps d’écran" },
  { id: "capture", icon: "scissors", label: "Capture" },
  { id: "power", icon: "power", label: "Alimentation" },
];

const panelTitle = (icon, title, aside = "") =>
  `<div class="isl-p-title">${T.icon(icon, 16)}<span>${esc(title)}</span>${aside ? `<small>${esc(aside)}</small>` : ""}</div>`;
const percentText = (value) => `${Math.round(value * 100)}${NB}%`;

async function gamesPanel(box, ctx) {
  const [library, settings] = await Promise.all([ctx.request("library"), ctx.request("settings")]);
  const favorites = library.games.filter((entry) => entry.favorite && entry.installed !== false && !entry.offline);
  const shown = (favorites.length ? favorites : library.games.filter((entry) => entry.installed !== false)).slice(0, 4);
  box.innerHTML = `${panelTitle("gamepad", favorites.length ? "Jeux favoris" : "Jeux", `${favorites.length || shown.length} jeu${(favorites.length || shown.length) > 1 ? "x" : ""}`)}
    <div class="isl-covers">${shown.map((entry) => `<button type="button" data-launch="${esc(entry.id)}" title="${esc(entry.name)}">${coverHtml(entry)}</button>`).join("")}</div>
    <div class="isl-link"><span>Toute la bibliothèque${settings.hotkey ? `, avec <span class="isl-keys">${T.keysHtml(settings.hotkey)}</span>` : ""}</span><button type="button" data-open-launcher>Ouvrir</button></div>`;
  hydrate(box);
}

async function mediaPanel(box, ctx) {
  const sources = await ctx.request("media");
  box.innerHTML = `${panelTitle("music", "Lecture en cours", sources.length ? `${sources.length} source${sources.length > 1 ? "s" : ""}` : "")}
    ${sources.length ? `<div class="isl-media">${sources.map((source) => `<div class="isl-media-row">
      ${source.art ? `<img class="isl-art" src="${source.art}" alt="">` : `<span class="isl-art isl-noart">${T.icon("music", 16)}</span>`}
      <span class="isl-media-text"><b>${esc(source.title || source.app)}</b><small>${esc(source.app)}${source.artist ? `, ${esc(source.artist)}` : ""}</small></span>
      <button type="button" data-media="toggle" data-id="${esc(source.id)}" aria-label="${source.playing ? "Pause" : "Lecture"}">${T.icon(source.playing ? "pause" : "play", 14)}</button></div>`).join("")}</div>`
      : '<p class="isl-empty">Rien ne joue pour l’instant.</p>'}`;
}

async function volumePanel(box, ctx) {
  // Un curseur qu'on fait glisser n'est pas redessiné sous la souris.
  if (box.querySelector("input:active")) return;
  const mixer = await ctx.request("audio");
  const row = (key, name, icon, value) => `<label class="isl-vol">${icon ? `<img src="${icon}" alt="">` : T.icon("speaker", 18)}
    <span class="isl-vol-main"><small>${esc(name)}</small><input class="isl-range" type="range" min="0" max="100" value="${Math.round(value * 100)}" style="--v:${value * 100}%" data-volume="${esc(key)}" aria-label="Volume ${esc(name)}"></span>
    <output>${percentText(value)}</output></label>`;
  box.innerHTML = `${panelTitle("speaker", "Son", mixer.device)}
    ${row("master", mixer.muted ? "Général, coupé" : "Général", null, mixer.master)}
    ${mixer.apps.map((app) => row(app.key, app.name, app.icon, app.volume)).join("")}`;
}

async function networkPanel(box) {
  const live = await T.request("performance", "live");
  const snapshot = live.snapshot || {};
  // La mesure démarre à la première demande : « … » le temps de la première seconde.
  const waiting = !live.snapshot;
  const rate = (bytes) => (bytes == null ? (waiting ? "…" : "–") : T.bytes(bytes));
  const pings = (live.history || []).slice(-60).map((point) => point.ping).filter((value) => value != null);
  const max = Math.max(10, ...pings);
  const path = pings.map((value, index) => `${index ? "L" : "M"}${(index / Math.max(1, pings.length - 1)) * 268} ${44 - (value / max) * 40}`).join(" ");
  box.innerHTML = `${panelTitle("wifi", "Réseau", snapshot.ping?.target ? `ping vers ${snapshot.ping.gateway ? "la box" : snapshot.ping.target}` : "")}
    <div class="isl-net">
      <div><b>${snapshot.ping?.last != null ? `${Math.round(snapshot.ping.last)}${NB}ms` : waiting ? "…" : "–"}</b><span>ping</span></div>
      <div><b>${rate(snapshot.network?.received)}</b><span>reçus par seconde</span></div>
      <div><b>${rate(snapshot.network?.sent)}</b><span>envoyés par seconde</span></div>
    </div>
    ${pings.length > 1 ? `<svg class="isl-spark" viewBox="0 0 268 48" preserveAspectRatio="none" aria-label="Ping de la dernière minute"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>` : ""}`;
}

async function timePanel(box) {
  const day = await T.request("screen-time", "day");
  await T.ensureApps();
  const apps = day.apps.filter((app) => app.active > 0).slice(0, 4);
  const total = day.apps.reduce((sum, app) => sum + (app.active || 0), 0);
  const max = Math.max(1, apps[0]?.active || 1);
  box.innerHTML = `${panelTitle("clock", "Temps d’écran", "aujourd’hui")}
    <div class="isl-time-big">${total ? T.duration(total) : `0${NB}min`}</div>
    <div class="isl-time-rows">${apps.map((app) => `<div class="isl-time-row">${T.appIcon(app)}<span>${esc(T.appName(app) || app.key)}</span><b>${T.duration(app.active)}</b>
      <small><i style="width:${(app.active / max) * 100}%"></i></small></div>`).join("")}</div>`;
}

function capturePanel(box) {
  box.innerHTML = `${panelTitle("scissors", "Capture", "outil Capture de Windows")}
    <div class="isl-actions">
      <button type="button" data-capture="rectangle">${T.icon("crop", 20)}Zone</button>
      <button type="button" data-capture="window">${T.icon("apps", 20)}Fenêtre</button>
      <button type="button" data-capture="screen">${T.icon("monitor", 20)}Écran</button>
    </div>`;
}

function powerPanel(box) {
  box.innerHTML = `${panelTitle("power", "Alimentation")}
    <div class="isl-actions">
      <button type="button" data-power="sleep">${T.icon("moon", 20)}Veille</button>
      <button type="button" data-power="restart">${T.icon("refresh", 20)}Redémarrer</button>
      <button type="button" data-power="shutdown">${T.icon("power", 20)}Éteindre</button>
    </div>
    <p class="isl-hint">Un second clic confirme.</p>`;
}

const PANELS = {
  games: gamesPanel, media: mediaPanel, volume: volumePanel, network: networkPanel,
  time: timePanel, capture: capturePanel, power: powerPanel,
};

const POWER_CONFIRM = { sleep: "Mettre en veille ?", restart: "Redémarrer ?", shutdown: "Éteindre ?" };

/* Les clics des panneaux, branchés une fois sur la racine de l'île. */
function bindPanels(root, ctx, refresh) {
  let sendVolume = null;
  root.addEventListener("input", (event) => {
    const range = event.target.closest("[data-volume]");
    if (!range) return;
    const value = Number(range.value) / 100;
    range.style.setProperty("--v", `${range.value}%`);
    range.closest(".isl-vol").querySelector("output").textContent = percentText(value);
    // Une demande à la fois : la dernière valeur l'emporte.
    clearTimeout(sendVolume);
    sendVolume = setTimeout(() => ctx.request("audio.set", { key: range.dataset.volume, value }).catch(() => {}), 40);
  });
  root.addEventListener("click", async (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    try {
      if (target.dataset.openLauncher !== undefined) {
        await T.request("core", "overlay.open", { id: "games.launcher" });
      } else if (target.dataset.launch) {
        await ctx.request("launch", { id: target.dataset.launch });
        target.classList.add("gd-sent");
      } else if (target.dataset.media) {
        await ctx.request("media.control", { id: target.dataset.id, action: target.dataset.media });
        setTimeout(refresh, 350);
      } else if (target.dataset.capture) {
        await ctx.request("capture", { mode: target.dataset.capture });
      } else if (target.dataset.power) {
        const action = target.dataset.power;
        if (!target.classList.contains("armed")) {
          target.closest(".isl-actions").querySelectorAll(".armed").forEach((other) => other.classList.remove("armed"));
          target.classList.add("armed");
          target.dataset.label = target.lastChild.textContent;
          target.lastChild.textContent = POWER_CONFIRM[action];
          setTimeout(() => {
            target.classList.remove("armed");
            if (target.dataset.label) target.lastChild.textContent = target.dataset.label;
          }, 3000);
          return;
        }
        await ctx.request("power", { action });
      }
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });
}
