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

