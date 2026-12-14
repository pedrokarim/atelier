/* --- Page : fiche d'une application ------------------------------------- */

/*
  Gardée pour les liens existants (l'assistant ouvre « screen-time/app ») et
  pour le détail du jour : heures et sessions. Le détail courant s'ouvre
  sous la ligne, dans la page Applications.
*/
async function renderApp(root, ctx) {
  root.classList.add("scr-page");
  const key = ctx.params.key;

  async function draw() {
    const app = await ctx.request("app", { key });
    await ensureCatalog(ctx.request, app.catalogVersion);
    const info = app.info || {};
    const week = app.days.slice(-7).reduce((sum, day) => sum + day.active, 0);
    const month = app.days.reduce((sum, day) => sum + day.active, 0);
    const budget = app.budget;

    // Après une action (masquer, renommer, budget), ce qui change entre en
    // fondu ; le relevé des 15 s, lui, réécrit la page sans bouger.
    const oldTitle = root.querySelector(".page-title")?.textContent;
    const oldBudget = root.querySelector("#budgetCard");
    if (oldBudget && !budget) M.ghost([oldBudget]);
    root.innerHTML = `
      <div class="page-head">
        <button class="btn-icon" id="back" type="button" title="Retour aux applications">${T.icon("chevronLeft", 17)}</button>
        ${appIcon(key, "lg")}
        <div class="titles">
          <h1 class="page-title wrap">${T.escape(appName(key))}</h1>
          <p class="page-lede scr-path" title="${T.escape(info.path || key)}" style="margin:4px 0 0">${T.escape(info.path || key)}</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="rename" type="button">${T.icon("edit", 15)}Renommer</button>
          <button class="btn" id="hide" type="button">${T.icon(info.hidden ? "eye" : "eyeOff", 15)}${info.hidden ? "Réafficher" : "Masquer"}</button>
          <button class="btn btn-primary" id="budget" type="button">${T.icon("target", 15)}${budget ? "Modifier le budget" : "Fixer un budget"}</button>
        </div>
      </div>
      <div class="stack">
        <section class="card">
          <div class="scr-summary">
            <div class="scr-stat">
              <div class="scr-stat-label">Aujourd’hui</div>
              <div class="scr-big" id="todayValue"></div>
              <div class="scr-stat-sub" title="ouvert ${T.duration(app.today.open)}, ${plural(app.today.launches, "lancement")}">ouvert ${T.duration(app.today.open)}, ${plural(app.today.launches, "lancement")}</div>
            </div>
            <div class="scr-stat">
              <div class="scr-stat-label">7 derniers jours</div>
              <div class="scr-big" id="weekValue"></div>
              <div class="scr-stat-sub" title="${T.duration(week / 7)} par jour en moyenne">${T.duration(week / 7)} par jour en moyenne</div>
            </div>
            <div class="scr-stat">
              <div class="scr-stat-label">${app.runningSince ? "Lancée depuis" : "30 derniers jours"}</div>
              <div class="scr-big" id="thirdValue"></div>
              <div class="scr-stat-sub" data-fit>${app.runningSince ? `en cours depuis ${new Date(app.runningSince).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "au premier plan"}</div>
            </div>
          </div>
        </section>

        ${budget ? `
        <section class="card" id="budgetCard">
          <div class="card-head"><div class="card-title">Budget du jour</div><div class="spacer"></div><span class="state ${budget.state}">${stateLabel(budget.state)}</span></div>
          ${budgetMeter(budget)}
          <div class="stat-note" style="margin-top:8px">${T.duration(budget.used)} sur ${T.duration(budget.limit)} ${metricLabel(budget.metric)}${budget.extension ? ` (dont ${budget.extension}${NB}min de rallonge)` : ""}${T.sep}${actionLabel(budget.action)}</div>
        </section>` : ""}

        <section class="card">
          <div class="card-head"><div class="card-title">30 derniers jours</div><div class="spacer"></div><div class="card-sub">Temps au premier plan</div></div>
          <div id="days"></div>
        </section>

        <section class="card">
          <div class="card-head"><div class="card-title">Aujourd’hui, heure par heure</div></div>
          <div id="hours"></div>
        </section>

        <section class="card">
          <div class="card-head"><div class="card-title">Sessions d’aujourd’hui</div><div class="spacer"></div><div class="card-sub">Du lancement à la fermeture</div></div>
          <div id="sessions"></div>
        </section>
      </div>`;

    root.querySelectorAll("[data-fit]").forEach((node) => { node.title = node.textContent; });
    bigDuration(root.querySelector("#todayValue"), app.today.active);
    const title = root.querySelector(".page-title");
    if (oldTitle !== undefined && oldTitle !== title.textContent) M.enter(title, "fade");
    if (oldTitle !== undefined && budget && !oldBudget) M.grow(root.querySelector("#budgetCard"));
    bigDuration(root.querySelector("#weekValue"), week);
    bigDuration(root.querySelector("#thirdValue"), app.runningSince ? (Date.now() - app.runningSince) / 1000 : month);

    root.querySelector("#back").addEventListener("click", () => ctx.navigate("apps", { key }));
    root.querySelector("#budget").addEventListener("click", () => editBudget(ctx, key, budget, draw));
    root.querySelector("#hide").addEventListener("click", async () => {
      await ctx.request("app.hide", { key, hidden: !info.hidden });
      catalog.version = -1;
      T.toast(info.hidden ? "L’application réapparaît dans les statistiques." : "L’application est masquée des statistiques. Son temps reste enregistré.", "success");
      draw();
    });
    root.querySelector("#rename").addEventListener("click", () => {
      T.dialog({
        title: "Renommer l’application",
        subtitle: `Nom d’origine${NB}: ${info.originalName || appName(key)}. Laissez vide pour le rétablir.`,
        build(body) {
          body.innerHTML = `<input class="input" id="newName" aria-label="Nom affiché" value="${T.escape(info.name !== info.originalName ? info.name || "" : "")}" placeholder="${T.escape(info.originalName || appName(key))}" />`;
        },
        actions: [
          { label: "Annuler", ghost: true },
          {
            label: "Renommer",
            primary: true,
            run: async (close) => {
              const name = document.getElementById("newName").value;
              await ctx.request("app.rename", { key, name });
              catalog.version = -1;
              close();
              draw();
            },
          },
        ],
      });
    });

    columnChart(root.querySelector("#days"), app.days.map((day, index) => ({
      value: day.active,
      label: index % 5 === 0 || index === app.days.length - 1 ? T.dateLabel(day.date, "short") : "",
      tip: `<div class="tooltip-title">${T.capitalize(T.dateLabel(day.date))}</div>
        <div class="tooltip-row"><span class="grow">Au premier plan</span><b>${T.duration(day.active)}</b></div>
        <div class="tooltip-row"><span class="grow">Ouvert</span><b>${T.duration(day.open)}</b></div>`,
      onClick: () => ctx.navigate("today", { date: day.date }),
    })), { height: 180, label: "Temps au premier plan, 30 derniers jours" });

    const currentHour = new Date().getHours();
    columnChart(root.querySelector("#hours"), app.today.hours.map((value, hour) => ({
      value,
      dim: hour > currentHour,
      label: hour % 3 === 0 ? `${hour}${NB}h` : "",
      tip: `<div class="tooltip-title">${hourLabel(hour)}</div><div class="tooltip-row"><span class="grow">Au premier plan</span><b>${T.duration(value)}</b></div>`,
    })), { height: 160, label: "Temps au premier plan, heure par heure" });

    const sessions = root.querySelector("#sessions");
    if (app.sessions.length) {
      sessions.innerHTML = `<div class="rank">${app.sessions.slice().reverse().map((session) => {
        const focused = app.focus
          .filter((span) => span.end > session.start && span.start < session.end)
          .reduce((sum, span) => sum + Math.min(span.end, session.end) - Math.max(span.start, session.start), 0);
        return `<div class="rank-row" style="grid-template-columns:minmax(0,1fr) auto auto">
          <div class="rank-name num">${T.clock(session.start)}<span class="range-arrow">${T.icon("arrowRight", 13)}</span>${T.clock(session.end)}</div>
          <div class="rank-value" style="width:auto">${T.duration(focused)} au premier plan</div>
          <div class="rank-value" style="width:90px;color:var(--text);font-weight:600">${T.duration(session.end - session.start)}</div>
        </div>`;
      }).join("")}</div>`;
    } else {
      sessions.innerHTML = `<div class="empty">${T.icon("clock", 26)}Pas lancée aujourd’hui.</div>`;
    }
  }

  await draw();
  ctx.every(15, () => draw().catch(() => {}));
}

