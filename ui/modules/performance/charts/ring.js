/* --- Anneau de charge (Matériel) -----------------------------------------
   270° de graduations qui s'allument une à une jusqu'à la valeur. */
function ringSvg() {
  const count = 37;
  let html = "";
  for (let i = 0; i < count; i += 1) {
    const a = ((-135 + (270 * i) / (count - 1)) * Math.PI) / 180;
    html += `<line class="perf-rt" x1="${(44 + 33 * Math.sin(a)).toFixed(1)}" y1="${(44 - 33 * Math.cos(a)).toFixed(1)}" x2="${(44 + 42 * Math.sin(a)).toFixed(1)}" y2="${(44 - 42 * Math.cos(a)).toFixed(1)}" />`;
  }
  return `<svg class="perf-ring" viewBox="0 0 88 88" aria-hidden="true">${html}</svg>`;
}

function setRing(svg, value) {
  const ticks = [...svg.querySelectorAll(".perf-rt")];
  const lit = Math.round((Math.min(100, Math.max(0, value)) / 100) * (ticks.length - 1));
  const was = Number(svg.dataset.lit ?? -1);
  svg.dataset.lit = lit;
  ticks.forEach((tick, index) => {
    const on = index <= lit && value > 0;
    if (tick.classList.contains("on") === on) return;
    // Les graduations s'allument ou s'éteignent dans le sens de la valeur.
    const delay = motion.still() ? 0 : Math.abs(index - (on ? Math.max(was, 0) : lit)) * 14;
    setTimeout(() => tick.classList.toggle("on", on), delay);
  });
}

