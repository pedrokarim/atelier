/* --- Graphiques de la fiche d'une application ---------------------------- */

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

/* L'histogramme commun, gradué en durées. */
const columnChart = (container, bars, options = {}) =>
  T.columnChart(container, bars, { niceMax, tick: tickLabel, ...options });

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

