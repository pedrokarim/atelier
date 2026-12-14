/* --- Page : toutes les applications ------------------------------------- */

async function renderApps(root, ctx) {
  root.classList.add("scr-page");
  const result = await ctx.request("apps");
  await ensureCatalog(ctx.request, result.catalogVersion);
  let apps = result.apps;
  let sort = { key: "total", dir: "desc" };
  let query = "";
  let showHidden = false;

  root.innerHTML = pageHead("Applications", "Toutes les applications vues par Atelier, avec leur temps cumulé.", `
      <label class="scr-search">${T.icon("search", 16)}<input class="input" id="search" type="search" placeholder="Rechercher…" autocomplete="off" aria-label="Rechercher une application" /></label>
      <button class="btn" id="hiddenToggle" type="button" aria-pressed="false">${T.icon("eye", 15)}<span>Afficher les masquées</span></button>`) + `
    <section class="card scr-apps-card">
      <div class="scr-card-head"><h2 class="card-title"><span class="rolling" id="count"></span> <span id="countWord">applications</span></h2><span class="scr-meta" id="meta"></span></div>
      <div class="scr-table" role="table" aria-label="Applications">
        <div class="scr-thead" role="row" id="thead"></div>
        <div class="scr-rows" id="rows" role="rowgroup"></div>
        <div class="empty" id="empty" hidden></div>
      </div>
    </section>`;

  const $ = (selector) => root.querySelector(selector);
  const COLUMNS = [
    { key: "name", label: "Application", left: true },
    { key: "today", label: "Aujourd’hui" },
    { key: "week", label: "7 derniers jours" },
    { key: "total", label: "Total" },
    { key: "open", label: "Ouvert (total)", cls: "scr-col-open" },
    { key: "lastUsed", label: "Dernière utilisation", cls: "scr-col-last" },
  ];
  $("#thead").innerHTML = COLUMNS.map((column) => `<button class="scr-th${column.left ? " left" : ""} ${column.cls || ""}" type="button" role="columnheader" data-sort="${column.key}">${column.label}${T.icon("arrowDown", 14)}</button>`).join("") + "<span></span>";

  const rowsBox = $("#rows");
  const rowsByKey = new Map();
  M.trail(rowsBox, ".scr-app");

  const todayIso = T.isoDate(new Date());
  const relativeDay = (iso) => {
    if (!iso) return "";
    const diff = Math.round((T.parseDate(todayIso) - T.parseDate(iso)) / 86400000);
    if (diff === 0) return "Aujourd’hui";
    if (diff === 1) return "Hier";
    return T.dateLabel(iso, "short");
  };

  function nameHtml(app) {
    const name = T.escape(appName(app.key));
    const marked = query
      ? name.replace(new RegExp(`(${T.escape(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"), "<mark>$1</mark>")
      : name;
    return `${appIcon(app.key)}<span class="name" title="${name}">${marked}</span>${isHidden(app.key) ? `<span class="scr-hidden-mark">${T.icon("eyeOff", 14)}masquée</span>` : ""}`;
  }
  const cell = (field, seconds, strong = false) => (seconds
    ? `<span class="scr-num${strong ? " strong" : ""}" data-cell="${field}" title="${T.duration(seconds)}">${T.duration(seconds)}</span>`
    : `<span class="scr-num" data-cell="${field}">${none()}</span>`);

  function rowInner(app) {
    const days = app.weekDays || [];
    const weekMax = Math.max(1, ...days);
    return `<div class="scr-app-row" tabindex="0" role="button" aria-expanded="false">
      <span class="scr-app-name" role="cell">${nameHtml(app)}</span>
      ${cell("today", app.today)}
      <span class="scr-week-cell" role="cell"><span class="scr-spark" aria-hidden="true">${days.map((value) => `<i data-h="${value ? Math.max(8, (value / weekMax) * 100) : 0}"></i>`).join("")}</span>${cell("week", app.week)}</span>
      ${cell("total", app.total, true)}
      <span class="scr-col-open">${cell("open", app.open)}</span>
      <span class="scr-num scr-col-last" title="${app.lastUsed ? T.capitalize(T.dateLabel(app.lastUsed)) : ""}">${relativeDay(app.lastUsed) || none()}</span>
      <span class="scr-chev" aria-hidden="true">${T.icon("chevronRight", 16)}</span>
    </div>
    <div class="scr-detail"><div></div></div>`;
  }

  function ensureRow(app) {
    let row = rowsByKey.get(app.key);
    if (!row) {
      row = document.createElement("div");
      row.className = "scr-app";
      row.dataset.key = app.key;
      row.setAttribute("role", "row");
      row.hidden = true;
      row.innerHTML = rowInner(app);
      rowsBox.appendChild(row);
      rowsByKey.set(app.key, row);
    }
    return row;
  }

  /* Les sept colonnes de la semaine poussent quand la ligne apparaît. */
  function growSpark(row, delay = 0) {
    row.querySelectorAll(".scr-spark i").forEach((bar, index) => {
      bar.style.transitionDelay = `${delay + index * 40}ms`;
      bar.style.height = Number(bar.dataset.h) ? `${bar.dataset.h}%` : "2px";
    });
  }

  const VALUE = {
    today: (app) => app.today,
    week: (app) => app.week,
    total: (app) => app.total,
    open: (app) => app.open,
    lastUsed: (app) => (app.lastUsed ? T.parseDate(app.lastUsed).getTime() : 0),
  };

  function visibleList() {
    const direction = sort.dir === "asc" ? 1 : -1;
    const byName = (a, b) => appName(a.key).localeCompare(appName(b.key), "fr");
    const compare = (a, b) => (sort.key === "name" ? byName(a, b) : VALUE[sort.key](a) - VALUE[sort.key](b));
    return apps
      .filter((app) => showHidden || !isHidden(app.key))
      .filter((app) => !query || appName(app.key).toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => direction * compare(a, b) || byName(a, b));
  }

  function draw(initial = false) {
    const list = visibleList();
    const shown = new Set(list.map((app) => app.key));
    list.forEach(ensureRow);
    const rows = [...rowsByKey.values()];
    const before = rows.filter((row) => !row.hidden);
    const entering = rows.filter((row) => row.hidden && shown.has(row.dataset.key));
    // Les lignes écartées par le filtre s'effacent sur place pendant que les autres remontent.
    if (!initial) M.ghost(before.filter((row) => !shown.has(row.dataset.key)));
    const release = initial ? () => {} : M.holdHeight(rowsBox);
    M.reorder(before, () => {
      for (const row of rows) {
        row.hidden = !shown.has(row.dataset.key);
        if (row.hidden) close(row);
      }
      for (const app of list) rowsBox.appendChild(rowsByKey.get(app.key));
    });
    release();
    if (!initial) {
      M.stagger(entering, { step: 25 });
      entering.forEach((row) => growSpark(row, 120));
    }
    // Le surlignage de la recherche suit la saisie.
    for (const app of list) rowsByKey.get(app.key).querySelector(".scr-app-name").innerHTML = nameHtml(app);

    root.querySelectorAll(".scr-th").forEach((th) => {
      if (th.dataset.sort === sort.key) th.setAttribute("aria-sort", sort.dir === "asc" ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });
    rollTo($("#count"), String(list.length));
    $("#countWord").textContent = list.length > 1 ? "applications" : "application";
    const hiddenCount = apps.filter((app) => isHidden(app.key)).length;
    $("#meta").textContent = hiddenCount
      ? (showHidden ? `Dont ${hiddenCount}${NB}masquée${hiddenCount > 1 ? "s" : ""}` : `${hiddenCount}${NB}masquée${hiddenCount > 1 ? "s" : ""} non affichée${hiddenCount > 1 ? "s" : ""}`)
      : "";
    const empty = $("#empty");
    if (empty.hidden && !list.length && !initial) M.enter(empty, "rise");
    empty.hidden = list.length > 0;
    $("#thead").style.visibility = list.length ? "" : "hidden";
    if (!list.length) {
      empty.innerHTML = query
        ? `${T.icon("search", 26)}<span>Aucune application ne correspond à «${NB}${T.escape(query)}${NB}».</span><button class="btn" type="button" id="clearSearch">Effacer la recherche</button>`
        : `${T.icon("apps", 26)}<span>Aucune application pour l’instant.</span>`;
      empty.querySelector("#clearSearch")?.addEventListener("click", () => {
        $("#search").value = "";
        query = "";
        draw();
        $("#search").focus();
      });
    }
  }

  /* --- Détail sous la ligne --------------------------------------------- */

  function close(row) {
    row.classList.remove("open");
    row.querySelector(".scr-app-row").setAttribute("aria-expanded", "false");
  }

  async function open(row) {
    const key = row.dataset.key;
    rowsByKey.forEach((other) => { if (other !== row) close(other); });
    row.classList.add("open");
    row.querySelector(".scr-app-row").setAttribute("aria-expanded", "true");
    const holder = row.querySelector(".scr-detail > div");
    if (!holder.firstChild) holder.innerHTML = `<div class="scr-detail-inner"><div class="scr-d-label">Chargement…</div></div>`;
    const app = await ctx.request("app", { key });
    await ensureCatalog(ctx.request, app.catalogVersion);
    if (!row.classList.contains("open")) return;
    holder.innerHTML = detailHtml(app);
    const columns = holder.querySelectorAll(".scr-d-bars i");
    // Les 30 jours poussent pendant que le détail s'ouvre.
    const apply = () => columns.forEach((bar, index) => {
      bar.style.transitionDelay = `${80 + index * 12}ms`;
      bar.style.height = `${Number(bar.dataset.h) || 0}%`;
    });
    if (M.still()) apply(); else requestAnimationFrame(() => requestAnimationFrame(apply));
    T.tip(holder.querySelector(".scr-d-bars"), (event) => {
      const bar = event.target.closest("i[data-index]");
      if (!bar) return "";
      const entry = app.days[Number(bar.dataset.index)];
      return `<div class="tooltip-title">${T.capitalize(T.dateLabel(entry.date))}</div>
        <div class="tooltip-row"><span class="grow">Au premier plan</span><b>${entry.active ? T.duration(entry.active) : "–"}</b></div>
        <div class="tooltip-row"><span class="grow">Ouvert</span><b>${entry.open ? T.duration(entry.open) : "–"}</b></div>`;
    });
    holder.querySelector(".scr-d-bars").addEventListener("click", (event) => {
      const bar = event.target.closest("i[data-index]");
      if (bar) ctx.navigate("today", { date: app.days[Number(bar.dataset.index)].date });
    });
    holder.querySelector('[data-act="budget"]').addEventListener("click", () => editBudget(ctx, key, app.budget, () => refreshDetail(row)));
    holder.querySelector('[data-act="rename"]').addEventListener("click", () => rename(row, app));
    holder.querySelector('[data-act="hide"]').addEventListener("click", () => toggleHidden(row, key));
    holder.querySelector('[data-act="day"]').addEventListener("click", () => ctx.navigate("app", { key }));
  }

  function refreshDetail(row) {
    if (row.classList.contains("open")) open(row).catch(() => {});
  }

  function detailHtml(app) {
    const info = app.info || {};
    const monthMax = Math.max(1, ...app.days.map((entry) => entry.active));
    const month = app.days.reduce((sum, entry) => sum + entry.active, 0);
    const budget = app.budget;
    const path = T.escape(info.path || app.key);
    return `<div class="scr-detail-inner">
      <div>
        <div class="scr-d-label">30 derniers jours, au premier plan</div>
        <div class="scr-d-bars">${month ? app.days.map((entry, index) => `<i data-index="${index}" data-h="${(entry.active / monthMax) * 100}"></i>`).join("") : '<span class="scr-d-empty">Jamais au premier plan sur ces 30 jours</span>'}</div>
        <div class="scr-d-axis"><span>${T.dateLabel(app.days[0].date, "short")}</span><span>Aujourd’hui</span></div>
      </div>
      <div>
        <span class="scr-path" title="${path}">${path}</span>
        <div class="scr-fact"><span>Ouvert aujourd’hui</span><span>${app.today.open ? T.duration(app.today.open) : "–"}</span></div>
        <div class="scr-fact"><span>Lancements aujourd’hui</span><span>${app.today.launches}</span></div>
        <div class="scr-fact"><span>Moyenne sur 30 jours</span><span>${T.duration(month / 30)}</span></div>
        ${app.runningSince ? `<div class="scr-fact"><span>Lancée depuis</span><span>${T.escape(sinceText(app.runningSince))}</span></div>` : ""}
        <div class="scr-fact"><span>Budget</span><span>${budget ? `${T.duration(budget.minutes * 60)} par jour${budget.enabled ? "" : ", en pause"}` : "Aucun"}</span></div>
      </div>
      <div class="scr-d-actions">
        <button class="btn" type="button" data-act="budget">${T.icon("target", 15)}${budget ? "Modifier le budget" : "Fixer un budget"}</button>
        <button class="btn" type="button" data-act="rename">${T.icon("edit", 15)}Renommer</button>
        <button class="btn" type="button" data-act="hide">${T.icon(info.hidden ? "eye" : "eyeOff", 15)}${info.hidden ? "Réafficher" : "Masquer des statistiques"}</button>
        <button class="btn btn-ghost" type="button" data-act="day">${T.icon("clock", 15)}Sessions du jour</button>
      </div>
    </div>`;
  }

  async function reloadCatalog() {
    catalog.version = -1;
    await ensureCatalog(ctx.request, -2);
  }

  async function toggleHidden(row, key) {
    const hidden = !isHidden(key);
    await ctx.request("app.hide", { key, hidden });
    await reloadCatalog();
    const name = appName(key);
    if (hidden && !showHidden) {
      // La ligne se referme puis quitte la liste ; le temps reste enregistré.
      close(row);
      if (M.still()) draw();
      else row.animate([{ opacity: 1 }, { opacity: 0, transform: "translateX(-8px)" }], { duration: 220, easing: M.token("--ease-in") }).finished.then(draw);
    } else {
      draw();
      refreshDetail(row);
    }
    T.toast(hidden ? `${name} est masquée des statistiques. Son temps reste enregistré.` : `${name} réapparaît dans les statistiques.`, "success");
  }

  function rename(row, app) {
    const info = app.info || {};
    T.dialog({
      title: "Renommer l’application",
      subtitle: `Nom d’origine${NB}: ${info.originalName || appName(app.key)}. Laissez vide pour le rétablir.`,
      build(body) {
        body.innerHTML = `<label class="field-label" for="newName">Nom affiché</label><input class="input" id="newName" value="${T.escape(info.name !== info.originalName ? info.name || "" : "")}" placeholder="${T.escape(info.originalName || appName(app.key))}" />`;
      },
      actions: [
        { label: "Annuler", ghost: true },
        {
          label: "Renommer",
          primary: true,
          run: async (closeDialog) => {
            const name = document.getElementById("newName").value;
            await ctx.request("app.rename", { key: app.key, name });
            await reloadCatalog();
            closeDialog();
            const node = row.querySelector(".scr-app-name");
            draw();
            replay(node, "swap-in");
            refreshDetail(row);
            T.toast(name.trim() ? `Renommée en «${NB}${name.trim()}${NB}».` : `Nom d’origine rétabli${NB}: ${appName(app.key)}.`, "success");
          },
        },
      ],
    });
  }

  /* --- Tri, recherche, masquées -------------------------------------------- */

  $("#thead").addEventListener("click", (event) => {
    const th = event.target.closest(".scr-th");
    if (!th) return;
    const key = th.dataset.sort;
    // Deuxième clic sur la même colonne : le sens s'inverse.
    sort = key === sort.key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" ? "asc" : "desc" };
    draw();
  });
  $("#search").addEventListener("input", (event) => { query = event.target.value.trim(); draw(); });
  $("#search").addEventListener("keydown", (event) => {
    if (event.key === "Escape" && query) { event.target.value = ""; query = ""; draw(); }
  });
  $("#hiddenToggle").addEventListener("click", (event) => {
    showHidden = !showHidden;
    const button = event.currentTarget;
    button.setAttribute("aria-pressed", String(showHidden));
    button.classList.toggle("scr-pressed", showHidden);
    button.querySelector("span").textContent = showHidden ? "Masquées affichées" : "Afficher les masquées";
    draw();
  });
  onActivate(rowsBox, ".scr-app-row", (header) => {
    const row = header.parentElement;
    if (row.classList.contains("open")) close(row);
    else open(row).catch((error) => T.toast(T.sentence(error.message || error), "error"));
  });

  draw(true);
  M.stagger([root.querySelector(".scr-apps-card")], { step: 0 });
  [...rowsByKey.values()].filter((row) => !row.hidden).forEach((row, index) => growSpark(row, 200 + Math.min(index, 20) * 30));

  // Depuis la Journée ou l'Historique : ?key=… ouvre la ligne de cette application.
  const wanted = ctx.params.key;
  if (wanted) {
    let row = rowsByKey.get(wanted);
    if (row && row.hidden && isHidden(wanted)) { $("#hiddenToggle").click(); row = rowsByKey.get(wanted); }
    if (row && !row.hidden) {
      open(row).catch(() => {});
      setTimeout(() => row.scrollIntoView({ block: "center", behavior: M.still() ? "auto" : "smooth" }), 300);
    }
  }

  // Les durées du jour avancent : la liste se met à jour sans se redessiner.
  ctx.every(60, async () => {
    const next = await ctx.request("apps").catch(() => null);
    if (!next) return;
    apps = next.apps;
    for (const app of apps) {
      const row = rowsByKey.get(app.key);
      if (!row) continue;
      for (const field of ["today", "week", "total", "open"]) {
        const node = row.querySelector(`[data-cell="${field}"]`);
        const value = app[field];
        node.className = `scr-num${field === "total" && value ? " strong" : ""}`;
        node.innerHTML = value ? T.duration(value) : none();
        node.title = value ? T.duration(value) : "";
      }
      const days = app.weekDays || [];
      const weekMax = Math.max(1, ...days);
      row.querySelectorAll(".scr-spark i").forEach((bar, index) => {
        const value = days[index] || 0;
        bar.dataset.h = value ? Math.max(8, (value / weekMax) * 100) : 0;
        bar.style.transitionDelay = "0ms";
        bar.style.height = value ? `${bar.dataset.h}%` : "2px";
      });
    }
    draw();
  });
}

