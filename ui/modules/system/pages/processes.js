/* --- Page : Processus -------------------------------------------------- */

const SORTS = [
  { id: "memory", label: "Mémoire", value: (group) => group.privateBytes },
  { id: "cpu", label: "Processeur", value: (group) => group.cpu },
  { id: "handles", label: "Handles", value: (group) => group.handles },
  { id: "name", label: "Nom" },
];
const HANDLES_ALERT = 50000;
const CELL = {
  memory: (value) => (value >= 1 ? bytes(value) : T.none),
  cpu: (value) => percent(value),
  handles: (value) => count(value),
};

function suspectMeta(suspect) {
  const full = `${suspect.name}${suspect.path ? ` (${suspect.path})` : ""}`;
  // Le nom de l'exécutable, s'il n'est pas déjà le titre de la ligne.
  const parts = displayName(suspect) === suspect.name
    ? []
    : [`<span class="cut" title="${esc(full)}">${esc(suspect.name)}</span>`];
  if (suspect.targets.length === 1) parts.push(`<span>PID ${suspect.targets[0].pid}</span>`);
  else if (suspect.targets.length > 1) parts.push(`<span>${suspect.targets.length}${NB}processus</span>`);
  if (suspect.started) parts.push(`<span class="cut" title="${esc(full)}">lancé il y a ${since(suspect.started)}</span>`);
  return parts.join(T.sep);
}

function suspectInner(suspect) {
  const reasons = suspect.reasons.map((reason) => {
    const info = reasonInfo(reason, suspect);
    return `<div>
      <div class="sys-reason-title ${toneText(reason.tone)}">${T.icon(toneIcon(reason.tone), 14)}<span>${esc(info.title)}</span></div>
      <div class="sys-reason-detail">${esc(info.detail)}</div>
    </div>`;
  }).join("");
  const name = esc(displayName(suspect));
  return `
    ${appIcon(suspect)}
    <div class="sys-sus-main">
      <div class="sys-sus-title"><span class="sys-sus-name" title="${name}">${name}</span>${suspect.protected ? '<span class="sys-flag">protégé</span>' : ""}</div>
      <div class="sys-meta">${suspectMeta(suspect)}</div>
      <div class="sys-reasons">${reasons}</div>
    </div>
    <div class="sys-actions">
      ${suspect.protected || !suspect.targets.length ? "" : `<button class="btn" type="button" data-stop>${T.icon("power", 15)}Arrêter</button>`}
      <button class="btn-icon" type="button" data-menu aria-label="Autres actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>`;
}

function groupRowHtml(group) {
  const multi = group.count > 1;
  const name = esc(displayName(group));
  const sub = displayName(group) === group.name ? (group.path || group.name) : group.name;
  const full = `${group.name}${group.path ? ` (${group.path})` : ""}`;
  return `<div class="sys-grp" data-key="${esc(group.key)}">
    <div class="sys-prow${multi ? " multi" : ""}"${multi ? ' role="button" tabindex="0" aria-expanded="false"' : ""}>
      <span class="sys-chev">${multi ? T.icon("chevronRight", 14) : ""}</span>
      ${appIcon(group)}
      <div class="sys-pname">
        <div class="sys-ptitle"><span class="sys-nm" title="${name}">${name}</span><span class="sys-flag" data-flag></span></div>
        <div class="sys-psub" title="${esc(full)}">${esc(sub)}</div>
      </div>
      <span class="sys-pbar"><i></i></span>
      <span class="sys-n opt" data-col="count"></span>
      <span class="sys-n" data-col="memory"></span>
      <span class="sys-n" data-col="cpu"></span>
      <span class="sys-n" data-col="handles"></span>
      <button class="btn-icon" type="button" data-group-menu aria-label="Actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>
    <div class="sys-kids"><div></div></div>
  </div>`;
}

function childRowHtml(entry) {
  const flags = [entry.windowed ? "fenêtre" : "", entry.orphan ? "resté seul" : ""].filter(Boolean).join(", ");
  return `<div class="sys-prow child" data-pid="${entry.pid}">
    <span></span><span></span>
    <div class="sys-pname">
      <div class="sys-ptitle"><span class="sys-nm">PID ${entry.pid}</span>${flags ? `<span class="sys-flag">${flags}</span>` : ""}</div>
      ${entry.started ? `<div class="sys-psub">depuis ${since(entry.started)}</div>` : ""}
    </div>
    <span class="sys-pbar gap" aria-hidden="true"></span>
    <span class="sys-n opt">${entry.threads}${NB}fils</span>
    <span class="sys-n" data-col="memory">${CELL.memory(entry.privateBytes)}</span>
    <span class="sys-n" data-col="cpu">${CELL.cpu(entry.cpu)}</span>
    <span class="sys-n${entry.handles >= HANDLES_ALERT ? " alert" : ""}" data-col="handles" title="${integer.format(entry.handles)}">${CELL.handles(entry.handles)}</span>
    <button class="btn-icon" type="button" data-process-menu aria-label="Actions sur ce processus" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
  </div>`;
}

function ignoredRowHtml(key) {
  const item = { key, name: key.split("\\").pop() };
  const name = esc(displayName(item));
  return `<div class="sys-ignored-row" data-key="${esc(key)}">
    ${appIcon(item, "md")}
    <div><span class="sys-ignored-name" title="${name}">${name}</span><span class="sys-path" title="${esc(key)}">${esc(key)}</span></div>
    <button class="btn" type="button" data-unignore>Signaler de nouveau</button>
  </div>`;
}

async function renderProcesses(root, ctx) {
  let processes = null;
  let overview = null;
  let sort = "memory";
  let query = "";
  const expanded = new Set();
  const rows = new Map();
  let firstDraw = true;

  const [firstProcesses, firstOverview] = await Promise.all([ctx.request("processes"), ctx.request("overview")]);
  await ensureCatalog();
  processes = firstProcesses;
  overview = firstOverview;
  readCpu(processes);

  root.innerHTML = pageHead("Processus",
    "Ce qui occupe la mémoire et le processeur, et les processus qui ont l’air anormaux.", T.saveState()) + `
    <div class="sys-page">
      <div class="stack">
        <section class="card" id="demo" hidden><div class="sys-note">${T.icon("info", 16)}<span>Mode démonstration${NB}: le relevé est fictif, et aucune action ne vise un vrai processus.</span></div></section>
        <div class="sys-duo">
          <section class="card sys-mem" id="memCard">
            <div class="card-head"><div class="card-title">Mémoire</div><div class="spacer"></div><div class="card-sub" id="memTotal"></div></div>
            <div class="sys-mem-hero"><span class="sys-big" id="memUsed" data-value="0"></span><span class="sys-mem-share" id="memShare"></span></div>
            <div class="sys-membar" id="memBar" role="img" aria-label="Répartition de la mémoire"></div>
            <div class="sys-legend" id="memLegend">${["apps", "kernel", "other", "free"].map((id) => `
              <div data-part="${id}"><div class="sys-key"><i></i><span>${{ apps: "Applications", kernel: "Noyau", other: "Partagé et système", free: "Disponible" }[id]}</span></div><div class="sys-key-value" data-value="0"></div></div>`).join("")}
            </div>
            <div class="sys-alerts" id="alerts"></div>
            <div class="sys-stats">
              <div class="sys-stat"><div class="sys-stat-label">Mémoire engagée</div><div class="sys-stat-value" id="commit"></div><div class="sys-stat-sub" id="commitSub"></div></div>
              <div class="sys-stat"><div class="sys-stat-label">Handles ouverts</div><div class="sys-stat-value" id="handles" data-value="0"></div><div class="sys-stat-sub">sur tout l’ordinateur</div></div>
              <div class="sys-stat"><div class="sys-stat-label">Processus</div><div class="sys-stat-value" id="procCount" data-value="0"></div><div class="sys-stat-sub" id="threads"></div></div>
            </div>
          </section>
          <section class="card sys-cpu">
            <div class="card-head"><div class="card-title">Processeur</div><div class="spacer"></div><div class="card-sub">toutes les applications</div></div>
            <div class="sys-big"><span id="cpuTotal"></span><span class="unit pct">&#8239;%</span></div>
            <div class="sys-cpu-sub" id="cpuTop"></div>
            <div class="sys-spark"><svg id="cpuSvg" aria-hidden="true">
              <defs><linearGradient id="sys-cpu-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--mod);stop-opacity:0.26" /><stop offset="1" style="stop-color:var(--mod);stop-opacity:0" /></linearGradient></defs>
              <line class="grid" x1="0" x2="100%" /><path class="area" /><path class="line" /><circle class="head" r="4" />
            </svg></div>
            <div class="sys-busy" id="busy"></div>
          </section>
        </div>

        <section class="card">
          <div class="card-head"><div class="card-title">À traiter</div><div class="spacer"></div><div class="card-sub" id="suspectsMeta"></div></div>
          <div id="suspects"></div>
        </section>

        <section class="card sys-table-card" data-autosave="off">
          <div class="card-head sys-table-head">
            <div class="card-title">Tous les processus</div>
            <div class="spacer"></div>
            <label class="sys-search">${T.icon("search", 16)}<input class="input" id="search" placeholder="Rechercher…" autocomplete="off" aria-label="Rechercher un processus" /></label>
            <div class="segmented" id="sort" role="group" aria-label="Trier par">${SORTS.map((option) => `<button type="button" data-sort="${option.id}" aria-pressed="${option.id === sort}">${option.label}</button>`).join("")}</div>
          </div>
          <div class="sys-table" id="table">
            <div class="sys-prow head">
              <span></span><span></span><button class="sys-col" type="button" data-sort="name">Application</button><span class="sys-pbar gap" aria-hidden="true"></span>
              <span class="sys-n opt">Processus</span>
              <button class="sys-n" type="button" data-sort="memory">Mémoire</button><button class="sys-n" type="button" data-sort="cpu">Processeur</button><button class="sys-n" type="button" data-sort="handles">Handles</button><span></span>
            </div>
            <div id="groups"></div>
            <div id="noMatch" hidden><div class="empty">${T.icon("search", 24)}<span>Aucun processus ne correspond.</span><button class="btn btn-ghost" type="button" id="clearSearch">Effacer la recherche</button></div></div>
          </div>
        </section>
      </div>

      <section class="sys-section">
        <div class="sys-section-head">
          <h2>Surveillance</h2>
          <p>Le relevé se refait toutes les 10${NB}secondes, même fenêtre fermée.</p>
        </div>
        <div class="card sys-set">
          <label class="toggle">
            <span class="toggle-text">
              <span class="toggle-title">Prévenir quand un processus devient anormal</span>
              <span class="toggle-desc">Une notification propose de l’arrêter quand un processus accumule les handles, ou accapare la mémoire sans aucune fenêtre ouverte.</span>
            </span>
            <input type="checkbox" id="notify" ${overview.notify ? "checked" : ""} />
            <span class="track"><span class="thumb"></span></span>
          </label>
        </div>
      </section>

      <section class="sys-section" id="ignoredSection" hidden>
        <div class="sys-section-head">
          <h2>Applications ignorées</h2>
          <p>Elles restent dans la liste des processus, sans jamais être signalées.</p>
        </div>
        <div class="card sys-set" id="ignored"></div>
      </section>
    </div>`;

  const $ = (selector) => root.querySelector(selector);
  const groupsHost = $("#groups");
  M.trail($("#table"), ".sys-prow:not(.head)");
  // Quand la page défile, la ligne survolée part avec elle : le fond de survol s'efface.
  const hideTrail = () => $("#table > .trail")?.classList.remove("on");
  document.addEventListener("scroll", hideTrail, true);
  ctx.onCleanup(() => document.removeEventListener("scroll", hideTrail, true));

  T.autosave(root, async () => {
    await ctx.request("settings.save", { notify: $("#notify").checked });
  });

  const groupOf = (key) => processes.groups.find((group) => group.key === key);

  /* --- Mémoire ------------------------------------------------------- */

  function focusPart(id) {
    const bar = $("#memBar");
    bar.classList.toggle("focus", Boolean(id));
    bar.querySelectorAll("i").forEach((segment) => {
      const part = segment.dataset.part;
      const lit = id && (part === id || (id === "apps" && (part.startsWith("app:") || part === "apps-rest")));
      segment.classList.toggle("hl", Boolean(lit));
    });
  }

  let parts = [];
  function drawMemory() {
    const { memory, breakdown } = processes;
    const alerts = overview.alerts;
    const total = Math.max(1, memory.total);
    parts = barParts(breakdown, memory, alerts, processes.groups);
    const bar = $("#memBar");
    // Les cases qui disparaissent se referment ; les nouvelles se glissent avant le reste.
    bar.querySelectorAll("i").forEach((segment) => {
      if (segment.dataset.part === "gone" || parts.some((part) => part.id === segment.dataset.part)) return;
      segment.dataset.part = "gone";
      segment.style.width = "0px";
      segment.style.opacity = "0";
      setTimeout(() => segment.remove(), M.still() ? 0 : 900);
    });
    const used = parts.filter((part) => part.id !== "free");
    const scale = Math.min(1, total / Math.max(1, sum(used, (part) => part.value)));
    const fresh = [];
    parts.forEach((part, index) => {
      let segment = [...bar.children].find((node) => node.dataset.part === part.id);
      if (!segment) {
        segment = document.createElement("i");
        segment.dataset.part = part.id;
        if (part.key) segment.className = "app";
        const next = [...bar.children].find((node) => ["apps-rest", "kernel", "other", "free"].includes(node.dataset.part)) || null;
        bar.insertBefore(segment, part.key ? next : null);
        fresh.push([segment, index]);
      }
      if (part.color) segment.style.backgroundColor = part.color;
    });
    // Une case neuve part de zéro : la largeur est posée après une première mise en page.
    if (fresh.length) void bar.offsetWidth;
    parts.forEach((part, index) => {
      if (part.id === "free") return;
      const segment = [...bar.children].find((node) => node.dataset.part === part.id);
      segment.style.transitionDelay = firstDraw ? `${index * 70}ms` : "0ms";
      segment.style.width = `${(part.value * scale / total) * 100}%`;
    });

    setValue($("#memUsed"), breakdown.used, bytesHtml, 900);
    $("#memShare").textContent = `utilisés, soit ${percent(breakdown.used / total * 100)}`;
    $("#memTotal").textContent = `${bytes(memory.total)} au total`;

    const legend = { apps: breakdown.apps, kernel: breakdown.kernel, other: breakdown.other, free: breakdown.available };
    const swatches = { ...PART_COLORS, kernel: kernelColor(alerts) };
    for (const [id, value] of Object.entries(legend)) {
      const cell = $(`#memLegend [data-part="${id}"]`);
      const swatch = cell.querySelector("i");
      swatch.style.background = swatches[id];
      swatch.style.boxShadow = id === "free" ? "inset 0 0 0 1px var(--border-strong)" : "";
      const tone = partTone(id, alerts);
      const valueNode = cell.querySelector(".sys-key-value");
      valueNode.className = `sys-key-value${tone ? ` ${toneText(tone)}` : ""}`;
      setValue(valueNode, value, bytesHtml, 900);
    }
    drawAlerts();

    $("#commit").innerHTML = bytesHtml(memory.commit);
    $("#commitSub").textContent = `sur ${bytes(memory.commitLimit)} possibles, fichier d’échange compris`;
    setValue($("#handles"), memory.handles, count, 1100);
    $("#handles").title = `${integer.format(memory.handles)} handles`;
    setValue($("#procCount"), memory.processes, (value) => integer.format(Math.round(value)), 900);
    $("#threads").textContent = `${integer.format(memory.threads)}${NB}fils d’exécution`;
  }

  function drawAlerts() {
    const box = $("#alerts");
    const alerts = overview.alerts;
    box.querySelectorAll(".sys-alert").forEach((row) => {
      if (row.dataset.leaving || alerts.some((alert) => alert.kind === row.dataset.kind)) return;
      row.dataset.leaving = "1";
      collapse(row);
    });
    for (const alert of alerts) {
      const info = alertInfo(alert, processes.memory);
      const html = `<span class="${toneText(alert.tone)}">${T.icon(toneIcon(alert.tone), 16)}</span>
        <div style="min-width:0"><div class="sys-alert-title ${toneText(alert.tone)}">${esc(info.title)}</div><div class="sys-alert-detail">${esc(info.detail)}</div></div>`;
      let row = [...box.children].find((node) => node.dataset.kind === alert.kind && !node.dataset.leaving);
      if (!row) {
        box.insertAdjacentHTML("beforeend", `<div class="sys-alert" data-kind="${alert.kind}">${html}</div>`);
        row = box.lastElementChild;
        if (!firstDraw) grow(row);
      } else if (row.dataset.html !== html) {
        row.innerHTML = html;
      }
      row.dataset.html = html;
    }
  }

  // Survol de la barre et de la légende : la case ressort, la bulle suit la souris.
  T.tip($("#memBar"), (event) => {
    const segment = event.target.closest("i");
    const part = segment && parts.find((candidate) => candidate.id === segment.dataset.part);
    if (!part) {
      focusPart(null);
      return "";
    }
    focusPart(part.id);
    const total = Math.max(1, processes.memory.total);
    const note = part.key ? "Un clic la retrouve dans la liste." : PART_TIPS[part.id] || PART_TIPS.apps;
    return `<div class="tooltip-title">${esc(part.label)}</div>
      <div class="tooltip-row"><span class="grow">${bytes(part.value)}</span><b>${percent(part.value / total * 100)}</b></div>
      <div class="tooltip-row" style="white-space:normal">${esc(note)}</div>`;
  });
  $("#memBar").addEventListener("mouseleave", () => focusPart(null));
  $("#memBar").addEventListener("click", (event) => {
    const segment = event.target.closest("i.app");
    if (segment) jumpTo(segment.dataset.part.slice(4));
  });
  T.tip($("#memLegend"), (event) => {
    const cell = event.target.closest("[data-part]");
    if (!cell) return "";
    return `<div class="tooltip-title">${esc(cell.querySelector(".sys-key span").textContent)}</div>
      <div class="tooltip-row" style="white-space:normal">${esc(PART_TIPS[cell.dataset.part])}</div>`;
  });
  $("#memLegend").addEventListener("mouseover", (event) => focusPart(event.target.closest("[data-part]")?.dataset.part ?? null));
  $("#memLegend").addEventListener("mouseleave", () => focusPart(null));

  /* --- Processeur ---------------------------------------------------- */

  function drawCpu() {
    const groups = processes.groups;
    const total = Math.min(100, sum(groups, (group) => group.cpu));
    M.roll($("#cpuTotal"), String(Math.round(total)));
    const busiest = [...groups].sort((a, b) => b.cpu - a.cpu || b.privateBytes - a.privateBytes);
    const top = busiest[0];
    $("#cpuTop").innerHTML = top && top.cpu >= 0.1
      ? `le plus actif${NB}: <b>${esc(displayName(top))}</b>, ${percent(top.cpu)}`
      : "au repos";
    $("#cpuTop").title = top && top.cpu >= 0.1 ? `${displayName(top)}, ${percent(top.cpu)}` : "";

    // Les trois plus actives : quand l'une en double une autre, elles glissent.
    const box = $("#busy");
    const three = busiest.slice(0, 3);
    box.querySelectorAll(".sys-busy-row").forEach((row) => {
      if (!three.some((group) => group.key === row.dataset.key)) row.remove();
    });
    for (const group of three) {
      if ([...box.children].some((row) => row.dataset.key === group.key)) continue;
      const name = esc(displayName(group));
      box.insertAdjacentHTML("beforeend", `<div class="sys-busy-row" data-key="${esc(group.key)}">${appIcon(group)}
        <div style="min-width:0"><div class="sys-busy-name" title="${name}">${name}</div><div class="sys-busy-track"><i></i></div></div>
        <span class="sys-busy-value" data-value="0"></span></div>`);
    }
    const nodes = [...box.children];
    M.reorder(nodes, () => three.forEach((group) => box.append(nodes.find((row) => row.dataset.key === group.key))));
    void box.offsetWidth;
    three.forEach((group, index) => {
      const row = nodes.find((node) => node.dataset.key === group.key);
      const fill = row.querySelector(".sys-busy-track i");
      fill.style.transitionDelay = firstDraw ? `${200 + index * 90}ms` : "0ms";
      fill.style.width = `${Math.min(100, group.cpu)}%`;
      setValue(row.querySelector(".sys-busy-value"), group.cpu, percent, 700);
    });
  }

  // La courbe défile en continu ; en mouvement réduit, elle se redessine à chaque relevé.
  const svg = $("#cpuSvg");
  const stopLoop = M.loop((now) => {
    if (!M.still()) drawSpark(svg, Date.now());
  });
  ctx.onCleanup(stopLoop);
  const drawSparkStill = () => {
    const last = cpuSamples[cpuSamples.length - 1];
    if (last) drawSpark(svg, last.at + CPU_PERIOD);
  };

  /* --- À traiter ----------------------------------------------------- */

  function suspectMenu(anchor, suspect) {
    const items = [];
    if (suspect.protected) items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    if (!suspect.protected && suspect.windowed && suspect.targets.length === 1) {
      items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, suspect, suspect.targets); refreshNow(); } });
    }
    if (suspect.path) items.push({ label: "Ouvrir l’emplacement", icon: "folder", action: () => reveal(ctx.request, suspect) });
    items.push({ label: "Voir dans les processus", icon: "apps", action: () => jumpTo(suspect.key) });
    items.push("separator");
    items.push({ label: "Ne plus signaler cette application", icon: "eyeOff", action: async () => { await setIgnored(ctx.request, suspect, true); refreshNow(); } });
    T.popover(anchor, items);
  }

  function drawSuspects() {
    const box = $("#suspects");
    const list = overview.suspects;
    $("#suspectsMeta").textContent = list.length
      ? `${list.length}${NB}élément${list.length > 1 ? "s" : ""}`
      : `Vérifié toutes les 10${NB}secondes`;

    const live = () => [...box.querySelectorAll(".sys-suspect")].filter((row) => !row.dataset.leaving);
    for (const row of live()) {
      if (list.some((suspect) => suspect.id === row.dataset.id)) continue;
      row.dataset.leaving = "1";
      collapse(row).then(() => { if (!overview.suspects.length) showEmpty(); });
    }
    if (!list.length) {
      if (!box.querySelector("[data-leaving]")) showEmpty();
      return;
    }
    box.querySelector(".empty")?.remove();
    let previous = null;
    for (const suspect of list) {
      const inner = suspectInner(suspect);
      let row = live().find((node) => node.dataset.id === suspect.id);
      if (!row) {
        const html = `<div class="sys-suspect" data-id="${esc(suspect.id)}">${inner}</div>`;
        if (previous) previous.insertAdjacentHTML("afterend", html);
        else box.insertAdjacentHTML("afterbegin", html);
        row = previous ? previous.nextElementSibling : box.firstElementChild;
        if (firstDraw) M.stagger([row], { step: 60 });
        else grow(row);
      } else if (row.dataset.html !== inner) {
        row.innerHTML = inner;
      }
      row.dataset.html = inner;
      previous = row;
    }
  }

  function showEmpty() {
    const box = $("#suspects");
    if (box.querySelector(".empty") || overview.suspects.length) return;
    box.innerHTML = `<div class="empty">${T.icon("check", 24)}<span>Rien d’anormal pour l’instant.</span></div>`;
    M.enter(box.firstElementChild, "rise");
  }

  $("#suspects").addEventListener("click", (event) => {
    const row = event.target.closest(".sys-suspect");
    if (!row || row.dataset.leaving) return;
    const suspect = overview.suspects.find((candidate) => candidate.id === row.dataset.id);
    if (!suspect) return;
    if (event.target.closest("[data-stop]")) {
      confirmStop(ctx.request, suspect, {
        targets: suspect.targets,
        windowed: suspect.windowed && suspect.targets.length === 1 ? suspect.targets : [],
      }, refreshNow);
    }
    const menu = event.target.closest("[data-menu]");
    if (menu) suspectMenu(menu, suspect);
  });

  /* --- Tous les processus ------------------------------------------- */

  const option = () => SORTS.find((candidate) => candidate.id === sort);
  const visibleGroups = () => processes.groups
    .filter((group) => !query || [displayName(group), group.name, group.path || ""].some((text) => text.toLowerCase().includes(query)))
    .sort((a, b) => sort === "name"
      ? displayName(a).localeCompare(displayName(b), "fr")
      : option().value(b) - option().value(a));

  function fillKids(row, group) {
    const inner = row.querySelector(".sys-kids > div");
    inner.innerHTML = group.processes.map(childRowHtml).join("");
    inner.dataset.pids = group.processes.map((entry) => entry.pid).join(",");
  }

  function updateKids(row, group) {
    const inner = row.querySelector(".sys-kids > div");
    if (inner.dataset.pids !== group.processes.map((entry) => entry.pid).join(",")) {
      fillKids(row, group);
      return;
    }
    for (const child of inner.children) {
      const entry = group.processes.find((candidate) => String(candidate.pid) === child.dataset.pid);
      if (!entry) continue;
      child.querySelector('[data-col="memory"]').textContent = CELL.memory(entry.privateBytes);
      child.querySelector('[data-col="cpu"]').textContent = CELL.cpu(entry.cpu);
      const handles = child.querySelector('[data-col="handles"]');
      handles.textContent = CELL.handles(entry.handles);
      handles.classList.toggle("alert", entry.handles >= HANDLES_ALERT);
      handles.title = integer.format(entry.handles);
    }
  }

  function setOpen(row, group, open) {
    const head = row.querySelector(".sys-prow");
    if (open) {
      expanded.add(group.key);
      fillKids(row, group);
      row.classList.add("open");
      M.stagger(row.querySelectorAll(".sys-prow.child"), { step: 18, y: 4, duration: 260 });
    } else {
      expanded.delete(group.key);
      row.classList.remove("open");
      // Les lignes ne quittent le document qu'une fois la hauteur refermée.
      setTimeout(() => {
        if (!expanded.has(group.key)) row.querySelector(".sys-kids > div").innerHTML = "";
      }, M.still() ? 0 : 320);
    }
    head.setAttribute("aria-expanded", String(open));
  }

  function updateRow(row, group, metric, max) {
    const head = row.querySelector(".sys-prow");
    const multi = group.count > 1;
    if (multi !== head.classList.contains("multi")) {
      // Une application passe à un seul processus, ou en gagne : la ligne change de nature.
      head.classList.toggle("multi", multi);
      head.querySelector(".sys-chev").innerHTML = multi ? T.icon("chevronRight", 14) : "";
      if (multi) {
        head.setAttribute("role", "button");
        head.setAttribute("tabindex", "0");
        head.setAttribute("aria-expanded", "false");
      } else {
        ["role", "tabindex", "aria-expanded"].forEach((name) => head.removeAttribute(name));
        if (expanded.has(group.key)) setOpen(row, group, false);
      }
    }
    row.querySelector("[data-flag]").textContent = overview.ignored.includes(group.key) ? "ignorée" : "";
    row.querySelector('[data-col="count"]').textContent = group.count;
    for (const column of ["memory", "cpu", "handles"]) {
      const cell = row.querySelector(`.sys-prow:not(.child) [data-col="${column}"]`);
      cell.classList.toggle("on", column === sort);
      const value = SORTS.find((candidate) => candidate.id === column).value(group);
      setValue(cell, value, CELL[column], firstDraw ? 900 : 600);
    }
    const handles = row.querySelector('.sys-prow:not(.child) [data-col="handles"]');
    handles.classList.toggle("alert", group.handles >= HANDLES_ALERT);
    handles.title = integer.format(group.handles);
    const fill = row.querySelector(".sys-pbar i");
    fill.style.width = `${(SORTS.find((candidate) => candidate.id === metric).value(group) / max) * 100}%`;
    if (multi && expanded.has(group.key)) updateKids(row, group);
  }

  function drawTable({ animate = true } = {}) {
    const list = visibleGroups();
    const metric = sort === "name" ? "memory" : sort;
    const max = Math.max(1e-9, ...list.map((group) => SORTS.find((candidate) => candidate.id === metric).value(group)));
    root.querySelectorAll(".sys-prow.head [data-sort]").forEach((button) => button.classList.toggle("on", button.dataset.sort === sort));

    // Les applications disparues se referment.
    for (const [key, row] of rows) {
      if (groupOf(key)) continue;
      rows.delete(key);
      expanded.delete(key);
      row.dataset.leaving = "1";
      if (row.hidden || M.still()) row.remove();
      else collapse(row);
    }
    const before = [...rows.values()].filter((row) => !row.hidden);
    const fresh = [];
    for (const group of processes.groups) {
      if (rows.has(group.key)) continue;
      groupsHost.insertAdjacentHTML("beforeend", groupRowHtml(group));
      const row = groupsHost.lastElementChild;
      rows.set(group.key, row);
      fresh.push(row);
      if (firstDraw) row.querySelectorAll("[data-col]").forEach((cell) => { cell.dataset.value = "0"; });
    }
    if (fresh.length) void groupsHost.offsetWidth;

    const shown = new Set(list.map((group) => group.key));
    for (const [key, row] of rows) row.hidden = !shown.has(key);
    list.forEach((group) => updateRow(rows.get(group.key), group, metric, max));

    const order = list.map((group) => rows.get(group.key));
    const current = [...groupsHost.children].filter((row) => !row.hidden && !row.dataset.leaving);
    const same = current.length === order.length && current.every((row, index) => row === order[index]);
    if (!same) {
      // Chaque ligne se place juste après la précédente : une ligne qui se
      // referme reste à peu près où elle était.
      const apply = () => order.forEach((row, index) => {
        if (index === 0) groupsHost.prepend(row);
        else order[index - 1].after(row);
      });
      const moving = before.filter((row) => !row.hidden);
      if (animate) M.reorder(moving, apply);
      else apply();
    }
    if (!firstDraw) fresh.filter((row) => !row.hidden).forEach((row) => M.enter(row, "fade"));

    $("#noMatch").hidden = list.length > 0;
  }

  function toggleGroup(key) {
    const row = rows.get(key);
    const group = groupOf(key);
    if (!row || !group || group.count < 2) return;
    setOpen(row, group, !expanded.has(key));
  }

  /* « Voir dans les processus » : la ligne vient au centre, s'ouvre et s'éclaire. */
  function jumpTo(key) {
    if (query) {
      $("#search").value = "";
      query = "";
      drawTable({ animate: false });
    }
    const row = rows.get(key);
    const group = groupOf(key);
    if (!row || !group) return;
    if (group.count > 1 && !expanded.has(key)) setOpen(row, group, true);
    const head = row.querySelector(".sys-prow");
    hideTrail();
    head.scrollIntoView({ block: "center", behavior: M.still() ? "auto" : "smooth" });
    setTimeout(() => flash(head), M.still() ? 0 : 250);
  }

  function setSort(id) {
    sort = id;
    root.querySelectorAll("#sort button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.sort === id)));
    drawTable();
  }

  function groupMenu(anchor, group) {
    const stoppable = group.processes.filter((entry) => !entry.protected);
    const windowed = stoppable.filter((entry) => entry.windowed).map((entry) => ({ pid: entry.pid, started: entry.started }));
    const targets = stoppable.map((entry) => ({ pid: entry.pid, started: entry.started }));
    const ignored = overview.ignored.includes(group.key);
    const items = [];
    if (group.protected) items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    if (windowed.length) {
      items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, group, windowed); refreshNow(); } });
    }
    if (targets.length) {
      items.push({
        label: targets.length > 1 ? `Arrêter les ${targets.length}${NB}processus` : "Arrêter",
        icon: "power",
        danger: true,
        action: () => confirmStop(ctx.request, group, { targets, windowed }, refreshNow),
      });
    }
    if (group.path) items.push({ label: "Ouvrir l’emplacement", icon: "folder", action: () => reveal(ctx.request, group) });
    items.push("separator");
    items.push(ignored
      ? { label: "Signaler de nouveau cette application", icon: "eye", action: async () => { await setIgnored(ctx.request, group, false); refreshNow(); } }
      : { label: "Ne plus signaler cette application", icon: "eyeOff", action: async () => { await setIgnored(ctx.request, group, true); refreshNow(); } });
    T.popover(anchor, items);
  }

  function processMenu(anchor, group, entry) {
    const target = { pid: entry.pid, started: entry.started };
    const items = [{ label: `PID ${entry.pid}`, heading: true }];
    if (entry.protected) {
      items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    } else {
      if (entry.windowed) {
        items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, group, [target]); refreshNow(); } });
      }
      items.push({
        label: "Arrêter ce processus",
        icon: "power",
        danger: true,
        action: () => confirmStop(ctx.request, group, { targets: [target], windowed: entry.windowed ? [target] : [] }, refreshNow),
      });
    }
    T.popover(anchor, items);
  }

  $("#table").addEventListener("click", (event) => {
    const headButton = event.target.closest(".sys-prow.head [data-sort]");
    if (headButton) {
      setSort(headButton.dataset.sort);
      return;
    }
    if (event.target.closest("#clearSearch")) {
      $("#search").value = "";
      query = "";
      drawTable();
      $("#search").focus();
      return;
    }
    const row = event.target.closest(".sys-grp");
    if (!row) return;
    const group = groupOf(row.dataset.key);
    if (!group) return;
    const groupButton = event.target.closest("[data-group-menu]");
    if (groupButton) {
      groupMenu(groupButton, group);
      return;
    }
    const processButton = event.target.closest("[data-process-menu]");
    if (processButton) {
      const entry = group.processes.find((candidate) => String(candidate.pid) === processButton.closest(".sys-prow").dataset.pid);
      if (entry) processMenu(processButton, group, entry);
      return;
    }
    if (event.target.closest(".sys-prow.multi")) toggleGroup(group.key);
  });
  $("#table").addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches(".sys-prow.multi")) {
      event.preventDefault();
      toggleGroup(event.target.closest(".sys-grp").dataset.key);
    }
  });
  $("#sort").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-sort]");
    if (button) setSort(button.dataset.sort);
  });
  $("#search").addEventListener("input", (event) => {
    query = event.target.value.trim().toLowerCase();
    drawTable({ animate: false });
  });
  $("#search").addEventListener("keydown", (event) => {
    if (event.key === "Escape" && event.target.value) {
      event.stopPropagation();
      event.target.value = "";
      query = "";
      drawTable({ animate: false });
    }
  });

  /* --- Applications ignorées ---------------------------------------- */

  function drawIgnored() {
    const section = $("#ignoredSection");
    const box = $("#ignored");
    const keys = overview.ignored;
    if (!keys.length) {
      // Plus aucune : toute la section s'efface, puis se ferme.
      if (section.hidden || section.dataset.leaving) return;
      section.dataset.leaving = "1";
      M.leave(section, "rise").then(() => {
        if (overview.ignored.length) return;
        section.hidden = true;
        box.innerHTML = "";
        reopen(section);
      });
      return;
    }
    if (section.dataset.leaving) reopen(section);
    const live = () => [...box.children].filter((row) => !row.dataset.leaving);
    for (const row of live()) {
      if (keys.includes(row.dataset.key)) continue;
      row.dataset.leaving = "1";
      collapse(row);
    }
    let previous = null;
    for (const key of keys) {
      let row = live().find((node) => node.dataset.key === key);
      if (!row) {
        const html = ignoredRowHtml(key);
        if (previous) previous.insertAdjacentHTML("afterend", html);
        else box.insertAdjacentHTML("afterbegin", html);
        row = previous ? previous.nextElementSibling : box.firstElementChild;
        const opening = section.hidden;
        section.hidden = false;
        if (!firstDraw) grow(opening ? section : row);
      }
      previous = row;
    }
  }

  /* Rend une section effacée par M.leave() de nouveau visible et cliquable. */
  function reopen(section) {
    delete section.dataset.leaving;
    section.inert = false;
    section.getAnimations().forEach((animation) => animation.cancel());
  }

  $("#ignored").addEventListener("click", async (event) => {
    const row = event.target.closest("[data-unignore]")?.closest(".sys-ignored-row");
    if (!row || row.dataset.leaving) return;
    const key = row.dataset.key;
    await setIgnored(ctx.request, { key, name: key.split("\\").pop() }, false);
    refreshNow();
  });

  /* --- Relevés ----------------------------------------------------------

    Toutes les 2 secondes, le processeur ; une fois sur deux, tout le reste
    (mémoire, liste, à traiter). Pendant un menu ou une boîte de dialogue,
    les listes ne bougent pas : leur ancre resterait sinon en l'air.
  */

  function drawAll() {
    $("#demo").hidden = !processes.demo;
    drawMemory();
    drawCpu();
    drawSuspects();
    drawIgnored();
    drawTable({ animate: !firstDraw });
  }

  drawAll();
  if (M.still()) drawSparkStill();
  M.stagger(root.querySelectorAll(".sys-page > .stack > :not([hidden]), .sys-page > .sys-section:not([hidden])"), { step: 45 });
  M.stagger([...groupsHost.children].filter((row) => !row.hidden).slice(0, 16), { step: 30 });
  firstDraw = false;
  if (ctx.params.focus) setTimeout(() => jumpTo(ctx.params.focus), M.still() ? 0 : 300);

  let tick = 0;
  let running = false;
  let again = null;

  async function refresh(full) {
    if (running) {
      again = again || full;
      return;
    }
    running = true;
    try {
      const [nextProcesses, nextOverview] = await Promise.all([
        ctx.request("processes"),
        full ? ctx.request("overview") : Promise.resolve(null),
      ]);
      if (!root.isConnected) return;
      await ensureCatalog();
      processes = nextProcesses;
      if (nextOverview) overview = nextOverview;
      readCpu(processes);
      if (M.still()) drawSparkStill();
      drawCpu();
      if (!full) return;
      $("#demo").hidden = !processes.demo;
      drawMemory();
      if (interacting()) return;
      drawSuspects();
      drawIgnored();
      drawTable();
    } finally {
      running = false;
      if (again !== null && root.isConnected) {
        const next = again;
        again = null;
        refresh(next).catch((error) => console.error(error));
      }
    }
  }

  // Après une action : un relevé complet tout de suite, pour en voir l'effet.
  function refreshNow() {
    refresh(true).catch((error) => console.error(error));
  }

  ctx.every(CPU_PERIOD / 1000, () => {
    tick += 1;
    refresh(tick % 2 === 0).catch((error) => console.error(error));
  });
}

/* Les anciennes adresses du module (« Encombrement ») mènent à la page Processus. */
function redirect(root, ctx) {
  setTimeout(() => ctx.navigate("processes", ctx.params), 0);
}

