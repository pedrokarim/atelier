/* --- Page : le matériel ------------------------------------------------ */

function procRow(process) {
  const name = T.appName(process);
  const exe = `${process.name}, PID ${process.pid}`;
  return `<div class="perf-proc" data-pid="${process.pid}" title="${T.escape(process.key || process.name)}">
    ${T.appIcon(process)}
    <div class="perf-proc-main">
      <div class="perf-proc-name"><b title="${T.escape(name)}">${T.escape(name)}</b><span title="${T.escape(exe)}">${T.escape(exe)}</span></div>
      <div class="perf-proc-bar"><i></i></div>
    </div>
    <span class="perf-proc-value"></span>
  </div>`;
}

function adapterMeta(adapter, displays) {
  const linked = displays.filter((display) => display.adapter === adapter.luid)
    .map((display) => (display.name ? display.name : displayLabel(display).replace(/^L’/, "l’")));
  return T.capitalize([
    adapter.integrated ? "Puce intégrée" : `Carte dédiée, ${bytes(adapter.dedicated)} de mémoire vidéo`,
    adapter.driverInstalled ? `pilote installé ${installedOn(adapter.driverInstalled)}` : "",
    linked.length ? `relié à ${linked.join(", ")}` : "",
  ].filter(Boolean).join(", "));
}

function updateProcesses(column, processes) {
  const list = [...processes].sort((a, b) => b.load - a.load).slice(0, 8);
  const holder = column.querySelector(".perf-procs-holder");
  const set = list.map((process) => process.pid).sort((a, b) => a - b).join();
  if (holder.dataset.set !== set) {
    const first = holder.dataset.set == null;
    const before = new Set([...holder.querySelectorAll("[data-pid]")].map((row) => row.dataset.pid));
    holder.dataset.set = set;
    holder.innerHTML = list.length
      ? `<div class="perf-procs">${list.map(procRow).join("")}</div>`
      : '<div class="perf-procs-empty">Aucun programme ne s’en sert en ce moment.</div>';
    if (!first) motion.stagger([...holder.querySelectorAll("[data-pid]")].filter((row) => !before.has(row.dataset.pid)), { step: 40 });
  }
  const rows = holder.querySelector(".perf-procs");
  if (!rows) return;
  // Le classement se réordonne en glissant quand un programme en dépasse un autre.
  motion.reorder([...rows.children], () => list.forEach((process) => {
    const row = rows.querySelector(`[data-pid="${process.pid}"]`);
    row.querySelector(".perf-proc-bar i").style.width = `${Math.min(100, process.load)}%`;
    rollTo(row.querySelector(".perf-proc-value"), percent(process.load));
    rows.append(row);
  }));
}

function updateAdapters(view, adapters, displays) {
  const card = view.part("adapters");
  const box = card.querySelector(".perf-adapters");
  const empty = card.querySelector(".perf-empty");
  box.hidden = !adapters.length;
  empty.hidden = adapters.length > 0;
  const set = adapters.map((adapter) => adapter.luid).join();
  if (box.dataset.set !== set) {
    box.dataset.set = set;
    box.innerHTML = adapters.map((adapter, index) => `<div class="perf-adapter" data-adapter="${index}">
      <div class="perf-ad-name">${logoSlot(adapter.name, 20)}<span title="${T.escape(adapter.name)}">${T.escape(chipName(adapter.name))}</span></div>
      <div class="perf-ad-meta"></div>
      <div class="perf-ad-gauge">
        ${ringSvg()}
        <div>
          <div class="perf-big"><span class="perf-num"></span><small>%</small></div>
          <div class="perf-ad-sub">de charge</div>
          ${adapter.integrated ? "" : '<div class="perf-ad-sub perf-vram"></div>'}
        </div>
      </div>
      <div class="perf-procs-title">Ce qui s’en sert</div>
      <div class="perf-procs-holder"></div>
    </div>`).join("");
  }
  adapters.forEach((adapter, index) => {
    const column = box.querySelector(`[data-adapter="${index}"]`);
    const meta = adapterMeta(adapter, displays);
    const metaNode = column.querySelector(".perf-ad-meta");
    if (metaNode.textContent !== meta) metaNode.textContent = meta;
    const gauge = column.querySelector(".perf-ad-gauge");
    setTone(gauge, levelTone(adapter.load, 75, 90));
    setRing(column.querySelector(".perf-ring"), adapter.load);
    rollTo(column.querySelector(".perf-num"), integer.format(adapter.load));
    const vram = column.querySelector(".perf-vram");
    if (vram) {
      const text = `${bytes(adapter.memoryUsed)} de mémoire vidéo sur ${bytes(adapter.dedicated)}`;
      vram.textContent = text;
      vram.title = text;
    }
    updateProcesses(column, adapter.processes || []);
  });
}

/* Écrans dessinés à l'échelle de leur définition, posés sur la même ligne. */
function updateScreens(view, displays, adapters) {
  const card = view.part("screens");
  const box = card.querySelector(".perf-screens");
  const empty = card.querySelector(".perf-empty");
  box.hidden = !displays.length;
  empty.hidden = displays.length > 0;
  const signature = JSON.stringify(displays.map((d) => [d.name, d.internal, d.width, d.height, d.refresh, d.maxRefresh, d.adapter]));
  if (box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  box.innerHTML = displays.map((display, index) => {
    const below = display.maxRefresh >= display.refresh + 2;
    const adapter = adapters.find((candidate) => candidate.luid === display.adapter);
    const sub = `${integer.format(display.width)} × ${integer.format(display.height)}${adapter ? `, relié à ${chipName(adapter.name)}` : ""}`;
    const label = displayLabel(display);
    const state = below ? `${hertz(display.refresh)} sur ${hertz(display.maxRefresh)}` : hertz(display.refresh);
    return `<div class="perf-screen" data-screen="${index}" data-refresh="${display.refresh}">
      <div class="perf-desk"><div class="perf-device">
        <div class="perf-panel" data-w="${display.width}" data-h="${display.height}" title="${T.escape(hertz(display.refresh))}"><div class="perf-lines"><i style="width:60%"></i><i style="width:40%"></i></div><span class="perf-runner"></span></div>
        ${display.internal ? '<div class="perf-base"></div>' : '<div class="perf-neck"></div><div class="perf-foot"></div>'}
      </div></div>
      <div class="perf-screen-name">${logoSlot(display.name, 18)}<span title="${T.escape(label)}">${T.escape(label)}</span></div>
      <div class="perf-screen-sub" title="${T.escape(sub)}">${T.escape(sub)}</div>
      <span class="perf-screen-state ${below ? "is-warn" : "is-ok"}"${below ? ` title="À changer dans Paramètres, Système, Écran, Affichage avancé"` : ""}>${T.icon(below ? "alert" : "check", 14)}<span>${T.escape(state)}</span></span>
    </div>`;
  }).join("");
  layoutScreens(box);
}

function layoutScreens(box) {
  const panels = [...box.querySelectorAll(".perf-panel")];
  if (!panels.length) return;
  const column = box.querySelector(".perf-screen").clientWidth;
  if (!column) return;
  const widest = Math.max(...panels.map((panel) => Number(panel.dataset.w)));
  const tallest = Math.max(...panels.map((panel) => Number(panel.dataset.h)));
  // Même échelle pour tous les écrans : une définition plus grande se voit plus grande.
  const scale = Math.min(200 / 2560, (column - 24) / widest, 116 / tallest);
  for (const panel of panels) {
    const width = Math.round(Number(panel.dataset.w) * scale);
    panel.style.width = `${width}px`;
    panel.style.height = `${Math.round(Number(panel.dataset.h) * scale)}px`;
    panel.dataset.span = Math.max(0, width - 30);
  }
}

function updatePower(view, snapshot) {
  const card = view.part("power");
  const power = snapshot.power || {};
  const battery = card.querySelector(".perf-battery");
  const level = power.battery;
  battery.style.display = level == null ? "none" : "";
  if (level != null) {
    battery.querySelector(".level").setAttribute("width", ((20 * level) / 100).toFixed(1));
    battery.querySelector(".bolt").style.opacity = power.onAc === false ? 0 : 1;
    battery.classList.toggle("low", power.onAc === false && level <= 20);
    battery.classList.toggle("off", power.onAc === false && level > 20);
  }
  const batteryText = level != null ? `Batterie à ${level}${NB}%` : "";
  const batteryNode = card.querySelector('[data-fact="battery"]');
  batteryNode.textContent = batteryText;
  batteryNode.title = batteryText;
  const source = card.querySelector('[data-fact="source"]');
  source.textContent = power.onAc === false ? "Sur batterie" : power.onAc ? "Sur secteur" : "Inconnue";
  source.className = power.onAc === false ? "is-warn" : power.onAc ? "is-ok" : "is-info";

  const factValue = (key, tone, text) => {
    const node = card.querySelector(`[data-fact="${key}"]`);
    if (node.dataset.text === `${tone}|${text}`) return;
    node.dataset.text = `${tone}|${text}`;
    node.className = `perf-f-value ${tone === "warn" ? "is-warn" : "is-ok"}`;
    node.innerHTML = `${T.icon(tone === "warn" ? "alert" : "check", 14)}<span title="${T.escape(text)}">${T.escape(text)}</span>`;
  };
  factValue("scheme", power.schemeKind === "saver" ? "warn" : "ok", power.scheme || "inconnu");
  factValue("saver", power.saver ? "warn" : "ok", power.saver ? "actif" : "inactif");
  card.querySelector('[data-fact="boot"]').textContent = snapshot.boot ? installedOn(snapshot.boot).replace(/^le /, "") : "";
  const bootSince = card.querySelector('[data-fact="bootSince"]');
  bootSince.textContent = snapshot.boot ? `il y a ${since(snapshot.boot)}` : "";
  bootSince.title = bootSince.textContent;
}

/* La cible du ping, telle que le module la mesure. */
function hostLine(view, settings, snapshot, fresh) {
  const node = view.part("settings").querySelector(".perf-host-state");
  const ping = snapshot && snapshot.ping;
  let text;
  if (settings.pingHost) text = `Le ping vise ${fresh ? "maintenant " : ""}${settings.pingHost}.`;
  else if (ping && ping.gateway) text = `Le ping vise ${fresh ? "de nouveau " : ""}la box (${ping.target}).`;
  else if (ping) text = `Le ping vise ${ping.target}.`;
  else text = `Le ping vise ${fresh ? "de nouveau " : ""}la box.`;
  if (node.dataset.text === text) return;
  node.dataset.text = text;
  node.innerHTML = `${T.icon("check", 14)}<span title="${T.escape(text)}">${T.escape(text)}</span>`;
}

async function renderHardware(root, ctx) {
  root.innerHTML = `<div class="perf-page">
    ${pageHead("Matériel", "Les puces graphiques et ce qui les occupe, les écrans, l’alimentation.",
      `${T.saveState()}<button class="btn" data-go="live" type="button">${T.icon("activity", 16)}En direct</button>`)}
    <div class="stack perf-wait"><section class="card">${T.loading("Première mesure en cours…", "listening")}</section></div>
    <div class="stack perf-content" hidden>
      ${demoHtml()}
      <section class="card" data-part="adapters">
        <div class="card-head"><div class="card-title">Puces graphiques</div><div class="spacer"></div><div class="card-sub">Charge du moteur le plus occupé</div></div>
        <div class="perf-adapters"></div>
        <div class="perf-empty sleep" hidden>${T.icon("monitor", 28)}<p>Aucune puce graphique trouvée.</p></div>
      </section>
      <div class="perf-duo">
        <section class="card" data-part="screens">
          <div class="card-head"><div class="card-title">Écrans</div><div class="spacer"></div><div class="card-sub" title="Chaque carré avance au rythme de son écran, ralenti six fois">Chaque carré avance au rythme de son écran</div></div>
          <div class="perf-body"><div class="perf-screens"></div><div class="perf-empty sleep" hidden>${T.icon("monitor", 28)}<p>Aucun écran trouvé.</p></div></div>
        </section>
        <section class="card" data-part="power">
          <div class="card-head"><div class="card-title">Alimentation</div></div>
          <div class="perf-body"><div class="perf-facts">
            <div class="perf-fact">
              <div><div class="perf-f-name">Source</div><div class="perf-f-sub" data-fact="battery"></div></div>
              <div class="perf-f-value">
                <svg class="perf-battery" viewBox="0 0 28 14" aria-hidden="true">
                  <rect class="shell" x="0.75" y="0.75" width="23.5" height="12.5" rx="3" />
                  <rect class="cap" x="25.5" y="4.5" width="2" height="5" rx="1" />
                  <rect class="level" x="2.5" y="2.5" width="0" height="9" rx="1.5" />
                  <path class="bolt" d="M13.8 2.6 9.6 7.6h3.2l-1.2 3.8 4.4-5.2h-3.3z" />
                </svg>
                <span data-fact="source"></span>
              </div>
            </div>
            <div class="perf-fact">
              <div><div class="perf-f-name" title="Mode d’alimentation">Mode d’alimentation</div><div class="perf-f-sub" title="Options d’alimentation de Windows">Options d’alimentation de Windows</div></div>
              <div class="perf-f-value" data-fact="scheme"></div>
            </div>
            <div class="perf-fact">
              <div><div class="perf-f-name" title="Économiseur de batterie">Économiseur de batterie</div></div>
              <div class="perf-f-value" data-fact="saver"></div>
            </div>
            <div class="perf-fact">
              <div><div class="perf-f-name" title="Démarrage de Windows">Démarrage de Windows</div><div class="perf-f-sub" data-fact="bootSince"></div></div>
              <div class="perf-f-value"><span data-fact="boot"></span></div>
            </div>
          </div></div>
        </section>
      </div>
      <section class="card perf-settings" data-part="settings">
        <div class="card-head"><div class="card-title">Surveillance</div></div>
        <label class="toggle">
          <span class="toggle-text">
            <span class="toggle-title">Prévenir quand la carte graphique est bridée</span>
            <span class="toggle-desc">Vérifié toutes les 30 secondes pendant qu’un programme se sert de la carte, et après l’installation d’un pilote graphique qui attend un redémarrage.</span>
          </span>
          <input type="checkbox" data-setting="notify" />
          <span class="track"><span class="thumb"></span></span>
        </label>
        <div class="perf-host-row">
          <div class="perf-host-text">
            <label class="toggle-title" for="perf-host">Serveur visé par le ping</label>
            <span class="toggle-desc">Vide, le ping vise la box et rien ne sort du réseau local. Une adresse comme 1.1.1.1, ou celle du serveur d’un jeu, mesure le trajet jusqu’à Internet.</span>
            <div class="perf-host-state"></div>
          </div>
          <input class="input" id="perf-host" data-setting="host" placeholder="La box (par défaut)" maxlength="253" spellcheck="false" autocomplete="off" />
        </div>
      </section>
    </div>
  </div>`;
  root.querySelector('[data-go="live"]').addEventListener("click", () => ctx.navigate("live"));
  const view = createView(root, ctx);
  const notify = root.querySelector('[data-setting="notify"]');
  const host = root.querySelector('[data-setting="host"]');
  let saved = null;
  let latest = null;

  // Chaque réglage s'enregistre seul ; une adresse refusée reste dans le champ, marquée.
  T.autosave(root.querySelector(".perf-page"), async () => {
    const changes = {};
    if (notify.checked !== saved.notify) changes.notify = notify.checked;
    if (host.value.trim() !== (saved.pingHost || "")) changes.pingHost = host.value;
    if (!Object.keys(changes).length) return;
    let result;
    try {
      result = await ctx.request("settings.save", changes);
    } catch (error) {
      if ("pingHost" in changes) {
        host.classList.add("invalid");
        throw T.invalidInput(error.message || String(error));
      }
      throw error;
    }
    host.classList.remove("invalid");
    saved = result;
    if ("pingHost" in changes) hostLine(view, saved, latest, true);
  });
  host.addEventListener("keydown", (event) => { if (event.key === "Enter") event.target.blur(); });

  // Les carrés des écrans avancent au rythme de leur rafraîchissement, ralenti six fois.
  ctx.onCleanup(motion.loop((now) => {
    if (motion.still()) return;
    root.querySelectorAll(".perf-screen").forEach((screen) => {
      const runner = screen.querySelector(".perf-runner");
      const span = Number(screen.querySelector(".perf-panel").dataset.span || 0);
      const steps = Number(screen.dataset.refresh) / 6;
      if (!steps) return;
      const t = Math.floor((now / 1000) * steps) / steps;
      const phase = (t % 2) / 2;
      const k = phase < 0.5 ? phase * 2 : 2 - phase * 2;
      runner.style.transform = `translateX(${(8 + smoothEase(k) * span).toFixed(1)}px)`;
    });
  }));
  const screensObserver = new ResizeObserver(() => layoutScreens(view.part("screens").querySelector(".perf-screens")));
  screensObserver.observe(view.part("screens"));
  ctx.onCleanup(() => screensObserver.disconnect());

  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const data = await ctx.request("live", { page: true });
      if (!root.isConnected || !data.snapshot) return;
      const { snapshot, settings } = data;
      latest = snapshot;
      await T.ensureApps();
      if (!saved) {
        saved = settings;
        notify.checked = Boolean(settings.notify);
        host.value = settings.pingHost || "";
      }
      root.querySelector(".perf-demo").hidden = !data.demo;
      const adapters = snapshot.adapters || [];
      const displays = snapshot.displays || [];
      updateAdapters(view, adapters, displays);
      updateScreens(view, displays, adapters);
      updatePower(view, snapshot);
      if (document.activeElement !== host) hostLine(view, saved, snapshot, false);
      reveal(view);
    } finally {
      busy = false;
    }
  }

  await tick();
  ctx.every(2, () => tick().catch((error) => console.error(error)));
}

