/* --- Page Invocations ----------------------------------------------------- */

async function renderPulls(root, ctx) {
  root.classList.add("gm-page", "pl-page");
  const ui = { game: ctx.params.game, uid: null, pool: null, rank: "all", query: "", shown: ROWS_STEP, allTops: false, allRequests: false };
  let games = [];
  let view = null;
  let revision = 0;
  const $ = (selector) => root.querySelector(selector);
  const fail = (error) => T.toast(T.sentence(error.message || error), "error");

  /* --- Données --- */

  async function load(uid) {
    const current = ++revision;
    if (uid && uid !== ui.uid) {
      Object.assign(ui, { uid, pool: null, shown: ROWS_STEP, allTops: false });
    }
    const list = await ctx.request("pulls.games");
    if (current !== revision) return;
    games = list;
    if (!games.length) {
      root.innerHTML = `${pageHead("Invocations", "")}<div class="gm-lib"><div class="gm-empty"><b>Aucun jeu à invocations sur ce PC</b>Atelier suit Genshin Impact et Wuthering Waves.</div></div>`;
      return;
    }
    if (!games.some((game) => game.id === ui.game)) ui.game = games[0].id;
    const next = await ctx.request("pulls.view", { game: ui.game, uid: ui.uid });
    if (current !== revision) return;
    view = next;
    root.dataset.pullsGame = view.game;
    ui.uid = view.uid;
    if (!view.pools.some((pool) => pool.id === ui.pool && pool.total)) {
      // La bannière du dernier tirage : celle qu'on suit en ce moment.
      const latest = (pool) => pool.pulls.at(-1)?.time || "";
      ui.pool = [...view.pools].sort((a, b) => latest(b).localeCompare(latest(a)))[0].id;
    }
    draw();
  }

  const total = () => view.pools.reduce((sum, pool) => sum + pool.total, 0);
  const pool = () => view.pools.find((candidate) => candidate.id === ui.pool);

  /* --- Dessin --- */

  function headHtml() {
    const updated = view.updatedAt ? `${T.capitalize(units(view, total()))}, à jour ${dayTime(view.updatedAt)}.` : `l’historique des ${view.many}, gardé sur ce PC.`;
    return pageHead("Invocations", `${esc(view.name)}${NB}: ${updated}`, `
      <button class="btn-icon" type="button" id="plMenu" title="Autres actions" aria-label="Autres actions" aria-haspopup="menu">${T.icon("more", 18)}</button>
      <button class="btn btn-primary" type="button" id="plFetch">${T.icon("refresh", 15)}Récupérer les ${esc(view.many)}</button>`);
  }

  function switchesHtml() {
    const several = games.length > 1;
    const accounts = view.accounts.length > 1;
    if (!several && !accounts) return "";
    return `<div class="gm-tools">
      ${several ? `<div class="segmented" id="plGames" role="group" aria-label="Jeu">${games.map((game) => `<button type="button" data-game="${esc(game.id)}" aria-pressed="${game.id === ui.game}">${esc(game.name)}</button>`).join("")}</div>` : ""}
      ${accounts ? `<select class="input pl-accounts" id="plAccount" aria-label="Compte">${view.accounts.map((account) => `<option value="${esc(account.uid)}"${account.uid === ui.uid ? " selected" : ""}>Compte ${esc(account.uid)}</option>`).join("")}</select>` : ""}
    </div>`;
  }

  function bannerPicker() {
    const active = view.pools.filter((candidate) => candidate.total);
    if (view.pools.length > 5) {
      return `<label class="pl-picker">Bannière
        <select class="input" id="plBanner">${active.map((candidate) =>
          `<option value="${esc(candidate.id)}"${candidate.id === ui.pool ? " selected" : ""}>${esc(candidate.name)} · ${units(view, candidate.total)}</option>`).join("")}</select>
      </label>`;
    }
    return `<div class="segmented pl-pools" id="plPools" role="group" aria-label="Bannière">${active.map((candidate) => `<button type="button" data-pool="${candidate.id}" aria-pressed="${candidate.id === ui.pool}">${esc(candidate.name)}</button>`).join("")}</div>`;
  }

  function draw() {
    root.innerHTML = `${headHtml()}${switchesHtml()}<div id="plProgress"></div>${total() ? `
      ${bannerPicker()}
      <section class="pl-stage" id="plStage"></section>
      <section class="set-section"><div class="set-head"><h2>${view.topRank} étoiles obtenus</h2></div><div class="gm-lib" id="plTops"></div></section>
      <section class="set-section"><div class="set-head"><h2>Depuis un an</h2></div><div class="card" id="plMonths"></div></section>
      <section class="set-section"><div class="set-head"><h2>Historique</h2></div>
        <div class="gm-tools">
          <input class="input" id="plQuery" type="search" placeholder="Rechercher un objet" aria-label="Rechercher un objet" value="${esc(ui.query)}" title="${esc(ui.query)}">
          <div class="segmented" id="plRank" role="group" aria-label="Rang">${["all", view.topRank, view.topRank - 1, view.topRank - 2].map((rank) => `<button type="button" data-rank="${rank}" aria-pressed="${String(rank) === ui.rank}">${rank === "all" ? "Tout" : `${rank} étoiles`}</button>`).join("")}</div>
        </div>
        <div class="gm-lib" id="plRows"></div></section>` : `
      <div class="gm-lib"><div class="gm-empty pl-start"><b>Pas encore d’historique</b>${esc(view.how)} Atelier y trouve ensuite le lien tout seul.
        <div><button class="btn" type="button" data-import>${T.icon("download", 15)}Importer un fichier</button></div></div></div>`}
      <section class="set-section"><div class="set-head"><h2>Demandes</h2><p>Atelier garde les liens de récupération même après leur expiration. Windows les chiffre sur ce PC.</p></div><div class="gm-lib" id="plRequests"></div></section>`;
    if (total()) drawPool();
    drawRequests($("#plRequests"), view, ui);
    drawProgress(view.progress);
  }

  function choosePool(id) {
    Object.assign(ui, { pool: id, shown: ROWS_STEP, allTops: false });
    drawPool();
  }

  function drawPool() {
    drawStage($("#plStage"), view, pool());
    drawTops($("#plTops"), view, pool(), ui);
    T.columnChart($("#plMonths"), monthBars(view, pool()), { height: 170, width: 960, label: `${T.capitalize(view.many)} par mois, bannière ${pool().name}` });
    drawRows($("#plRows"), view, pool(), ui);
  }

  function drawProgress(progress) {
    const host = $("#plProgress");
    if (!host) return;
    const button = $("#plFetch");
    button.disabled = Boolean(progress);
    button.classList.toggle("busy", Boolean(progress));
    if (!progress || (progress.game && progress.game !== ui.game)) { host.replaceChildren(); return; }
    if (!host.firstElementChild) {
      host.innerHTML = `<div class="pl-progress" role="status"><span></span><button class="btn btn-small" type="button" data-cancel>Arrêter</button></div>`;
    }
    host.querySelector("span").textContent = progress.pool
      ? `Bannière ${progress.pool} · ${units(view, progress.read)} dans le jeu`
      : "Recherche du lien dans le jeu…";
  }

  /* --- Actions --- */

  async function fetchPulls(params = {}) {
    try {
      drawProgress({});
      await ctx.request("pulls.fetch", { game: ui.game, ...params });
    } catch (error) {
      drawProgress(null);
      fail(error);
    }
  }

  function askLink() {
    T.dialog({
      title: "Coller un lien d’historique",
      subtitle: "Le lien n’est envoyé qu’à l’éditeur du jeu.",
      build(body) {
        body.innerHTML = `<textarea class="input pl-link" id="plLink" rows="4" spellcheck="false" aria-label="Lien d’historique" placeholder="https://…"></textarea>`;
        body.querySelector("textarea").focus();
      },
      actions: [
        { label: "Annuler", ghost: true },
        {
          label: `Récupérer les ${view.many}`, primary: true,
          run(close) {
            const link = document.getElementById("plLink").value.trim();
            if (!link) { T.toast("Le lien est vide.", "error"); return; }
            close();
            fetchPulls({ link });
          },
        },
      ],
    });
  }

  async function importFile() {
    try {
      const result = await ctx.request("pulls.import", { game: ui.game });
      if (result) T.toast(result.added ? `${units(view, result.added)} de plus, sur ${count(result.read)} dans le fichier.` : "Tout le fichier était déjà dans l’historique.", "success");
    } catch (error) { fail(error); }
  }

  async function exportFile(format) {
    try {
      const result = await ctx.request("pulls.export", { game: ui.game, uid: ui.uid, format });
      if (result) T.toast(`Historique exporté dans ${result.path}`, "success");
    } catch (error) { fail(error); }
  }

  function openMenu(anchor) {
    const items = [
      { label: "Coller un lien", icon: "link", action: askLink },
      ...(ui.game === "genshin" ? [{ label: "Tout relire depuis le jeu", icon: "refresh", action: () => fetchPulls({ full: true }) }] : []),
      "separator",
      { label: "Importer un fichier", icon: "download", action: importFile },
    ];
    if (total()) {
      items.push({ label: "Exporter pour Atelier", icon: "file", action: () => exportFile("atelier") });
      if (ui.game === "genshin") items.push({ label: "Exporter en UIGF", icon: "file", action: () => exportFile("uigf") });
    }
    items.push("separator", { label: "Ouvrir le dossier", icon: "folder", action: () => ctx.request("pulls.folder").catch(fail) });
    T.popover(anchor, items);
  }

  root.addEventListener("click", async (event) => {
    const hit = (selector) => event.target.closest(selector);
    const press = (button) => {
      for (const other of button.parentElement.querySelectorAll("button")) other.setAttribute("aria-pressed", String(other === button));
    };
    if (hit("#plFetch")) { fetchPulls(); return; }
    if (hit("#plMenu")) { openMenu(hit("#plMenu")); return; }
    if (hit("[data-import]")) { importFile(); return; }
    if (hit("[data-cancel]")) { ctx.request("pulls.cancel").catch(fail); return; }
    if (hit("[data-game]")) {
      Object.assign(ui, { game: hit("[data-game]").dataset.game, uid: null, pool: null, rank: "all", query: "", shown: ROWS_STEP, allTops: false, allRequests: false });
      load().catch(fail);
      return;
    }
    if (hit("[data-pool]")) {
      press(hit("[data-pool]"));
      choosePool(hit("[data-pool]").dataset.pool);
      return;
    }
    if (hit("#plRank [data-rank]")) {
      press(hit("[data-rank]"));
      Object.assign(ui, { rank: hit("[data-rank]").dataset.rank, shown: ROWS_STEP });
      drawRows($("#plRows"), view, pool(), ui);
      return;
    }
    if (hit("[data-more]")) { ui.shown += ROWS_STEP; drawRows($("#plRows"), view, pool(), ui); return; }
    if (hit("[data-all-tops]")) { ui.allTops = true; drawTops($("#plTops"), view, pool(), ui); return; }
    if (hit("[data-all-requests]")) { ui.allRequests = true; drawRequests($("#plRequests"), view, ui); return; }
    if (hit("[data-again]")) { fetchPulls({ request: Number(hit("[data-again]").dataset.again) }); return; }
    if (hit("[data-copy]")) {
      try {
        await navigator.clipboard.writeText(await ctx.request("pulls.link", { request: Number(hit("[data-copy]").dataset.copy) }));
        T.toast("Lien copié. Il donne accès à votre historique tant qu’il est valable.", "success");
      } catch (error) { fail(error); }
    }
  });
  root.addEventListener("input", (event) => {
    if (event.target.id !== "plQuery") return;
    event.target.title = event.target.value;
    Object.assign(ui, { query: event.target.value, shown: ROWS_STEP });
    drawRows($("#plRows"), view, pool(), ui);
  });
  root.addEventListener("change", (event) => {
    if (event.target.id === "plBanner") choosePool(event.target.value);
    if (event.target.id !== "plAccount") return;
    load(event.target.value).catch(fail);
  });

  /* --- Événements --- */

  ctx.on("games.pulls", (event) => { if (event.game === ui.game) load(event.uid).catch(fail); });
  ctx.on("games.pulls.progress", drawProgress);
  ctx.on("games.pulls.done", async (event) => {
    if (event.game !== ui.game) { drawProgress(null); return; }
    await load(event.uid).catch(fail);
    const reason = event.error ? T.sentence(event.error) : "";
    if (event.status === "failed") T.toast(`${reason} ${view.how}`, "error");
    else if (event.status === "partial") T.toast(`${units(view, event.added)} de plus, mais la lecture s’est arrêtée. ${reason}`, "error");
    else T.toast(event.added ? `${units(view, event.added)} de plus dans l’historique.` : "L’historique était déjà à jour.", "success");
  });

  await load();
}
