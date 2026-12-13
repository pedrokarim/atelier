/* --- Gabarits partagés --------------------------------------------------- */

function metricHtml(key, label, unitText = "", { track = true, marks = [], trackTitle = "" } = {}) {
  return `<div class="perf-metric" data-metric="${key}">
    <div class="perf-m-label" title="${T.escape(label)}">${T.escape(label)}</div>
    <div class="perf-m-value"><span class="perf-num"></span><small>${unitText}</small></div>
    ${track ? `<div class="perf-m-track"${trackTitle ? ` title="${T.escape(trackTitle)}"` : ""}><i></i>${marks.map((mark) => `<span class="perf-mark" style="left:${mark}%"></span>`).join("")}</div>` : ""}
    <div class="perf-m-sub"></div>
  </div>`;
}

/* Met à jour un indicateur. `value` : texte du nombre, ou null. */
function setMetric(scope, key, { value, unit, track, sub, tone = "" }) {
  const box = scope.querySelector(`[data-metric="${key}"]`);
  if (!box) return;
  rollTo(box.querySelector(".perf-num"), value);
  const unitNode = box.querySelector(".perf-m-value small");
  if (unit != null) unitNode.textContent = unit;
  unitNode.hidden = value == null;
  const bar = box.querySelector(".perf-m-track > i");
  if (bar) bar.style.width = `${track == null ? 0 : Math.max(0, Math.min(100, track))}%`;
  if (sub !== undefined) {
    const node = box.querySelector(".perf-m-sub");
    if (node.textContent !== (sub || "")) {
      node.textContent = sub || "";
      node.title = sub || "";
    }
  }
  setTone(box, tone);
}

function chartHtml(key, title, { legend = "", plot = "perf-plot" } = {}) {
  return `<div class="perf-chart">
    <div class="perf-chart-head"><span title="${T.escape(title)}">${T.escape(title)}</span><b data-head="${key}"></b></div>
    <div class="${plot}" data-chart="${key}"></div>
    ${legend}
  </div>`;
}

function legendHtml(main, limit) {
  return `<div class="perf-legend"><span><i></i>${T.escape(main)}</span><span><i class="dashed"></i>${T.escape(limit)}</span></div>`;
}

function emptyHtml(iconName, text, extra = "") {
  return `<div class="perf-empty ${extra}">${T.icon(iconName, 28)}<p>${text}</p></div>`;
}

function demoHtml() {
  return `<section class="card perf-demo" hidden>${T.icon("info", 16)}<span>Mode démonstration${NB}: les mesures sont fictives.</span></section>`;
}

/* Une page : ses courbes, sa boucle d'animation (arrêtée avec la page). */
function createView(root, ctx) {
  const view = {
    root,
    charts: [],
    part: (name) => root.querySelector(`[data-part="${name}"]`),
  };
  ctx.onCleanup(motion.loop((now) => {
    for (const chart of view.charts) chart.frame(now);
  }, 33));
  ctx.onCleanup(() => {
    view.charts.forEach((chart) => chart.dispose());
    T.hideTooltip();
  });
  return view;
}

function addChart(view, scope, key, options) {
  const chart = new LiveChart(scope.querySelector(`[data-chart="${key}"]`), options);
  view.charts.push(chart);
  return chart;
}

/*
  Contenu d'une carte selon son état (carte présente, endormie, absente…) :
  réécrit seulement quand l'état change, puis mis à jour sur place.
*/
function setMode(view, card, mode, html, setup) {
  const body = card.querySelector(".perf-body");
  if (body.dataset.mode === mode) return body;
  const before = body.dataset.mode;
  view.charts = view.charts.filter((chart) => {
    if (!body.contains(chart.host)) return true;
    chart.dispose();
    return false;
  });
  body.innerHTML = html;
  body.dataset.mode = mode;
  if (setup) setup(body);
  if (before) motion.enter(body, "fade");
  return body;
}

/* Première mesure : la page attend, puis ses cartes montent l'une après l'autre. */
function reveal(view) {
  const wait = view.root.querySelector(".perf-wait");
  const content = view.root.querySelector(".perf-content");
  if (!content.hidden) return;
  wait.hidden = true;
  content.hidden = false;
  motion.stagger([...content.querySelectorAll(":scope > .card:not([hidden]), :scope > .perf-duo > .card")], { step: 50 });
}

