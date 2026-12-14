/* --- Page : la journée --------------------------------------------------- */

async function renderDay(root, ctx) {
  root.classList.add("scr-page");
  let date = ctx.params.date || T.isoDate(new Date());
  let day = null;
  let showAll = false;
  let sequence = 0;
  const TOP = 6;

  root.innerHTML = pageHead('<span id="dayTitle"></span>', '<span id="daySub"></span>', `
      <button class="btn-icon" id="previous" title="Jour précédent" type="button">${T.icon("chevronLeft", 17)}</button>
      <button class="btn" id="todayButton" type="button">Aujourd’hui</button>
      <button class="btn-icon" id="next" title="Jour suivant" type="button">${T.icon("chevronRight", 17)}</button>`) + `
    <div class="stack">
      <section class="card" aria-label="Résumé de la journée">
        <div class="scr-summary four">
          <div class="scr-stat">
            <div class="scr-stat-label" id="totalLabel">Temps d’écran</div>
            <div class="scr-big" id="total"></div>
            <div class="scr-stat-sub" id="totalSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Application la plus utilisée</div>
            <div class="scr-stat-app" id="topApp"></div>
            <div class="scr-stat-sub" id="topSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Lancements</div>
            <div class="scr-big"><span class="rolling" id="launches"></span></div>
            <div class="scr-stat-sub" id="launchesSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Activité</div>
            <div class="scr-big compact" id="activity"></div>
            <div class="scr-stat-sub" title="Première et dernière utilisation">Première et dernière utilisation</div>
          </div>
        </div>
      </section>

      <div class="scr-row">
        <section class="card">
          <div class="scr-card-head"><h2 class="card-title">Heure par heure</h2><span class="scr-meta">Temps au premier plan</span></div>
          ${chartHtml({
            id: "hours",
            yLabels: [[0, `1${NB}h`], [50, `30${NB}min`]],
            xHtml: [0, 6, 12, 18].map((hour) => `<span class="${hour ? "" : "start"}" style="left:${(hour / 24) * 100}%">${hour}${NB}h</span>`).join(""),
          })}
        </section>
        <section class="card">
          <div class="scr-card-head"><h2 class="card-title">Les plus utilisées</h2><span class="scr-meta" id="rankMeta"></span></div>
          <div class="scr-ranks" id="ranks"></div>
          <div class="empty" id="ranksEmpty" hidden>${T.icon("apps", 26)}Aucune application pour l’instant.</div>
          <button class="btn btn-ghost scr-more" id="more" type="button" hidden></button>
        </section>
      </div>

      <section class="card">
        <div class="scr-card-head">
          <h2 class="card-title">Chronologie</h2>
          <span class="scr-legend"><span><i></i>Au premier plan</span><span><i class="open"></i>Ouvert</span></span>
        </div>
        <div id="timeline"></div>
      </section>
    </div>`;

  const $ = (selector) => root.querySelector(selector);
  const hours = $("#hours");
  hours.innerHTML = Array.from({ length: 24 }, (_, hour) => `<div class="scr-bar strong" data-hour="${hour}"><i></i></div>`).join("");
  const ranks = $("#ranks");
  const rankRows = new Map();
  M.trail(ranks, ".scr-rank");

  /* Infobulle d'une heure : le total et les applications de cette heure. */
  T.tip(hours, (event) => {
    const bar = event.target.closest(".scr-bar");
    if (!bar || !day) return "";
    const hour = Number(bar.dataset.hour);
    const value = day.hours[hour];
    const apps = day.apps
      .map((app) => ({ key: app.key, value: app.hours[hour] }))
      .filter((app) => app.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 4);
    return `<div class="tooltip-title">${hourLabel(hour)}</div>
      <div class="tooltip-row"><span class="grow">Total</span><b>${value ? T.duration(value) : "–"}</b></div>
      ${apps.map((app) => `<div class="tooltip-row">${appIcon(app.key)}<span class="grow">${T.escape(appName(app.key))}</span><b>${T.duration(app.value)}</b></div>`).join("")}`;
  });

  T.tip(ranks, (event) => {
    const row = event.target.closest(".scr-rank");
    const app = row && day && day.apps.find((candidate) => candidate.key === row.dataset.key);
    if (!app) return "";
    return `<div class="tooltip-title">${T.escape(appName(app.key))}</div>
      <div class="tooltip-row"><span class="grow">Au premier plan</span><b>${T.duration(app.active)}</b></div>
      <div class="tooltip-row"><span class="grow">Ouvert</span><b>${T.duration(app.open)}</b></div>
      <div class="tooltip-row"><span class="grow">Lancements</span><b>${app.launches}</b></div>`;
  });
  onActivate(ranks, ".scr-rank", (row) => ctx.navigate("apps", { key: row.dataset.key }));

  $("#previous").addEventListener("click", () => go(T.addDays(date, -1)));
  $("#next").addEventListener("click", () => go(T.addDays(date, 1)));
  $("#todayButton").addEventListener("click", () => go(T.isoDate(new Date())));
  $("#more").addEventListener("click", () => { showAll = !showAll; fillRanks(true); });

  function fillSummary() {
    const today = T.isoDate(new Date());
    // La date complète est dessous : le titre dit « Hier » plutôt que de répéter le jour.
    const yesterday = T.isoDate(new Date(Date.now() - 864e5));
    $("#dayTitle").textContent = day.isToday ? "Aujourd’hui" : date === yesterday ? "Hier" : T.capitalize(T.dateLabel(date, "weekdayLong"));
    $("#daySub").textContent = T.capitalize(T.dateLabel(date));
    $("#todayButton").disabled = day.isToday;
    $("#next").disabled = date >= today;

    $("#totalLabel").innerHTML = `Temps d’écran${day.isToday && day.live && day.live.paused ? `${T.sep}suivi suspendu` : ""}`;
    bigDuration($("#total"), day.total);
    const delta = deltaHtml(day.total, day.average7);
    setSub($("#totalSub"), delta
      ? `${delta} par rapport à la moyenne (${T.duration(day.average7)})`
      : "Pas encore assez d’historique pour comparer");

    const top = day.apps.find((app) => app.active > 0);
    const topBox = $("#topApp");
    if (topBox.dataset.key !== (top ? top.key : "")) {
      topBox.dataset.key = top ? top.key : "";
      topBox.innerHTML = top ? `${appIcon(top.key)}${nameSpan(top.key)}` : none();
      replay(topBox, "swap-in");
    }
    setSub($("#topSub"), top ? T.duration(top.active) : "");

    rollTo($("#launches"), String(day.launches));
    const used = day.apps.filter((app) => app.active > 0 || app.open > 0).length;
    setSub($("#launchesSub"), `${plural(used, "application")} utilisée${used > 1 ? "s" : ""}`);

    const activity = $("#activity");
    const first = day.focus.length ? day.focus[0].start : null;
    const last = day.focus.length ? day.focus[day.focus.length - 1].end : null;
    if (first == null) {
      activity.dataset.mode = "none";
      activity.innerHTML = none();
    } else {
      if (activity.dataset.mode !== "range") {
        activity.dataset.mode = "range";
        activity.innerHTML = `<span class="rolling"></span><span class="scr-arrow">${T.icon("arrowRight", 18)}</span><span class="rolling"></span>`;
      }
      const [from, to] = activity.querySelectorAll(".rolling");
      rollTo(from, T.clock(first));
      rollTo(to, T.clock(last));
    }
  }

  function fillHours() {
    const current = day.isToday ? new Date().getHours() : 24;
    hours.querySelectorAll(".scr-bar").forEach((bar, hour) => {
      const value = day.hours[hour] || 0;
      bar.classList.toggle("dim", hour > current);
      bar.querySelector("i").style.height = `${Math.min(100, (value / 3600) * 100)}%`;
    });
  }

  function fillRanks(animate) {
    const apps = day.apps.filter((app) => app.active > 0 || app.open > 0);
    const shown = showAll ? apps : apps.slice(0, TOP);
    const max = Math.max(1, ...apps.map((app) => app.active));
    const before = [...ranks.querySelectorAll(".scr-rank")];
    const wanted = new Set(shown.map((app) => app.key));
    const entering = [];
    // Autre jour, liste réduite : les lignes qui partent s'effacent sur place.
    if (animate) M.ghost(before.filter((row) => !wanted.has(row.dataset.key)));
    M.reorder(before.filter((row) => wanted.has(row.dataset.key)), () => {
      for (const row of before) if (!wanted.has(row.dataset.key)) { row.remove(); rankRows.delete(row.dataset.key); }
      for (const app of shown) {
        let row = rankRows.get(app.key);
        if (!row) {
          ranks.insertAdjacentHTML("beforeend", rankRow(app.key));
          row = ranks.lastElementChild;
          rankRows.set(app.key, row);
          entering.push(row);
        }
        ranks.appendChild(row);
      }
    });
    if (animate && before.length) M.stagger(entering, { step: 25 });
    for (const app of shown) {
      const row = rankRows.get(app.key);
      const name = row.querySelector(".name");
      if (name.textContent !== appName(app.key)) { name.textContent = appName(app.key); name.title = appName(app.key); }
      row.querySelector(".scr-track i").style.width = `${(app.active / max) * 100}%`;
      M.tween(row.querySelector(".scr-rank-time"), app.active, { format: T.duration, duration: 800 });
    }
    // Ce qui apparaît après une action (état vide, bouton « Afficher ») arrive en fondu.
    const reveal = (node, hidden) => {
      if (animate && node.hidden && !hidden) M.enter(node, "rise");
      node.hidden = hidden;
    };
    reveal($("#ranksEmpty"), apps.length > 0);
    $("#rankMeta").textContent = day.isToday ? "Aujourd’hui" : T.capitalize(T.dateLabel(date, "short"));
    const more = $("#more");
    reveal(more, apps.length <= TOP);
    more.textContent = showAll ? "Réduire la liste" : `Afficher les ${apps.length - TOP}${NB}autres`;
  }

  function fillTimeline(animate) {
    const box = $("#timeline");
    const keys = day.apps.filter((app) => app.active > 0 || app.open > 0).slice(0, 8).map((app) => app.key);
    if (!keys.length) {
      const already = box.querySelector(":scope > .empty");
      box.innerHTML = `<div class="empty">${T.icon("clock", 26)}Rien d’enregistré pour cette journée.</div>`;
      if (animate && !already) M.enter(box.firstElementChild, "fade");
      return;
    }
    const left = (second) => `${(second / 86400) * 100}%`;
    const width = (span) => `${((span.end - span.start) / 86400) * 100}%`;
    const rows = keys.map((key, index) => {
      const open = day.sessions.filter((span) => span.app === key)
        .map((span) => `<i class="open" style="left:${left(span.start)};width:${width(span)}"></i>`).join("");
      const focus = day.focus.filter((span) => span.app === key)
        .map((span) => `<i data-start="${span.start}" data-end="${span.end}" data-app="${T.escape(key)}" style="left:${left(span.start)};width:${width(span)}"></i>`).join("");
      return `<div class="scr-tl-app" style="grid-row:${index + 1}">${appIcon(key)}${nameSpan(key)}</div><div class="scr-tl-track" style="grid-row:${index + 1}">${open}${focus}</div>`;
    }).join("");
    const now = day.isToday ? `<div class="scr-tl-now"><span style="left:${left(nowSeconds())}"></span></div>` : "";
    box.innerHTML = `<div class="scr-timeline">${rows}${now}<div class="scr-tl-hours" style="grid-row:${keys.length + 1}">${[0, 6, 12, 18].map((hour) => `<span style="left:${(hour / 24) * 100}%">${hour}${NB}h</span>`).join("")}</div></div>`;
    if (animate && !M.still()) {
      box.querySelectorAll(".scr-tl-track i").forEach((block, index) => block.animate(
        [{ transform: "scaleX(0)" }, { transform: "none" }],
        { duration: 500, delay: Math.min(400, index * 6), easing: M.token("--ease-out"), fill: "backwards" },
      ));
    }
  }

  T.tip($("#timeline"), (event) => {
    const block = event.target.closest("i[data-start]");
    if (!block) return "";
    const start = Number(block.dataset.start);
    const end = Number(block.dataset.end);
    return `<div class="tooltip-title">${T.escape(appName(block.dataset.app))}</div>
      <div class="tooltip-row"><span class="grow">Au premier plan</span><b>${T.duration(end - start)}</b></div>
      <div class="tooltip-row"><span class="grow">De ${T.clock(start)} à ${T.clock(end)}</span></div>`;
  });

  async function draw(animate = false) {
    const ticket = ++sequence;
    const next = await ctx.request("day", { date });
    await ensureCatalog(ctx.request, next.catalogVersion);
    if (ticket !== sequence) return;
    day = next;
    fillSummary();
    fillHours();
    fillRanks(animate);
    fillTimeline(animate);
  }

  function go(next) {
    if (next === date) return;
    date = next;
    showAll = false;
    replay($("#dayTitle"), "swap-in");
    draw(true).catch((error) => T.toast(T.sentence(error.message || error), "error"));
  }

  await draw(true);
  M.stagger(root.querySelectorAll(".stack > .card, .scr-row > .card"), { step: 50 });
  ctx.every(15, () => { if (date === T.isoDate(new Date())) draw().catch(() => {}); });
  ctx.on("screen-time.day-changed", () => draw().catch(() => {}));
}

