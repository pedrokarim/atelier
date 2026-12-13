/* --- Widgets ------------------------------------------------------------

  Rendus une fois, puis seules les valeurs changent : `ctx.state` garde le
  gabarit d'un rafraîchissement à l'autre. Un gabarit est refait quand son
  état change (mesure en attente, carte absente…). Les courbes ont leur
  boucle d'animation, arrêtée dès que le widget quitte la page.
*/

function mount(el, ctx, key, html, setup) {
  const state = ctx.state;
  if (state.key === key && state.root && state.root.isConnected) return state;
  if (state.stop) state.stop();
  (state.charts || []).forEach((chart) => chart.dispose());
  if (state.pulses) state.pulses.resize.disconnect();
  for (const name of Object.keys(state)) delete state[name];
  el.innerHTML = html;
  state.key = key;
  state.root = el.firstElementChild;
  if (setup) setup(state);
  return state;
}

/* Une courbe bord à bord : elle déborde dans la marge du widget. */
function bleed(el, root) {
  const frame = el.closest(".widget");
  if (!frame) return;
  const box = getComputedStyle(frame);
  root.style.setProperty("--perf-bx", box.paddingRight);
  root.style.setProperty("--perf-bb", box.paddingBottom);
}

function chartLoop(state) {
  const stop = motion.loop((now) => {
    if (!state.root.isConnected) {
      stop();
      return;
    }
    state.charts.forEach((chart) => chart.frame(now));
  }, 33);
  return stop;
}

/* Le relevé n'existe pas encore : les mesures démarrent à la première demande. */
function waiting(el, ctx) {
  mount(el, ctx, "waiting", `<div class="perf-empty">${T.orb("listening", 20)}<p>Première mesure en cours…</p></div>`);
}

function emptyWidget(el, ctx, iconName, text) {
  mount(el, ctx, `empty:${text}`, `<div class="perf-empty sleep">${T.icon(iconName, 24)}<p>${T.escape(text)}</p></div>`);
}

/* Ligne du bas : le premier point qui freine, ou « Rien ne freine ». */
function brakeLine(node, brakes) {
  const info = brakes.length ? brakeInfo(brakes[0]) : null;
  const text = info ? info.short + (brakes.length > 1 ? ` (+${brakes.length - 1})` : "") : "Rien ne freine";
  const tone = info ? toneName(brakes[0].tone) : "is-ok";
  if (node.dataset.text === `${tone}|${text}`) return;
  const changed = node.dataset.text != null;
  node.dataset.text = `${tone}|${text}`;
  node.className = `perf-w-line ${tone}`;
  node.title = info ? info.title : "";
  node.innerHTML = `${T.icon(info ? toneIcon(brakes[0].tone) : "check", 14)}<span>${T.escape(text)}</span>`;
  if (changed) motion.enter(node, "rise");
}

const GPU_BRAKES = ["power-cap", "thermal", "power-brake", "hw-slowdown", "driver"];

