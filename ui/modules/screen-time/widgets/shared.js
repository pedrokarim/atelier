/* --- Widgets ------------------------------------------------------------- */

/*
  Petite mention à droite du titre d'un widget (« Aujourd'hui »,
  « 63 h au total »).
  shortcut: posée dans l'en-tête du cadre, que le noyau construit ; à remplacer par une option du noyau quand elle existera.
*/
function headMeta(el, text) {
  const head = el.closest(".widget")?.querySelector(".widget-head");
  if (!head) return;
  let meta = head.querySelector(".scr-w-meta");
  if (!meta) {
    meta = document.createElement("span");
    meta.className = "scr-w-meta";
    head.insertBefore(meta, head.querySelector(".widget-menu"));
  }
  meta.textContent = text;
  meta.title = text;
}

/* Hauteur disponible d'un widget, mesurée ; à défaut, celle de sa taille. */
function bodyHeight(el, size) {
  return el.clientHeight || { s: 120, m: 120, l: 332, w: 120 }[size] || 120;
}

/* Cadran des 24 heures : 24 arcs, la longueur de chacun suit le temps de l'heure. */
const DIAL_R = 116;
const DIAL_STEP = (Math.PI * 2) / 24;
const DIAL_GAP = 0.07;

function polar(angle, radius) {
  return [150 + radius * Math.sin(angle), 150 - radius * Math.cos(angle)];
}

function arc(a0, a1, radius) {
  const [x0, y0] = polar(a0, radius);
  const [x1, y1] = polar(a1, radius);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function dialSvg(labels) {
  let html = "";
  for (let hour = 0; hour < 24; hour++) {
    html += `<g class="scr-dial-hour" data-hour="${hour}"><path class="scr-dial-seg track" d="${arc(hour * DIAL_STEP + DIAL_GAP, (hour + 1) * DIAL_STEP - DIAL_GAP, DIAL_R)}" /><path class="scr-dial-seg value" d="" /></g>`;
  }
  if (labels) {
    for (let hour = 0; hour < 24; hour++) {
      const [x0, y0] = polar(hour * DIAL_STEP, 96);
      const [x1, y1] = polar(hour * DIAL_STEP, hour % 6 ? 99 : 102);
      html += `<line class="scr-dial-tick" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" />`;
      if (hour % 6 === 0) {
        const [lx, ly] = polar(hour * DIAL_STEP, 143);
        html += `<text class="scr-dial-label" x="${lx}" y="${ly}">${hour}${NB}h</text>`;
      }
    }
  }
  html += `<g class="scr-dial-now" style="transform:rotate(0deg)"><circle cx="150" cy="${150 - DIAL_R}" r="6" /></g>`;
  return `<svg viewBox="${labels ? "0 0 300 300" : "24 24 252 252"}" aria-hidden="true">${html}</svg>`;
}

function chipHtml(app) {
  const name = T.escape(appName(app.key));
  return `<div class="scr-chip" data-key="${T.escape(app.key)}" title="${name}${NB}: ${T.duration(app.active)}">${appIcon(app.key)}<span class="name">${name}</span><b>${T.duration(app.active)}</b></div>`;
}

