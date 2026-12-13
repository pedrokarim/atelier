/* --- Widgets ----------------------------------------------------------- */

/*
  Mémoire : une jauge en demi-cercle à graduations, l'aiguille sur la part
  occupée. En moyen, la répartition à côté. Le gabarit est écrit au premier
  rendu ; les suivants ne bougent que l'aiguille, les graduations et les
  nombres.
*/
const GAUGE_TICKS = 41;

function gaugeSvg() {
  const cx = 110;
  const cy = 110;
  let html = "";
  for (let index = 0; index < GAUGE_TICKS; index += 1) {
    const angle = ((-90 + (180 * index) / (GAUGE_TICKS - 1)) * Math.PI) / 180;
    const outer = index % 10 === 0 ? 104 : 100;
    html += `<line class="gt" x1="${(cx + 88 * Math.sin(angle)).toFixed(2)}" y1="${(cy - 88 * Math.cos(angle)).toFixed(2)}" x2="${(cx + outer * Math.sin(angle)).toFixed(2)}" y2="${(cy - outer * Math.cos(angle)).toFixed(2)}" />`;
  }
  html += `<line class="needle" x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - 74}" style="transform:rotate(-90deg)" /><circle class="pivot" cx="${cx}" cy="${cy}" r="4" />`;
  return `<svg viewBox="0 0 220 116" aria-hidden="true">${html}</svg>`;
}

