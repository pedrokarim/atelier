/*
  Module « Synthèse vocale », moitié page. Une seule page, Lecture : en haut
  le lecteur (texte à lire, onde) et les deux raccourcis, en dessous les
  réglages, enregistrés seuls. La moitié Rust (`src/modules/speech`) détient
  les raccourcis globaux, lit le presse-papiers, traduit et ouvre Edge.

  La lecture se fait dans une fenêtre Edge qui ne renvoie pas sa progression :
  l'onde bouge pendant une durée estimée d'après la longueur du texte et le
  débit, rien de plus.
*/

const MODULE = "speech";
const T = Atelier;
const NB = T.NBSP;
const { pageHead } = T;
const motion = T.motion;

/* --- Styles propres au module ------------------------------------------ */

const style = document.createElement("style");
style.textContent = `
.sp-page { container: sp-page / inline-size; }
.sp-tone-ok { color: var(--good-text); }
.sp-tone-warn { color: var(--warning-text); }
.sp-tone-bad { color: var(--critical-text); }
.sp-tone-muted { color: var(--muted); }
.sp-path { font-family: var(--mono); font-size: 12px; }

/* Ancien programme */
.sp-facts { display: grid; gap: 8px; margin: 12px 0 0; padding: 0; list-style: none; color: var(--text-2); font-size: 13px; line-height: 18px; }
.sp-facts li { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 8px; align-items: start; }
.sp-facts svg { margin-top: 2px; color: var(--muted); }
.sp-facts li > span { min-width: 0; overflow-wrap: anywhere; }
.sp-legacy-text { margin: 0; color: var(--text-2); font-size: 13px; line-height: 20px; }
.sp-legacy-note { margin-top: 12px; color: var(--muted); font-size: 12.5px; line-height: 18px; overflow-wrap: anywhere; }
.sp-legacy-actions { margin-top: 24px; }

/* En haut : lecteur et raccourcis, côte à côte quand la place le permet. */
.sp-top { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.sp-top > .card { display: flex; flex-direction: column; }
/* L'écart de la grille suffit : pas de marge en plus entre les deux cartes. */
.sp-top > .card + .card { margin-top: 0; }
.sp-meta { flex: 0 1 auto; min-width: 0; margin-left: auto; overflow: hidden; color: var(--muted); font-size: 12px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.sp-meta.over { color: var(--warning-text); }

textarea.input.sp-text { flex: 1; display: block; min-height: 168px; padding: 12px 16px; font-size: 14px; line-height: 22px; resize: vertical; }
textarea.input.sp-text.invalid { animation: sp-shake 320ms; }
.sp-controls { display: flex; align-items: center; gap: 12px; min-width: 0; margin-top: 16px; }
.sp-controls .btn { flex: none; }
.sp-play { flex: none; display: grid; place-items: center; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: var(--ink); color: var(--on-ink); cursor: pointer; transition: transform 120ms ease, background var(--dur-instant) ease; }
.sp-play:hover { background: color-mix(in srgb, var(--ink) 86%, var(--surface)); }
.sp-play:active { transform: scale(0.94); }
.sp-play:focus-visible { outline: none; box-shadow: var(--ring); }
.sp-play svg { width: 16px; height: 16px; fill: currentColor; }

/* L'onde : des barres à la couleur du module, hautes pendant la lecture. */
.sp-wave { flex: 1; min-width: 0; display: flex; align-items: center; gap: 3px; height: 36px; overflow: hidden; }
.sp-wave i { flex: 1 1 0; min-width: 2px; height: 4px; border-radius: 2px; background: var(--mod); opacity: 0.35; transition: height 110ms ease, opacity 200ms ease; }
.sp-wave.speaking i { opacity: 0.9; }

.sp-last { display: flex; align-items: baseline; gap: 8px; min-width: 0; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border); color: var(--muted); font-size: 12.5px; line-height: 16px; }
.sp-last b { flex: none; color: var(--text-2); font-weight: 500; }
.sp-last span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-last span.error { color: var(--critical-text); }
.sp-last span.fresh { animation: sp-fresh 900ms ease; }

/* Raccourcis : des touches qui s'enfoncent. */
.sp-hk + .sp-hk { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border); }
.sp-hk-title { margin-bottom: 8px; overflow-wrap: anywhere; color: var(--text-2); font-size: 12.5px; font-weight: 500; line-height: 16px; }
.sp-capture { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 60px; padding: 8px 16px 8px 12px; border: 0; border-radius: var(--radius); background: var(--surface-2); color: var(--text-2); font: inherit; text-align: left; cursor: pointer; transition: box-shadow 160ms ease, background 160ms ease; }
.sp-capture:hover { background: var(--surface-3); }
.sp-capture:focus-visible { outline: none; box-shadow: var(--ring); }
.sp-capture.capturing { background: var(--surface); box-shadow: 0 0 0 2px var(--ink); }
.sp-capture.invalid { box-shadow: 0 0 0 2px var(--critical); animation: sp-shake 320ms; }
.sp-capture > svg { flex: none; color: var(--muted); }
.sp-keys { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.sp-key { display: inline-grid; place-items: center; min-width: 40px; max-width: 100%; height: 36px; padding: 0 12px; overflow: hidden; border-radius: var(--radius-sm); background: var(--surface); color: var(--text); font: 600 14px/1 var(--font); text-overflow: ellipsis; white-space: nowrap; box-shadow: 0 0 0 1px var(--border-strong), 0 3px 0 var(--border-strong); transform: translateY(-1px); transition: transform 90ms ease, box-shadow 90ms ease, background 120ms ease; }
.sp-key.down { transform: translateY(2px); box-shadow: 0 0 0 1px var(--border-strong), 0 0 0 var(--border-strong); background: color-mix(in srgb, var(--mod) 16%, var(--surface)); }
.sp-key.pop { animation: sp-pop 300ms var(--ease-out) backwards; }
.sp-plus { color: var(--text-2); font-size: 12px; }
.sp-none { color: var(--muted); font-size: 13px; }
.sp-prompt { color: var(--text-2); font-size: 13px; }
.sp-prompt::after { content: ""; display: inline-block; width: 1.5px; height: 16px; margin-left: 4px; vertical-align: -3px; background: var(--ink); animation: sp-blink 1s steps(1) infinite; }
.sp-hk-state { display: flex; align-items: center; gap: 8px; min-height: 16px; margin-top: 8px; font-size: 12.5px; line-height: 16px; }
.sp-hk-state > span { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.sp-hk-state svg { flex: none; }
.sp-hk-error { margin-top: 4px; color: var(--critical-text); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.sp-hk-hint { margin-top: 4px; color: var(--muted); font-size: 12.5px; line-height: 18px; }
.sp-hk-hint:empty, .sp-hk-error:empty { display: none; }
.sp-hk-foot { margin: auto 0 0; padding-top: 16px; color: var(--muted); font-size: 12.5px; line-height: 18px; }

/* Réglages : deux colonnes de listes. */
.sp-columns { display: grid; grid-template-columns: minmax(0, 1fr); gap: 32px 16px; align-items: start; margin-top: 32px; scroll-margin-top: 24px; }
.sp-col { display: grid; gap: 32px; min-width: 0; }
.sp-section { min-width: 0; }
.sp-section-head { margin-bottom: 12px; }
.sp-section-head h2 { margin: 0; font-size: 15px; font-weight: 600; line-height: 20px; }
.sp-section-head p { margin: 4px 0 0; color: var(--text-2); font-size: 13px; line-height: 18px; overflow-wrap: anywhere; }
.sp-list { border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-md), var(--highlight); overflow: hidden; }
.sp-row { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; min-height: 64px; margin: 0; padding: 12px 16px; border: 0; }
.sp-row + .sp-row::before { content: ""; position: absolute; top: 0; left: 16px; right: 16px; height: 1px; background: var(--border); }
label.sp-row { cursor: pointer; }
label.sp-row:hover { background: color-mix(in srgb, var(--surface-2) 50%, transparent); }
/* Sur le fond de survol, le gris clair perd son contraste. */
label.sp-row:hover .sp-set-desc { color: var(--text-2); }
.sp-row.toggle { padding: 12px 16px; border-bottom: 0; }
.sp-row.toggle .track { order: 2; }
.sp-row.stacked { flex-direction: column; align-items: stretch; flex-wrap: nowrap; gap: 8px; }
.sp-row.stacked > .sp-set-text { flex: none; }
/* shortcut: lignes de réglage recopiées des .set-* de shell.html, à fusionner quand ces classes passeront dans core.css. */
.sp-set-text { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; }
.sp-set-title { color: var(--text); font-size: 14px; font-weight: 500; line-height: 20px; }
.sp-set-desc { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; overflow-wrap: anywhere; }
.sp-set-control { flex: 0 1 auto; display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%; }
.sp-set-control .input { width: 200px; max-width: 100%; }
.sp-set-control .input.short { width: 88px; }
.sp-lang-name { width: 104px; min-width: 0; overflow: hidden; color: var(--muted); font-size: 12.5px; text-overflow: ellipsis; white-space: nowrap; }
.sp-with-button { display: flex; gap: 8px; width: 100%; min-width: 0; }
.sp-with-button .input { flex: 1; min-width: 0; }
.sp-with-button .btn { flex: none; }
.sp-input-path:not(:placeholder-shown) { font-family: var(--mono); font-size: 12px; }
.sp-detected { display: flex; gap: 4px; min-width: 0; color: var(--muted); font-size: 12px; line-height: 16px; }
.sp-detected > span { flex: none; }
.sp-detected > .sp-path { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-detected.missing { color: var(--warning-text); }

/* Mode d'ouverture : un rond plein à l'encre. */
.sp-sr { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.sp-radio { flex: none; position: relative; width: 20px; height: 20px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--border-strong); transition: box-shadow 140ms ease, background 140ms ease; }
.sp-radio::after { content: ""; position: absolute; inset: 6px; border-radius: 50%; background: var(--on-ink); transform: scale(0); transition: transform 180ms var(--ease-out); }
input:checked + .sp-radio { background: var(--ink); box-shadow: none; }
input:checked + .sp-radio::after { transform: scale(1); }
input:focus-visible + .sp-radio { box-shadow: var(--ring); }

/* Curseurs : remplis à l'encre jusqu'au pouce ; « Système » tant qu'on n'y touche pas. */
.sp-slider { display: flex; align-items: center; gap: 8px; min-width: 0; }
.sp-range { -webkit-appearance: none; appearance: none; flex: 0 1 160px; width: 160px; min-width: 96px; height: 20px; margin: 0; background: transparent; cursor: pointer; --p: 50%; }
.sp-range::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(90deg, var(--ink) var(--p), var(--surface-3) var(--p)); }
.sp-range::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; margin-top: -6px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px var(--border-strong), 0 1px 3px rgb(0 0 0 / 25%); transition: transform 120ms ease; }
.sp-range:active::-webkit-slider-thumb { transform: scale(1.15); }
.sp-range:focus-visible { outline: none; }
.sp-range:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 1px var(--border-strong), var(--ring); }
.sp-range.unset { --p: 0%; }
.sp-range.unset::-webkit-slider-thumb { background: var(--surface-2); }
.sp-slider-value { flex: none; width: 56px; color: var(--text); font-weight: 500; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.sp-slider-value.unset { color: var(--muted); font-weight: 400; }
.sp-reset { flex: none; display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--muted); cursor: pointer; }
.sp-reset:hover { background: var(--surface-2); color: var(--text); }
.sp-reset:focus-visible { outline: none; box-shadow: var(--ring); }
.sp-reset[disabled] { visibility: hidden; }

.sp-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.sp-url { max-height: 140px; margin-top: 12px; padding: 8px 12px; overflow-x: hidden; overflow-y: auto; border-radius: var(--radius); background: var(--surface-2); color: var(--text-2); font: 12px/18px var(--mono); word-break: break-all; user-select: text; }
.sp-url-meta { margin-top: 8px; color: var(--muted); font-size: 12px; line-height: 16px; }
.sp-preview:empty { display: none; }

/* Choix d'une application installée dans Edge. */
.sp-apps { display: grid; gap: 8px; }
.sp-app { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: center; width: 100%; padding: 8px 12px; border: 0; border-radius: var(--radius); background: var(--surface-2); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.sp-app:hover { background: var(--surface-3); }
.sp-app:focus-visible { outline: none; box-shadow: var(--ring); }
.sp-app-text { min-width: 0; }
.sp-app-name { display: block; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.sp-app-id { display: block; overflow: hidden; color: var(--text-2); font: 11.5px var(--mono); text-overflow: ellipsis; white-space: nowrap; }
.sp-app-profile { color: var(--text-2); font-size: 12px; white-space: nowrap; }

@container sp-page (min-width: 880px) {
  .sp-top { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); }
  .sp-columns { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

/* Widget : le bouton de lecture et l'onde, puis le raccourci. */
.sp-w { display: flex; flex-direction: column; gap: 12px; height: 100%; min-width: 0; }
.sp-w-reader { display: flex; align-items: center; gap: 12px; min-width: 0; }
.sp-w .sp-wave { height: 32px; }
.sp-w-text { min-width: 0; margin-top: auto; }
.sp-w-keys { overflow: hidden; color: var(--text); font-size: 12.5px; font-weight: 550; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.sp-w .w-sub { margin-top: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-w .w-sub.over { color: var(--critical-text); }

@keyframes sp-pop { from { transform: translateY(6px) scale(0.85); opacity: 0; } }
@keyframes sp-shake { 20%, 60% { transform: translateX(-4px); } 40%, 80% { transform: translateX(4px); } }
@keyframes sp-blink { 50% { opacity: 0; } }
@keyframes sp-fresh { from { color: var(--text); } }
`;
document.head.appendChild(style);

/* --- Mise en forme ----------------------------------------------------- */

const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const characters = (count) => `${integer.format(count)}${NB}caractère${count > 1 ? "s" : ""}`;

const LAUNCH_MODES = [
  { value: "app", title: "Fenêtre applicative Edge", desc: "Fonctionne sans rien installer. Une fenêtre par lecture." },
  { value: "pwa", title: "PWA installée", desc: "Réutilise la fenêtre déjà ouverte. Demande l’identifiant de l’application." },
  { value: "tab", title: "Onglet ordinaire", desc: "Ouvre un onglet dans la fenêtre Edge courante." },
];

const SOURCES = {
  hotkey: "par le raccourci",
  page: "depuis Atelier",
  text: "texte saisi",
};

const PLAY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>';

const languages = new Intl.DisplayNames(["fr"], { type: "language" });

/* Le nom d'une langue : « japonais » pour `ja`, le code s'il est inconnu. */
function languageName(code) {
  try {
    return languages.of(code) || code;
  } catch {
    return code;
  }
}

/* « Ctrl + Alt + S » : un raccourci en texte, pour le widget et les infobulles. */
const spacedKeys = (spec) => spec.split("+").join(" + ");

/* La dernière lecture en une ligne : `text` pour l'infobulle, `html` pour l'affichage. */
function lastRead(last) {
  if (!last) {
    const text = "Aucune lecture depuis le lancement d’Atelier.";
    return { text, html: T.escape(text), error: false };
  }
  const time = new Date(last.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (last.error) {
    return { text: `${time} · ${last.error}`, html: `${time}${T.sep}${T.escape(last.error)}`, error: true };
  }
  const origin = last.translated_from ? `, traduit (langue d’origine${NB}: ${languageName(last.translated_from)})` : "";
  const detail = `${characters(last.chars)}, ${SOURCES[last.source] || ""}${origin}${last.truncated ? " (tronqué)" : ""}`;
  return { text: `${time} · ${detail}`, html: `${time}${T.sep}${T.escape(detail)}`, error: false };
}

/*
  Le temps de parole d'une lecture, estimé : la fenêtre Edge ne dit ni quand
  elle commence ni quand elle finit. La voix démarre après le délai
  d'activation, puis lit environ 14 caractères par seconde au débit 1.
*/
// shortcut: durée de lecture estimée, la fenêtre Edge ne renvoie rien ; à remplacer si l'outil de Just Tools signale un jour le début et la fin de la lecture.
const CHARS_PER_SECOND = 14;

function speakingUntil(last, config) {
  if (!last || last.error || !last.chars || !config || !config.autoplay) return 0;
  const start = last.at + (config.send_activation_key ? Number(config.activation_delay_ms) || 0 : 0);
  return start + (last.chars / (CHARS_PER_SECOND * (config.rate || 1))) * 1000;
}

/*
  L'onde : des barres posées selon la largeur disponible (3 px au moins
  chacune), qui s'agitent jusqu'à l'heure de fin donnée. Volume plus fort,
  onde plus haute. Animations réduites : les barres restent levées, sans
  bouger.
*/
function waveform(node) {
  let bars = [];
  let stopLoop = null;
  let until = 0;
  let volume = 1;
  let watcher = null;

  function build() {
    const count = Math.max(4, Math.min(160, Math.floor((node.clientWidth + 3) / 7)));
    if (count === bars.length) return;
    node.innerHTML = "<i></i>".repeat(count);
    bars = [...node.children];
    if (until > Date.now()) frame(performance.now());
  }

  function rest() {
    bars.forEach((bar) => { bar.style.height = "4px"; });
  }

  function frame(now) {
    const room = Math.max(8, node.clientHeight - 4);
    const scale = 0.25 + volume * 0.75;
    bars.forEach((bar, index) => {
      const swing = motion.still()
        ? 0.35 + 0.35 * Math.abs(Math.sin(index * 0.7))
        : Math.abs(Math.sin(now / 170 + index * 0.7)) * (0.45 + Math.random() * 0.55);
      bar.style.height = `${(4 + swing * (room - 4) * scale).toFixed(1)}px`;
    });
  }

  function stop() {
    stopLoop?.();
    stopLoop = null;
    until = 0;
    node.classList.remove("speaking");
    rest();
  }

  function start(end, level = 1) {
    volume = level ?? 1;
    if (end <= Date.now()) { stop(); return; }
    until = end;
    node.classList.add("speaking");
    if (motion.still()) {
      stopLoop?.();
      stopLoop = null;
      frame(0);
      const timer = setTimeout(() => { if (until === end) stop(); }, end - Date.now());
      stopLoop = () => clearTimeout(timer);
      return;
    }
    if (stopLoop) return;
    stopLoop = motion.loop((now) => {
      // Un widget retiré ou une page quittée arrête sa boucle.
      if (!node.isConnected || Date.now() > until) { stop(); return; }
      frame(now);
    }, 90);
  }

  build();
  if ("ResizeObserver" in window) {
    watcher = new ResizeObserver(build);
    watcher.observe(node);
  }
  return {
    start,
    stop,
    destroy() { stop(); watcher?.disconnect(); },
    get speaking() { return until > Date.now(); },
  };
}

/* Lit le presse-papiers depuis Atelier, avec les réglages donnés s'il y en a. */
async function readClipboard(request, { config, translate = false } = {}) {
  try {
    const read = await request("speak", { ...(config ? { config } : {}), translate });
    T.toast(`${characters(read.chars)} envoyé${read.chars > 1 ? "s" : ""} à la synthèse vocale${read.truncated ? ", texte tronqué" : ""}.`, "success");
  } catch (error) {
    T.toast(error.message, "error");
  }
}

/* --- Raccourcis --------------------------------------------------------- */

function keysHtml(spec, { pop = false, down = [] } = {}) {
  if (!spec) return '<span class="sp-none">Aucun raccourci</span>';
  return spec.split("+").map((part, index) =>
    `<kbd class="sp-key${pop ? " pop" : ""}${down.includes(part) ? " down" : ""}" style="animation-delay:${index * 50}ms" title="${T.escape(part)}">${T.escape(part)}</kbd>`,
  ).join('<span class="sp-plus" aria-hidden="true">+</span>');
}

function hotkeyState(status, suspended) {
  if (suspended || status.suspended) return `<span class="sp-tone-muted">${T.icon("pause", 14)}Suspendu le temps de la saisie</span>`;
  if (status.refused && !status.active) return `<span class="sp-tone-bad">${T.icon("alert", 14)}Refusé par Windows</span>`;
  if (status.refused) return `<span class="sp-tone-warn">${T.icon("alert", 14)}Nouveau raccourci refusé, l’ancien reste actif</span>`;
  if (status.active) return `<span class="sp-tone-ok">${T.icon("check", 14)}Actif partout</span>`;
  return `<span class="sp-tone-muted">${T.icon("info", 14)}Désactivé</span>`;
}

/* Traduit `KeyboardEvent.code` vers les noms que la moitié Rust sait relire. */
function keyName(event) {
  const code = event.code || "";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  if (/^Numpad[0-9]$/.test(code)) return "Num" + code.slice(6);
  const named = {
    Space: "Space", Enter: "Enter", NumpadEnter: "Enter", Tab: "Tab",
    Backspace: "Backspace", Escape: "Escape", Insert: "Insert", Delete: "Delete",
    Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
    ArrowLeft: "Left", ArrowUp: "Up", ArrowRight: "Right", ArrowDown: "Down",
    Pause: "Pause", PrintScreen: "PrintScreen",
  };
  return named[code] || null;
}

const modifiersOf = (event) => [
  event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Win",
].filter(Boolean);

const CAPTURE_HINT = "Composez la combinaison. Échap annule, Suppr retire le raccourci.";

/*
  Un raccourci et sa capture. La capture démarre sur un clic, jamais sur le
  simple focus. Les raccourcis globaux sont suspendus pendant ce temps : sans
  cela, composer une combinaison existante lancerait une lecture au lieu
  d'être saisie. `onChange` reçoit la nouvelle combinaison.
*/
function hotkeyControl(block, { spec, status }, ctx, onChange) {
  const button = block.querySelector(".sp-capture");
  const stateNode = block.querySelector(".sp-hk-state");
  const errorNode = block.querySelector(".sp-hk-error");
  const hintNode = block.querySelector(".sp-hk-hint");
  let current = spec;
  let previous = spec;
  let capturing = false;

  function render({ held = [], pop = false } = {}) {
    if (capturing) {
      button.innerHTML = `<span class="sp-keys">${held.length
        ? `${keysHtml(held.join("+"), { down: held })}<span class="sp-plus" aria-hidden="true">+</span>`
        : '<span class="sp-prompt">Composez la combinaison…</span>'}</span>${T.icon("keyboard", 16)}`;
    } else {
      button.innerHTML = `<span class="sp-keys">${keysHtml(current, { pop: pop && !motion.still() })}</span>${T.icon("keyboard", 16)}`;
    }
    stateNode.innerHTML = hotkeyState(status, capturing);
    errorNode.textContent = !capturing && status.error ? T.sentence(status.error) : "";
  }

  function start() {
    if (capturing) return;
    capturing = true;
    previous = current;
    button.classList.add("capturing");
    button.classList.remove("invalid");
    hintNode.textContent = CAPTURE_HINT;
    render();
    ctx.request("hotkey.suspend").catch(() => {});
  }

  function stop(restore) {
    if (!capturing) return;
    capturing = false;
    if (restore) current = previous;
    button.classList.remove("capturing");
    hintNode.textContent = "";
    const changed = !restore && current !== previous;
    render({ pop: changed });
    ctx.request("hotkey.resume").catch(() => {});
    if (changed) onChange(current);
  }

  button.addEventListener("click", start);
  button.addEventListener("blur", () => stop(false));
  ctx.onCleanup(() => stop(true));

  button.addEventListener("keyup", (event) => {
    if (capturing) render({ held: modifiersOf(event) });
  });

  button.addEventListener("keydown", (event) => {
    if (!capturing) return;
    event.preventDefault();
    event.stopPropagation();

    // Échap rend la combinaison précédente : une capture lancée par erreur
    // ne doit rien coûter.
    if (event.key === "Escape") {
      stop(true);
      button.blur();
      return;
    }
    // Un modificateur seul ne forme pas encore un raccourci : il s'enfonce.
    if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) {
      render({ held: modifiersOf(event) });
      return;
    }

    const modifiers = modifiersOf(event);
    if ((event.key === "Delete" || event.key === "Backspace") && !modifiers.length) {
      current = "";
      stop(false);
      button.blur();
      return;
    }

    const name = keyName(event);
    if (!name) return;

    if (!modifiers.length) {
      button.classList.remove("invalid");
      void button.offsetWidth;
      button.classList.add("invalid");
      hintNode.textContent = `Ce raccourci serait actif partout, même en écrivant${NB}: ajoutez Ctrl, Alt, Shift ou Win.`;
      return;
    }

    current = [...modifiers, name].join("+");
    button.classList.remove("invalid");
    stop(false);
    button.blur();
  });

  render();

  return {
    get value() {
      return current;
    },
    /* Après l'enregistrement : la combinaison retenue et l'état de Windows. */
    update(nextSpec, nextStatus, { pop = false } = {}) {
      const moved = nextSpec !== current;
      current = nextSpec;
      status = nextStatus;
      button.classList.toggle("invalid", Boolean(nextStatus.refused) && !capturing);
      if (!capturing) render({ pop: pop || moved });
    },
    /* Le raccourci vient de servir : ses touches s'enfoncent l'une après l'autre. */
    press() {
      if (capturing || motion.still()) return;
      const keys = [...button.querySelectorAll(".sp-key")];
      keys.forEach((key, index) => setTimeout(() => key.classList.add("down"), index * 70));
      setTimeout(() => keys.forEach((key) => key.classList.remove("down")), 380 + keys.length * 70);
    },
  };
}

/* --- Gabarits ----------------------------------------------------------- */

function legacyHtml(legacy) {
  const facts = [];
  if (legacy.running) facts.push(["power", `En cours d’exécution${legacy.running > 1 ? ` (${legacy.running}${NB}processus)` : ""}${NB}: il détient le raccourci.`]);
  if (legacy.installed) facts.push(["folder", `Installé dans <span class="sp-path">${T.escape(legacy.installed)}</span>`]);
  if (legacy.autostart) facts.push(["clock", "Lancé à chaque ouverture de session."]);
  if (legacy.shortcut) facts.push(["file", "Présent dans le menu Démarrer."]);

  return `
    <div class="card-head"><h2 class="card-title" style="margin:0">L’ancien programme tts-hotkey est encore là</h2></div>
    <p class="sp-legacy-text">Atelier fait désormais la même chose. Tant que l’ancien programme tourne, Windows lui réserve le raccourci et refuse de le donner à Atelier.</p>
    <ul class="sp-facts">${facts.map(([icon, text]) => `<li>${T.icon(icon, 15)}<span>${text}</span></li>`).join("")}</ul>
    <div class="sp-legacy-note">Ses réglages ont été repris. Ils restent, avec son journal, dans <span class="sp-path">%APPDATA%\\just-tools</span>.</div>
    <div class="sp-legacy-actions"><button class="btn btn-danger" id="removeLegacy" type="button">${T.icon("trash", 15)}Retirer tts-hotkey</button></div>`;
}

const hasLegacy = (legacy) => Boolean(legacy && (legacy.running || legacy.installed || legacy.autostart || legacy.shortcut));

function hotkeyBlockHtml(id, title) {
  return `
    <div class="sp-hk" data-hk="${id}">
      <div class="sp-hk-title">${title}</div>
      <button class="sp-capture" type="button" aria-label="${id === "read" ? "Changer le raccourci de lecture" : "Changer le raccourci de traduction"}"></button>
      <div class="sp-hk-state" aria-live="polite"></div>
      <div class="sp-hk-error"></div>
      <div class="sp-hk-hint"></div>
    </div>`;
}

/* Une ligne de réglage : le texte à gauche, la commande à droite. */
function row(title, desc, control, { tag = "div", attrs = "" } = {}) {
  return `
    <${tag} class="sp-row"${attrs}>
      <span class="sp-set-text"><span class="sp-set-title">${title}</span>${desc ? `<span class="sp-set-desc">${desc}</span>` : ""}</span>
      <span class="sp-set-control">${control}</span>
    </${tag}>`;
}

function toggleRow(id, title, desc, checked) {
  return `
    <label class="sp-row toggle">
      <input type="checkbox" id="${id}" ${checked ? "checked" : ""} />
      <span class="track"><span class="thumb"></span></span>
      <span class="sp-set-text"><span class="sp-set-title">${title}</span>${desc ? `<span class="sp-set-desc">${desc}</span>` : ""}</span>
    </label>`;
}

function inputRow(id, title, desc, value, { placeholder = "", mode = "", short = false, type = "text" } = {}) {
  return row(`<label for="${id}">${title}</label>`, desc,
    `<input class="input${short ? " short" : ""}" id="${id}" type="${type}" spellcheck="false" autocomplete="off" ${mode ? `inputmode="${mode}"` : ""} placeholder="${T.escape(placeholder)}" value="${T.escape(value ?? "")}" />`);
}

/* Débit sur une échelle logarithmique (0,1 à 10, 1 au milieu), hauteur et volume linéaires. */
const SLIDERS = {
  rate: {
    title: "Débit", desc: "De 0,1 à 10 fois la vitesse normale.",
    toValue: (t) => Math.round(0.1 * 100 ** t * 10) / 10, toPosition: (v) => Math.log(v / 0.1) / Math.log(100),
    format: (v) => `${oneDecimal.format(v)}${NB}×`, fallback: 1, min: 0.1,
  },
  pitch: {
    title: "Hauteur", desc: "De 0 à 2.",
    toValue: (t) => Math.round(t * 20) / 10, toPosition: (v) => v / 2,
    format: (v) => oneDecimal.format(v), fallback: 1, min: 0,
  },
  volume: {
    title: "Volume", desc: "De 0 à 100 %. L’onde du lecteur grandit avec lui.",
    toValue: (t) => Math.round(t * 100) / 100, toPosition: (v) => v,
    format: (v) => `${integer.format(v * 100)}${NB}%`, fallback: 1, min: 0,
  },
};

function sliderRow(id) {
  const slider = SLIDERS[id];
  return row(slider.title, slider.desc.replace(" %", `${NB}%`), `
    <span class="sp-slider">
      <input class="sp-range" type="range" id="${id}" min="0" max="1000" step="1" aria-label="${slider.title}" />
      <span class="sp-slider-value" id="${id}Value"></span>
      <button class="sp-reset" type="button" data-reset="${id}" title="Revenir à la valeur du système" aria-label="${slider.title}${NB}: revenir à la valeur du système">${T.icon("refresh", 14)}</button>
    </span>`);
}

function settingsHtml(config, state) {
  const target = config.translate_target || "fr";
  return `
    <div class="sp-columns" id="spSettings">
      <div class="sp-col">
        <section class="sp-section">
          <div class="sp-section-head"><h2>Voix</h2><p>Transmis à la page de synthèse vocale. Un réglage laissé à «${NB}Système${NB}» garde la valeur de la voix du système.</p></div>
          <div class="sp-list">
            ${toggleRow("autoplay", "Démarrer la lecture dès l’ouverture", "Sans cela, il faut appuyer sur Lecture dans la page.", config.autoplay)}
            ${toggleRow("readerMode", `Interface «${NB}lecteur${NB}» épurée`, "Masque le reste de l’outil pendant l’écoute.", config.reader_mode)}
            ${sliderRow("rate")}
            ${sliderRow("pitch")}
            ${sliderRow("volume")}
            ${inputRow("voice", "Voix", `Nom exact ou partiel${NB}: «${NB}Denise${NB}», «${NB}Natural${NB}»…`, config.voice, { placeholder: "Voix par défaut" })}
            ${inputRow("lang", "Langue", "Laissée vide, la langue de la voix.", config.lang, { placeholder: "fr-FR" })}
          </div>
        </section>
        <section class="sp-section">
          <div class="sp-section-head"><h2>Traduction</h2><p>Le texte est envoyé à MyMemory (api.mymemory.translated.net), un service gratuit et sans compte, limité à environ 5${NB}000${NB}caractères par jour.</p></div>
          <div class="sp-list">
            ${row('<label for="translateTarget">Traduire vers</label>', `Un code de langue${NB}: fr, en, es, de, ja… La voix suit cette langue.`,
              `<input class="input short" id="translateTarget" spellcheck="false" autocomplete="off" placeholder="fr" value="${T.escape(target)}" /><span class="sp-lang-name" id="langName"></span>`)}
          </div>
        </section>
        <section class="sp-section">
          <div class="sp-section-head"><h2>Traitement du texte</h2></div>
          <div class="sp-list">
            ${inputRow("maxChars", "Longueur maximale", `En caractères, jusqu’à ${integer.format(state.maxCharsLimit)}. Au-delà, le texte est tronqué${NB}: la ligne de commande de Windows est limitée à 32${NB}767${NB}caractères.`, String(config.max_chars), { mode: "numeric", short: true })}
            ${toggleRow("collapse", "Aplatir les espaces et les retours à la ligne", "Utile après une copie depuis un PDF ou une reconnaissance de texte.", config.collapse_whitespace)}
            ${toggleRow("dehyphenate", "Recoller les mots coupés en fin de ligne", `«${NB}exem-⏎ple${NB}» devient «${NB}exemple${NB}».`, config.dehyphenate)}
          </div>
        </section>
        <section class="sp-section">
          <div class="sp-section-head"><h2>Diagnostic</h2><p>L’adresse qui serait ouverte pour le contenu actuel du presse-papiers, avec ces réglages, sans rien lancer.</p></div>
          <div class="sp-list">
            <div class="sp-row stacked">
              <div class="sp-buttons">
                <button class="btn" id="showPreview" type="button">${T.icon("eye", 15)}Afficher l’adresse</button>
                <button class="btn" id="openData" type="button">${T.icon("folder", 15)}Ouvrir le dossier du module</button>
              </div>
              <div class="sp-preview" id="preview"></div>
            </div>
          </div>
        </section>
      </div>
      <div class="sp-col">
        <section class="sp-section">
          <div class="sp-section-head"><h2>Ouverture</h2><p>Comment la page de synthèse vocale s’ouvre dans Edge.</p></div>
          <div class="sp-list">
            <div class="sp-row stacked">
              <span class="sp-set-text"><label class="sp-set-title" for="baseUrl">Adresse du site</label><span class="sp-set-desc">La racine du site, ou l’adresse complète de l’outil.</span></span>
              <input class="input" id="baseUrl" type="url" spellcheck="false" autocomplete="off" value="${T.escape(config.base_url)}" />
            </div>
            ${LAUNCH_MODES.map((mode) => `
              <label class="sp-row">
                <input class="sp-sr" type="radio" name="launchMode" value="${mode.value}" ${config.launch_mode === mode.value ? "checked" : ""} />
                <span class="sp-radio"></span>
                <span class="sp-set-text"><span class="sp-set-title">${mode.title}</span><span class="sp-set-desc">${mode.desc}</span></span>
              </label>`).join("")}
            <div class="sp-row stacked">
              <span class="sp-set-text"><label class="sp-set-title" for="appId">Identifiant de la PWA</label><span class="sp-set-desc">Requis par le mode «${NB}PWA installée${NB}». Edge l’affiche aussi dans edge://apps.</span></span>
              <div class="sp-with-button">
                <input class="input" id="appId" spellcheck="false" autocomplete="off" placeholder="Aucune" value="${T.escape(config.app_id || "")}" />
                <button class="btn" id="chooseApp" type="button">${T.icon("search", 15)}Choisir…</button>
              </div>
            </div>
            ${inputRow("profile", "Profil Edge", "Le dossier du profil qui ouvre la page.", config.profile_directory, { placeholder: "Default" })}
            <div class="sp-row stacked">
              <span class="sp-set-text"><label class="sp-set-title" for="edgePath">Chemin du navigateur</label><span class="sp-set-desc">Vide, Atelier cherche Edge à son emplacement habituel.</span></span>
              <div class="sp-with-button">
                <input class="input sp-input-path" id="edgePath" spellcheck="false" autocomplete="off" placeholder="Détection automatique" value="${T.escape(config.edge_path || "")}" title="${T.escape(config.edge_path || state.edge || "")}" />
                <button class="btn" id="browse" type="button">${T.icon("folder", 15)}Parcourir</button>
              </div>
              <div class="sp-detected${state.edge ? "" : " missing"}">${state.edge
                ? `<span>Détecté${NB}:</span><span class="sp-path" title="${T.escape(state.edge)}">${T.escape(state.edge)}</span>`
                : "Edge n’a pas été trouvé à son emplacement habituel."}</div>
            </div>
          </div>
        </section>
        <section class="sp-section">
          <div class="sp-section-head"><h2>Déblocage de la lecture automatique</h2><p>Chromium refuse de parler tant que la page n’a reçu aucune interaction. Après l’ouverture, Atelier met la fenêtre au premier plan et envoie une frappe F24, que le navigateur compte comme un geste de l’utilisateur.</p></div>
          <div class="sp-list">
            ${toggleRow("focusWindow", "Mettre la fenêtre au premier plan", "Nécessaire pour que la frappe atteigne la page.", config.focus_window)}
            ${toggleRow("activationKey", "Envoyer la frappe d’activation (F24)", `F24 n’existe sur aucun clavier courant${NB}: aucun effet de bord dans la page.`, config.send_activation_key)}
            ${toggleRow("beep", "Bip à chaque déclenchement", "Confirme que le raccourci a bien été reçu.", config.beep)}
            ${inputRow("delay", "Délai avant activation", "En millisecondes, le temps que la fenêtre s’ouvre.", String(config.activation_delay_ms), { mode: "numeric", short: true })}
            ${inputRow("titleMatch", "Titre de la fenêtre", "Un fragment du titre de la page de l’outil.", config.window_title_match)}
          </div>
        </section>
      </div>
    </div>`;
}

/* --- Page : Lecture (et ses réglages) ----------------------------------- */

async function renderRead(root, ctx) {
  const state = await ctx.request("state");
  let config = state.config;
  const sliders = { rate: config.rate ?? null, pitch: config.pitch ?? null, volume: config.volume ?? null };

  root.innerHTML = pageHead(
    "Synthèse vocale",
    "Un raccourci fait lire le presse-papiers par la synthèse vocale de Just Tools, un autre le traduit d’abord. La lecture démarre toute seule.",
    `${T.saveState()}
     <button class="btn" id="translateClipboard" type="button">${T.icon("languages", 15)}Traduire et lire</button>
     <button class="btn btn-primary" id="speakClipboard" type="button">${T.icon("clipboard", 15)}Lire le presse-papiers</button>`,
  ) + `
    <div class="sp-page">
      <div class="stack" id="spTopStack">
        ${hasLegacy(state.legacy) ? `<section class="card" id="legacy">${legacyHtml(state.legacy)}</section>` : ""}
        <div class="sp-top">
          <section class="card" id="readerCard" data-autosave="off">
            <div class="card-head"><h2 class="card-title" style="margin:0">Lire un texte</h2><span class="sp-meta" id="count"></span></div>
            <textarea class="input sp-text" id="text" spellcheck="true" placeholder="Saisissez ou collez le texte à lire" aria-label="Texte à lire"></textarea>
            <div class="sp-controls">
              <button class="sp-play" id="speakText" type="button" aria-label="Lire ce texte" title="Lire ce texte">${PLAY_ICON}</button>
              <div class="sp-wave" id="wave" aria-hidden="true"></div>
              <button class="btn" id="translateText" type="button">${T.icon("languages", 15)}Traduire et lire</button>
            </div>
            <div class="sp-last"><b>Dernière lecture</b><span id="last"></span></div>
          </section>

          <section class="card" id="shortcutsCard">
            <div class="card-head"><h2 class="card-title" style="margin:0">Raccourcis</h2><span class="sp-meta">Actifs dans toutes les applications</span></div>
            ${hotkeyBlockHtml("read", "Lire")}
            ${hotkeyBlockHtml("translate", `Traduire en <span id="langTitle"></span>, puis lire`)}
            <p class="sp-hk-foot">Copiez un texte n’importe où, puis appuyez sur un raccourci${NB}: la fenêtre de la synthèse vocale le reçoit et le lit. Pour en changer, cliquez dessus et composez la combinaison, avec au moins Ctrl, Alt, Shift ou Win.</p>
          </section>
        </div>
      </div>
      ${settingsHtml(config, state)}
    </div>`;

  const $ = (id) => root.querySelector(`#${id}`);

  /* --- Lecteur ------------------------------------------------------------ */

  const text = $("text");
  const wave = waveform($("wave"));
  ctx.onCleanup(() => wave.destroy());

  function updateCount() {
    const length = [...text.value].length;
    const limit = /^\d+$/.test($("maxChars").value.trim()) ? Number($("maxChars").value.trim()) : config.max_chars;
    const over = limit > 0 && length > limit;
    const node = $("count");
    node.textContent = length ? `${characters(length)}${over ? `, tronqué à ${integer.format(limit)}` : ""}` : "Vide";
    node.classList.toggle("over", over);
    node.title = node.textContent;
  }
  text.addEventListener("input", () => { text.classList.remove("invalid"); updateCount(); });
  updateCount();

  function renderLast(fresh) {
    const node = $("last");
    const line = lastRead(state.last);
    node.innerHTML = line.html;
    node.title = line.text;
    node.className = line.error ? "error" : "";
    if (fresh && !motion.still()) {
      void node.offsetWidth;
      node.classList.add("fresh");
    }
  }
  renderLast(false);

  /* L'onde suit la dernière lecture, avec les réglages qui l'ont lancée. */
  function followReading(readConfig = config) {
    wave.start(speakingUntil(state.last, readConfig), readConfig.volume);
  }
  followReading();

  /* --- Raccourcis --------------------------------------------------------- */

  const hotkeys = {
    read: hotkeyControl(root.querySelector('[data-hk="read"]'), { spec: config.hotkey, status: state.hotkey }, ctx, () => saver.flush()),
    translate: hotkeyControl(root.querySelector('[data-hk="translate"]'), { spec: config.translate_hotkey, status: state.translateHotkey }, ctx, () => saver.flush()),
  };

  function renderLanguage() {
    const code = $("translateTarget").value.trim() || "fr";
    const name = languageName(code);
    $("langName").textContent = name === code ? "" : name;
    $("langName").title = name;
    $("langTitle").textContent = name;
  }
  renderLanguage();

  /* --- Curseurs ----------------------------------------------------------- */

  function renderSlider(id) {
    const slider = SLIDERS[id];
    const value = sliders[id];
    const input = $(id);
    const position = slider.toPosition(value ?? slider.fallback);
    input.value = String(Math.round(Math.min(1, Math.max(0, position)) * 1000));
    // « Système » : le pouce reste au milieu, la piste n'est pas remplie.
    input.style.setProperty("--p", value == null ? "0%" : `${Math.min(1, Math.max(0, position)) * 100}%`);
    input.classList.toggle("unset", value == null);
    const label = value == null ? "Système" : slider.format(value);
    input.setAttribute("aria-valuetext", label);
    const output = $(`${id}Value`);
    output.textContent = label;
    output.classList.toggle("unset", value == null);
    root.querySelector(`[data-reset="${id}"]`).disabled = value == null;
  }

  Object.keys(SLIDERS).forEach((id) => {
    renderSlider(id);
    $(id).addEventListener("input", () => {
      const slider = SLIDERS[id];
      sliders[id] = Math.max(slider.min, slider.toValue(Number($(id).value) / 1000));
      renderSlider(id);
    });
  });
  root.querySelectorAll("[data-reset]").forEach((button) => button.addEventListener("click", () => {
    sliders[button.dataset.reset] = null;
    renderSlider(button.dataset.reset);
    saver.flush();
  }));

  /* --- Lecture des champs ------------------------------------------------- */

  const value = (id) => $(id).value.trim();
  const optional = (id) => (value(id) === "" ? null : value(id));

  function mark(id, invalid) {
    $(id).classList.toggle("invalid", invalid);
  }

  function whole(id, label, errors) {
    const invalid = !/^\d+$/.test(value(id));
    mark(id, invalid);
    if (invalid) errors.push(`${label} doit être un nombre entier.`);
    return invalid ? 0 : Number(value(id));
  }

  // `report` : prévenir par un toast (lecture, aperçu) ; l'enregistrement
  // automatique, lui, dit l'erreur dans l'en-tête, sans toast à chaque frappe.
  let lastErrors = "";
  function collect(report = true) {
    const errors = [];
    const mode = root.querySelector('input[name="launchMode"]:checked');

    mark("baseUrl", value("baseUrl") === "");
    if (value("baseUrl") === "") errors.push("L’adresse du site ne peut pas être vide.");

    const pwaWithoutId = mode && mode.value === "pwa" && optional("appId") === null;
    mark("appId", pwaWithoutId);
    if (pwaWithoutId) errors.push(`Le mode «${NB}PWA installée${NB}» demande l’identifiant de l’application.`);

    mark("translateTarget", value("translateTarget") === "");
    if (value("translateTarget") === "") errors.push("La langue de traduction ne peut pas être vide.");

    if (hotkeys.read.value && hotkeys.read.value === hotkeys.translate.value) {
      errors.push("La lecture et la traduction ne peuvent pas partager le même raccourci.");
    }

    const next = {
      base_url: value("baseUrl"),
      hotkey: hotkeys.read.value,
      translate_hotkey: hotkeys.translate.value,
      translate_target: value("translateTarget"),
      launch_mode: mode ? mode.value : "app",
      edge_path: optional("edgePath"),
      app_id: optional("appId"),
      profile_directory: optional("profile"),
      autoplay: $("autoplay").checked,
      reader_mode: $("readerMode").checked,
      rate: sliders.rate,
      pitch: sliders.pitch,
      volume: sliders.volume,
      voice: optional("voice"),
      lang: optional("lang"),
      max_chars: whole("maxChars", "La longueur maximale", errors),
      collapse_whitespace: $("collapse").checked,
      dehyphenate: $("dehyphenate").checked,
      focus_window: $("focusWindow").checked,
      send_activation_key: $("activationKey").checked,
      activation_delay_ms: whole("delay", "Le délai avant activation", errors),
      window_title_match: value("titleMatch"),
      beep: $("beep").checked,
    };

    lastErrors = errors.join(" ");
    if (errors.length) {
      if (report) T.toast(errors.join("\n"), "error");
      return null;
    }
    return next;
  }

  /* --- Enregistrement automatique ----------------------------------------- */

  const saver = T.autosave(root, async () => {
    const next = collect(false);
    if (!next) throw T.invalidInput(lastErrors);
    const saved = await ctx.request("settings.save", { config: next });
    config = saved.config;
    state.hotkey = saved.hotkey;
    state.translateHotkey = saved.translateHotkey;
    hotkeys.read.update(saved.config.hotkey, saved.hotkey);
    hotkeys.translate.update(saved.config.translate_hotkey, saved.translateHotkey);
    // Une longueur au-delà du plafond revient ramenée au plafond.
    if (String(saved.config.max_chars) !== value("maxChars") && /^\d+$/.test(value("maxChars"))) {
      $("maxChars").value = String(saved.config.max_chars);
      T.toast(`La longueur maximale est ramenée à ${characters(saved.config.max_chars)}.`, "info");
      updateCount();
    }
    if (saved.warning) T.toast(`Raccourci refusé${NB}: ${saved.warning}`, "error");
  });

  $("translateTarget").addEventListener("input", renderLanguage);
  $("maxChars").addEventListener("input", updateCount);
  $("edgePath").addEventListener("change", () => { $("edgePath").title = value("edgePath") || state.edge || ""; });
  root.querySelector("#spSettings").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.matches(".input")) event.target.blur();
  });

  /* --- Lectures ----------------------------------------------------------- */

  // Toute lecture lancée d'ici prend les réglages affichés, même pas encore
  // enregistrés : c'est aussi l'essai des réglages.
  async function speakText(translate) {
    if (!text.value.trim()) {
      T.toast("Le texte est vide.", "error");
      text.classList.remove("invalid");
      void text.offsetWidth;
      text.classList.add("invalid");
      text.focus();
      return;
    }
    const next = collect();
    if (!next) return;
    readingConfig = next;
    try {
      await ctx.request("speak", { text: text.value, translate, config: next });
    } catch (error) {
      T.toast(error.message, "error");
    }
  }

  function speakClipboard(translate) {
    const next = collect();
    if (!next) return;
    readingConfig = next;
    readClipboard(ctx.request, { config: next, translate });
  }

  // Les réglages de la lecture lancée depuis la page ; un raccourci, lui,
  // prend les réglages enregistrés.
  let readingConfig = null;

  $("speakText").addEventListener("click", () => speakText(false));
  $("translateText").addEventListener("click", () => speakText(true));
  $("speakClipboard").addEventListener("click", () => speakClipboard(false));
  $("translateClipboard").addEventListener("click", () => speakClipboard(true));

  ctx.on("speech.read", (last) => {
    state.last = last;
    renderLast(true);
    const fromPage = last.source !== "hotkey" && readingConfig;
    followReading(fromPage ? readingConfig : config);
    readingConfig = null;
    if (last.source === "hotkey") {
      (last.action === "translate-then-read" ? hotkeys.translate : hotkeys.read).press();
    }
  });

  /* --- Ancien programme --------------------------------------------------- */

  function bindLegacy() {
    const remove = $("removeLegacy");
    if (!remove) return;
    remove.addEventListener("click", async () => {
      const ok = await T.confirm(
        `Retirer tts-hotkey${NB}?`,
        "Le programme est arrêté, puis son installation, son raccourci du menu Démarrer et son démarrage automatique sont supprimés. Ses réglages et son journal restent en place.",
        "Retirer",
      );
      if (!ok) return;
      remove.disabled = true;
      try {
        const result = await ctx.request("legacy.remove");
        state.legacy = result.legacy;
        state.hotkey = result.hotkey;
        T.toast(result.hotkey.active
          ? `tts-hotkey est retiré. Le raccourci ${spacedKeys(result.hotkey.active)} appartient désormais à Atelier.`
          : "tts-hotkey est retiré.", "success");
      } catch (error) {
        T.toast(error.message, "error");
        const fresh = await ctx.request("state").catch(() => null);
        if (fresh) {
          state.legacy = fresh.legacy;
          state.hotkey = fresh.hotkey;
        }
      }
      hotkeys.read.update(state.hotkey.active || config.hotkey, state.hotkey, { pop: true });
      const card = $("legacy");
      if (!card) return;
      if (hasLegacy(state.legacy)) {
        card.innerHTML = legacyHtml(state.legacy);
        bindLegacy();
        return;
      }
      // La carte s'efface, puis ce qui la suivait remonte à sa place.
      await motion.leave(card, "rise");
      motion.reorder([root.querySelector(".sp-top"), $("spSettings")], () => card.remove());
    });
  }
  bindLegacy();

  /* --- Diagnostic, PWA, navigateur ---------------------------------------- */

  $("showPreview").addEventListener("click", async () => {
    const next = collect();
    if (!next) return;
    try {
      const preview = await ctx.request("preview", { config: next });
      $("preview").innerHTML = `
        <div class="sp-url">${T.escape(preview.url)}</div>
        <div class="sp-url-meta">${characters(preview.chars)} lus${T.sep}${characters(preview.length)} d’adresse</div>`;
      motion.stagger($("preview").children, { step: 60 });
    } catch (error) {
      T.toast(error.message, "error");
    }
  });

  $("browse").addEventListener("click", async () => {
    try {
      const path = await ctx.request("browse");
      if (path) {
        $("edgePath").value = path;
        $("edgePath").title = path;
        saver.flush();
      }
    } catch (error) {
      T.toast(error.message, "error");
    }
  });

  $("chooseApp").addEventListener("click", async () => {
    const apps = await ctx.request("apps").catch(() => []);
    if (!apps.length) {
      T.toast(`Aucune application installée dans Edge. Ouvrez le site dans Edge, puis menu «${NB}…${NB}», Applications, «${NB}Installer ce site en tant qu’application${NB}».`, "error");
      return;
    }
    const isJustTools = (app) => Number(/just[ -]tools/i.test(`${app.name} ${app.url || ""}`));
    const ranked = [...apps].sort((a, b) => isJustTools(b) - isJustTools(a) || a.name.localeCompare(b.name, "fr"));
    T.dialog({
      title: "Applications installées dans Edge",
      subtitle: "Celle de Just Tools est proposée en premier.",
      build(body, close) {
        body.innerHTML = `<div class="sp-apps">${ranked.map((app, index) => `
          <button class="sp-app" type="button" data-index="${index}">
            <span class="sp-app-text">
              <span class="sp-app-name" title="${T.escape(app.name)}">${T.escape(app.name)}</span>
              <span class="sp-app-id" title="${T.escape(app.id)}">${T.escape(app.id)}</span>
            </span>
            <span class="sp-app-profile">${T.escape(app.profile)}</span>
          </button>`).join("")}</div>`;
        motion.stagger(body.querySelectorAll(".sp-app"), { step: 40 });
        body.querySelectorAll(".sp-app").forEach((node) => node.addEventListener("click", () => {
          const app = ranked[Number(node.dataset.index)];
          $("appId").value = app.id;
          $("profile").value = app.profile;
          mark("appId", false);
          close();
          saver.flush();
        }));
      },
      actions: [{ label: "Annuler", ghost: true }],
    });
  });

  $("openData").addEventListener("click", () => ctx.request("open.data").catch((error) => T.toast(error.message, "error")));

  // Les voix de cette machine, proposées en saisissant le nom.
  if (window.speechSynthesis) {
    const list = document.createElement("datalist");
    list.id = "spVoices";
    root.querySelector(".sp-page").appendChild(list);
    $("voice").setAttribute("list", "spVoices");
    const fill = () => {
      const names = [...new Set(speechSynthesis.getVoices().map((voice) => voice.name))];
      list.innerHTML = names.map((name) => `<option value="${T.escape(name)}"></option>`).join("");
    };
    fill();
    speechSynthesis.addEventListener("voiceschanged", fill);
    ctx.onCleanup(() => speechSynthesis.removeEventListener("voiceschanged", fill));
  }

  // L'ancienne page Réglages mène ici, à la section des réglages.
  if (ctx.params.section === "settings") {
    requestAnimationFrame(() => $("spSettings").scrollIntoView({ block: "start" }));
  } else {
    motion.stagger(root.querySelectorAll(".sp-top > .card, .sp-section"), { step: 45 });
  }
}

/* --- Déclaration du module ---------------------------------------------- */

T.module({
  id: MODULE,
  name: "Synthèse vocale",
  icon: "speaker",
  color: "pink",
  description: "Des raccourcis globaux qui font lire le presse-papiers par la synthèse vocale de Just Tools, traduit ou non.",
  pages: [
    { id: "read", title: "Lecture", icon: "speaker", render: renderRead },
    // Les réglages ont rejoint la page Lecture : l'ancienne adresse y mène.
    {
      id: "settings", title: "Réglages", icon: "sliders", hidden: true,
      render(root, ctx) {
        setTimeout(() => ctx.navigate("read", { section: "settings" }));
      },
    },
  ],
});

/* --- Widget -------------------------------------------------------------- */

T.widget({
  id: "speech.reader",
  module: MODULE,
  title: "Synthèse vocale",
  description: "Un bouton qui lit le presse-papiers, l’onde pendant la lecture, et le raccourci.",
  icon: "speaker",
  sizes: ["s", "m"],
  refresh: 15,
  events: ["speech.read"],
  async render(el, ctx) {
    const state = await ctx.request("state");
    const saved = ctx.state;

    // Gabarit au premier rendu ; ensuite, seulement les valeurs.
    if (!saved.root || !el.contains(saved.root)) {
      el.innerHTML = `
        <div class="sp-w">
          <div class="sp-w-reader">
            <button class="sp-play" type="button" aria-label="Lire le presse-papiers" title="Lire le presse-papiers">${PLAY_ICON}</button>
            <div class="sp-wave" aria-hidden="true"></div>
          </div>
          <div class="sp-w-text">
            <div class="sp-w-keys"></div>
            <div class="w-sub"></div>
          </div>
        </div>`;
      saved.root = el.firstElementChild;
      saved.keys = el.querySelector(".sp-w-keys");
      saved.sub = el.querySelector(".w-sub");
      saved.wave = waveform(el.querySelector(".sp-wave"));
      el.querySelector(".sp-play").addEventListener("click", (event) => {
        event.stopPropagation();
        readClipboard(ctx.request);
      });
    }

    const { hotkey, config } = state;
    const spec = hotkey.active || hotkey.refused || config.hotkey;
    const refused = Boolean(hotkey.refused);
    const last = lastRead(state.last);
    const until = speakingUntil(state.last, config);
    const speaking = until > Date.now();
    const sub = refused ? (hotkey.active ? "Nouveau raccourci refusé" : "Refusé par Windows")
      : speaking ? "Lecture en cours"
      : ctx.size === "s" ? (state.last && !state.last.error ? `Lu à ${last.text.slice(0, 5)}` : "Lit le presse-papiers")
      : last.text;

    saved.keys.textContent = spec ? spacedKeys(spec) : "Aucun raccourci";
    saved.keys.title = spec ? `Raccourci de lecture${NB}: ${spacedKeys(spec)}` : "Aucun raccourci de lecture";
    saved.sub.textContent = sub;
    saved.sub.title = refused ? T.sentence(hotkey.error || sub) : last.text;
    saved.sub.classList.toggle("over", refused || Boolean(state.last && state.last.error && !speaking && ctx.size !== "s"));
    saved.wave.start(until, config.volume);
  },
});
