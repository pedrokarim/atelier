/* --- Page : Processus -------------------------------------------------- */

async function renderProcesses(root, ctx) {
  let processes = null;
  let overview = null;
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
            <div class="segmented" id="sort" role="group" aria-label="Trier par">${SORTS.map((option) => `<button type="button" data-sort="${option.id}" aria-pressed="${option.id === "memory"}">${option.label}</button>`).join("")}</div>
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
        <div class="set-head">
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
        <div class="set-head">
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

  /* --- Sections : processes-sections.js et processes-table.js ------- */

  const view = {
    $, ctx, root, groupOf, groupsHost, hideTrail, refreshNow,
    get processes() { return processes; },
    get overview() { return overview; },
    get firstDraw() { return firstDraw; },
  };
  const { drawTable, jumpTo } = tableSection(view);
  view.jumpTo = jumpTo;
  const { drawMemory } = memorySection(view);
  const { drawSuspects } = suspectsSection(view);
  const { drawIgnored } = ignoredSection(view);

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

