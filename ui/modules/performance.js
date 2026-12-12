/*
  Module « Performances », moitié page : ce qui freine l'ordinateur pendant
  un jeu, mesuré chaque seconde. Les relevés viennent de la moitié Rust
  (`src/modules/performance`).
*/

const MODULE = "performance";
const T = Atelier;
const NB = T.NBSP;
const { bytes, percent, sentence, pageHead } = T;

/* --- Styles propres au module ------------------------------------------ */

const style = document.createElement("style");
style.textContent = `
.perf-brakes { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.perf-brake { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 10px; align-items: start; padding: 11px 12px; border-radius: var(--radius); background: var(--surface-2); }
.perf-brake .state { margin-top: 1px; }
.perf-brake-title { font-weight: 650; font-size: 12.5px; }
.perf-brake-detail { color: var(--text-2); font-size: 12px; }

.perf-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 14px; }
.perf-stats > div { min-width: 0; }
.perf-stats .stat-value.soon { color: var(--warning-text); }
.perf-stats .stat-value.over { color: var(--critical-text); }
.perf-limit-note { display: flex; align-items: center; gap: 8px; margin-top: 14px; color: var(--text-2); font-size: 12.5px; }
.perf-limit-note .state { flex: none; }

.perf-charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 18px; margin-top: 18px; }
.perf-charts > div { min-width: 0; }
.perf-chart-head { display: flex; align-items: baseline; gap: 8px; min-width: 0; margin-bottom: 6px; font-size: 12px; color: var(--text-2); }
.perf-chart-head .spacer { flex: 1; }
.perf-chart-head .value { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.perf-chart-legend { margin-top: 6px; }
.perf-plot { position: relative; height: 120px; }
.perf-plot.small { height: 100%; min-height: 0; }
.perf-plot svg { display: block; }
.perf-line { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.perf-area { fill: var(--accent-wash); }
.perf-limit { fill: none; stroke: var(--text-2); stroke-width: 1.5; stroke-dasharray: 4 3; }
.perf-cross { stroke: var(--axis); stroke-width: 1; }
.perf-dot { fill: var(--accent); stroke: var(--surface); stroke-width: 2; }
.perf-swatch-limit { width: 14px; height: 0; border-top: 1.5px dashed var(--text-2); }

.perf-rows { display: grid; grid-template-columns: minmax(0, 1fr); }
.perf-row { display: grid; grid-template-columns: minmax(0, 1fr) 110px 90px 90px; gap: 12px; align-items: center; min-height: 40px; padding: 4px 0; border-top: 1px solid var(--border); font-size: 12.5px; }
.perf-row:first-child { border-top: 0; }
.perf-row.head { min-height: 26px; color: var(--muted); font-size: 11.5px; font-weight: 650; }
.perf-row .n { min-width: 0; color: var(--text-2); font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.perf-row .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-row .meter { width: 100%; }

.perf-adapters { display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; }
.perf-adapter-head { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.perf-adapter-head .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
.perf-adapter-head .badge { flex: none; }
.perf-adapter-head .spacer { flex: 1; }
.perf-adapter-head .value { flex: none; color: var(--text-2); font-variant-numeric: tabular-nums; }
.perf-adapter-meta { margin-top: 2px; color: var(--muted); font-size: 11.5px; overflow-wrap: anywhere; }
.perf-adapter .meter { margin-top: 10px; }
.perf-adapter .rank { margin-top: 12px; }

.perf-facts { display: grid; grid-template-columns: minmax(0, 1fr); }
.perf-fact { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, max-content); gap: 14px; align-items: center; min-height: 42px; padding: 6px 0; border-top: 1px solid var(--border); }
.perf-fact:first-child { border-top: 0; }
.perf-fact-label { min-width: 0; }
.perf-fact-label .name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; font-size: 12.5px; }
.perf-fact-sub { overflow: hidden; color: var(--muted); font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.perf-fact-value { min-width: 0; font-variant-numeric: tabular-nums; font-size: 12.5px; text-align: right; overflow-wrap: anywhere; }
.perf-fact-value .state { display: flex; justify-content: flex-end; }
.perf-fact-value .state svg { flex: none; }

.perf-host { display: flex; gap: 8px; align-items: center; margin-top: 6px; }
.perf-host .input { flex: 1; min-width: 0; max-width: 320px; }
.perf-note { display: flex; align-items: center; gap: 10px; color: var(--text-2); font-size: 12.5px; }
.perf-note svg { flex: none; color: var(--accent); }

/* Widgets. */
.perf-w-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.perf-w-stats.five { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; }
.perf-w-stats .stat-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; }
.perf-w-stats .stat-value { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.perf-w-stats.five .stat-value { font-size: 22px; }
.perf-w-stats .stat-value.soon { color: var(--warning-text); }
.perf-w-stats .stat-value.over { color: var(--critical-text); }
.perf-w-chart { flex: 1; min-height: 0; margin-top: 10px; }
.perf-w-line { display: flex; align-items: center; gap: 6px; min-width: 0; margin-top: auto; padding-top: 8px; font-size: 11.5px; }
.perf-w-line .text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-w-line.ok { color: var(--muted); }
.perf-w-line.soon { color: var(--warning-text); }
.perf-w-line.over { color: var(--critical-text); }
.perf-w-line svg { flex: none; }
.perf-w-brake { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 8px; align-items: center; font-size: 12.5px; cursor: pointer; }
.perf-w-brake .text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-w-brake .state { display: inline-grid; place-items: center; }
`;
document.head.appendChild(style);

/* --- Mise en forme ----------------------------------------------------- */

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

const unit = (text) => `<span class="unit">${text}</span>`;
const watts = (value) => `${integer.format(value)}${NB}W`;
const celsius = (value) => `${integer.format(value)}${NB}°C`;
const megahertz = (value) => `${integer.format(value)}${NB}MHz`;
const gigahertz = (mhz) => `${decimal.format(mhz / 1000)}${NB}GHz`;
const hertz = (value) => `${integer.format(value)}${NB}Hz`;
const millis = (value) => `${value < 10 ? decimal.format(value) : integer.format(value)}${NB}ms`;
const rate = (value) => `${bytes(value)}/s`;

function toneClass(tone) {
  return { critical: "over", warning: "soon" }[tone] || "ok";
}

function toneIcon(tone) {
  return tone === "info" ? "info" : "alert";
}

/* « Intel(R) UHD Graphics » → « Intel UHD Graphics ». */
function chipName(name) {
  return String(name || "").replace(/\((R|TM|C)\)/gi, "").replace(/\s+/g, " ").trim();
}

/* « Intel » pour la puce intégrée, « NVIDIA » pour la carte : de quoi s'y retrouver. */
function vendorName(vendor) {
  return { 0x10de: "NVIDIA", 0x8086: "Intel", 0x1002: "AMD" }[vendor] || "graphique";
}

function displayLabel(display) {
  return display.name || (display.internal ? "L’écran du portable" : "Écran sans nom");
}

/* « le 11 décembre à 13 h 03 ». */
function installedOn(ms) {
  const date = new Date(ms);
  const time = `${date.getHours()}${NB}h${NB}${String(date.getMinutes()).padStart(2, "0")}`;
  return `le ${dayFormat.format(date)} à ${time}`;
}

function since(ms) {
  return T.duration((Date.now() - ms) / 1000);
}

/* Raisons de ralentissement données par le pilote NVIDIA (masque de bits). */
const REASONS = [
  [0x1, "au repos"],
  [0x2, "fréquences imposées par une application"],
  [0x4, "limite de puissance"],
  [0x8, "ralentissement imposé par le matériel"],
  [0x10, "synchronisation avec une autre carte"],
  [0x20, "chaleur"],
  [0x40, "chaleur, protection matérielle"],
  [0x80, "alimentation insuffisante"],
  [0x100, "réglage de l’affichage"],
];

function reasonList(mask) {
  if (!mask) return [];
  const known = REASONS.filter(([bit]) => mask & bit).map(([, label]) => label);
  const rest = REASONS.reduce((left, [bit]) => left & ~bit, mask);
  if (rest) known.push("autre limite du pilote");
  return known;
}

function ratioClass(value, warn, alert) {
  if (value >= alert) return " over";
  if (value >= warn) return " soon";
  return "";
}

/* --- Ce qui freine ----------------------------------------------------- */

function pingTarget(data) {
  return data.gateway ? "la box" : data.target;
}

function brakeInfo(brake) {
  const d = brake.data;
  switch (brake.kind) {
    case "power-cap":
      return {
        title: `La carte graphique est bridée à ${watts(d.limit)}`,
        short: `Carte bridée à ${watts(d.limit)}`,
        detail: `Sa puissance normale est de ${watts(d.default)}. ${d.driverSinceBoot
          ? "Le pilote graphique a été mis à jour depuis le démarrage : redémarrez l’ordinateur."
          : "Vérifiez le mode de performances du logiciel du constructeur, et que le chargeur d’origine est branché."}`,
      };
    case "driver":
      return {
        title: `Le pilote ${vendorName(d.vendor)} attend un redémarrage`,
        short: "Pilote installé : redémarrer",
        detail: `Installé ${installedOn(d.installed)}, après le démarrage de Windows. Tant que l’ordinateur n’a pas redémarré, la carte peut rester bridée.`,
      };
    case "power-brake":
      return {
        title: "L’alimentation freine la carte graphique",
        short: "Alimentation insuffisante",
        detail: "La carte demande plus que ce que le chargeur fournit. Branchez le chargeur d’origine plutôt qu’un chargeur USB-C.",
      };
    case "thermal":
      return {
        title: `La carte graphique ralentit à cause de la chaleur${d.temperature ? ` (${celsius(d.temperature)})` : ""}`,
        short: `Carte trop chaude${d.temperature ? ` (${celsius(d.temperature)})` : ""}`,
        detail: "Poussez les ventilateurs dans le logiciel du constructeur et surélevez l’arrière du portable. Si rien n’y fait, il a besoin d’être dépoussiéré.",
      };
    case "hw-slowdown":
      return {
        title: "La carte graphique est ralentie par le matériel",
        short: "Carte ralentie",
        detail: "Le pilote signale que la carte se ralentit d’elle-même, le plus souvent parce qu’elle chauffe.",
      };
    case "integrated-busy": {
      const users = (d.processes || []).map((process) => `${process.name} (${percent(process.load)})`);
      return {
        title: `La puce ${chipName(d.name)} est saturée à ${percent(d.load)}`,
        short: "Puce intégrée saturée",
        detail: `Les images d’un jeu affiché sur l’écran du portable passent par elle avant d’apparaître.${users.length ? ` Elle sert surtout ${users.join(", ")}.` : ""} Réduire ces fenêtres pendant la partie la soulage.`,
      };
    }
    case "cpu-slow":
      return {
        title: `Le processeur tourne à ${percent(d.performance)} de sa fréquence de base`,
        short: "Processeur freiné",
        detail: `Il est occupé à ${percent(d.usage)} sans accélérer, souvent parce qu’il chauffe ou qu’un mode d’économie d’énergie le retient.`,
      };
    case "battery":
      return {
        title: `L’ordinateur est sur batterie${d.battery != null ? ` (${d.battery}${NB}%)` : ""}`,
        short: "Sur batterie",
        detail: "Sur batterie, la carte graphique et le processeur sont bridés exprès. Branchez le chargeur pour jouer.",
      };
    case "battery-saver":
      return {
        title: "L’économiseur de batterie est actif",
        short: "Économiseur de batterie",
        detail: "Windows réduit les performances pour tenir plus longtemps.",
      };
    case "power-scheme":
      return {
        title: `Le mode d’alimentation${d.scheme ? ` « ${d.scheme} »` : ""} économise l’énergie`,
        short: "Mode économie d’énergie",
        detail: "Choisissez un mode équilibré ou performant dans les options d’alimentation de Windows.",
      };
    case "ping": {
      const target = pingTarget(d);
      let title;
      let short;
      if (d.loss >= 0.05) {
        title = `${percent(d.loss * 100)} des pings vers ${target} restent sans réponse`;
        short = `Ping${NB}: ${percent(d.loss * 100)} perdus`;
      } else if (d.slow) {
        title = `Ping élevé vers ${target}${NB}: ${millis(d.average)} en moyenne`;
        short = `Ping${NB}: ${millis(d.average)}`;
      } else {
        title = `Le ping vers ${target} varie de ${millis(d.jitter)} d’une seconde à l’autre`;
        short = `Ping instable${NB}: ${millis(d.jitter)}`;
      }
      return {
        title,
        short,
        detail: d.gateway
          ? "La box est sur votre réseau : un ping lent ou des pertes viennent du Wi-Fi ou du câble, pas d’Internet."
          : "Mesuré sur les 30 dernières secondes.",
      };
    }
    case "disk":
      return {
        title: `${d.name ? `Le disque ${d.name}` : "Un disque"} travaille sans relâche (${percent(d.active)})`,
        short: "Disque occupé",
        detail: "Un chargement, une mise à jour ou une analyse antivirus : les jeux saccadent tant qu’il est occupé.",
      };
    case "refresh":
      return {
        title: `${displayLabel(d)} est réglé à ${hertz(d.refresh)} sur ${hertz(d.max)} possibles`,
        short: `${displayLabel(d)} à ${hertz(d.refresh)}`,
        detail: "À changer dans Paramètres, Système, Écran, Affichage avancé : « Choisir une fréquence d’actualisation ».",
      };
    default:
      return { title: brake.kind, short: brake.kind, detail: "" };
  }
}

function brakeRow(brake) {
  const info = brakeInfo(brake);
  return `<div class="perf-brake">
    <span class="state ${toneClass(brake.tone)}">${T.icon(toneIcon(brake.tone), 15)}</span>
    <div style="min-width:0"><div class="perf-brake-title">${T.escape(info.title)}</div><div class="perf-brake-detail">${T.escape(info.detail)}</div></div>
  </div>`;
}

/* --- Courbes ----------------------------------------------------------- */

function niceMax(value) {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= value);
  return step * magnitude;
}

/* « il y a 1 min 40 », pour l'infobulle et l'axe. */
function agoLabel(at, now) {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  return seconds < 2 ? "maintenant" : `il y a ${T.duration(seconds)}`;
}

/*
  Courbe sur les deux dernières minutes. `series` : [{ values, label, limit }],
  la première est la mesure (trait plein et aplat), les suivantes des
  plafonds dans la même unité (trait pointillé). Un seul axe. `format`
  écrit une valeur. Le dessin remplit son conteneur, mesuré en pixels, et se
  redessine quand il change de taille.
*/
const plotObserver = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const target = entry.target;
    if (!target.isConnected || !target.plotDraw) continue;
    const width = Math.round(target.clientWidth);
    const height = Math.round(target.clientHeight);
    const last = target.plotSize || {};
    if (width !== last.width || height !== last.height) target.plotDraw();
  }
});

/*
  La page se redessine chaque seconde sous une souris immobile : la position
  survolée est gardée par courbe (identifiant du conteneur), et l'infobulle
  suit la nouvelle valeur au lieu de rester figée sur l'ancien dessin.
*/
const hovered = new Map();

document.addEventListener("mousemove", (event) => {
  if (hovered.size && !(event.target instanceof Element && event.target.closest(".perf-plot"))) {
    hovered.clear();
    T.hideTooltip();
  }
});

function lineChart(container, times, series, options = {}) {
  container.plotDraw = () => drawLines(container, times, series, options);
  plotObserver.observe(container);
  container.plotDraw();
}

function drawLines(container, times, series, options) {
  const width = Math.round(container.clientWidth);
  const height = Math.round(container.clientHeight);
  container.plotSize = { width, height };
  if (width < 40 || height < 28) {
    container.innerHTML = "";
    return;
  }

  const axis = options.axis !== false && height >= 80;
  const padLeft = axis ? 44 : 0;
  const padBottom = axis ? 18 : 2;
  const padTop = 6;
  const plotWidth = width - padLeft;
  const plotHeight = height - padTop - padBottom;
  const all = series.flatMap((serie) => serie.values).filter((value) => value != null);
  const max = options.max || niceMax(Math.max(options.floor || 1, ...all));
  const count = times.length;
  const now = count ? times[count - 1] : Date.now();
  const x = (index) => padLeft + (count <= 1 ? plotWidth : (index / (count - 1)) * plotWidth);
  const y = (value) => padTop + plotHeight - (Math.min(value, max) / max) * plotHeight;

  const path = (values) => {
    let d = "";
    let open = false;
    values.forEach((value, index) => {
      if (value == null) { open = false; return; }
      d += `${open ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
      open = true;
    });
    return d;
  };

  let svg = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${T.escape(options.label || "")}" class="chart">`;
  if (axis) {
    for (const fraction of [0.5, 1]) {
      const value = max * fraction;
      svg += `<line class="gridline" x1="${padLeft}" x2="${width}" y1="${y(value)}" y2="${y(value)}"/>`;
      svg += `<text class="tick" x="${padLeft - 8}" y="${y(value) + 3.5}" text-anchor="end">${T.escape(options.tick ? options.tick(value) : integer.format(value))}</text>`;
    }
    if (count > 1) {
      svg += `<text class="tick" x="${padLeft}" y="${height - 4}">${T.escape(agoLabel(times[0], now))}</text>`;
      svg += `<text class="tick" x="${width}" y="${height - 4}" text-anchor="end">maintenant</text>`;
    }
  }

  const [main, ...limits] = series;
  if (main && count) {
    // L'aplat descend jusqu'à l'axe sous chaque morceau de courbe.
    let area = "";
    let start = null;
    main.values.forEach((value, index) => {
      const last = index === main.values.length - 1 || main.values[index + 1] == null;
      if (value == null) return;
      if (start === null) start = index;
      if (last) {
        const segment = main.values.slice(start, index + 1).map((v, offset) => `${x(start + offset).toFixed(1)},${y(v).toFixed(1)}`);
        area += `M${x(start).toFixed(1)},${padTop + plotHeight}L${segment.join("L")}L${x(index).toFixed(1)},${padTop + plotHeight}Z`;
        start = null;
      }
    });
    if (area) svg += `<path class="perf-area" d="${area}"/>`;
    for (const limit of limits) {
      const d = path(limit.values);
      if (d) svg += `<path class="perf-limit" d="${d}"/>`;
    }
    const d = path(main.values);
    if (d) svg += `<path class="perf-line" d="${d}"/>`;
  }
  svg += `<line class="baseline" x1="${padLeft}" x2="${width}" y1="${padTop + plotHeight + 0.5}" y2="${padTop + plotHeight + 0.5}"/>`;
  svg += `<line class="perf-cross" x1="0" x2="0" y1="${padTop}" y2="${padTop + plotHeight}" visibility="hidden"/>`;
  svg += `<circle class="perf-dot" r="4" cx="0" cy="0" visibility="hidden"/>`;
  svg += "</svg>";
  container.innerHTML = svg;

  // Ligne de visée et infobulle : la valeur exacte au point survolé.
  const root = container.firstElementChild;
  const cross = root.querySelector(".perf-cross");
  const dot = root.querySelector(".perf-dot");
  const format = options.format || ((value) => integer.format(value));
  const move = (event) => {
    if (!count) return;
    if (container.id) hovered.set(container.id, { clientX: event.clientX, clientY: event.clientY });
    const box = root.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left - padLeft) / plotWidth));
    const index = Math.round(ratio * (count - 1));
    const value = main.values[index];
    cross.setAttribute("x1", x(index));
    cross.setAttribute("x2", x(index));
    cross.setAttribute("visibility", "visible");
    if (value != null) {
      dot.setAttribute("cx", x(index));
      dot.setAttribute("cy", y(value));
      dot.setAttribute("visibility", "visible");
    } else {
      dot.setAttribute("visibility", "hidden");
    }
    const rows = series.map((serie) => `<div class="tooltip-row"><span class="grow">${T.escape(serie.label)}</span><b>${serie.values[index] == null ? "aucune mesure" : T.escape(format(serie.values[index]))}</b></div>`).join("");
    T.showTooltip(`<div class="tooltip-title">${T.escape(T.capitalize(agoLabel(times[index], now)))}</div>${rows}`, event.clientX, event.clientY);
  };
  root.addEventListener("mousemove", move);
  root.addEventListener("mouseleave", () => {
    cross.setAttribute("visibility", "hidden");
    dot.setAttribute("visibility", "hidden");
    hovered.delete(container.id);
    T.hideTooltip();
  });
  const remembered = container.id && hovered.get(container.id);
  if (remembered) move(remembered);
}

function column(history, field) {
  return history.map((point) => point[field] ?? null);
}

/* En-tête d'une courbe : son nom, et la dernière valeur. */
function chartBlock(id, title, value, legend = "") {
  return `<div>
    <div class="perf-chart-head"><span>${T.escape(title)}</span><span class="spacer"></span><span class="value">${value}</span></div>
    <div class="perf-plot" id="${id}"></div>
    ${legend}
  </div>`;
}

function limitLegend(mainLabel, limitLabel) {
  return `<div class="legend perf-chart-legend">
    <span class="legend-key"><span class="legend-swatch"></span>${T.escape(mainLabel)}</span>
    <span class="legend-key"><span class="perf-swatch-limit"></span>${T.escape(limitLabel)}</span>
  </div>`;
}

/* --- Page : en direct -------------------------------------------------- */

function demoNote(demo) {
  return demo
    ? `<section class="card"><div class="perf-note">${T.icon("info", 16)}<span>Mode démonstration${NB}: les mesures sont fictives.</span></div></section>`
    : "";
}

/* Pendant une boîte de dialogue ou un menu, la page ne se redessine pas. */
function interacting() {
  return Boolean(document.querySelector(".backdrop, .popover"));
}

function gpuCard(snapshot, history) {
  const nvidia = snapshot.nvidia;
  const discrete = (snapshot.adapters || []).find((adapter) => !adapter.integrated);

  if (!nvidia) {
    let body;
    if (snapshot.nvidiaResting) {
      body = `<div class="empty">${T.icon("power", 26)}La carte NVIDIA dort${NB}: aucun programme ne s’en sert. La lancer pour la mesurer viderait la batterie.</div>`;
    } else if (discrete) {
      body = `<div class="perf-stats">
          <div><div class="stat-label">Charge</div><div class="stat-value">${integer.format(discrete.load)}${unit("%")}</div></div>
          <div><div class="stat-label">Mémoire vidéo</div><div class="stat-value">${T.bytesHtml(discrete.memoryUsed)}</div><div class="stat-note">sur ${bytes(discrete.dedicated)}</div></div>
        </div>
        <div class="perf-charts">${chartBlock("plot-gpu-load", "Charge", percent(discrete.load))}</div>`;
    } else {
      body = `<div class="empty">${T.icon("monitor", 26)}Aucune carte graphique dédiée sur cet ordinateur.</div>`;
    }
    return `<section class="card">
      <div class="card-head"><div class="card-title">Carte graphique</div><div class="spacer"></div><div class="card-sub" title="${T.escape(discrete ? discrete.name : "")}">${T.escape(chipName(discrete ? discrete.name : ""))}</div></div>
      ${body}
    </section>`;
  }

  const limitShare = nvidia.limit && nvidia.defaultLimit ? nvidia.limit / nvidia.defaultLimit : 1;
  const reasons = reasonList(nvidia.reasons);
  const busyReasons = reasons.filter((reason) => reason !== "au repos");
  const tempClass = ratioClass(nvidia.temperature || 0, 83, 90);
  const note = busyReasons.length
    ? `<span class="state soon">${T.icon("alert", 14)}</span><span>Ce qui la retient${NB}: ${T.escape(busyReasons.join(", "))}.</span>`
    : reasons.length
      ? `<span class="state ok">${T.icon("check", 14)}</span><span>Au repos${NB}: aucun jeu ne la sollicite.</span>`
      : `<span class="state ok">${T.icon("check", 14)}</span><span>Rien ne la retient${NB}: elle monte aussi haut que le jeu le demande.</span>`;

  return `<section class="card">
    <div class="card-head"><div class="card-title">Carte graphique</div><div class="spacer"></div><div class="card-sub" title="${T.escape(nvidia.name)}, pilote ${T.escape(nvidia.driver)}">${T.escape(chipName(nvidia.name))}</div></div>
    <div class="perf-stats">
      <div>
        <div class="stat-label">Puissance</div>
        <div class="stat-value">${nvidia.power != null ? `${integer.format(nvidia.power)}${unit("W")}` : T.none}</div>
        <div class="stat-note">${nvidia.limit && nvidia.power != null ? `${percent(nvidia.power / nvidia.limit * 100)} de la limite accordée` : "limite inconnue"}</div>
      </div>
      <div>
        <div class="stat-label">Limite accordée</div>
        <div class="stat-value${limitShare < 0.5 ? " over" : ""}">${nvidia.limit != null ? `${integer.format(nvidia.limit)}${unit("W")}` : T.none}</div>
        <div class="stat-note">${nvidia.defaultLimit != null ? `normale${NB}: ${watts(nvidia.defaultLimit)}` : ""}</div>
      </div>
      <div>
        <div class="stat-label">Fréquence</div>
        <div class="stat-value">${nvidia.clock != null ? `${integer.format(nvidia.clock)}${unit("MHz")}` : T.none}</div>
        <div class="stat-note">${nvidia.maxClock ? `jusqu’à ${megahertz(nvidia.maxClock)}` : ""}</div>
      </div>
      <div>
        <div class="stat-label">Température</div>
        <div class="stat-value${tempClass}">${nvidia.temperature != null ? `${integer.format(nvidia.temperature)}${unit("°C")}` : T.none}</div>
        <div class="stat-note">${nvidia.load != null ? `charge${NB}: ${percent(nvidia.load)}` : ""}</div>
      </div>
      <div>
        <div class="stat-label">Mémoire vidéo</div>
        <div class="stat-value">${nvidia.memoryUsed != null ? T.bytesHtml(nvidia.memoryUsed) : T.none}</div>
        <div class="stat-note">${nvidia.memoryTotal ? `sur ${bytes(nvidia.memoryTotal)}` : ""}</div>
      </div>
    </div>
    <div class="perf-limit-note">${note}</div>
    <div class="perf-charts">
      ${chartBlock("plot-gpu-power", "Puissance", nvidia.power != null ? watts(nvidia.power) : "", limitLegend("Consommée", "Autorisée"))}
      ${chartBlock("plot-gpu-clock", "Fréquence", nvidia.clock != null ? megahertz(nvidia.clock) : "")}
      ${chartBlock("plot-gpu-temp", "Température", nvidia.temperature != null ? celsius(nvidia.temperature) : "")}
    </div>
  </section>`;
}

function drawGpuCharts(root, snapshot, history) {
  const times = history.map((point) => point.at);
  const plot = (id) => root.querySelector(`#${id}`);
  if (plot("plot-gpu-power")) {
    lineChart(plot("plot-gpu-power"), times, [
      { label: "Consommée", values: column(history, "gpuPower") },
      { label: "Autorisée", values: column(history, "gpuLimit") },
    ], { format: watts, label: "Puissance de la carte graphique" });
  }
  if (plot("plot-gpu-clock")) {
    lineChart(plot("plot-gpu-clock"), times, [{ label: "Fréquence", values: column(history, "gpuClock") }],
      { format: megahertz, max: snapshot.nvidia && snapshot.nvidia.maxClock ? niceMax(snapshot.nvidia.maxClock) : undefined, label: "Fréquence de la carte graphique" });
  }
  if (plot("plot-gpu-temp")) {
    lineChart(plot("plot-gpu-temp"), times, [{ label: "Température", values: column(history, "gpuTemp") }],
      { format: celsius, max: 100, label: "Température de la carte graphique" });
  }
  if (plot("plot-gpu-load")) {
    lineChart(plot("plot-gpu-load"), times, [{ label: "Charge", values: column(history, "gpuLoad") }],
      { format: percent, max: 100, label: "Charge de la carte graphique" });
  }
}

function cpuCard(snapshot) {
  const cpu = snapshot.cpu;
  if (!cpu) {
    return `<section class="card"><div class="card-head"><div class="card-title">Processeur</div></div><div class="skeleton" style="height:120px"></div></section>`;
  }
  const speed = cpu.baseMhz * cpu.performance / 100;
  return `<section class="card">
    <div class="card-head"><div class="card-title">Processeur</div></div>
    <div class="perf-stats">
      <div><div class="stat-label">Occupation</div><div class="stat-value">${integer.format(cpu.usage)}${unit("%")}</div></div>
      <div>
        <div class="stat-label">Fréquence réelle</div>
        <div class="stat-value">${speed ? `${decimal.format(speed / 1000)}${unit("GHz")}` : T.none}</div>
        <div class="stat-note">${cpu.baseMhz ? `${percent(cpu.performance)} de sa fréquence de base (${gigahertz(cpu.baseMhz)})` : ""}</div>
      </div>
    </div>
    <div class="perf-charts">
      ${chartBlock("plot-cpu-usage", "Occupation", percent(cpu.usage))}
      ${chartBlock("plot-cpu-speed", "Fréquence, en % de la fréquence de base", percent(cpu.performance))}
    </div>
  </section>`;
}

function drawCpuCharts(root, history) {
  const times = history.map((point) => point.at);
  const usage = root.querySelector("#plot-cpu-usage");
  if (usage) lineChart(usage, times, [{ label: "Occupation", values: column(history, "cpuUsage") }], { format: percent, max: 100, label: "Occupation du processeur" });
  const speed = root.querySelector("#plot-cpu-speed");
  if (speed) lineChart(speed, times, [{ label: "Fréquence", values: column(history, "cpuPerformance") }], { format: percent, floor: 100, label: "Fréquence du processeur" });
}

function networkCard(snapshot) {
  const ping = snapshot.ping;
  const traffic = snapshot.network;
  const target = ping ? (ping.gateway ? `la box (${ping.target})` : ping.target) : "";
  const pingStats = ping ? `
      <div><div class="stat-label">Ping</div><div class="stat-value">${ping.last != null ? `${ping.last < 10 ? decimal.format(ping.last) : integer.format(ping.last)}${unit("ms")}` : T.none}</div><div class="stat-note">${ping.average != null ? `moyenne${NB}: ${millis(ping.average)}` : "aucune réponse"}</div></div>
      <div><div class="stat-label">Variation</div><div class="stat-value">${ping.jitter != null ? `${decimal.format(ping.jitter)}${unit("ms")}` : T.none}</div><div class="stat-note">d’une seconde à l’autre</div></div>
      <div><div class="stat-label">Pertes</div><div class="stat-value${ping.loss >= 0.05 ? " over" : ping.loss > 0 ? " soon" : ""}">${integer.format(ping.loss * 100)}${unit("%")}</div><div class="stat-note">sur ${ping.samples}${NB}essai${ping.samples > 1 ? "s" : ""}</div></div>`
    : `<div><div class="stat-label">Ping</div><div class="stat-value">${T.none}</div><div class="stat-note">aucune adresse à viser</div></div>`;

  return `<section class="card">
    <div class="card-head"><div class="card-title">Réseau</div><div class="spacer"></div><div class="card-sub" title="${T.escape(target)}">${ping ? `ping vers ${T.escape(target)}` : ""}</div></div>
    <div class="perf-stats">
      ${pingStats}
      <div><div class="stat-label">Reçu</div><div class="stat-value">${traffic ? `${T.bytesHtml(traffic.received)}${unit("/s")}` : T.none}</div><div class="stat-note">${traffic ? `envoyé${NB}: ${rate(traffic.sent)}` : ""}</div></div>
    </div>
    <div class="perf-charts">
      ${chartBlock("plot-ping", "Ping", ping && ping.last != null ? millis(ping.last) : "")}
      ${chartBlock("plot-received", "Débit reçu", traffic ? rate(traffic.received) : "")}
    </div>
  </section>`;
}

function drawNetworkCharts(root, history) {
  const times = history.map((point) => point.at);
  const ping = root.querySelector("#plot-ping");
  if (ping) lineChart(ping, times, [{ label: "Ping", values: column(history, "ping") }], { format: millis, floor: 20, label: "Ping" });
  const received = root.querySelector("#plot-received");
  if (received) {
    lineChart(received, times, [{ label: "Reçu", values: column(history, "received") }],
      { format: rate, tick: (value) => bytes(value), floor: 1024, label: "Débit reçu" });
  }
}

function disksCard(snapshot) {
  const disks = snapshot.disks || [];
  if (!disks.length) return "";
  const rows = disks.map((disk) => {
    const level = disk.active >= 90 ? " over" : disk.active >= 60 ? " soon" : "";
    return `<div class="perf-row">
      <span class="name" title="${T.escape(disk.name)}">Disque ${T.escape(disk.name)}</span>
      <div class="meter${level}" title="${percent(disk.active)} du temps occupé"><div class="meter-fill" style="width:${Math.min(100, disk.active)}%"></div></div>
      <span class="n">${rate(disk.read)}</span>
      <span class="n">${rate(disk.write)}</span>
    </div>`;
  }).join("");
  return `<section class="card">
    <div class="card-head"><div class="card-title">Disques</div><div class="spacer"></div><div class="card-sub">Part du temps occupé, lecture et écriture</div></div>
    <div class="perf-rows">
      <div class="perf-row head"><span>Disque</span><span>Occupé</span><span class="n">Lecture</span><span class="n">Écriture</span></div>
      ${rows}
    </div>
  </section>`;
}

async function renderLive(root, ctx) {
  let first = true;

  async function draw() {
    if (interacting()) return;
    const data = await ctx.request("live", { page: true });
    const { snapshot, history, brakes } = data;

    if (!snapshot) {
      if (first) {
        root.innerHTML = pageHead("En direct", "Ce qui freine l’ordinateur en ce moment, mesuré chaque seconde.") + `
          <div class="stack"><section class="card"><div class="empty">${T.icon("activity", 26)}Première mesure en cours…</div></section></div>`;
      }
      return;
    }
    first = false;
    await T.ensureApps();

    root.innerHTML = pageHead("En direct",
      "Ce qui freine l’ordinateur en ce moment, mesuré chaque seconde. Les courbes couvrent les deux dernières minutes.",
      `<button class="btn" id="hardware" type="button">${T.icon("monitor", 15)}Matériel</button>`) + `
      <div class="stack">
        ${demoNote(data.demo)}
        <section class="card">
          <div class="card-head"><div class="card-title">Ce qui freine</div><div class="spacer"></div><div class="card-sub">${brakes.length ? `${brakes.length}${NB}point${brakes.length > 1 ? "s" : ""}` : "Vérifié chaque seconde"}</div></div>
          ${brakes.length
            ? `<div class="perf-brakes">${brakes.map(brakeRow).join("")}</div>`
            : `<div class="empty">${T.icon("check", 26)}Rien ne freine pour l’instant.</div>`}
        </section>
        ${gpuCard(snapshot, history)}
        ${cpuCard(snapshot)}
        ${networkCard(snapshot)}
        ${disksCard(snapshot)}
      </div>`;

    root.querySelector("#hardware").addEventListener("click", () => ctx.navigate("hardware"));
    drawGpuCharts(root, snapshot, history);
    drawCpuCharts(root, history);
    drawNetworkCharts(root, history);
  }

  await draw();
  ctx.every(1, () => draw().catch((error) => console.error(error)));
}

/* --- Page : le matériel ------------------------------------------------ */

function adapterBlock(adapter, displays) {
  const linked = displays.filter((display) => display.adapter === adapter.luid).map(displayLabel);
  const meta = [
    adapter.integrated ? "Puce intégrée" : `Carte dédiée, ${bytes(adapter.dedicated)} de mémoire vidéo`,
    adapter.driverInstalled ? `pilote installé ${installedOn(adapter.driverInstalled)}` : "",
    linked.length ? `relié à ${linked.join(", ")}` : "",
  ].filter(Boolean).join(", ");
  const processes = adapter.processes || [];
  const level = adapter.load >= 90 ? " over" : adapter.load >= 75 ? " soon" : "";

  return `<div class="perf-adapter">
    <div class="perf-adapter-head">
      <span class="name" title="${T.escape(adapter.name)}">${T.escape(chipName(adapter.name))}</span>
      <span class="spacer"></span>
      <span class="value">${percent(adapter.load)} de charge</span>
    </div>
    <div class="perf-adapter-meta" title="${T.escape(meta)}">${T.escape(T.capitalize(meta))}</div>
    <div class="meter${level}"><div class="meter-fill" style="width:${Math.min(100, adapter.load)}%"></div></div>
    ${processes.length
      ? `<div class="rank">${processes.slice(0, 8).map((process) => `
          <div class="rank-row" title="${T.escape(process.key || process.name)}">
            ${T.appIcon(process)}
            <div class="rank-name">${T.escape(T.appName(process))}<small>${T.escape(process.name)}, PID ${process.pid}</small></div>
            <div class="rank-track"><div class="rank-bar" style="width:${Math.min(100, process.load)}%"></div></div>
            <div class="rank-value">${percent(process.load)}</div>
          </div>`).join("")}</div>`
      : `<div class="stat-note" style="margin-top:10px">Aucun programme ne s’en sert en ce moment.</div>`}
  </div>`;
}

function fact(label, sub, value, tone = "") {
  return `<div class="perf-fact">
    <div class="perf-fact-label"><span class="name" title="${T.escape(label)}">${T.escape(label)}</span>${sub ? `<div class="perf-fact-sub" title="${T.escape(sub)}">${T.escape(sub)}</div>` : ""}</div>
    <div class="perf-fact-value">${tone ? `<span class="state ${tone}">${T.icon(tone === "ok" ? "check" : "alert", 13)}${value}</span>` : value}</div>
  </div>`;
}

async function renderHardware(root, ctx) {
  let first = true;

  async function draw() {
    if (interacting() || root.contains(document.activeElement) && document.activeElement.matches("input")) return;
    const data = await ctx.request("live", { page: true });
    const { snapshot, settings } = data;
    if (!snapshot) {
      if (first) {
        root.innerHTML = pageHead("Matériel", "Les puces graphiques et ce qui les occupe, les écrans, l’alimentation.") + `
          <div class="stack"><section class="card"><div class="empty">${T.icon("activity", 26)}Première mesure en cours…</div></section></div>`;
      }
      return;
    }
    first = false;
    await T.ensureApps();

    const adapters = snapshot.adapters || [];
    const displays = snapshot.displays || [];
    const power = snapshot.power || {};
    const powerSource = power.onAc === false ? "Sur batterie" : power.onAc ? "Sur secteur" : "Inconnue";
    const schemeTone = power.schemeKind === "saver" ? "soon" : "";

    root.innerHTML = pageHead("Matériel",
      "Les puces graphiques et ce qui les occupe, les écrans, l’alimentation.",
      `<button class="btn" id="live" type="button">${T.icon("activity", 15)}En direct</button>`) + `
      <div class="stack">
        ${demoNote(data.demo)}
        <section class="card">
          <div class="card-head"><div class="card-title">Puces graphiques</div><div class="spacer"></div><div class="card-sub">Charge du moteur le plus occupé</div></div>
          ${adapters.length
            ? `<div class="perf-adapters">${adapters.map((adapter) => adapterBlock(adapter, displays)).join("")}</div>`
            : `<div class="empty">${T.icon("monitor", 26)}Aucune puce graphique trouvée.</div>`}
        </section>
        <div class="grid-2">
          <section class="card">
            <div class="card-head"><div class="card-title">Écrans</div></div>
            ${displays.length ? `<div class="perf-facts">${displays.map((display) => {
              const below = display.maxRefresh >= display.refresh + 2;
              const adapter = adapters.find((candidate) => candidate.luid === display.adapter);
              const sub = `${integer.format(display.width)} × ${integer.format(display.height)}${adapter ? `, relié à ${chipName(adapter.name)}` : ""}`;
              const value = below ? `${hertz(display.refresh)} sur ${hertz(display.maxRefresh)}` : hertz(display.refresh);
              return fact(displayLabel(display), sub, value, below ? "soon" : "ok");
            }).join("")}</div>` : `<div class="empty">${T.icon("monitor", 26)}Aucun écran trouvé.</div>`}
          </section>
          <section class="card">
            <div class="card-head"><div class="card-title">Alimentation</div></div>
            <div class="perf-facts">
              ${fact("Source", power.battery != null ? `Batterie à ${power.battery}${NB}%` : "", powerSource, power.onAc === false ? "soon" : "ok")}
              ${fact("Mode d’alimentation", "Options d’alimentation de Windows", T.escape(power.scheme || "inconnu"), schemeTone || "ok")}
              ${fact("Économiseur de batterie", "", power.saver ? "actif" : "inactif", power.saver ? "soon" : "ok")}
              ${fact("Démarrage de Windows", snapshot.boot ? `il y a ${since(snapshot.boot)}` : "", snapshot.boot ? T.escape(installedOn(snapshot.boot).replace(/^le /, "")) : T.none)}
            </div>
          </section>
        </div>
        <section class="card">
          <div class="card-head"><div class="card-title">Surveillance</div></div>
          <label class="toggle">
            <input type="checkbox" id="notify" ${settings.notify ? "checked" : ""} />
            <span class="track"><span class="thumb"></span></span>
            <span class="toggle-text">
              <span class="toggle-title">Prévenir quand la carte graphique est bridée</span>
              <span class="toggle-desc">Vérifié toutes les 30 secondes pendant qu’un programme se sert de la carte, et après l’installation d’un pilote graphique qui attend un redémarrage.</span>
            </span>
          </label>
          <div class="field-label" style="margin-top:16px">Serveur visé par le ping</div>
          <div class="perf-host">
            <input class="input" id="host" placeholder="La box (par défaut)" value="${T.escape(settings.pingHost || "")}" maxlength="253" spellcheck="false" />
            <button class="btn" id="save-host" type="button">Enregistrer</button>
          </div>
          <div class="field-hint">Vide, le ping vise la box et rien ne sort du réseau local. Une adresse comme 1.1.1.1, ou celle du serveur d’un jeu, mesure le trajet jusqu’à Internet.</div>
        </section>
      </div>`;

    root.querySelector("#live").addEventListener("click", () => ctx.navigate("live"));
    root.querySelector("#notify").addEventListener("change", async (event) => {
      try {
        await ctx.request("settings.save", { notify: event.target.checked });
      } catch (error) {
        T.toast(sentence(error.message), "error");
      }
    });
    const save = async () => {
      const value = root.querySelector("#host").value;
      try {
        const result = await ctx.request("settings.save", { pingHost: value });
        T.toast(result.pingHost ? `Le ping vise maintenant ${result.pingHost}.` : "Le ping vise de nouveau la box.", "success");
        root.querySelector("#host").blur();
        draw();
      } catch (error) {
        T.toast(sentence(error.message), "error");
      }
    };
    root.querySelector("#save-host").addEventListener("click", save);
    root.querySelector("#host").addEventListener("keydown", (event) => { if (event.key === "Enter") save(); });
  }

  await draw();
  ctx.every(2, () => draw().catch((error) => console.error(error)));
}

/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: MODULE,
  name: "Performances",
  icon: "activity",
  description: "Ce qui freine l’ordinateur pendant un jeu : carte graphique, processeur, réseau, disques, écrans.",
  pages: [
    { id: "live", title: "En direct", icon: "activity", render: renderLive },
    { id: "hardware", title: "Matériel", icon: "monitor", render: renderHardware },
  ],
});

/* --- Widgets ----------------------------------------------------------- */

/* Le relevé n'existe pas encore : les mesures démarrent à la première demande. */
function waiting(el) {
  el.innerHTML = `<div class="empty" style="padding:10px 0">${T.icon("activity", 22)}Première mesure en cours…</div>`;
}

function brakeLine(brakes) {
  if (!brakes.length) return `<div class="perf-w-line ok">${T.icon("check", 13)}<span class="text">Rien ne freine</span></div>`;
  const info = brakeInfo(brakes[0]);
  const more = brakes.length > 1 ? ` (+${brakes.length - 1})` : "";
  return `<div class="perf-w-line ${toneClass(brakes[0].tone)}" title="${T.escape(info.title)}">${T.icon(toneIcon(brakes[0].tone), 13)}<span class="text">${T.escape(info.short + more)}</span></div>`;
}

T.widget({
  id: "performance.brakes",
  module: MODULE,
  title: "Ce qui freine",
  description: "Ce qui ralentit l’ordinateur en ce moment : carte bridée, chaleur, ping, écran mal réglé.",
  icon: "activity",
  sizes: ["m", "l"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    if (!data.snapshot) return waiting(el);
    if (!data.brakes.length) {
      el.innerHTML = `<div class="empty" style="padding:10px 0">${T.icon("check", 24)}Rien ne freine pour l’instant.</div>`;
      return;
    }
    T.fitRows(el, data.brakes, (brake) => {
      const info = brakeInfo(brake);
      return `<div class="perf-w-brake" title="${T.escape(`${info.title}. ${info.detail}`)}">
        <span class="state ${toneClass(brake.tone)}">${T.icon(toneIcon(brake.tone), 14)}</span>
        <span class="text">${T.escape(ctx.size === "l" ? info.title : info.short)}</span>
      </div>`;
    }, { gap: ctx.size === "l" ? 12 : 9 });
    el.querySelectorAll(".perf-w-brake").forEach((row) => row.addEventListener("click", () => ctx.open("performance/live")));
  },
});

T.widget({
  id: "performance.gpu",
  module: MODULE,
  title: "Carte graphique",
  description: "La température de la carte NVIDIA, et sa puissance comparée à celle que le pilote lui accorde.",
  icon: "monitor",
  sizes: ["m", "s", "l"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el);
    const nvidia = snapshot.nvidia;
    if (!nvidia) {
      el.innerHTML = `<div class="empty" style="padding:10px 0">${T.icon("power", 22)}${snapshot.nvidiaResting ? "La carte dort" : "Pas de carte NVIDIA"}</div>`;
      return;
    }
    const tempClass = ratioClass(nvidia.temperature || 0, 83, 90);
    const capped = nvidia.limit && nvidia.defaultLimit && nvidia.limit < nvidia.defaultLimit / 2;

    if (ctx.size === "s") {
      el.innerHTML = `
        <div class="w-hero${tempClass}" style="font-size:36px">${nvidia.temperature ?? "–"}<span class="unit">°C</span></div>
        <div class="w-sub">${nvidia.power != null ? watts(nvidia.power) : ""}${nvidia.limit != null ? ` sur ${watts(nvidia.limit)}` : ""}</div>
        ${brakeLine(data.brakes.filter((brake) => ["power-cap", "thermal", "power-brake", "hw-slowdown", "driver"].includes(brake.kind)))}`;
      return;
    }

    el.innerHTML = `
      <div class="perf-w-stats">
        <div style="min-width:0"><div class="stat-label">Température</div><div class="stat-value${tempClass}">${nvidia.temperature != null ? celsius(nvidia.temperature) : T.none}</div></div>
        <div style="min-width:0"><div class="stat-label">Puissance</div><div class="stat-value${capped ? " over" : ""}" title="${nvidia.limit != null ? `sur ${watts(nvidia.limit)} autorisés` : ""}">${nvidia.power != null ? watts(nvidia.power) : T.none}${nvidia.limit != null ? `<span class="unit"> / ${integer.format(nvidia.limit)}</span>` : ""}</div></div>
        <div style="min-width:0"><div class="stat-label">Fréquence</div><div class="stat-value">${nvidia.clock != null ? megahertz(nvidia.clock) : T.none}</div></div>
      </div>
      <div class="perf-plot small perf-w-chart"></div>
      ${ctx.size === "l" ? brakeLine(data.brakes) : ""}`;
    const history = data.history;
    lineChart(el.querySelector(".perf-w-chart"), history.map((point) => point.at), [
      { label: "Consommée", values: column(history, "gpuPower") },
      { label: "Autorisée", values: column(history, "gpuLimit") },
    ], { format: watts, axis: ctx.size === "l", label: "Puissance de la carte graphique" });
  },
});

T.widget({
  id: "performance.cpu",
  module: MODULE,
  title: "Processeur",
  description: "Occupation et fréquence réelle du processeur, avec sa courbe.",
  icon: "cpu",
  sizes: ["s", "m"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const cpu = data.snapshot && data.snapshot.cpu;
    if (!cpu) return waiting(el);
    const speed = cpu.baseMhz * cpu.performance / 100;
    const sub = speed ? `${gigahertz(speed)}, ${percent(cpu.performance)} de la base` : "";

    if (ctx.size === "s") {
      el.innerHTML = `
        <div class="w-hero" style="font-size:36px">${integer.format(cpu.usage)}<span class="unit">%</span></div>
        <div class="w-sub" title="${T.escape(sub)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${T.escape(sub)}</div>`;
      return;
    }
    el.innerHTML = `
      <div class="perf-w-stats">
        <div style="min-width:0"><div class="stat-label">Occupation</div><div class="stat-value">${percent(cpu.usage)}</div></div>
        <div style="min-width:0"><div class="stat-label">Fréquence</div><div class="stat-value">${speed ? gigahertz(speed) : T.none}</div></div>
        <div style="min-width:0"><div class="stat-label">De la base</div><div class="stat-value${cpu.performance < 70 && cpu.usage >= 50 ? " soon" : ""}">${percent(cpu.performance)}</div></div>
      </div>
      <div class="perf-plot small perf-w-chart"></div>`;
    const history = data.history;
    lineChart(el.querySelector(".perf-w-chart"), history.map((point) => point.at),
      [{ label: "Occupation", values: column(history, "cpuUsage") }], { format: percent, max: 100, axis: false, label: "Occupation du processeur" });
  },
});

T.widget({
  id: "performance.ping",
  module: MODULE,
  title: "Ping",
  description: "Le ping vers la box ou vers un serveur choisi, et la part des réponses perdues.",
  icon: "activity",
  sizes: ["s", "m"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el);
    const ping = snapshot.ping;
    if (!ping) {
      el.innerHTML = `<div class="empty" style="padding:10px 0">${T.icon("activity", 22)}Aucune adresse à viser</div>`;
      return;
    }
    const target = ping.gateway ? "la box" : ping.target;
    const lossClass = ping.loss >= 0.05 ? " over" : ping.loss > 0 ? " soon" : "";

    if (ctx.size === "s") {
      el.innerHTML = `
        <div class="w-hero" style="font-size:36px">${ping.last != null ? integer.format(ping.last) : "–"}<span class="unit">ms</span></div>
        <div class="w-sub" title="${T.escape(`vers ${target}`)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">vers ${T.escape(target)}</div>
        <div class="perf-w-line${lossClass ? lossClass : " ok"}"><span class="text">${integer.format(ping.loss * 100)}${NB}% perdus</span></div>`;
      return;
    }
    el.innerHTML = `
      <div class="perf-w-stats">
        <div style="min-width:0"><div class="stat-label" title="${T.escape(`vers ${target}`)}">Ping vers ${T.escape(target)}</div><div class="stat-value">${ping.average != null ? millis(ping.average) : T.none}</div></div>
        <div style="min-width:0"><div class="stat-label">Variation</div><div class="stat-value">${ping.jitter != null ? millis(ping.jitter) : T.none}</div></div>
        <div style="min-width:0"><div class="stat-label">Pertes</div><div class="stat-value${lossClass}">${integer.format(ping.loss * 100)}${NB}%</div></div>
      </div>
      <div class="perf-plot small perf-w-chart"></div>`;
    const history = data.history;
    lineChart(el.querySelector(".perf-w-chart"), history.map((point) => point.at),
      [{ label: "Ping", values: column(history, "ping") }], { format: millis, floor: 20, axis: false, label: "Ping" });
  },
});

T.widget({
  id: "performance.disks",
  module: MODULE,
  title: "Disques",
  description: "La part du temps où chaque disque travaille, et ce qu’il lit ou écrit.",
  icon: "hardDrive",
  sizes: ["m", "s"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot || !snapshot.cpu) return waiting(el);
    const disks = [...(snapshot.disks || [])].sort((a, b) => b.active - a.active);
    if (!disks.length) {
      el.innerHTML = `<div class="empty" style="padding:10px 0">${T.icon("hardDrive", 22)}Aucun disque mesuré</div>`;
      return;
    }
    if (ctx.size === "s") {
      const busiest = disks[0];
      el.innerHTML = `
        <div class="w-hero" style="font-size:36px">${integer.format(busiest.active)}<span class="unit">%</span></div>
        <div class="w-sub" title="Disque ${T.escape(busiest.name)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Disque ${T.escape(busiest.name)}</div>`;
      return;
    }
    T.fitRows(el, disks, (disk) => `
      <div class="w-row" title="Disque ${T.escape(disk.name)} : lecture ${rate(disk.read)}, écriture ${rate(disk.write)}">
        <span class="state ok">${T.icon("hardDrive", 14)}</span>
        <span class="name">Disque ${T.escape(disk.name)}</span>
        <span class="value">${percent(disk.active)}</span>
        <span></span><div class="bar" style="width:${Math.min(100, disk.active)}%"></div>
      </div>`, { gap: 9, more: false });
  },
});

/* Une ligne de chiffres, faite pour rester au premier plan par-dessus un jeu
   en fenêtre sans bordure. */
T.widget({
  id: "performance.overlay",
  module: MODULE,
  title: "En jeu",
  description: "Carte graphique, processeur et ping sur une ligne, à garder par-dessus un jeu en fenêtre sans bordure.",
  icon: "gauge",
  sizes: ["w"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el);
    const nvidia = snapshot.nvidia;
    const cpu = snapshot.cpu;
    const ping = snapshot.ping;
    const capped = nvidia && nvidia.limit && nvidia.defaultLimit && nvidia.limit < nvidia.defaultLimit / 2;
    const value = (content, cls = "") => `<div class="stat-value${cls}">${content}</div>`;

    el.innerHTML = `
      <div class="perf-w-stats five">
        <div style="min-width:0"><div class="stat-label">Carte</div>${value(nvidia && nvidia.temperature != null ? `${nvidia.temperature}${unit("°C")}` : T.none, ratioClass(nvidia ? nvidia.temperature || 0 : 0, 83, 90))}</div>
        <div style="min-width:0"><div class="stat-label" title="Consommée sur autorisée">Puissance</div>${value(nvidia && nvidia.power != null ? `${integer.format(nvidia.power)}${unit(nvidia.limit != null ? `/${integer.format(nvidia.limit)}${NB}W` : "W")}` : T.none, capped ? " over" : "")}</div>
        <div style="min-width:0"><div class="stat-label">Fréquence</div>${value(nvidia && nvidia.clock != null ? `${integer.format(nvidia.clock)}${unit("MHz")}` : T.none)}</div>
        <div style="min-width:0"><div class="stat-label">Processeur</div>${value(cpu ? `${integer.format(cpu.usage)}${unit("%")}` : T.none)}</div>
        <div style="min-width:0"><div class="stat-label">Ping</div>${value(ping && ping.last != null ? `${integer.format(ping.last)}${unit("ms")}` : T.none, ping && ping.loss >= 0.05 ? " over" : "")}</div>
      </div>
      ${brakeLine(data.brakes)}`;
  },
});
