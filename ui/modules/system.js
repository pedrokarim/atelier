/*
  Module « Système », moitié page : ce qui occupe la mémoire et le
  processeur, les processus qui ont l'air anormaux, et les actions pour y
  remédier. Les relevés viennent de la moitié Rust (`src/modules/system`).

  Une seule page, « Processus » (maquette validée en décembre 2026,
  atelier-dev/prototypes/processus.html) : la mémoire en une barre, le
  processeur en courbe, ce qui est à traiter, la liste complète, puis la
  surveillance. Elle s'écrit une fois ; chaque relevé ne change ensuite que
  les valeurs, et les lignes réordonnées glissent à leur nouvelle place.
*/

const MODULE = "system";
const T = Atelier;
const M = T.motion;
const NB = T.NBSP;
const { bytes, bytesHtml, percent, sentence, pageHead, fitRows } = T;
const esc = T.escape;

/* --- Styles propres au module ------------------------------------------ */

const style = document.createElement("style");
style.textContent = `
.sys-page { container: sys-page / inline-size; }
.sys-duo { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--space-section); }
.sys-duo > .card { display: flex; flex-direction: column; }
.sys-duo > .card + .card { margin-top: 0; }
@container sys-page (max-width: 940px) {
  .sys-duo { grid-template-columns: minmax(0, 1fr); }
  .sys-spark { min-height: 140px; }
}
.sys-big { font-family: var(--font-display); font-size: 44px; line-height: 48px; font-weight: 300; letter-spacing: -0.035em; white-space: nowrap; }
.sys-big .unit { margin-left: 4px; font-size: 16px; font-weight: 400; letter-spacing: 0; color: var(--muted); }
.sys-big .unit.pct { margin-left: 0; }
/* Les colonnes de chiffres qui roulent sont rognées exprès : clip-path plutôt
   qu'overflow, pour que l'audit de mise en page ne les compte pas. */
.sys-big .roll { overflow: visible; clip-path: inset(0); }
.sys-big .roll-col { --audit-bleed: 1; }
.sys-tone-critical { color: var(--critical-text); }
.sys-tone-warning { color: var(--warning-text); }
.sys-tone-info { color: var(--muted); }
.sys-note { display: flex; align-items: center; gap: 12px; min-width: 0; color: var(--text-2); font-size: 12.5px; }
.sys-note svg { color: var(--mod); }

/* Mémoire : une case par grosse application, puis le reste. */
.sys-mem { container: sys-mem / inline-size; }
.sys-mem-hero { display: flex; align-items: baseline; gap: 12px; min-width: 0; margin-bottom: 16px; }
.sys-mem-share { min-width: 0; overflow: hidden; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; }
.sys-membar { display: flex; gap: 2px; height: 28px; }
.sys-membar i { flex: 0 1 auto; width: 0; min-width: 0; border-radius: 6px; transition: width 900ms var(--ease-out), opacity 160ms ease, background-color 300ms ease; }
.sys-membar i.app { cursor: pointer; }
.sys-membar i[data-part="free"] { flex: 1 1 0; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border); }
.sys-membar.focus i:not(.hl) { opacity: 0.3; }
.sys-legend { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-top: 16px; }
.sys-legend > div { min-width: 0; }
.sys-key { display: flex; align-items: center; gap: 8px; min-width: 0; color: var(--text-2); font-size: 12.5px; line-height: 16px; }
.sys-key span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sys-key i { width: 10px; height: 10px; flex: none; border-radius: 3px; }
.sys-key-value { margin-top: 4px; font-size: 18px; line-height: 24px; font-weight: 500; letter-spacing: -0.01em; white-space: nowrap; }
.sys-key-value .unit { margin-left: 4px; font-size: 12.5px; font-weight: 400; color: var(--muted); }
.sys-alerts { display: flex; flex-direction: column; }
.sys-alert { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 12px; padding-top: 16px; }
.sys-alert > svg { margin-top: 2px; }
.sys-alert-title { font-weight: 600; line-height: 20px; }
.sys-alert-detail { margin-top: 2px; color: var(--text-2); font-size: 12.5px; line-height: 18px; }
.sys-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: auto; padding-top: 24px; }
.sys-stat { min-width: 0; padding: 0 16px; }
.sys-stat:first-child { padding-left: 0; }
.sys-stat + .sys-stat { border-left: 1px solid var(--border); }
.sys-stat-label { color: var(--muted); font-size: 12.5px; line-height: 16px; }
.sys-stat-value { margin-top: 4px; font-family: var(--font-display); font-size: 22px; line-height: 28px; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sys-stat-value .unit { margin-left: 4px; font-size: 13px; letter-spacing: 0; color: var(--muted); }
.sys-stat-sub { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; }
@container sys-mem (max-width: 600px) {
  .sys-legend { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

/* Processeur : la courbe qui défile et les trois plus actives. */
.sys-cpu-sub { min-width: 0; margin-top: 4px; overflow: hidden; color: var(--muted); font-size: 12.5px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.sys-cpu-sub b { color: var(--text); font-weight: 600; }
.sys-spark { position: relative; flex: 1; min-height: 120px; margin-top: 12px; }
.sys-spark svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.sys-spark .line { fill: none; stroke: var(--mod); stroke-width: 2; stroke-linejoin: round; }
.sys-spark .area { fill: url(#sys-cpu-fill); }
.sys-spark .head { fill: var(--mod); stroke: var(--surface); stroke-width: 2; }
.sys-spark .grid { stroke: var(--grid); stroke-dasharray: 3 4; }
.sys-busy { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.sys-busy-row { display: grid; grid-template-columns: 24px minmax(0, 1fr) 56px; align-items: center; gap: 12px; height: 36px; background: var(--surface); }
.sys-busy-row .app-icon { width: 24px; height: 24px; border-radius: 7px; font-size: 11px; }
.sys-busy-name { min-width: 0; overflow: hidden; font-size: 13px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.sys-busy-track { height: 4px; margin-top: 4px; border-radius: 2px; background: var(--surface-2); overflow: hidden; }
.sys-busy-track i { display: block; width: 0; height: 100%; border-radius: 2px; background: var(--mod); transition: width 800ms var(--ease-out); }
.sys-busy-value { color: var(--text-2); text-align: right; white-space: nowrap; }

/* À traiter. */
.sys-suspect { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto; align-items: start; gap: 16px; padding: 16px 0; background: var(--surface); }
.sys-suspect:first-child { padding-top: 4px; }
.sys-suspect:last-child { padding-bottom: 0; }
.sys-suspect + .sys-suspect { border-top: 1px solid var(--border); }
.sys-suspect > .app-icon { width: 36px; height: 36px; border-radius: 10px; font-size: 14px; }
.sys-sus-main { min-width: 0; }
.sys-sus-title { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.sys-sus-name { min-width: 0; overflow: hidden; font-weight: 600; line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }
.sys-flag { flex: none; color: var(--muted); font-size: 12px; font-weight: 400; }
.sys-meta { display: flex; align-items: center; min-width: 0; margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; white-space: nowrap; }
.sys-meta > span { flex: none; }
.sys-meta > span.cut { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.sys-reasons { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.sys-reason-title { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; line-height: 18px; }
.sys-reason-detail { margin-top: 2px; padding-left: 22px; color: var(--text-2); font-size: 12.5px; line-height: 18px; }
.sys-actions { display: flex; align-items: center; gap: 4px; }

/* Tous les processus. */
.sys-table-card { container: sys-table / inline-size; }
.sys-table-head { flex-wrap: wrap; row-gap: 12px; }
.sys-search { position: relative; display: block; flex: 0 1 220px; min-width: 140px; }
.sys-search svg { position: absolute; top: 50%; left: 10px; color: var(--muted); transform: translateY(-50%); pointer-events: none; }
.sys-search .input { width: 100%; padding-left: 32px; }
.sys-table { position: relative; display: flex; flex-direction: column; margin: 0 -12px; }
.sys-table .trail { border-radius: var(--radius); }
.sys-grp { position: relative; }
.sys-prow { position: relative; z-index: 1; display: grid; grid-template-columns: 16px 28px minmax(0, 1.5fr) minmax(48px, 1fr) 72px 80px 84px 96px 32px; align-items: center; gap: 12px; min-height: 52px; padding: 4px 12px; border-radius: var(--radius); }
.sys-prow.multi { cursor: pointer; }
.sys-prow.multi:focus-visible { outline: none; box-shadow: var(--ring); }
.sys-prow.head { min-height: 32px; color: var(--muted); font-size: 12.5px; line-height: 16px; }
.sys-prow.child { min-height: 40px; font-size: 13px; }
.sys-prow .app-icon { width: 28px; height: 28px; border-radius: 8px; font-size: 12px; }
.sys-chev { display: grid; place-items: center; color: var(--muted); transition: transform 220ms var(--ease-out); }
.sys-grp.open .sys-chev { transform: rotate(90deg); }
.sys-pname { min-width: 0; }
.sys-ptitle { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.sys-nm { min-width: 0; overflow: hidden; font-weight: 500; line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }
.sys-prow.child .sys-nm { font-weight: 400; color: var(--text-2); }
.sys-psub { min-width: 0; overflow: hidden; color: var(--muted); font-size: 12px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.sys-pbar { height: 4px; border-radius: 2px; background: var(--surface-2); overflow: hidden; }
.sys-pbar.gap { visibility: hidden; }
.sys-pbar i { display: block; width: 0; height: 100%; border-radius: 2px; background: var(--mod); transition: width 700ms var(--ease-out); }
.sys-n { min-width: 0; overflow: hidden; color: var(--text-2); text-align: right; text-overflow: ellipsis; white-space: nowrap; }
.sys-n.on { color: var(--text); font-weight: 600; }
.sys-n.alert { color: var(--critical-text); font-weight: 600; }
.sys-prow.head button { padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.sys-prow.head .sys-col { min-width: 0; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
.sys-prow.head button:hover, .sys-prow.head button.on { color: var(--text); }
.sys-prow.head button.on { font-weight: 600; }
.sys-prow.head button:focus-visible { outline: none; border-radius: 4px; box-shadow: var(--ring); }
/* Les processus d'une application s'ouvrent sous elle, la hauteur suit sans à-coup. */
.sys-kids { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 280ms var(--ease-out); }
.sys-kids > div { min-height: 0; overflow: hidden; }
.sys-grp.open .sys-kids { grid-template-rows: 1fr; }
.sys-kids .sys-prow:first-child { margin-top: 2px; }
.sys-kids .sys-prow:last-child { margin-bottom: 8px; }
.sys-flash { animation: sys-flash 1.6s ease-out; }
@keyframes sys-flash { 0%, 30% { background: color-mix(in srgb, var(--mod) 16%, transparent); } 100% { background: transparent; } }
@container sys-table (max-width: 760px) {
  .sys-prow { grid-template-columns: 16px 28px minmax(0, 1fr) 80px 72px 96px 32px; }
  .sys-prow .sys-pbar, .sys-prow .opt { display: none; }
}

/* Surveillance et applications ignorées : des réglages en liste. */
.sys-section { margin-top: 32px; }
.sys-section-head { margin-bottom: 12px; }
.sys-section-head h2 { margin: 0; font-size: 15px; line-height: 20px; font-weight: 600; }
/* Posé sur le fond de la page, pas sur une carte : --muted n'y est pas assez contrasté. */
.sys-section-head p { margin: 4px 0 0; color: var(--text-2); }
.sys-set { padding-top: 4px; padding-bottom: 4px; }
.sys-set .toggle { min-height: 64px; }
.sys-set .toggle-title { font-size: 13.5px; font-weight: 500; }
.sys-set .toggle-desc { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; }
.sys-ignored-row { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: center; gap: 16px; min-height: 64px; padding: 12px 0; }
.sys-ignored-row + .sys-ignored-row { border-top: 1px solid var(--border); }
.sys-ignored-row > div { min-width: 0; }
.sys-ignored-name { display: block; min-width: 0; overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.sys-path { display: block; min-width: 0; overflow: hidden; color: var(--muted); font-family: var(--mono); font-size: 12px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.sys-paths { margin-top: 12px; padding: 8px 12px; border-radius: var(--radius); background: var(--surface-2); }
.sys-paths .sys-path { color: var(--text-2); }

/* Widgets. */
.sys-gauge-wrap { flex: 1; display: flex; gap: 16px; min-height: 0; }
.sys-gauge { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; min-width: 0; min-height: 0; cursor: pointer; }
.sys-gauge svg { flex: 1 1 0; min-height: 0; width: auto; max-width: 100%; max-height: 132px; aspect-ratio: 220 / 116; }
.sys-gauge .gt { stroke: var(--surface-3); stroke-width: 3; stroke-linecap: round; transition: stroke 200ms ease; }
.sys-gauge .gt.on { stroke: var(--gauge-on, var(--mod)); }
.sys-gauge .needle { stroke: var(--ink); stroke-width: 2; stroke-linecap: round; transform-origin: 110px 110px; transition: transform 900ms var(--ease-out); }
.sys-gauge .pivot { fill: var(--ink); }
.sys-gauge-center { max-width: 100%; margin-top: 8px; text-align: center; }
.sys-gauge-value { font-family: var(--font-display); font-size: 30px; line-height: 34px; font-weight: 300; letter-spacing: -0.035em; white-space: nowrap; }
.sys-gauge-value .unit { margin-left: 3px; font-size: 14px; font-weight: 400; letter-spacing: 0; color: var(--muted); }
.sys-gauge-center .w-sub { margin-top: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sys-gauge-parts { flex: 1 1 0; max-width: 240px; display: flex; flex-direction: column; justify-content: center; gap: 8px; min-width: 0; }
.sys-gauge-part { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; align-items: center; gap: 8px; font-size: 12.5px; line-height: 18px; }
.sys-gauge-part i { width: 10px; height: 10px; border-radius: 3px; }
.sys-gauge-part span { min-width: 0; overflow: hidden; color: var(--text-2); text-overflow: ellipsis; white-space: nowrap; }
.sys-gauge-part b { font-weight: 600; white-space: nowrap; }
.sys-w-text { min-width: 0; }
.sys-w-reason { overflow: hidden; font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.sys-mini { height: 24px; padding: 0 8px; border-radius: var(--radius-sm); font-size: 11.5px; }
.sys-done { color: var(--muted); font-size: 11.5px; white-space: nowrap; }
.sys-w-list .w-row { cursor: pointer; }
.sys-w-list .bar { transition: width var(--dur-slow) var(--ease-out); }
`;
document.head.appendChild(style);

/* --- Mise en forme ----------------------------------------------------- */

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/* « 7,3 millions », « 52 000 ». */
function count(value) {
  if (value >= 1e6) {
    const millions = value / 1e6;
    return `${decimal.format(millions)}${NB}million${millions >= 2 ? "s" : ""}`;
  }
  return integer.format(Math.round(value));
}

/* « 7,3 millions de handles », « 52 000 handles ». */
function countOf(value, noun) {
  return `${count(value)}${value >= 1e6 ? " de" : ""} ${noun}`;
}

function since(milliseconds) {
  return milliseconds ? T.duration((Date.now() - milliseconds) / 1000) : "";
}

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);

/* Ton d'une raison ou d'une alerte : classe des widgets (`.w-*`) et de la page. */
function toneClass(tone) {
  return { critical: "over", warning: "soon" }[tone] || "ok";
}

function toneText(tone) {
  return `sys-tone-${tone === "critical" || tone === "warning" ? tone : "info"}`;
}

function toneIcon(tone) {
  return tone === "info" ? "info" : "alert";
}

/*
  Anime un nombre vers sa nouvelle valeur, seulement si le texte affiché
  change : un relevé qui ne bouge pas ne relance aucune animation.
*/
function setValue(element, value, format, duration = 600) {
  const shown = element.dataset.value;
  if (shown !== undefined && format(Number(shown)) === format(value) && element.innerHTML) {
    element.dataset.value = value;
    return;
  }
  M.tween(element, value, { format, duration });
}

const { collapse, grow } = M;

function flash(element) {
  element.classList.remove("sys-flash");
  void element.offsetWidth;
  element.classList.add("sys-flash");
}

/* --- Noms et icônes des applications ----------------------------------- */

/* Ceux du module Temps d'écran, par le noyau (`ui/core.js`). */
const ensureCatalog = T.ensureApps;
const displayName = T.appName;
const appIcon = T.appIcon;

/* Nom tronqué si nécessaire, nom complet en infobulle. */
function nameSpan(item, extra = "") {
  const name = esc(displayName(item));
  return `<span class="name${extra ? ` ${extra}` : ""}" title="${name}">${name}</span>`;
}

/* --- Raisons et alertes ------------------------------------------------ */

function reasonInfo(reason, suspect) {
  switch (reason.kind) {
    case "handles":
      return {
        title: `${countOf(reason.value, "handles")} ouverts`,
        short: countOf(reason.value, "handles"),
        detail: "Un programme ordinaire en garde quelques milliers. Chacun occupe de la mémoire du noyau, rendue seulement à l’arrêt du processus.",
      };
    case "memory":
      return {
        title: `${bytes(reason.value)} de mémoire`,
        short: `${bytes(reason.value)} de mémoire`,
        detail: `${percent((reason.share || 0) * 100)} de la mémoire de l’ordinateur${suspect.targets.length > 1 ? `, répartis sur ${suspect.targets.length}${NB}processus` : ""}.`,
      };
    case "cpu":
      return {
        title: `${percent(reason.value)} du processeur`,
        short: `${percent(reason.value)} du processeur`,
        detail: `Sans relâche depuis plus de 30${NB}secondes, et sans aucune fenêtre ouverte.`,
      };
    default:
      return {
        title: "Resté seul",
        short: "resté seul",
        detail: `Une commande dont le terminal ou le script s’est fermé${NB}: plus personne ne lit ce qu’elle affiche.`,
      };
  }
}

function alertInfo(alert, memory) {
  switch (alert.kind) {
    case "kernel":
      return {
        title: `Le noyau occupe ${bytes(alert.value)}`,
        detail: `${percent(alert.share * 100)} de la mémoire, contre 1 à 1,5${NB}Go d’ordinaire. La cause habituelle est un processus qui accumule les handles${NB}: ${count(memory.handles)} sont ouverts sur l’ordinateur.`,
      };
    case "pressure":
      return {
        title: `Il ne reste que ${bytes(alert.value)} de mémoire disponible`,
        detail: `Windows écrit sur le disque ce qui ne tient plus en mémoire${NB}: tout ralentit.`,
      };
    default:
      return {
        title: "La mémoire engagée approche de sa limite",
        detail: `${bytes(alert.value)} sur ${bytes(memory.commitLimit)} possibles, fichier d’échange compris. Au-delà, des applications peuvent échouer.`,
      };
  }
}

/* --- Répartition de la mémoire ----------------------------------------- */

const PART_TIPS = {
  apps: "Mémoire que chaque processus est seul à occuper, additionnée.",
  kernel: `Pilotes et objets du système${NB}: fichiers ouverts, handles, tampons.`,
  other: "Bibliothèques communes à plusieurs programmes, fichiers projetés en mémoire, pilotes graphiques.",
  free: "Libre, ou occupé par un cache que Windows rend dès qu’un programme en a besoin.",
};
const PART_COLORS = {
  apps: "var(--mod)",
  other: "color-mix(in srgb, var(--text-2) 26%, var(--surface-2))",
  free: "var(--surface-2)",
};
/* Les grosses applications, de la plus foncée à la plus claire. */
const APP_MIX = [100, 76, 58, 44];

function kernelColor(alerts) {
  const alert = alerts.find((candidate) => candidate.kind === "kernel");
  if (!alert) return "color-mix(in srgb, var(--mod) 30%, var(--surface-3))";
  return alert.tone === "critical" ? "var(--critical)" : "var(--warning)";
}

/* Ton d'une valeur de la légende : le noyau et le disponible peuvent alerter. */
function partTone(id, alerts) {
  const kind = { kernel: "kernel", free: "pressure" }[id];
  const alert = kind && alerts.find((candidate) => candidate.kind === kind);
  return alert ? alert.tone : "";
}

/*
  Les cases de la barre : les grosses applications une à une (2 % de la
  mémoire au moins, quatre au plus), le reste des applications, le noyau,
  le partagé, le disponible.
*/
function barParts(breakdown, memory, alerts, groups) {
  const floor = memory.total * 0.02;
  const big = [...groups].sort((a, b) => b.privateBytes - a.privateBytes)
    .filter((group) => group.privateBytes >= floor && group.privateBytes > 0).slice(0, 4);
  const rest = Math.max(0, breakdown.apps - sum(big, (group) => group.privateBytes));
  return [
    ...big.map((group, index) => ({
      id: `app:${group.key}`, key: group.key, label: displayName(group), value: group.privateBytes,
      color: `color-mix(in srgb, var(--mod) ${APP_MIX[index]}%, var(--surface-2))`,
    })),
    { id: "apps-rest", label: big.length ? "Autres applications" : "Applications", value: rest, color: "color-mix(in srgb, var(--mod) 32%, var(--surface-2))" },
    { id: "kernel", label: "Noyau", value: breakdown.kernel, color: kernelColor(alerts) },
    { id: "other", label: "Partagé et système", value: breakdown.other, color: PART_COLORS.other },
    { id: "free", label: "Disponible", value: breakdown.available },
  ];
}

/* --- Actions ----------------------------------------------------------- */

/* Pendant une boîte de dialogue ou un menu, les listes ne bougent pas. */
function interacting() {
  return Boolean(document.querySelector(".backdrop, .popover"));
}

async function stopTargets(request, item, targets) {
  try {
    const result = await request("terminate", { targets });
    const name = displayName(item);
    T.toast(result.stopped > 1 ? `${result.stopped}${NB}processus de ${name} arrêtés.` : `${name} est arrêté.`, "success");
    if (result.errors.length) T.toast(sentence(result.errors[0]), "error");
    return true;
  } catch (error) {
    T.toast(sentence(error.message), "error");
    return false;
  }
}

async function closeWindows(request, item, entries) {
  let windows = 0;
  let failure = null;
  for (const entry of entries) {
    try {
      const result = await request("close", { target: { pid: entry.pid, started: entry.started } });
      windows += result.windows;
    } catch (error) {
      failure = error;
    }
  }
  if (windows) {
    T.toast(`${displayName(item)} a reçu la demande de fermeture. Elle peut vous proposer d’enregistrer.`, "success");
  } else if (failure) {
    T.toast(sentence(failure.message), "error");
  }
}

/*
  Confirme puis arrête. Une application qui a des fenêtres se voit d'abord
  proposer une fermeture polie, qui lui laisse le temps d'enregistrer.
*/
function confirmStop(request, item, options, done) {
  const targets = options.targets;
  const many = targets.length > 1;
  const name = displayName(item);
  const windowed = (options.windowed || []).length > 0;

  T.dialog({
    title: many ? `Arrêter les ${targets.length}${NB}processus de ${name}${NB}?` : `Arrêter ${name}${NB}?`,
    build(body) {
      body.innerHTML = `
        <div style="color:var(--text-2)">
          <p style="margin:0 0 8px">L’arrêt est immédiat${NB}: ${many ? "ces processus n’ont" : "le processus n’a"} pas l’occasion d’enregistrer, et ce qui ne l’était pas est perdu.</p>
          ${windowed ? "<p style=\"margin:0\">Pour laisser à l’application le temps d’enregistrer, demandez plutôt la fermeture de ses fenêtres.</p>" : ""}
        </div>
        ${item.path ? `<div class="sys-paths"><span class="sys-path" title="${esc(item.path)}">${esc(item.path)}</span></div>` : ""}`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      ...(windowed ? [{
        label: "Demander la fermeture",
        run: async (close) => { close(); await closeWindows(request, item, options.windowed); done(); },
      }] : []),
      {
        label: "Arrêter",
        danger: true,
        icon: "power",
        run: async (close) => { close(); await stopTargets(request, item, targets); done(); },
      },
    ],
  });
}

async function setIgnored(request, item, ignored) {
  try {
    await request("ignore", { key: item.key, ignored });
    T.toast(ignored
      ? `${displayName(item)} n’est plus signalée. Elle reste dans la liste des processus.`
      : `${displayName(item)} est de nouveau surveillée.`, "success");
  } catch (error) {
    T.toast(sentence(error.message), "error");
  }
}

async function reveal(request, item) {
  try {
    await request("reveal", { key: item.key });
  } catch (error) {
    T.toast(sentence(error.message), "error");
  }
}

/* --- Processeur : la courbe ------------------------------------------- */

/*
  Les points viennent de la moitié Rust (`cpuHistory` de « processes ») :
  la surveillance de fond en ajoute un toutes les 10 secondes, la page un
  toutes les 2 secondes. La page s'ouvre donc sur une courbe déjà tracée.
*/
const CPU_PERIOD = 2000;
const CPU_SPAN = 40;
let cpuSamples = [];

function readCpu(processes) {
  cpuSamples = (processes.cpuHistory || []).map(([at, value]) => ({ at, value }));
}

/*
  Trace la courbe. Le point le plus récent entre par la droite pendant une
  période : la tête de la courbe reste au bord et glisse d'une valeur à la
  suivante, au lieu de sauter.
*/
function drawSpark(svg, now) {
  const width = svg.clientWidth;
  const height = svg.clientHeight;
  if (!width || !height || !cpuSamples.length) return;
  const right = width - 6;
  const dx = right / (CPU_SPAN - 1);
  const last = cpuSamples[cpuSamples.length - 1];
  const progress = Math.min(1, (now - last.at) / CPU_PERIOD);
  const y = (value) => height - 8 - (Math.min(100, value) / 100) * (height - 16);
  const xs = cpuSamples.map((sample) => right - ((last.at - sample.at) / CPU_PERIOD + progress - 1) * dx);
  let points = cpuSamples.map((sample, index) => [xs[index], y(sample.value)]);
  // La tête : là où la courbe croise le bord droit.
  let head = points[points.length - 1];
  if (points.length > 1) {
    const a = points[points.length - 2];
    const b = points[points.length - 1];
    const t = b[0] === a[0] ? 1 : Math.max(0, Math.min(1, (right - a[0]) / (b[0] - a[0])));
    head = [right, a[1] + (b[1] - a[1]) * t];
    points = [...points.slice(0, -1), head];
  } else {
    head = [right, points[0][1]];
    points = [[right - dx, head[1]], head];
  }
  let path = `M${points[0][0]} ${points[0][1]}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] || points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] || p2;
    path += `C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
  }
  svg.querySelector(".line").setAttribute("d", path);
  svg.querySelector(".area").setAttribute("d", `${path}L${head[0]} ${height}L${points[0][0]} ${height}Z`);
  svg.querySelector(".head").setAttribute("cx", head[0]);
  svg.querySelector(".head").setAttribute("cy", head[1]);
  const middle = y(50);
  svg.querySelector(".grid").setAttribute("y1", middle);
  svg.querySelector(".grid").setAttribute("y2", middle);
}

/* --- Page : Processus -------------------------------------------------- */

const SORTS = [
  { id: "memory", label: "Mémoire", value: (group) => group.privateBytes },
  { id: "cpu", label: "Processeur", value: (group) => group.cpu },
  { id: "handles", label: "Handles", value: (group) => group.handles },
  { id: "name", label: "Nom" },
];
const HANDLES_ALERT = 50000;
const CELL = {
  memory: (value) => (value >= 1 ? bytes(value) : T.none),
  cpu: (value) => percent(value),
  handles: (value) => count(value),
};

function suspectMeta(suspect) {
  const full = `${suspect.name}${suspect.path ? ` (${suspect.path})` : ""}`;
  // Le nom de l'exécutable, s'il n'est pas déjà le titre de la ligne.
  const parts = displayName(suspect) === suspect.name
    ? []
    : [`<span class="cut" title="${esc(full)}">${esc(suspect.name)}</span>`];
  if (suspect.targets.length === 1) parts.push(`<span>PID ${suspect.targets[0].pid}</span>`);
  else if (suspect.targets.length > 1) parts.push(`<span>${suspect.targets.length}${NB}processus</span>`);
  if (suspect.started) parts.push(`<span class="cut" title="${esc(full)}">lancé il y a ${since(suspect.started)}</span>`);
  return parts.join(T.sep);
}

function suspectInner(suspect) {
  const reasons = suspect.reasons.map((reason) => {
    const info = reasonInfo(reason, suspect);
    return `<div>
      <div class="sys-reason-title ${toneText(reason.tone)}">${T.icon(toneIcon(reason.tone), 14)}<span>${esc(info.title)}</span></div>
      <div class="sys-reason-detail">${esc(info.detail)}</div>
    </div>`;
  }).join("");
  const name = esc(displayName(suspect));
  return `
    ${appIcon(suspect)}
    <div class="sys-sus-main">
      <div class="sys-sus-title"><span class="sys-sus-name" title="${name}">${name}</span>${suspect.protected ? '<span class="sys-flag">protégé</span>' : ""}</div>
      <div class="sys-meta">${suspectMeta(suspect)}</div>
      <div class="sys-reasons">${reasons}</div>
    </div>
    <div class="sys-actions">
      ${suspect.protected || !suspect.targets.length ? "" : `<button class="btn" type="button" data-stop>${T.icon("power", 15)}Arrêter</button>`}
      <button class="btn-icon" type="button" data-menu aria-label="Autres actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>`;
}

function groupRowHtml(group) {
  const multi = group.count > 1;
  const name = esc(displayName(group));
  const sub = displayName(group) === group.name ? (group.path || group.name) : group.name;
  const full = `${group.name}${group.path ? ` (${group.path})` : ""}`;
  return `<div class="sys-grp" data-key="${esc(group.key)}">
    <div class="sys-prow${multi ? " multi" : ""}"${multi ? ' role="button" tabindex="0" aria-expanded="false"' : ""}>
      <span class="sys-chev">${multi ? T.icon("chevronRight", 14) : ""}</span>
      ${appIcon(group)}
      <div class="sys-pname">
        <div class="sys-ptitle"><span class="sys-nm" title="${name}">${name}</span><span class="sys-flag" data-flag></span></div>
        <div class="sys-psub" title="${esc(full)}">${esc(sub)}</div>
      </div>
      <span class="sys-pbar"><i></i></span>
      <span class="sys-n opt" data-col="count"></span>
      <span class="sys-n" data-col="memory"></span>
      <span class="sys-n" data-col="cpu"></span>
      <span class="sys-n" data-col="handles"></span>
      <button class="btn-icon" type="button" data-group-menu aria-label="Actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>
    <div class="sys-kids"><div></div></div>
  </div>`;
}

function childRowHtml(entry) {
  const flags = [entry.windowed ? "fenêtre" : "", entry.orphan ? "resté seul" : ""].filter(Boolean).join(", ");
  return `<div class="sys-prow child" data-pid="${entry.pid}">
    <span></span><span></span>
    <div class="sys-pname">
      <div class="sys-ptitle"><span class="sys-nm">PID ${entry.pid}</span>${flags ? `<span class="sys-flag">${flags}</span>` : ""}</div>
      ${entry.started ? `<div class="sys-psub">depuis ${since(entry.started)}</div>` : ""}
    </div>
    <span class="sys-pbar gap" aria-hidden="true"></span>
    <span class="sys-n opt">${entry.threads}${NB}fils</span>
    <span class="sys-n" data-col="memory">${CELL.memory(entry.privateBytes)}</span>
    <span class="sys-n" data-col="cpu">${CELL.cpu(entry.cpu)}</span>
    <span class="sys-n${entry.handles >= HANDLES_ALERT ? " alert" : ""}" data-col="handles" title="${integer.format(entry.handles)}">${CELL.handles(entry.handles)}</span>
    <button class="btn-icon" type="button" data-process-menu aria-label="Actions sur ce processus" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
  </div>`;
}

function ignoredRowHtml(key) {
  const item = { key, name: key.split("\\").pop() };
  const name = esc(displayName(item));
  return `<div class="sys-ignored-row" data-key="${esc(key)}">
    ${appIcon(item, "md")}
    <div><span class="sys-ignored-name" title="${name}">${name}</span><span class="sys-path" title="${esc(key)}">${esc(key)}</span></div>
    <button class="btn" type="button" data-unignore>Signaler de nouveau</button>
  </div>`;
}

async function renderProcesses(root, ctx) {
  let processes = null;
  let overview = null;
  let sort = "memory";
  let query = "";
  const expanded = new Set();
  const rows = new Map();
  let firstDraw = true;

  const [firstProcesses, firstOverview] = await Promise.all([ctx.request("processes"), ctx.request("overview")]);
  await ensureCatalog();
  processes = firstProcesses;
  overview = firstOverview;
  readCpu(processes);

  root.innerHTML = pageHead("Processus",
    "Ce qui occupe la mémoire et le processeur, et les processus qui ont l’air anormaux.", T.saveState()) + `
    <div class="sys-page">
      <div class="stack">
        <section class="card" id="demo" hidden><div class="sys-note">${T.icon("info", 16)}<span>Mode démonstration${NB}: le relevé est fictif, et aucune action ne vise un vrai processus.</span></div></section>
        <div class="sys-duo">
          <section class="card sys-mem" id="memCard">
            <div class="card-head"><div class="card-title">Mémoire</div><div class="spacer"></div><div class="card-sub" id="memTotal"></div></div>
            <div class="sys-mem-hero"><span class="sys-big" id="memUsed" data-value="0"></span><span class="sys-mem-share" id="memShare"></span></div>
            <div class="sys-membar" id="memBar" role="img" aria-label="Répartition de la mémoire"></div>
            <div class="sys-legend" id="memLegend">${["apps", "kernel", "other", "free"].map((id) => `
              <div data-part="${id}"><div class="sys-key"><i></i><span>${{ apps: "Applications", kernel: "Noyau", other: "Partagé et système", free: "Disponible" }[id]}</span></div><div class="sys-key-value" data-value="0"></div></div>`).join("")}
            </div>
            <div class="sys-alerts" id="alerts"></div>
            <div class="sys-stats">
              <div class="sys-stat"><div class="sys-stat-label">Mémoire engagée</div><div class="sys-stat-value" id="commit"></div><div class="sys-stat-sub" id="commitSub"></div></div>
              <div class="sys-stat"><div class="sys-stat-label">Handles ouverts</div><div class="sys-stat-value" id="handles" data-value="0"></div><div class="sys-stat-sub">sur tout l’ordinateur</div></div>
              <div class="sys-stat"><div class="sys-stat-label">Processus</div><div class="sys-stat-value" id="procCount" data-value="0"></div><div class="sys-stat-sub" id="threads"></div></div>
            </div>
          </section>
          <section class="card sys-cpu">
            <div class="card-head"><div class="card-title">Processeur</div><div class="spacer"></div><div class="card-sub">toutes les applications</div></div>
            <div class="sys-big"><span id="cpuTotal"></span><span class="unit pct">&#8239;%</span></div>
            <div class="sys-cpu-sub" id="cpuTop"></div>
            <div class="sys-spark"><svg id="cpuSvg" aria-hidden="true">
              <defs><linearGradient id="sys-cpu-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--mod);stop-opacity:0.26" /><stop offset="1" style="stop-color:var(--mod);stop-opacity:0" /></linearGradient></defs>
              <line class="grid" x1="0" x2="100%" /><path class="area" /><path class="line" /><circle class="head" r="4" />
            </svg></div>
            <div class="sys-busy" id="busy"></div>
          </section>
        </div>

        <section class="card">
          <div class="card-head"><div class="card-title">À traiter</div><div class="spacer"></div><div class="card-sub" id="suspectsMeta"></div></div>
          <div id="suspects"></div>
        </section>

        <section class="card sys-table-card" data-autosave="off">
          <div class="card-head sys-table-head">
            <div class="card-title">Tous les processus</div>
            <div class="spacer"></div>
            <label class="sys-search">${T.icon("search", 16)}<input class="input" id="search" placeholder="Rechercher…" autocomplete="off" aria-label="Rechercher un processus" /></label>
            <div class="segmented" id="sort" role="group" aria-label="Trier par">${SORTS.map((option) => `<button type="button" data-sort="${option.id}" aria-pressed="${option.id === sort}">${option.label}</button>`).join("")}</div>
          </div>
          <div class="sys-table" id="table">
            <div class="sys-prow head">
              <span></span><span></span><button class="sys-col" type="button" data-sort="name">Application</button><span class="sys-pbar gap" aria-hidden="true"></span>
              <span class="sys-n opt">Processus</span>
              <button class="sys-n" type="button" data-sort="memory">Mémoire</button><button class="sys-n" type="button" data-sort="cpu">Processeur</button><button class="sys-n" type="button" data-sort="handles">Handles</button><span></span>
            </div>
            <div id="groups"></div>
            <div id="noMatch" hidden><div class="empty">${T.icon("search", 24)}<span>Aucun processus ne correspond.</span><button class="btn btn-ghost" type="button" id="clearSearch">Effacer la recherche</button></div></div>
          </div>
        </section>
      </div>

      <section class="sys-section">
        <div class="sys-section-head">
          <h2>Surveillance</h2>
          <p>Le relevé se refait toutes les 10${NB}secondes, même fenêtre fermée.</p>
        </div>
        <div class="card sys-set">
          <label class="toggle">
            <span class="toggle-text">
              <span class="toggle-title">Prévenir quand un processus devient anormal</span>
              <span class="toggle-desc">Une notification propose de l’arrêter quand un processus accumule les handles, ou accapare la mémoire sans aucune fenêtre ouverte.</span>
            </span>
            <input type="checkbox" id="notify" ${overview.notify ? "checked" : ""} />
            <span class="track"><span class="thumb"></span></span>
          </label>
        </div>
      </section>

      <section class="sys-section" id="ignoredSection" hidden>
        <div class="sys-section-head">
          <h2>Applications ignorées</h2>
          <p>Elles restent dans la liste des processus, sans jamais être signalées.</p>
        </div>
        <div class="card sys-set" id="ignored"></div>
      </section>
    </div>`;

  const $ = (selector) => root.querySelector(selector);
  const groupsHost = $("#groups");
  M.trail($("#table"), ".sys-prow:not(.head)");
  // Quand la page défile, la ligne survolée part avec elle : le fond de survol s'efface.
  const hideTrail = () => $("#table > .trail")?.classList.remove("on");
  document.addEventListener("scroll", hideTrail, true);
  ctx.onCleanup(() => document.removeEventListener("scroll", hideTrail, true));

  T.autosave(root, async () => {
    await ctx.request("settings.save", { notify: $("#notify").checked });
  });

  const groupOf = (key) => processes.groups.find((group) => group.key === key);

  /* --- Mémoire ------------------------------------------------------- */

  function focusPart(id) {
    const bar = $("#memBar");
    bar.classList.toggle("focus", Boolean(id));
    bar.querySelectorAll("i").forEach((segment) => {
      const part = segment.dataset.part;
      const lit = id && (part === id || (id === "apps" && (part.startsWith("app:") || part === "apps-rest")));
      segment.classList.toggle("hl", Boolean(lit));
    });
  }

  let parts = [];
  function drawMemory() {
    const { memory, breakdown } = processes;
    const alerts = overview.alerts;
    const total = Math.max(1, memory.total);
    parts = barParts(breakdown, memory, alerts, processes.groups);
    const bar = $("#memBar");
    // Les cases qui disparaissent se referment ; les nouvelles se glissent avant le reste.
    bar.querySelectorAll("i").forEach((segment) => {
      if (segment.dataset.part === "gone" || parts.some((part) => part.id === segment.dataset.part)) return;
      segment.dataset.part = "gone";
      segment.style.width = "0px";
      segment.style.opacity = "0";
      setTimeout(() => segment.remove(), M.still() ? 0 : 900);
    });
    const used = parts.filter((part) => part.id !== "free");
    const scale = Math.min(1, total / Math.max(1, sum(used, (part) => part.value)));
    const fresh = [];
    parts.forEach((part, index) => {
      let segment = [...bar.children].find((node) => node.dataset.part === part.id);
      if (!segment) {
        segment = document.createElement("i");
        segment.dataset.part = part.id;
        if (part.key) segment.className = "app";
        const next = [...bar.children].find((node) => ["apps-rest", "kernel", "other", "free"].includes(node.dataset.part)) || null;
        bar.insertBefore(segment, part.key ? next : null);
        fresh.push([segment, index]);
      }
      if (part.color) segment.style.backgroundColor = part.color;
    });
    // Une case neuve part de zéro : la largeur est posée après une première mise en page.
    if (fresh.length) void bar.offsetWidth;
    parts.forEach((part, index) => {
      if (part.id === "free") return;
      const segment = [...bar.children].find((node) => node.dataset.part === part.id);
      segment.style.transitionDelay = firstDraw ? `${index * 70}ms` : "0ms";
      segment.style.width = `${(part.value * scale / total) * 100}%`;
    });

    setValue($("#memUsed"), breakdown.used, bytesHtml, 900);
    $("#memShare").textContent = `utilisés, soit ${percent(breakdown.used / total * 100)}`;
    $("#memTotal").textContent = `${bytes(memory.total)} au total`;

    const legend = { apps: breakdown.apps, kernel: breakdown.kernel, other: breakdown.other, free: breakdown.available };
    const swatches = { ...PART_COLORS, kernel: kernelColor(alerts) };
    for (const [id, value] of Object.entries(legend)) {
      const cell = $(`#memLegend [data-part="${id}"]`);
      const swatch = cell.querySelector("i");
      swatch.style.background = swatches[id];
      swatch.style.boxShadow = id === "free" ? "inset 0 0 0 1px var(--border-strong)" : "";
      const tone = partTone(id, alerts);
      const valueNode = cell.querySelector(".sys-key-value");
      valueNode.className = `sys-key-value${tone ? ` ${toneText(tone)}` : ""}`;
      setValue(valueNode, value, bytesHtml, 900);
    }
    drawAlerts();

    $("#commit").innerHTML = bytesHtml(memory.commit);
    $("#commitSub").textContent = `sur ${bytes(memory.commitLimit)} possibles, fichier d’échange compris`;
    setValue($("#handles"), memory.handles, count, 1100);
    $("#handles").title = `${integer.format(memory.handles)} handles`;
    setValue($("#procCount"), memory.processes, (value) => integer.format(Math.round(value)), 900);
    $("#threads").textContent = `${integer.format(memory.threads)}${NB}fils d’exécution`;
  }

  function drawAlerts() {
    const box = $("#alerts");
    const alerts = overview.alerts;
    box.querySelectorAll(".sys-alert").forEach((row) => {
      if (row.dataset.leaving || alerts.some((alert) => alert.kind === row.dataset.kind)) return;
      row.dataset.leaving = "1";
      collapse(row);
    });
    for (const alert of alerts) {
      const info = alertInfo(alert, processes.memory);
      const html = `<span class="${toneText(alert.tone)}">${T.icon(toneIcon(alert.tone), 16)}</span>
        <div style="min-width:0"><div class="sys-alert-title ${toneText(alert.tone)}">${esc(info.title)}</div><div class="sys-alert-detail">${esc(info.detail)}</div></div>`;
      let row = [...box.children].find((node) => node.dataset.kind === alert.kind && !node.dataset.leaving);
      if (!row) {
        box.insertAdjacentHTML("beforeend", `<div class="sys-alert" data-kind="${alert.kind}">${html}</div>`);
        row = box.lastElementChild;
        if (!firstDraw) grow(row);
      } else if (row.dataset.html !== html) {
        row.innerHTML = html;
      }
      row.dataset.html = html;
    }
  }

  // Survol de la barre et de la légende : la case ressort, la bulle suit la souris.
  T.tip($("#memBar"), (event) => {
    const segment = event.target.closest("i");
    const part = segment && parts.find((candidate) => candidate.id === segment.dataset.part);
    if (!part) {
      focusPart(null);
      return "";
    }
    focusPart(part.id);
    const total = Math.max(1, processes.memory.total);
    const note = part.key ? "Un clic la retrouve dans la liste." : PART_TIPS[part.id] || PART_TIPS.apps;
    return `<div class="tooltip-title">${esc(part.label)}</div>
      <div class="tooltip-row"><span class="grow">${bytes(part.value)}</span><b>${percent(part.value / total * 100)}</b></div>
      <div class="tooltip-row" style="white-space:normal">${esc(note)}</div>`;
  });
  $("#memBar").addEventListener("mouseleave", () => focusPart(null));
  $("#memBar").addEventListener("click", (event) => {
    const segment = event.target.closest("i.app");
    if (segment) jumpTo(segment.dataset.part.slice(4));
  });
  T.tip($("#memLegend"), (event) => {
    const cell = event.target.closest("[data-part]");
    if (!cell) return "";
    return `<div class="tooltip-title">${esc(cell.querySelector(".sys-key span").textContent)}</div>
      <div class="tooltip-row" style="white-space:normal">${esc(PART_TIPS[cell.dataset.part])}</div>`;
  });
  $("#memLegend").addEventListener("mouseover", (event) => focusPart(event.target.closest("[data-part]")?.dataset.part ?? null));
  $("#memLegend").addEventListener("mouseleave", () => focusPart(null));

  /* --- Processeur ---------------------------------------------------- */

  function drawCpu() {
    const groups = processes.groups;
    const total = Math.min(100, sum(groups, (group) => group.cpu));
    M.roll($("#cpuTotal"), String(Math.round(total)));
    const busiest = [...groups].sort((a, b) => b.cpu - a.cpu || b.privateBytes - a.privateBytes);
    const top = busiest[0];
    $("#cpuTop").innerHTML = top && top.cpu >= 0.1
      ? `le plus actif${NB}: <b>${esc(displayName(top))}</b>, ${percent(top.cpu)}`
      : "au repos";
    $("#cpuTop").title = top && top.cpu >= 0.1 ? `${displayName(top)}, ${percent(top.cpu)}` : "";

    // Les trois plus actives : quand l'une en double une autre, elles glissent.
    const box = $("#busy");
    const three = busiest.slice(0, 3);
    box.querySelectorAll(".sys-busy-row").forEach((row) => {
      if (!three.some((group) => group.key === row.dataset.key)) row.remove();
    });
    for (const group of three) {
      if ([...box.children].some((row) => row.dataset.key === group.key)) continue;
      const name = esc(displayName(group));
      box.insertAdjacentHTML("beforeend", `<div class="sys-busy-row" data-key="${esc(group.key)}">${appIcon(group)}
        <div style="min-width:0"><div class="sys-busy-name" title="${name}">${name}</div><div class="sys-busy-track"><i></i></div></div>
        <span class="sys-busy-value" data-value="0"></span></div>`);
    }
    const nodes = [...box.children];
    M.reorder(nodes, () => three.forEach((group) => box.append(nodes.find((row) => row.dataset.key === group.key))));
    void box.offsetWidth;
    three.forEach((group, index) => {
      const row = nodes.find((node) => node.dataset.key === group.key);
      const fill = row.querySelector(".sys-busy-track i");
      fill.style.transitionDelay = firstDraw ? `${200 + index * 90}ms` : "0ms";
      fill.style.width = `${Math.min(100, group.cpu)}%`;
      setValue(row.querySelector(".sys-busy-value"), group.cpu, percent, 700);
    });
  }

  // La courbe défile en continu ; en mouvement réduit, elle se redessine à chaque relevé.
  const svg = $("#cpuSvg");
  const stopLoop = M.loop((now) => {
    if (!M.still()) drawSpark(svg, Date.now());
  });
  ctx.onCleanup(stopLoop);
  const drawSparkStill = () => {
    const last = cpuSamples[cpuSamples.length - 1];
    if (last) drawSpark(svg, last.at + CPU_PERIOD);
  };

  /* --- À traiter ----------------------------------------------------- */

  function suspectMenu(anchor, suspect) {
    const items = [];
    if (suspect.protected) items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    if (!suspect.protected && suspect.windowed && suspect.targets.length === 1) {
      items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, suspect, suspect.targets); refreshNow(); } });
    }
    if (suspect.path) items.push({ label: "Ouvrir l’emplacement", icon: "folder", action: () => reveal(ctx.request, suspect) });
    items.push({ label: "Voir dans les processus", icon: "apps", action: () => jumpTo(suspect.key) });
    items.push("separator");
    items.push({ label: "Ne plus signaler cette application", icon: "eyeOff", action: async () => { await setIgnored(ctx.request, suspect, true); refreshNow(); } });
    T.popover(anchor, items);
  }

  function drawSuspects() {
    const box = $("#suspects");
    const list = overview.suspects;
    $("#suspectsMeta").textContent = list.length
      ? `${list.length}${NB}élément${list.length > 1 ? "s" : ""}`
      : `Vérifié toutes les 10${NB}secondes`;

    const live = () => [...box.querySelectorAll(".sys-suspect")].filter((row) => !row.dataset.leaving);
    for (const row of live()) {
      if (list.some((suspect) => suspect.id === row.dataset.id)) continue;
      row.dataset.leaving = "1";
      collapse(row).then(() => { if (!overview.suspects.length) showEmpty(); });
    }
    if (!list.length) {
      if (!box.querySelector("[data-leaving]")) showEmpty();
      return;
    }
    box.querySelector(".empty")?.remove();
    let previous = null;
    for (const suspect of list) {
      const inner = suspectInner(suspect);
      let row = live().find((node) => node.dataset.id === suspect.id);
      if (!row) {
        const html = `<div class="sys-suspect" data-id="${esc(suspect.id)}">${inner}</div>`;
        if (previous) previous.insertAdjacentHTML("afterend", html);
        else box.insertAdjacentHTML("afterbegin", html);
        row = previous ? previous.nextElementSibling : box.firstElementChild;
        if (firstDraw) M.stagger([row], { step: 60 });
        else grow(row);
      } else if (row.dataset.html !== inner) {
        row.innerHTML = inner;
      }
      row.dataset.html = inner;
      previous = row;
    }
  }

  function showEmpty() {
    const box = $("#suspects");
    if (box.querySelector(".empty") || overview.suspects.length) return;
    box.innerHTML = `<div class="empty">${T.icon("check", 24)}<span>Rien d’anormal pour l’instant.</span></div>`;
    M.enter(box.firstElementChild, "rise");
  }

  $("#suspects").addEventListener("click", (event) => {
    const row = event.target.closest(".sys-suspect");
    if (!row || row.dataset.leaving) return;
    const suspect = overview.suspects.find((candidate) => candidate.id === row.dataset.id);
    if (!suspect) return;
    if (event.target.closest("[data-stop]")) {
      confirmStop(ctx.request, suspect, {
        targets: suspect.targets,
        windowed: suspect.windowed && suspect.targets.length === 1 ? suspect.targets : [],
      }, refreshNow);
    }
    const menu = event.target.closest("[data-menu]");
    if (menu) suspectMenu(menu, suspect);
  });

  /* --- Tous les processus ------------------------------------------- */

  const option = () => SORTS.find((candidate) => candidate.id === sort);
  const visibleGroups = () => processes.groups
    .filter((group) => !query || [displayName(group), group.name, group.path || ""].some((text) => text.toLowerCase().includes(query)))
    .sort((a, b) => sort === "name"
      ? displayName(a).localeCompare(displayName(b), "fr")
      : option().value(b) - option().value(a));

  function fillKids(row, group) {
    const inner = row.querySelector(".sys-kids > div");
    inner.innerHTML = group.processes.map(childRowHtml).join("");
    inner.dataset.pids = group.processes.map((entry) => entry.pid).join(",");
  }

  function updateKids(row, group) {
    const inner = row.querySelector(".sys-kids > div");
    if (inner.dataset.pids !== group.processes.map((entry) => entry.pid).join(",")) {
      fillKids(row, group);
      return;
    }
    for (const child of inner.children) {
      const entry = group.processes.find((candidate) => String(candidate.pid) === child.dataset.pid);
      if (!entry) continue;
      child.querySelector('[data-col="memory"]').textContent = CELL.memory(entry.privateBytes);
      child.querySelector('[data-col="cpu"]').textContent = CELL.cpu(entry.cpu);
      const handles = child.querySelector('[data-col="handles"]');
      handles.textContent = CELL.handles(entry.handles);
      handles.classList.toggle("alert", entry.handles >= HANDLES_ALERT);
      handles.title = integer.format(entry.handles);
    }
  }

  function setOpen(row, group, open) {
    const head = row.querySelector(".sys-prow");
    if (open) {
      expanded.add(group.key);
      fillKids(row, group);
      row.classList.add("open");
      M.stagger(row.querySelectorAll(".sys-prow.child"), { step: 18, y: 4, duration: 260 });
    } else {
      expanded.delete(group.key);
      row.classList.remove("open");
      // Les lignes ne quittent le document qu'une fois la hauteur refermée.
      setTimeout(() => {
        if (!expanded.has(group.key)) row.querySelector(".sys-kids > div").innerHTML = "";
      }, M.still() ? 0 : 320);
    }
    head.setAttribute("aria-expanded", String(open));
  }

  function updateRow(row, group, metric, max) {
    const head = row.querySelector(".sys-prow");
    const multi = group.count > 1;
    if (multi !== head.classList.contains("multi")) {
      // Une application passe à un seul processus, ou en gagne : la ligne change de nature.
      head.classList.toggle("multi", multi);
      head.querySelector(".sys-chev").innerHTML = multi ? T.icon("chevronRight", 14) : "";
      if (multi) {
        head.setAttribute("role", "button");
        head.setAttribute("tabindex", "0");
        head.setAttribute("aria-expanded", "false");
      } else {
        ["role", "tabindex", "aria-expanded"].forEach((name) => head.removeAttribute(name));
        if (expanded.has(group.key)) setOpen(row, group, false);
      }
    }
    row.querySelector("[data-flag]").textContent = overview.ignored.includes(group.key) ? "ignorée" : "";
    row.querySelector('[data-col="count"]').textContent = group.count;
    for (const column of ["memory", "cpu", "handles"]) {
      const cell = row.querySelector(`.sys-prow:not(.child) [data-col="${column}"]`);
      cell.classList.toggle("on", column === sort);
      const value = SORTS.find((candidate) => candidate.id === column).value(group);
      setValue(cell, value, CELL[column], firstDraw ? 900 : 600);
    }
    const handles = row.querySelector('.sys-prow:not(.child) [data-col="handles"]');
    handles.classList.toggle("alert", group.handles >= HANDLES_ALERT);
    handles.title = integer.format(group.handles);
    const fill = row.querySelector(".sys-pbar i");
    fill.style.width = `${(SORTS.find((candidate) => candidate.id === metric).value(group) / max) * 100}%`;
    if (multi && expanded.has(group.key)) updateKids(row, group);
  }

  function drawTable({ animate = true } = {}) {
    const list = visibleGroups();
    const metric = sort === "name" ? "memory" : sort;
    const max = Math.max(1e-9, ...list.map((group) => SORTS.find((candidate) => candidate.id === metric).value(group)));
    root.querySelectorAll(".sys-prow.head [data-sort]").forEach((button) => button.classList.toggle("on", button.dataset.sort === sort));

    // Les applications disparues se referment.
    for (const [key, row] of rows) {
      if (groupOf(key)) continue;
      rows.delete(key);
      expanded.delete(key);
      row.dataset.leaving = "1";
      if (row.hidden || M.still()) row.remove();
      else collapse(row);
    }
    const before = [...rows.values()].filter((row) => !row.hidden);
    const fresh = [];
    for (const group of processes.groups) {
      if (rows.has(group.key)) continue;
      groupsHost.insertAdjacentHTML("beforeend", groupRowHtml(group));
      const row = groupsHost.lastElementChild;
      rows.set(group.key, row);
      fresh.push(row);
      if (firstDraw) row.querySelectorAll("[data-col]").forEach((cell) => { cell.dataset.value = "0"; });
    }
    if (fresh.length) void groupsHost.offsetWidth;

    const shown = new Set(list.map((group) => group.key));
    for (const [key, row] of rows) row.hidden = !shown.has(key);
    list.forEach((group) => updateRow(rows.get(group.key), group, metric, max));

    const order = list.map((group) => rows.get(group.key));
    const current = [...groupsHost.children].filter((row) => !row.hidden && !row.dataset.leaving);
    const same = current.length === order.length && current.every((row, index) => row === order[index]);
    if (!same) {
      // Chaque ligne se place juste après la précédente : une ligne qui se
      // referme reste à peu près où elle était.
      const apply = () => order.forEach((row, index) => {
        if (index === 0) groupsHost.prepend(row);
        else order[index - 1].after(row);
      });
      const moving = before.filter((row) => !row.hidden);
      if (animate) M.reorder(moving, apply);
      else apply();
    }
    if (!firstDraw) fresh.filter((row) => !row.hidden).forEach((row) => M.enter(row, "fade"));

    $("#noMatch").hidden = list.length > 0;
  }

  function toggleGroup(key) {
    const row = rows.get(key);
    const group = groupOf(key);
    if (!row || !group || group.count < 2) return;
    setOpen(row, group, !expanded.has(key));
  }

  /* « Voir dans les processus » : la ligne vient au centre, s'ouvre et s'éclaire. */
  function jumpTo(key) {
    if (query) {
      $("#search").value = "";
      query = "";
      drawTable({ animate: false });
    }
    const row = rows.get(key);
    const group = groupOf(key);
    if (!row || !group) return;
    if (group.count > 1 && !expanded.has(key)) setOpen(row, group, true);
    const head = row.querySelector(".sys-prow");
    hideTrail();
    head.scrollIntoView({ block: "center", behavior: M.still() ? "auto" : "smooth" });
    setTimeout(() => flash(head), M.still() ? 0 : 250);
  }

  function setSort(id) {
    sort = id;
    root.querySelectorAll("#sort button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.sort === id)));
    drawTable();
  }

  function groupMenu(anchor, group) {
    const stoppable = group.processes.filter((entry) => !entry.protected);
    const windowed = stoppable.filter((entry) => entry.windowed).map((entry) => ({ pid: entry.pid, started: entry.started }));
    const targets = stoppable.map((entry) => ({ pid: entry.pid, started: entry.started }));
    const ignored = overview.ignored.includes(group.key);
    const items = [];
    if (group.protected) items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    if (windowed.length) {
      items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, group, windowed); refreshNow(); } });
    }
    if (targets.length) {
      items.push({
        label: targets.length > 1 ? `Arrêter les ${targets.length}${NB}processus` : "Arrêter",
        icon: "power",
        danger: true,
        action: () => confirmStop(ctx.request, group, { targets, windowed }, refreshNow),
      });
    }
    if (group.path) items.push({ label: "Ouvrir l’emplacement", icon: "folder", action: () => reveal(ctx.request, group) });
    items.push("separator");
    items.push(ignored
      ? { label: "Signaler de nouveau cette application", icon: "eye", action: async () => { await setIgnored(ctx.request, group, false); refreshNow(); } }
      : { label: "Ne plus signaler cette application", icon: "eyeOff", action: async () => { await setIgnored(ctx.request, group, true); refreshNow(); } });
    T.popover(anchor, items);
  }

  function processMenu(anchor, group, entry) {
    const target = { pid: entry.pid, started: entry.started };
    const items = [{ label: `PID ${entry.pid}`, heading: true }];
    if (entry.protected) {
      items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    } else {
      if (entry.windowed) {
        items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, group, [target]); refreshNow(); } });
      }
      items.push({
        label: "Arrêter ce processus",
        icon: "power",
        danger: true,
        action: () => confirmStop(ctx.request, group, { targets: [target], windowed: entry.windowed ? [target] : [] }, refreshNow),
      });
    }
    T.popover(anchor, items);
  }

  $("#table").addEventListener("click", (event) => {
    const headButton = event.target.closest(".sys-prow.head [data-sort]");
    if (headButton) {
      setSort(headButton.dataset.sort);
      return;
    }
    if (event.target.closest("#clearSearch")) {
      $("#search").value = "";
      query = "";
      drawTable();
      $("#search").focus();
      return;
    }
    const row = event.target.closest(".sys-grp");
    if (!row) return;
    const group = groupOf(row.dataset.key);
    if (!group) return;
    const groupButton = event.target.closest("[data-group-menu]");
    if (groupButton) {
      groupMenu(groupButton, group);
      return;
    }
    const processButton = event.target.closest("[data-process-menu]");
    if (processButton) {
      const entry = group.processes.find((candidate) => String(candidate.pid) === processButton.closest(".sys-prow").dataset.pid);
      if (entry) processMenu(processButton, group, entry);
      return;
    }
    if (event.target.closest(".sys-prow.multi")) toggleGroup(group.key);
  });
  $("#table").addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches(".sys-prow.multi")) {
      event.preventDefault();
      toggleGroup(event.target.closest(".sys-grp").dataset.key);
    }
  });
  $("#sort").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-sort]");
    if (button) setSort(button.dataset.sort);
  });
  $("#search").addEventListener("input", (event) => {
    query = event.target.value.trim().toLowerCase();
    drawTable({ animate: false });
  });
  $("#search").addEventListener("keydown", (event) => {
    if (event.key === "Escape" && event.target.value) {
      event.stopPropagation();
      event.target.value = "";
      query = "";
      drawTable({ animate: false });
    }
  });

  /* --- Applications ignorées ---------------------------------------- */

  function drawIgnored() {
    const section = $("#ignoredSection");
    const box = $("#ignored");
    const keys = overview.ignored;
    if (!keys.length) {
      // Plus aucune : toute la section s'efface, puis se ferme.
      if (section.hidden || section.dataset.leaving) return;
      section.dataset.leaving = "1";
      M.leave(section, "rise").then(() => {
        if (overview.ignored.length) return;
        section.hidden = true;
        box.innerHTML = "";
        reopen(section);
      });
      return;
    }
    if (section.dataset.leaving) reopen(section);
    const live = () => [...box.children].filter((row) => !row.dataset.leaving);
    for (const row of live()) {
      if (keys.includes(row.dataset.key)) continue;
      row.dataset.leaving = "1";
      collapse(row);
    }
    let previous = null;
    for (const key of keys) {
      let row = live().find((node) => node.dataset.key === key);
      if (!row) {
        const html = ignoredRowHtml(key);
        if (previous) previous.insertAdjacentHTML("afterend", html);
        else box.insertAdjacentHTML("afterbegin", html);
        row = previous ? previous.nextElementSibling : box.firstElementChild;
        const opening = section.hidden;
        section.hidden = false;
        if (!firstDraw) grow(opening ? section : row);
      }
      previous = row;
    }
  }

  /* Rend une section effacée par M.leave() de nouveau visible et cliquable. */
  function reopen(section) {
    delete section.dataset.leaving;
    section.inert = false;
    section.getAnimations().forEach((animation) => animation.cancel());
  }

  $("#ignored").addEventListener("click", async (event) => {
    const row = event.target.closest("[data-unignore]")?.closest(".sys-ignored-row");
    if (!row || row.dataset.leaving) return;
    const key = row.dataset.key;
    await setIgnored(ctx.request, { key, name: key.split("\\").pop() }, false);
    refreshNow();
  });

  /* --- Relevés ----------------------------------------------------------

    Toutes les 2 secondes, le processeur ; une fois sur deux, tout le reste
    (mémoire, liste, à traiter). Pendant un menu ou une boîte de dialogue,
    les listes ne bougent pas : leur ancre resterait sinon en l'air.
  */

  function drawAll() {
    $("#demo").hidden = !processes.demo;
    drawMemory();
    drawCpu();
    drawSuspects();
    drawIgnored();
    drawTable({ animate: !firstDraw });
  }

  drawAll();
  if (M.still()) drawSparkStill();
  M.stagger(root.querySelectorAll(".sys-page > .stack > :not([hidden]), .sys-page > .sys-section:not([hidden])"), { step: 45 });
  M.stagger([...groupsHost.children].filter((row) => !row.hidden).slice(0, 16), { step: 30 });
  firstDraw = false;
  if (ctx.params.focus) setTimeout(() => jumpTo(ctx.params.focus), M.still() ? 0 : 300);

  let tick = 0;
  let running = false;
  let again = null;

  async function refresh(full) {
    if (running) {
      again = again || full;
      return;
    }
    running = true;
    try {
      const [nextProcesses, nextOverview] = await Promise.all([
        ctx.request("processes"),
        full ? ctx.request("overview") : Promise.resolve(null),
      ]);
      if (!root.isConnected) return;
      await ensureCatalog();
      processes = nextProcesses;
      if (nextOverview) overview = nextOverview;
      readCpu(processes);
      if (M.still()) drawSparkStill();
      drawCpu();
      if (!full) return;
      $("#demo").hidden = !processes.demo;
      drawMemory();
      if (interacting()) return;
      drawSuspects();
      drawIgnored();
      drawTable();
    } finally {
      running = false;
      if (again !== null && root.isConnected) {
        const next = again;
        again = null;
        refresh(next).catch((error) => console.error(error));
      }
    }
  }

  // Après une action : un relevé complet tout de suite, pour en voir l'effet.
  function refreshNow() {
    refresh(true).catch((error) => console.error(error));
  }

  ctx.every(CPU_PERIOD / 1000, () => {
    tick += 1;
    refresh(tick % 2 === 0).catch((error) => console.error(error));
  });
}

/* Les anciennes adresses du module (« Encombrement ») mènent à la page Processus. */
function redirect(root, ctx) {
  setTimeout(() => ctx.navigate("processes", ctx.params), 0);
}

/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: MODULE,
  name: "Système",
  icon: "gauge",
  color: "blue",
  // Demandes proposées par le panneau de l’assistant sur ses pages.
  assist: {
    suggestions: [
      "Qu’est-ce qui occupe la mémoire en ce moment ?",
      "Quels processus je peux arrêter sans risque ?",
    ],
  },
  description: "Ce qui occupe la mémoire et le processeur, et de quoi y remédier.",
  pages: [
    { id: "processes", title: "Processus", icon: "cpu", render: renderProcesses },
    { id: "overview", title: "Processus", icon: "cpu", hidden: true, render: redirect },
  ],
});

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

T.widget({
  id: "system.memory",
  module: MODULE,
  title: "Mémoire",
  description: "La part de mémoire occupée, et ce qui l’occupe : applications, noyau, disponible.",
  icon: "memory",
  sizes: ["m", "s"],
  refresh: 4,
  async render(el, ctx) {
    const data = await ctx.request("overview");
    const { memory, breakdown, alerts } = data;
    const total = Math.max(1, memory.total);
    const ratio = Math.min(1, breakdown.used / total);
    const state = ctx.state;

    if (!state.ticks) {
      const parts = ctx.size === "s" ? "" : `<div class="sys-gauge-parts">${["apps", "kernel", "free"].map((id) => `
        <div class="sys-gauge-part" data-part="${id}"><i></i><span>${{ apps: "Applications", kernel: "Noyau", free: "Disponible" }[id]}</span><b></b></div>`).join("")}</div>`;
      el.innerHTML = `<div class="sys-gauge-wrap">
        <div class="sys-gauge" role="img">${gaugeSvg()}
          <div class="sys-gauge-center"><div class="sys-gauge-value" data-value="0"></div><div class="w-sub"></div></div>
        </div>${parts}</div>`;
      state.ticks = [...el.querySelectorAll(".gt")];
      state.lit = -1;
      el.querySelector(".sys-gauge").addEventListener("click", () => ctx.open("system/processes"));
    }

    // Les graduations s'allument une à une, dans le sens de l'aiguille.
    const pressure = alerts.find((alert) => alert.kind === "pressure");
    el.querySelector(".sys-gauge").style.setProperty("--gauge-on", pressure ? (pressure.tone === "critical" ? "var(--critical)" : "var(--warning)") : "var(--mod)");
    const lit = Math.round(ratio * (GAUGE_TICKS - 1));
    const from = state.lit;
    state.ticks.forEach((tick, index) => {
      const on = index <= lit;
      if (tick.classList.contains("on") === on) return;
      const delay = M.still() ? 0 : Math.abs(index - (from < 0 ? 0 : from)) * 12;
      setTimeout(() => tick.classList.toggle("on", index <= state.lit), delay);
    });
    state.lit = lit;
    el.querySelector(".needle").style.transform = `rotate(${-90 + ratio * 180}deg)`;
    setValue(el.querySelector(".sys-gauge-value"), breakdown.used, bytesHtml, 900);
    const share = `${percent(ratio * 100)} de ${bytes(memory.total)}`;
    el.querySelector(".sys-gauge-center .w-sub").textContent = share;
    el.querySelector(".sys-gauge").setAttribute("aria-label", `Mémoire occupée${NB}: ${bytes(breakdown.used)}, ${share}`);

    if (ctx.size !== "s") {
      const values = { apps: breakdown.apps, kernel: breakdown.kernel, free: breakdown.available };
      const swatches = { apps: PART_COLORS.apps, kernel: kernelColor(alerts), free: PART_COLORS.free };
      for (const [id, value] of Object.entries(values)) {
        const row = el.querySelector(`.sys-gauge-part[data-part="${id}"]`);
        const swatch = row.querySelector("i");
        swatch.style.background = swatches[id];
        swatch.style.boxShadow = id === "free" ? "inset 0 0 0 1px var(--border-strong)" : "";
        const tone = partTone(id, alerts);
        const valueNode = row.querySelector("b");
        valueNode.className = tone ? toneText(tone) : "";
        setValue(valueNode, value, bytes, 900);
        row.title = PART_TIPS[id];
      }
    }
  },
});

/*
  Arrêt en deux temps dans un widget, trop petit pour une boîte de dialogue :
  le premier clic arme le bouton, le second, dans les 4 secondes, arrête.
*/
const armed = new Map();
const outcomes = new Map();

T.widget({
  id: "system.clutter",
  module: MODULE,
  title: "Processus à traiter",
  description: "Les processus anormaux, avec de quoi les arrêter sur place.",
  icon: "gauge",
  sizes: ["m", "l"],
  refresh: 5,
  async render(el, ctx) {
    const data = await ctx.request("overview");
    await ensureCatalog();
    const now = Date.now();
    for (const [id, until] of armed) if (until < now) armed.delete(id);
    for (const [id, outcome] of outcomes) if (outcome.until < now) outcomes.delete(id);

    const suspects = data.suspects;
    const top = data.top[0];
    // Ne réécrit le widget que si ce qu'il montre a changé.
    const signature = JSON.stringify([
      suspects.map((suspect) => [suspect.id, suspect.reasons[0] && reasonInfo(suspect.reasons[0], suspect).short, displayName(suspect)]),
      [...armed.keys()], [...outcomes.entries()].map(([id, outcome]) => [id, outcome.short]),
      suspects.length ? null : top && [top.key, bytes(top.privateBytes)],
    ]);
    if (ctx.state.signature === signature && el.firstElementChild) return;
    const first = ctx.state.signature === undefined;
    ctx.state.signature = signature;

    if (!suspects.length) {
      el.innerHTML = `<div class="empty" style="padding:8px 0">${T.icon("check", 24)}<span>Rien d’anormal</span>
        ${top ? `<span class="name block" title="${esc(displayName(top))}" style="max-width:100%;min-width:0">La plus gourmande${NB}: ${esc(displayName(top))}, ${bytes(top.privateBytes)}</span>` : ""}</div>`;
      return;
    }

    let shown = [];
    const build = () => {
      shown = fitRows(el, suspects, (suspect) => {
        const reason = suspect.reasons[0];
        const info = reasonInfo(reason, suspect);
        const outcome = outcomes.get(suspect.id);
        let action = "";
        if (outcome) {
          action = `<span class="sys-done" title="${esc(outcome.text)}">${esc(outcome.short)}</span>`;
        } else if (!suspect.protected && suspect.targets.length) {
          action = armed.has(suspect.id)
            ? `<button class="btn btn-danger sys-mini" type="button" data-stop="${esc(suspect.id)}">Confirmer</button>`
            : `<button class="btn sys-mini" type="button" data-stop="${esc(suspect.id)}">Arrêter</button>`;
        }
        return `<div class="w-row" data-key="${esc(suspect.id)}">${appIcon(suspect)}
          <div class="sys-w-text">${nameSpan(suspect, "block")}<div class="sys-w-reason ${toneText(reason.tone)}" title="${esc(info.title)}">${esc(info.short)}</div></div>
          ${action || "<span></span>"}</div>`;
      }, { gap: 8, listClass: "sys-w-list" });
    };
    // Les lignes restantes glissent quand une autre arrive ou part.
    if (first) build();
    else M.swap(el, build);

    el.querySelectorAll(".w-row[data-key]").forEach((row) => {
      row.addEventListener("click", () => ctx.open("system/processes"));
    });
    el.querySelectorAll("[data-stop]").forEach((button) => button.addEventListener("click", async (event) => {
      event.stopPropagation();
      const suspect = shown.find((candidate) => candidate.id === button.dataset.stop);
      if (!suspect) return;
      if (!armed.has(suspect.id)) {
        armed.set(suspect.id, Date.now() + 4000);
        this.render(el, ctx);
        setTimeout(() => { if (armed.delete(suspect.id)) this.render(el, ctx); }, 4100);
        return;
      }
      armed.delete(suspect.id);
      try {
        const result = await ctx.request("terminate", { targets: suspect.targets });
        outcomes.set(suspect.id, { short: "Arrêté", text: `${result.stopped}${NB}processus arrêté${result.stopped > 1 ? "s" : ""}`, until: Date.now() + 6000 });
      } catch (error) {
        outcomes.set(suspect.id, { short: "Échec", text: sentence(error.message), until: Date.now() + 8000 });
      }
      this.render(el, ctx);
    }));
  },
});

T.widget({
  id: "system.top",
  module: MODULE,
  title: "Les plus gourmandes",
  description: "Les applications qui occupent le plus de mémoire, tous processus confondus.",
  icon: "memory",
  sizes: ["m", "l"],
  refresh: 5,
  async render(el, ctx) {
    const data = await ctx.request("overview");
    await ensureCatalog();
    const top = data.top.filter((group) => group.privateBytes > 0);
    if (!top.length) {
      ctx.state.keys = null;
      el.innerHTML = `<div class="empty">${T.icon("memory", 24)}<span>Aucune mesure disponible</span></div>`;
      return;
    }
    const max = Math.max(1, ...top.map((group) => group.privateBytes));
    const width = (group) => `${(group.privateBytes / max) * 100}%`;
    const keys = top.map((group) => group.key).join("\n");

    // Même classement : seules les valeurs et les barres bougent.
    if (ctx.state.keys === keys && el.querySelector(".w-row")) {
      el.querySelectorAll(".w-row[data-key]").forEach((row) => {
        const group = top.find((candidate) => candidate.key === row.dataset.key);
        if (!group) return;
        setValue(row.querySelector(".value"), group.privateBytes, bytes, 700);
        row.querySelector(".bar").style.width = width(group);
      });
      return;
    }
    const first = ctx.state.keys === undefined;
    ctx.state.keys = keys;
    const build = () => fitRows(el, top, (group) => `
      <div class="w-row" data-key="${esc(group.key)}" title="${esc(group.path || group.name)}">${appIcon(group)}${nameSpan(group)}<span class="value" data-value="${group.privateBytes}">${bytes(group.privateBytes)}</span>
      <span></span><div class="bar" style="width:${first ? 0 : width(group)}"></div></div>`,
    // Un classement s'arrête à ce qui tient, sans « et N autres ».
    { gap: ctx.size === "l" ? 12 : 8, more: false, listClass: "sys-w-list" });
    if (first) {
      build();
      // Au premier rendu, les barres se remplissent depuis zéro.
      void el.offsetWidth;
      el.querySelectorAll(".w-row[data-key]").forEach((row) => {
        const group = top.find((candidate) => candidate.key === row.dataset.key);
        row.querySelector(".bar").style.width = width(group);
      });
    } else {
      M.swap(el, build);
    }
    el.querySelectorAll(".w-row[data-key]").forEach((row) => row.addEventListener("click", () =>
      ctx.open("system/processes", { focus: row.dataset.key })));
  },
});
