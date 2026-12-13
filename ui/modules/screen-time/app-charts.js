/* --- Graphiques de la fiche d'une application ---------------------------- */

/* Rectangle à extrémité arrondie côté données, carré côté ligne de base. */
function columnPath(x, y, width, height, radius = 4) {
  if (height <= 0) return "";
  const r = Math.min(radius, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

function niceMax(value) {
  // Graduations rondes en minutes ou en heures.
  const steps = [300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600, 28800, 36000, 43200, 57600, 86400];
  for (const step of steps) if (value <= step) return step;
  return Math.ceil(value / 3600) * 3600;
}

function tickLabel(seconds) {
  if (seconds === 0) return "0";
  if (seconds < 3600) return `${Math.round(seconds / 60)}${NB}min`;
  return `${+(seconds / 3600).toFixed(1)}${NB}h`.replace(".", ",");
}

/*
  Histogramme en colonnes de la fiche. `bars` : [{ value, label, tip,
  onClick, dim }]. Une seule série, une seule couleur.
*/
function columnChart(container, bars, options = {}) {
  const width = options.width || 720;
  const height = options.height || 190;
  const padLeft = 40;
  const padBottom = 22;
  const padTop = 10;
  const plotWidth = width - padLeft;
  const plotHeight = height - padTop - padBottom;
  const max = niceMax(Math.max(1, ...bars.map((bar) => bar.value)));
  const slot = plotWidth / bars.length;
  const barWidth = Math.min(24, Math.max(3, slot - 2 - Math.min(10, slot * 0.28)));
  const y = (value) => padTop + plotHeight - (value / max) * plotHeight;

  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${T.escape(options.label || "")}">`;
  for (const fraction of [0.5, 1]) {
    const value = max * fraction;
    svg += `<line class="gridline" x1="${padLeft}" x2="${width}" y1="${y(value)}" y2="${y(value)}"/>`;
    svg += `<text class="tick" x="${padLeft - 8}" y="${y(value) + 3.5}" text-anchor="end">${tickLabel(value)}</text>`;
  }
  bars.forEach((bar, index) => {
    const x = padLeft + index * slot + (slot - barWidth) / 2;
    const top = y(bar.value);
    svg += `<g class="slot" data-index="${index}">`;
    svg += `<rect class="hit${bar.onClick ? " clickable" : ""}" x="${padLeft + index * slot}" y="${padTop}" width="${slot}" height="${plotHeight + padBottom}"/>`;
    if (bar.value > 0) svg += `<path class="mark${bar.dim ? " dim" : ""}" d="${columnPath(x, top, barWidth, padTop + plotHeight - top)}" style="fill:var(--mod)"/>`;
    if (bar.label) svg += `<text class="tick" x="${x + barWidth / 2}" y="${height - 6}" text-anchor="middle">${T.escape(bar.label)}</text>`;
    svg += "</g>";
  });
  svg += `<line class="baseline" x1="${padLeft}" x2="${width}" y1="${padTop + plotHeight + 0.5}" y2="${padTop + plotHeight + 0.5}"/></svg>`;
  container.innerHTML = `<div class="chart">${svg}</div>`;

  container.querySelectorAll(".slot").forEach((group) => {
    const bar = bars[Number(group.dataset.index)];
    if (bar.tip) T.tip(group, bar.tip);
    if (bar.onClick) group.addEventListener("click", bar.onClick);
  });
}

function stateLabel(state) {
  return {
    ok: `${T.icon("check", 13)}Dans le budget`,
    soon: `${T.icon("alert", 13)}Bientôt atteint`,
    over: `${T.icon("ban", 13)}Dépassé`,
  }[state];
}

function metricLabel(metric) {
  return metric === "open" ? "lancée" : "au premier plan";
}

function actionLabel(action) {
  return action === "close" ? "Fermer l’application" : "Prévenir";
}

function budgetMeter(status) {
  const ratio = Math.min(1, status.used / Math.max(1, status.limit));
  return `<div class="meter ${status.state}"><div class="meter-fill" style="width:${ratio * 100}%"></div></div>`;
}

