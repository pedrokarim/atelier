/* --- Page : historique --------------------------------------------------- */

async function renderHistory(root, ctx) {
  root.classList.add("scr-page");
  let period = [7, 30, 90].includes(Number(ctx.params.days)) ? Number(ctx.params.days) : 7;
  const today = T.isoDate(new Date());
  const weekdayOf = (iso) => (T.parseDate(iso).getDay() + 6) % 7;
  // Le calendrier commence le lundi d'il y a douze semaines.
  const calendarDays = 12 * 7 + weekdayOf(today) + 1;
  let range = null;
  let sequence = 0;

  const calendar = await ctx.request("range", { days: calendarDays });
  const totals = new Map(calendar.days.map((entry) => [entry.date, entry.total]));

  root.innerHTML = pageHead("Historique", "Le temps au premier plan, jour après jour.", `
    <div class="segmented" id="period" role="group" aria-label="Période">
      ${[7, 30, 90].map((value) => `<button type="button" data-days="${value}" aria-pressed="${value === period}">${value}${NB}jours</button>`).join("")}
    </div>`) + `
    <div class="stack">
      <section class="card" aria-label="Résumé de la période">
        <div class="scr-summary">
          <div class="scr-stat">
            <div class="scr-stat-label" id="totalLabel"></div>
            <div class="scr-big" id="total"></div>
            <div class="scr-stat-sub" id="totalSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Moyenne par jour</div>
            <div class="scr-big" id="average"></div>
            <div class="scr-stat-sub" id="averageSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Période précédente</div>
            <div class="scr-big" id="previous"></div>
            <div class="scr-stat-sub" id="previousSub"></div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="scr-card-head"><h2 class="card-title">Par jour</h2><span class="scr-meta scr-avg-legend"><i></i>moyenne <b id="avgText"></b></span></div>
        ${chartHtml({ id: "daily", yLabels: [] })}
      </section>

      <section class="card">
        <div class="scr-card-head"><h2 class="card-title">Calendrier</h2><span class="scr-meta">13 dernières semaines</span></div>
        <div class="scr-cal" id="cal"></div>
        <div class="scr-cal-legend" id="calLegend"></div>
      </section>

      <section class="card">
        <div class="scr-card-head"><h2 class="card-title">Applications les plus utilisées</h2><span class="scr-meta" id="rankMeta"></span></div>
        <div class="scr-ranks" id="ranking"></div>
        <div class="empty" id="rankEmpty" hidden>${T.icon("chart", 26)}Pas encore d’historique sur cette période.</div>
      </section>
    </div>`;

  const $ = (selector) => root.querySelector(selector);
  const bars = $("#daily");
  const plot = bars.parentElement;
  plot.insertAdjacentHTML("beforeend", '<div class="scr-avg-line" id="avgLine"></div>');
  const yAxis = root.querySelector(".scr-y");
  const xAxis = root.querySelector(".scr-x");

  /* --- Calendrier, posé une fois ----------------------------------------- */
  const calendarMax = Math.max(0, ...calendar.days.map((entry) => entry.total));
  const level = (total) => (!total || !calendarMax ? 0 : Math.max(1, Math.min(4, Math.ceil((total / calendarMax) * 4))));
  {
    let html = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."]
      .map((label, row) => `<span class="scr-cal-wd" style="grid-row:${row + 2}">${label}</span>`).join("");
    // Le mois au-dessus de la semaine qui contient son premier jour ; chaque
    // étiquette s'étend sur trois semaines, et celle du début s'efface si le
    // mois suivant commence moins de trois semaines plus loin.
    const months = [];
    let lastMonth = -1;
    for (let index = 0; index < calendar.days.length; index += 7) {
      const week = index / 7;
      const sunday = calendar.days[Math.min(calendar.days.length - 1, index + 6)];
      const shown = week === 0 ? T.parseDate(calendar.days[0].date) : T.parseDate(sunday.date);
      if (shown.getMonth() !== lastMonth) {
        lastMonth = shown.getMonth();
        months.push({ week, label: new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(shown) });
      }
    }
    months.forEach((month, index) => {
      const next = months[index + 1];
      if (next && next.week - month.week < 3) return;
      html += `<span class="scr-cal-month" style="grid-column:${month.week + 2} / span 3">${month.label}</span>`;
    });
    calendar.days.forEach((entry, index) => {
      const week = Math.floor(index / 7);
      const row = index % 7;
      html += `<span class="scr-cell l${level(entry.total)}${entry.date === today ? " today" : ""}" data-date="${entry.date}" style="grid-column:${week + 2};grid-row:${row + 2}"></span>`;
    });
    html += '<span class="scr-cal-head" title="Moyenne par jour de la semaine"><span class="long">Moyenne par jour de la semaine</span><span class="short">Moyenne</span></span>';
    html += Array.from({ length: 7 }, (_, row) => `<div class="scr-wd-avg" style="grid-row:${row + 2}"><span class="scr-wd-track"><i></i></span><span class="scr-wd-value"></span></div>`).join("");
    $("#cal").innerHTML = html;
    $("#calLegend").innerHTML = `<span>0${NB}h</span>${[0, 1, 2, 3, 4].map((value) => `<i class="scr-cell l${value}"></i>`).join("")}<span>${calendarMax ? T.duration(calendarMax) : `1${NB}h`}</span><span class="note">Cliquez sur un jour pour l’ouvrir</span>`;
  }

  /* --- Classement ----------------------------------------------------------- */
  const ranking = $("#ranking");
  const rankRows = new Map();
  M.trail(ranking, ".scr-rk");
  onActivate(ranking, ".scr-rk", (row) => ctx.navigate("apps", { key: row.dataset.key }));

  function fillSummary() {
    $("#totalLabel").textContent = `Total sur ${period}${NB}jours`;
    bigDuration($("#total"), range.total);
    const first = range.days[0].date;
    const last = range.days[range.days.length - 1].date;
    setSub($("#totalSub"), `Du ${T.dateLabel(first, "short")} au ${T.dateLabel(last, "short")}`);
    bigDuration($("#average"), range.average);
    setSub($("#averageSub"), range.recordedDays
      ? `Sur ${plural(range.recordedDays, "jour")} enregistré${range.recordedDays > 1 ? "s" : ""}`
      : "Aucun jour enregistré");
    bigDuration($("#previous"), range.previousTotal);
    const delta = range.total ? deltaHtml(range.total, range.previousTotal) : null;
    setSub($("#previousSub"), delta ? `${delta} sur les ${period}${NB}derniers jours` : "Pas de comparaison possible");
  }

  function fillBars(rebuild) {
    const n = range.days.length;
    const max = niceMax(Math.max(3600, range.average, ...range.days.map((entry) => entry.total)));
    yAxis.innerHTML = `<span style="top:0">${tickLabel(max)}</span><span style="top:50%">${tickLabel(max / 2)}</span>`;
    if (rebuild) {
      bars.style.setProperty("--scr-n", n);
      bars.style.setProperty("--scr-gap", n <= 7 ? "24px" : n <= 30 ? "6px" : "2px");
      bars.style.setProperty("--scr-r", n <= 7 ? "8px" : n <= 30 ? "4px" : "2px");
      bars.innerHTML = range.days.map((entry, index) => `<div class="scr-bar clickable${index === n - 1 ? " strong" : ""}" data-date="${entry.date}"><i></i></div>`).join("");
    }
    const columns = bars.querySelectorAll(".scr-bar i");
    const apply = () => columns.forEach((column, index) => {
      column.style.transitionDelay = rebuild ? `${Math.round((index * 420) / n)}ms` : "0ms";
      column.style.height = `${(range.days[index].total / max) * 100}%`;
    });
    if (rebuild && !M.still()) requestAnimationFrame(() => requestAnimationFrame(apply));
    else apply();

    const line = $("#avgLine");
    line.style.bottom = `${(range.average / max) * 100}%`;
    line.style.opacity = range.average ? 1 : 0;
    M.tween($("#avgText"), range.average, { format: T.duration, duration: 700 });
    const hadEmpty = plot.querySelector(".scr-chart-empty");
    if (range.total) hadEmpty?.remove();
    else if (!hadEmpty) {
      plot.insertAdjacentHTML("beforeend", '<div class="scr-chart-empty">Aucun jour enregistré sur cette période.</div>');
      M.enter(plot.lastElementChild, "fade");
    }

    // Étiquettes : chaque jour sur 7 jours, sinon tous les 5 ou 15 jours en partant d'aujourd'hui.
    const every = n <= 7 ? 1 : n <= 30 ? 5 : 15;
    xAxis.innerHTML = range.days.map((entry, index) => {
      if ((n - 1 - index) % every) return "";
      const date = T.parseDate(entry.date);
      const text = n <= 7 ? `${T.dateLabel(entry.date, "weekday")} ${date.getDate()}` : T.dateLabel(entry.date, "short");
      const end = n > 7 && index === n - 1;
      const position = end ? 100 : ((index + 0.5) / n) * 100;
      return `<span class="${end ? "end " : ""}${index === n - 1 ? "now" : ""}" style="left:${position}%">${text}</span>`;
    }).join("");
  }

  function fillCalendar() {
    const start = range.days[0].date;
    root.querySelectorAll(".scr-cell[data-date]").forEach((cell) => {
      const out = cell.dataset.date < start;
      cell.style.transitionDelay = M.still() ? "" : `${Math.min(500, Math.round((T.parseDate(today) - T.parseDate(cell.dataset.date)) / 86400000) * 5)}ms`;
      cell.classList.toggle("out", out);
    });
    // Moyenne de chaque jour de la semaine, sur les jours enregistrés de la période.
    const sums = Array(7).fill(0);
    const counts = Array(7).fill(0);
    for (const entry of range.days) {
      if (!entry.total) continue;
      const row = weekdayOf(entry.date);
      sums[row] += entry.total;
      counts[row] += 1;
    }
    const averages = sums.map((sum, row) => (counts[row] ? sum / counts[row] : 0));
    const max = Math.max(1, ...averages);
    root.querySelectorAll(".scr-wd-avg").forEach((row, index) => {
      row.querySelector("i").style.width = `${(averages[index] / max) * 100}%`;
      M.tween(row.querySelector(".scr-wd-value"), averages[index], { format: (value) => (value ? T.duration(value) : "–"), duration: 800 });
    });
  }

  function fillRanking() {
    const apps = range.apps.filter((app) => app.active > 0).slice(0, 15);
    const wanted = new Set(apps.map((app) => app.key));
    const before = [...ranking.querySelectorAll(".scr-rk:not([hidden])")];
    const entering = [];
    M.ghost(before.filter((row) => !wanted.has(row.dataset.key)));
    M.reorder(before.filter((row) => wanted.has(row.dataset.key)), () => {
      for (const row of ranking.querySelectorAll(".scr-rk")) row.hidden = !wanted.has(row.dataset.key);
      for (const app of apps) {
        let row = rankRows.get(app.key);
        if (!row) {
          ranking.insertAdjacentHTML("beforeend", `<div class="scr-rk" data-key="${T.escape(app.key)}" role="button" tabindex="0" hidden>
            <span class="scr-rk-pos"></span>${appIcon(app.key)}
            <span class="scr-rk-main"><span class="scr-rk-name" title="${T.escape(appName(app.key))}">${T.escape(appName(app.key))}</span><span class="scr-rk-note"></span></span>
            <span class="scr-track"><i></i></span><span class="scr-rk-time"></span>
          </div>`);
          row = ranking.lastElementChild;
          rankRows.set(app.key, row);
        }
        if (row.hidden) entering.push(row);
        row.hidden = false;
        ranking.appendChild(row);
      }
    });
    M.stagger(entering, { step: 30 });
    const max = Math.max(1, ...apps.map((app) => app.active));
    apps.forEach((app, index) => {
      const row = rankRows.get(app.key);
      row.querySelector(".scr-rk-pos").textContent = index + 1;
      const note = `${plural(app.days, "jour")}, ${T.duration(app.active / Math.max(1, app.days))} par jour d’usage`;
      const noteNode = row.querySelector(".scr-rk-note");
      noteNode.textContent = note;
      noteNode.title = note;
      row.querySelector(".scr-track i").style.width = `${(app.active / max) * 100}%`;
      M.tween(row.querySelector(".scr-rk-time"), app.active, { format: T.duration, duration: 800 });
    });
    const empty = $("#rankEmpty");
    if (empty.hidden && !apps.length && before.length) M.enter(empty, "rise");
    empty.hidden = apps.length > 0;
    $("#rankMeta").textContent = `Sur ${period}${NB}jours`;
  }

  /* --- Survol partagé : un jour s'allume dans les colonnes et dans le calendrier. */
  const dayTip = (event) => {
    const item = event.target.closest("[data-date]");
    if (!item || item.closest(".scr-cal-legend")) return "";
    const date = item.dataset.date;
    const total = totals.get(date) || 0;
    const title = T.capitalize(T.dateLabel(date));
    if (!total) return `<div class="tooltip-title">${title}</div><div class="tooltip-row"><span class="grow">Pas d’enregistrement ce jour-là</span></div>`;
    const delta = T.delta(total, range ? range.average : 0);
    return `<div class="tooltip-title">${title}</div>
      <div class="tooltip-row"><span class="grow">Temps d’écran</span><b>${T.duration(total)}</b></div>
      ${delta ? `<div class="tooltip-row"><span class="grow">Par rapport à la moyenne</span><b>${delta.text}</b></div>` : ""}
      <div class="tooltip-row"><span class="grow">Cliquer pour ouvrir la journée</span></div>`;
  };
  const highlight = (date) => {
    bars.classList.toggle("hovering", Boolean(date && bars.querySelector(`[data-date="${date}"]`)));
    root.querySelectorAll(".scr-bar.hl, .scr-cell.hl").forEach((node) => node.classList.remove("hl"));
    if (date) root.querySelectorAll(`.scr-bar[data-date="${date}"], .scr-cell[data-date="${date}"]`).forEach((node) => node.classList.add("hl"));
  };
  for (const zone of [bars, $("#cal")]) {
    T.tip(zone, dayTip);
    zone.addEventListener("mouseover", (event) => highlight(event.target.closest("[data-date]")?.dataset.date));
    zone.addEventListener("mouseleave", () => highlight(null));
    zone.addEventListener("click", (event) => {
      const item = event.target.closest("[data-date]");
      if (item) ctx.navigate("today", { date: item.dataset.date });
    });
  }

  async function draw(rebuild) {
    const ticket = ++sequence;
    const next = await ctx.request("range", { days: period });
    await ensureCatalog(ctx.request, next.catalogVersion);
    if (ticket !== sequence) return;
    range = next;
    for (const entry of range.days) totals.set(entry.date, entry.total);
    fillSummary();
    fillBars(rebuild);
    fillCalendar();
    fillRanking();
  }

  root.querySelectorAll("#period button").forEach((button) => button.addEventListener("click", () => {
    const value = Number(button.dataset.days);
    if (value === period) return;
    period = value;
    root.querySelectorAll("#period button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    draw(true).catch((error) => T.toast(T.sentence(error.message || error), "error"));
  }));

  await draw(true);
  M.stagger(root.querySelectorAll(".stack > .card"), { step: 50 });
  if (!M.still()) {
    root.querySelectorAll(".scr-cal .scr-cell[data-date]").forEach((cell, index) => cell.animate(
      [{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "none" }],
      { duration: 420, delay: 200 + Math.floor(index / 7) * 35 + (index % 7) * 12, easing: M.token("--ease-out"), fill: "backwards" },
    ));
  }
}

