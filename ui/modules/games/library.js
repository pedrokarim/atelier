/* --- Page --------------------------------------------------------------- */

async function renderLibrary(root, ctx) {
  root.classList.add("gm-page");
  const ui = { filter: "all", q: "", open: null, data: null, time: { games: {} }, settings: null };
  const $ = (selector) => root.querySelector(selector);

  root.innerHTML = pageHead("Jeux", "Les jeux et logiciels qu’Atelier lance, et le temps passé dans chacun.", `
      <button class="btn" type="button" id="gmArtAll" data-art-run title="Mettre à jour les images">${T.icon("image", 15)}<span>Mettre à jour les images</span></button>
      <button class="btn" type="button" id="gmScan" title="Chercher de nouveaux jeux">${T.icon("refresh", 15)}<span>Chercher de nouveaux jeux</span></button>
      <button class="btn btn-primary" type="button" id="gmAdd">${T.icon("plus", 15)}Ajouter</button>`) + `
    <section class="gm-section">
      <div class="gm-tools">
        <input class="input" id="gmQuery" type="search" placeholder="Rechercher dans la bibliothèque" aria-label="Rechercher dans la bibliothèque">
        <div class="segmented" id="gmFilter" role="group" aria-label="Filtrer">
          <button type="button" data-f="all" aria-pressed="true">Tout</button><button type="button" data-f="installed" aria-pressed="false">Installés</button><button type="button" data-f="fav" aria-pressed="false">Favoris</button><button type="button" data-f="app" aria-pressed="false">Logiciels</button>
        </div>
        <span class="gm-count" id="gmCount"></span>
      </div>
      <div class="gm-lib" role="listbox" aria-label="Bibliothèque">
        <div class="gm-head"><span></span><span>Nom</span><span>Launcher</span><span>Au clic</span><span class="num">Semaine</span><span>Jaquette</span><span></span></div>
        <div id="gmRows">${T.loading("Lecture de la bibliothèque…")}</div>
      </div>
    </section>
`;

  /* --- Données --- */

  async function load() {
    const [data, time, settings] = await Promise.all([
      ctx.request("library"),
      ctx.request("time", { days: 7 }).catch(() => ({ games: {} })),
      ctx.request("settings"),
    ]);
    ui.data = data;
    ui.time = time || { games: {} };
    ui.settings = settings;
    drawList();
    drawScan();
    artBusy(Boolean(data.artRunning));
    if (ui.open) {
      const typing = drawer.contains(document.activeElement) && document.activeElement.matches("input");
      if (!byId(ui.open)) closeDrawer();
      else if (!typing) openDrawer(ui.open, true);
    }
  }

  const byId = (id) => ui.data?.games.find((entry) => entry.id === id);

  async function saveEntry(entry) {
    ui.ownEdit = Date.now();
    const saved = await ctx.request("entry.save", { entry });
    const index = ui.data.games.findIndex((game) => game.id === saved.id);
    if (index >= 0) ui.data.games[index] = { ...ui.data.games[index], ...saved, art: ui.data.games[index].art };
    syncBudget(saved, ui.settings);
    return saved;
  }

  async function saveSettings(change) {
    ui.settings = await ctx.request("settings.save", { settings: { ...ui.settings, ...change } });
  }

  async function launch(entry, options = {}) {
    try {
      const result = await ctx.request("launch", { id: entry.id, ...options });
      T.toast(launchText(entry, result.via, options.alt), "success");
      ui.data.played = { ...ui.data.played, [entry.id]: Date.now() };
      drawList();
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  }

  /* --- Liste --- */

  function rows() {
    const query = ui.q.trim().toLowerCase();
    return ui.data.games
      .filter((entry) => ui.filter === "all"
        || (ui.filter === "installed" ? entry.installed && !entry.offline
          : ui.filter === "fav" ? entry.favorite : entry.kind === "app"))
      .filter((entry) => !query || entry.name.toLowerCase().includes(query));
  }

  function drawList() {
    const all = ui.data.games;
    const list = rows();
    const installed = all.filter((entry) => entry.installed && !entry.offline).length;
    $("#gmCount").textContent = all.length
      ? `${list.length} sur ${all.length}, dont ${installed} installé${installed > 1 ? "s" : ""} sur ce PC`
      : "";
    const host = $("#gmRows");
    const wasEmpty = Boolean(host.querySelector(".gm-empty"));
    // L'état vide arrive en fondu, sauf s'il était déjà là.
    const showEmpty = (html) => {
      host.innerHTML = html;
      if (!wasEmpty) M.enter(host.firstElementChild, "rise");
    };
    if (!all.length) {
      showEmpty(`<div class="gm-empty"><b>Aucun jeu trouvé pour l’instant</b>${ui.data.scanning ? "La recherche est en cours." : "Atelier n’a reconnu aucun jeu sur ce PC. Un jeu, un logiciel ou un lien s’ajoute à la main."}${ui.data.scanning ? "" : `<br><button class="btn" type="button" data-add>${T.icon("plus", 15)}Ajouter</button>`}</div>`);
      return;
    }
    if (!list.length) {
      showEmpty(`<div class="gm-empty"><b>Aucun résultat</b>Rien ne correspond à ce filtre${ui.q.trim() ? ` ni à «${NB}${esc(ui.q.trim())}${NB}»` : ""}.</div>`);
      return;
    }
    // Les lignes qui restent glissent à leur nouvelle place, les nouvelles arrivent en fondu.
    const before = M.snapshot(host);
    host.innerHTML = list.map((entry) => {
      const time = ui.time.games?.[entry.id];
      const week = time?.period?.total || 0;
      const today = time?.today?.total || 0;
      const launcherName = entry.launcherName || targetLabel(entry.launcherPath);
      return `<div class="gm-row" role="option" tabindex="0" data-id="${esc(entry.id)}" data-key="${esc(entry.id)}" aria-selected="${ui.open === entry.id}">
        ${coverHtml(entry)}
        <span class="gm-name" title="${esc(entry.name)}"><b><span>${esc(entry.name)}</span>${entry.favorite ? T.icon("star", 14, 'aria-label="Favori"') : ""}</b>${subline(entry, ui.data.played || {})}</span>
        <span class="gm-cell">${launcherCell(entry)}</span>
        <span class="gm-click"><span class="gm-click-val" title="${usesLauncher(entry) ? `Ouvre ${esc(launcherName)}` : "Lance le jeu"}">${usesLauncher(entry) ? `Ouvre ${esc(launcherName)}` : "Lance le jeu"}</span><span class="segmented" role="group" aria-label="Au clic"><button type="button" data-click="launcher" aria-pressed="${usesLauncher(entry)}"${hasLauncher(entry) ? "" : " disabled"}>Launcher</button><button type="button" data-click="direct" aria-pressed="${!usesLauncher(entry)}"${entry.direct ? "" : " disabled"}>Jeu direct</button></span></span>
        <span class="gm-time">${week ? T.duration(week) : "–"}<small>${today ? `${T.duration(today)} auj.` : NB}</small></span>
        <span><span class="gm-tag" title="${esc(entry.art?.source || "")}">${coverMethod(entry)}</span></span>
        <button class="btn-icon" type="button" data-edit title="Modifier" aria-label="Modifier ${esc(entry.name)}">${T.icon("edit", 16)}</button>
      </div>`;
    }).join("");
    hydrate(host);
    M.play(host, before);
  }

  $("#gmRows").addEventListener("click", async (event) => {
    if (event.target.closest("[data-add]")) { openAdd(); return; }
    const row = event.target.closest(".gm-row");
    if (!row) return;
    const mode = event.target.closest("[data-click]");
    if (mode) {
      event.stopPropagation();
      if (mode.disabled) return;
      const entry = byId(row.dataset.id);
      if (!entry || entry.click === mode.dataset.click) return;
      try {
        await saveEntry({ ...entry, click: mode.dataset.click });
        // Seule la ligne change : le choix glisse au lieu de se redessiner.
        const updated = byId(row.dataset.id) || entry;
        const label = usesLauncher(updated) ? `Ouvre ${updated.launcherName || targetLabel(updated.launcherPath)}` : "Lance le jeu";
        const value = row.querySelector(".gm-click-val");
        value.textContent = label;
        value.title = label;
        row.querySelectorAll("[data-click]").forEach((button) => button.setAttribute("aria-pressed", String((button.dataset.click === "launcher") === usesLauncher(updated))));
      } catch (error) {
        T.toast(T.sentence(error.message || error), "error");
      }
      return;
    }
    openDrawer(row.dataset.id);
  });
  $("#gmRows").addEventListener("keydown", (event) => {
    const row = event.target.closest(".gm-row");
    if (row && event.target === row && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openDrawer(row.dataset.id);
    }
  });
  $("#gmQuery").addEventListener("input", (event) => { ui.q = event.target.value; drawList(); });
  $("#gmFilter").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    ui.filter = button.dataset.f;
    event.currentTarget.querySelectorAll("button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    drawList();
  });

  /* --- Recherche --- */

  function drawScan() {
    const button = $("#gmScan");
    button.disabled = Boolean(ui.data?.scanning);
    button.querySelector("span").textContent = ui.data?.scanning ? "Recherche en cours…" : "Chercher de nouveaux jeux";
    button.title = button.querySelector("span").textContent;
  }
  $("#gmScan").addEventListener("click", async () => {
    ui.data.scanning = true;
    drawScan();
    try {
      await ctx.request("scan");
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });
  ctx.on("games.scanning", () => { if (ui.data) { ui.data.scanning = true; drawScan(); } });
  ctx.on("games.art", (payload) => artBusy(Boolean(payload?.running)));
  $("#gmArtAll").addEventListener("click", async () => {
    try {
      artBusy(true);
      await ctx.request("art.refresh.all");
      T.toast("Atelier cherche à nouveau les images de tous les jeux. Celles verrouillées restent.", "info");
    } catch (error) {
      artBusy(false);
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  let reloading = 0;
  ctx.on("games.changed", (payload) => {
    // Une modification faite ici est déjà affichée : la relire couperait la saisie.
    if (payload?.reason === "edit" && Date.now() - (ui.ownEdit || 0) < 1500) return;
    // Les images arrivent par lots : une seule relecture à la fois.
    if (payload?.reason === "art") images.clear();
    clearTimeout(reloading);
    reloading = setTimeout(() => load().catch(() => {}), 150);
  });

  /* --- Fiche d'un jeu (drawer.js) --- */

  const { drawer, openDrawer, closeDrawer } = createDrawer({ ui, ctx, root, byId, drawList, launch, saveEntry, saveSettings });

  /* --- Ajouter --- */

  function openAdd() {
    const kinds = [
      ["game", "Jeu", "gamepad", "Avec ou sans launcher"],
      ["app", "Logiciel", "apps", "N’importe quel programme"],
      ["link", "Lien", "link", "steam://, https://, raccourci"],
    ];
    T.dialog({
      title: "Ajouter à la bibliothèque",
      subtitle: "Un jeu que la recherche n’a pas trouvé, un logiciel ou un lien.",
      wide: true,
      build(body) {
        body.innerHTML = `
          <div class="gm-choice three" role="radiogroup" aria-label="Type">${kinds.map(([id, title, icon, desc], index) => `
            <label><input type="radio" name="gmKind" value="${id}" ${index ? "" : "checked"}>${T.icon(icon, 20)}<div><b>${title}</b><small>${desc}</small></div></label>`).join("")}</div>
          <div class="gm-field"><label for="gmAddName">Nom</label><input class="input" id="gmAddName" placeholder="Par exemple : Blender"></div>
          <div class="gm-field"><label for="gmAddPath">Programme ou lien</label><div class="gm-with-btn"><input class="input" id="gmAddPath" placeholder="C:\\Program Files\\…\\programme.exe, steam://… ou https://…"><button class="btn" type="button" data-pick="gmAddPath">Parcourir</button></div></div>
          <div class="gm-field"><label for="gmAddLauncher">Launcher (facultatif)</label><div class="gm-with-btn"><input class="input" id="gmAddLauncher" placeholder="Vide si le programme se lance seul"><button class="btn" type="button" data-pick="gmAddLauncher">Parcourir</button></div></div>
          <p class="gm-hint after">Les images se cherchent en ligne d’après le nom ; elles se remplacent ensuite dans la fiche.</p>`;
        body.addEventListener("click", async (event) => {
          const pick = event.target.closest("[data-pick]");
          if (!pick) return;
          const path = await ctx.request("pick.file", { kind: "program" });
          if (!path) return;
          body.querySelector(`#${pick.dataset.pick}`).value = path;
          const name = body.querySelector("#gmAddName");
          if (!name.value.trim() && pick.dataset.pick === "gmAddPath") name.value = baseName(path).replace(/\.[^.]+$/, "");
        });
      },
      actions: [
        { label: "Annuler", ghost: true },
        {
          label: "Ajouter", primary: true,
          async run(close) {
            const modal = document.querySelector(".modal");
            const value = (id) => modal.querySelector(`#${id}`).value.trim();
            const launcherPath = value("gmAddLauncher");
            const entry = {
              id: "",
              name: value("gmAddName"),
              kind: modal.querySelector('input[name="gmKind"]:checked').value,
              direct: value("gmAddPath") || null,
              launcherPath: launcherPath || null,
              launcherName: launcherPath ? targetLabel(launcherPath) : null,
              click: launcherPath ? "launcher" : "direct",
            };
            if (!entry.name) { T.toast("Le nom est vide.", "error"); return; }
            if (!entry.direct && !entry.launcherPath) { T.toast("Il faut un programme, un lien ou un launcher.", "error"); return; }
            try {
              const saved = await ctx.request("entry.save", { entry });
              close();
              T.toast(`${saved.name} est dans la bibliothèque.`, "success");
            } catch (error) {
              T.toast(T.sentence(error.message || error), "error");
            }
          },
        },
      ],
    });
  }
  $("#gmAdd").addEventListener("click", openAdd);

  await load();
}

