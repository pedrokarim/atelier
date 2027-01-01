/* --- Page Invocations ----------------------------------------------------- */

async function renderPulls(root, ctx) {
  root.classList.add("gm-page", "pl-page");
  const ui = { game: ctx.params.game, panel: "tops", uid: null, pool: null, rank: "all", query: "", shown: ROWS_STEP, allTops: false, allRequests: false };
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
      root.innerHTML = `${pageHead("Invocations", "")}<div class="gm-lib"><div class="gm-empty"><b>Aucun jeu à invocations sur ce PC</b>Atelier suit Genshin Impact, Wuthering Waves, Arknights: Endfield et Silver Palace.</div></div>`;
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
    const pick = view.script ? "Changer de script PowerShell" : "Choisir un script PowerShell (.ps1)";
    const run = view.script ? `Lancer le script PowerShell : ${view.script}` : pick;
    const updated = view.updatedAt ? `${T.capitalize(units(view, total()))} au total, mise à jour ${dayTime(view.updatedAt)}` : `Historique des ${view.many} sur ce PC`;
    return pageHead("Invocations", updated, `
      <button class="btn-icon" type="button" id="plMenu" title="Autres actions" aria-label="Autres actions" aria-haspopup="menu">${T.icon("more", 18)}</button>
      <button class="btn-icon" type="button" id="plPickScript" title="${pick}" aria-label="${pick}">${T.icon("folder", 17)}</button>
      <button class="btn" type="button" id="plRunScript" title="${esc(run)}"${view.script ? "" : " disabled"}>${T.icon("play", 15)}Lancer le script</button>
      <button class="btn btn-primary" type="button" id="plFetch"${view.game === "endfield" ? ' aria-haspopup="menu"' : ""}>${view.game === "silver" ? T.icon("download", 15) + "Importer un fichier" : T.icon("refresh", 15) + "Récupérer les " + esc(view.many)}</button>`);
  }

  const game = () => games.find((candidate) => candidate.id === ui.game);
  const banners = () => view.pools.filter((candidate) => candidate.total);

  function switchesHtml() {
    const accounts = view.accounts.length > 1;
    const label = (item) => `${smallIconHtml(item)}${esc(item.name)}`;
    return `<div class="gm-tools pl-tools">
      ${games.length === 1 ? `<strong class="pl-game">${label(game())}</strong>` : `<div class="segmented" id="plGames" role="group" aria-label="Jeu">${games.map((item) => `<button type="button" class="pl-game" title="${esc(item.name)}" aria-label="${esc(item.name)}" data-game="${esc(item.id)}" aria-pressed="${item.id === ui.game}">${label(item)}</button>`).join("")}</div>`}
      ${accounts ? `<select class="input pl-accounts" id="plAccount" aria-label="Compte">${view.accounts.map((account) => `<option value="${esc(account.uid)}"${account.uid === ui.uid ? " selected" : ""}>Compte ${esc(account.uid)}</option>`).join("")}</select>` : ""}
      ${total() ? '<div id="plPicker"></div>' : ""}
    </div>`;
  }

  function pickBanner() {
    const current = view;
    T.dialog({
      title: "Choisir une bannière",
      subtitle: view.name,
      wide: true,
      build(body, close) {
        body.innerHTML = `<div class="pl-choices">${banners().map((candidate) => {
          const last = lastTop(view, candidate) || candidate.pulls.at(-1);
          const pity = candidate.finished ? "Terminée" : `Pity ${candidate.topExact ? "" : "d’au moins "}${count(candidate.top)} sur ${candidate.hardTop}${candidate.batchSize ? " lots" : ""}`;
          return `<button class="pl-choice" type="button" data-pool="${esc(candidate.id)}" aria-pressed="${candidate.id === ui.pool}">
            ${portraitHtml(view, last)}
            <span><b>${esc(candidate.name)}</b><small>${units(view, candidate.total)}<span class="sep"></span>${pity}</small></span>
            ${candidate.id === ui.pool ? T.icon("check", 17) : ""}
          </button>`;
        }).join("")}</div>`;
        hydratePulls(body, view);
        body.addEventListener("click", (event) => {
          const button = event.target.closest("[data-pool]");
          if (!button) return;
          close();
          if (current !== view || !root.isConnected) return;
          Object.assign(ui, { pool: button.dataset.pool, shown: ROWS_STEP, allTops: false });
          drawPool();
          $("#plBanner")?.focus({ preventScroll: true });
        });
      },
      actions: [{ label: "Fermer", ghost: true }],
    });
  }

  function draw() {
    root.innerHTML = `${headHtml()}${switchesHtml()}<div id="plProgress"></div>${total() ? `
      <section class="pl-stage gm-lib" id="plStage"></section>
      <div class="segmented pl-panels" role="group" aria-label="Détail des invocations">
        ${[["tops", "star", `${view.topRank} étoiles`], ["months", "chart", "Par mois"], ["rows", "clock", "Historique"], ["requests", "refresh", "Demandes"]].map(([key, icon, label]) =>
          `<button type="button" data-panel="${key}" aria-pressed="${ui.panel === key}">${T.icon(icon, 16)}${label}</button>`).join("")}
      </div>` : `
      <div class="gm-lib"><div class="gm-empty pl-start">${T.icon("sparkles", 32)}<b>Pas encore d’historique</b>${esc(view.how)}${["endfield", "silver"].includes(view.game) ? "" : " Atelier y trouve ensuite le lien tout seul."}
        ${view.game === "silver" ? "" : `<div><button class="btn" type="button" data-import>${T.icon("download", 15)}Importer un fichier</button></div>`}</div></div>`}
      <section id="plDetail"></section>`;
    hydrate(root);
    if (total()) drawPool();
    else drawDetail();
    drawProgress(view.progress);
  }

  function drawPool() {
    const label = `${T.icon("layers", 17)}<span>${esc(pool().name)}</span>`;
    $("#plPicker").innerHTML = banners().length > 1
      ? `<button class="btn" type="button" id="plBanner" title="Changer de bannière" aria-haspopup="dialog">${label}${T.icon("chevronRight", 15)}</button>`
      : `<strong>${label}</strong>`;
    drawStage($("#plStage"), view, pool(), game());
    drawDetail();
  }

  function drawDetail() {
    const host = $("#plDetail");
    if (!total() || ui.panel === "requests") {
      host.innerHTML = `<div class="set-head">${total() ? "" : "<h2>Demandes</h2>"}<p>${T.icon("lock", 14)} ${view.game === "silver" ? "Atelier lit les fichiers sur ce PC." : view.game === "endfield" ? "Atelier ne garde ni le lien d’Endfield ni le jeton SKPORT dans le journal." : "Windows chiffre les liens sur ce PC. Atelier les conserve après leur expiration."}</p></div><div class="gm-lib" id="plRequests"></div>`;
      drawRequests($("#plRequests"), view, ui);
    } else if (ui.panel === "tops") {
      host.innerHTML = '<div class="gm-lib" id="plTops"></div>';
      drawTops($("#plTops"), view, pool(), ui);
    } else if (ui.panel === "months") {
      host.innerHTML = '<div class="card" id="plMonths"></div>';
      T.columnChart($("#plMonths"), monthBars(view, pool()), { height: 170, width: 960, label: `${T.capitalize(view.many)} par mois, bannière ${pool().name}` });
    } else {
      host.innerHTML = `<div class="gm-tools">
          <label class="pl-search">${T.icon("search", 16)}<input class="input" id="plQuery" type="search" placeholder="Rechercher un objet" aria-label="Rechercher un objet" value="${esc(ui.query)}" title="${esc(ui.query)}"></label>
          <div class="segmented" id="plRank" role="group" aria-label="Rang">${["all", view.topRank, view.topRank - 1, view.topRank - 2].map((rank) => `<button type="button" data-rank="${rank}" aria-pressed="${String(rank) === ui.rank}">${rank === "all" ? "Tout" : starsHtml(view, rank)}</button>`).join("")}</div>
        </div><div class="gm-lib" id="plRows"></div>`;
      drawRows($("#plRows"), view, pool(), ui);
    }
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
      : progress.source === "skport" ? "Connexion à SKPORT…" : progress.link ? "Lecture de l’historique…" : "Recherche du lien dans le jeu…";
  }

  /* --- Actions --- */

  async function fetchPulls(params = {}) {
    try {
      drawProgress({ source: params.source, link: Boolean(params.link) });
      await ctx.request("pulls.fetch", { game: ui.game, ...params });
    } catch (error) {
      drawProgress(null);
      fail(error);
    }
  }

  function chooseSource(full = false) {
    if (ui.game === "silver") { importFile(); return; }
    if (ui.game !== "endfield") { fetchPulls({ full }); return; }
    T.popover($("#plFetch"), [
      { label: full ? "Relire tout l’historique" : "Récupérer les tirages", heading: true },
      { label: "Depuis le jeu", icon: "folder", action: () => fetchPulls({ full }) },
      { label: "Coller un lien", icon: "link", action: () => askLink(full) },
      { label: "Avec SKPORT", icon: "lock", action: () => fetchPulls({ full, source: "skport" }) },
    ]);
  }

  function askLink(full = false) {
    const endfield = ui.game === "endfield";
    T.dialog({
      title: "Coller un lien d’historique",
      subtitle: endfield ? "Collez le lien de l’historique des recrutements. Seul Gryphline reçoit le jeton." : "Le lien n’est envoyé qu’à l’éditeur du jeu.",
      build(body) {
        body.innerHTML = endfield
          ? `<input type="password" class="input pl-link" id="plLink" autocomplete="off" aria-label="Lien d’historique" placeholder="https://ef-webview.gryphline.com/…">`
          : `<textarea class="input pl-link" id="plLink" rows="4" spellcheck="false" aria-label="Lien d’historique" placeholder="https://…"></textarea>`;
        body.querySelector("#plLink").focus();
      },
      actions: [
        { label: "Annuler", ghost: true },
        {
          label: `Récupérer les ${view.many}`, primary: true,
          run(close) {
            const link = document.getElementById("plLink").value.trim();
            if (!link) { T.toast("Le lien est vide.", "error"); return; }
            close();
            fetchPulls({ link, full });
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
      ...(ui.game === "silver" ? [] : [
        { label: "Coller un lien", icon: "link", action: askLink },
        ...(ui.game === "wuwa" ? [] : [{ label: "Tout relire depuis le jeu", icon: "refresh", action: () => chooseSource(true) }]),
        "separator",
      ]),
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
    const scriptButton = hit("#plPickScript, #plRunScript");
    if (scriptButton) {
      const game = view.game;
      scriptButton.disabled = true;
      try {
        if (scriptButton.id === "plPickScript") {
          const path = await ctx.request("pulls.pickScript", { game });
          if (path && ui.game === game) await load();
        } else {
          await ctx.request("pulls.runScript", { game });
          T.toast("PowerShell lancé.", "success");
        }
      } catch (error) { fail(error); }
      finally { scriptButton.disabled = false; }
      return;
    }
    if (hit("#plFetch")) { chooseSource(); return; }
    if (hit("#plMenu")) { openMenu(hit("#plMenu")); return; }
    if (hit("[data-import]")) { importFile(); return; }
    if (hit("[data-cancel]")) { ctx.request("pulls.cancel").catch(fail); return; }
    if (hit("[data-game]")) {
      Object.assign(ui, { game: hit("[data-game]").dataset.game, uid: null, pool: null, rank: "all", query: "", shown: ROWS_STEP, allTops: false, allRequests: false });
      load().catch(fail);
      return;
    }
    if (hit("#plBanner")) { pickBanner(); return; }
    if (hit("[data-panel]")) {
      press(hit("[data-panel]"));
      ui.panel = hit("[data-panel]").dataset.panel;
      drawDetail();
      return;
    }
    const filter = hit("#plRank button[data-rank]");
    if (filter) {
      press(filter);
      Object.assign(ui, { rank: filter.dataset.rank, shown: ROWS_STEP });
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
