/* --- Mise en forme ----------------------------------------------------- */

const NBSP = " ";

function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

/* « 1 h 05 », « 12 min », « 40 s ». */
function duration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  if (total < 60) return `${total}${NBSP}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}${NBSP}min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}${NBSP}h${NBSP}${String(rest).padStart(2, "0")}` : `${hours}${NBSP}h`;
}

/* Même chose en HTML, unités en retrait : pour les grands chiffres. */
function durationHtml(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const unit = (text) => `<span class="unit">${text}</span>`;
  if (total < 60) return `${total}${unit("s")}`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}${unit("min")}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours}${unit("h")}${rest ? String(rest).padStart(2, "0") : ""}`;
}

/* Secondes depuis minuit, en heure lisible : « 15:57 ». */
function clock(daySeconds) {
  const total = Math.max(0, Math.round(daySeconds));
  const hours = Math.floor(total / 3600) % 25;
  const minutes = Math.floor((total % 3600) / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function parseDate(text) {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function isoDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(text, days) {
  const date = parseDate(text);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

const formatters = {
  long: new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }),
  short: new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }),
  weekday: new Intl.DateTimeFormat("fr-FR", { weekday: "short" }),
  weekdayLong: new Intl.DateTimeFormat("fr-FR", { weekday: "long" }),
};

function dateLabel(text, style = "long") {
  return formatters[style].format(parseDate(text));
}

function capitalize(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/* Variation relative, signée, avec espace insécable avant « % ». */
function delta(current, reference) {
  if (!reference) return null;
  const change = Math.round(((current - reference) / reference) * 100);
  return { change, text: `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change)}${NBSP}%` };
}

/* --- Tailles, pourcentages, messages ----------------------------------- */

const decimalFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const integerFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

function scaledBytes(value) {
  const units = ["octets", "Ko", "Mo", "Go", "To"];
  let amount = Math.max(0, value || 0);
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit += 1;
  }
  const digits = unit >= 3 && amount < 100 ? 1 : 0;
  return { text: amount.toFixed(digits).replace(".", ","), unit: units[unit] };
}

/* « 7,3 Go », « 512 Mo ». */
function bytes(value) {
  const { text, unit } = scaledBytes(value);
  return `${text}${NBSP}${unit}`;
}

/* Même chose, unité en retrait : pour les grands chiffres. */
function bytesHtml(value) {
  const { text, unit } = scaledBytes(value);
  return `${text}<span class="unit">${unit}</span>`;
}

/* « 4,2 % », « 37 % ». */
function percent(value) {
  return `${value >= 10 ? integerFormat.format(value) : decimalFormat.format(value)}${NBSP}%`;
}

/* Message d'erreur de l'hôte, en phrase : majuscule initiale, point final. */
function sentence(text) {
  const value = String(text || "").trim();
  if (!value) return "";
  return capitalize(value) + (/[.!?]$/.test(value) ? "" : ".");
}

/* En-tête d'une page : titre, chapeau, actions à droite. */
function pageHead(title, lede, actions = "") {
  return `
    <div class="page-head">
      <div class="titles">
        <h1 class="page-title">${title}</h1>
        ${lede ? `<p class="page-lede">${lede}</p>` : ""}
      </div>
      <div class="page-actions">${actions}</div>
    </div>`;
}

/*
  Réglages enregistrés dès qu'ils changent, sans bouton « Enregistrer » :
  case, choix et liste tout de suite, champ de texte après une pause de
  frappe (700 ms) ou à la sortie du champ, mot de passe à la sortie
  seulement. `save()` lit le formulaire et l'envoie. Une erreur créée par
  invalidInput() (saisie à corriger, champ déjà marqué) reste dans l'état
  de l'en-tête ; les autres partent aussi en toast. Les éléments sous
  [data-autosave="off"] gardent leur propre traitement. L'état s'affiche
  dans le .save-state que saveState() pose dans l'en-tête de la page.
*/
function saveState() {
  return '<span class="save-state" aria-live="polite"></span>';
}

/* Écrit l'état dans un .save-state : `busy` (« Enregistrement… »), `ok`
   (« Enregistré », coche tracée sauf `animate` faux) ou `error` (`text`,
   détail en infobulle). */
function saveMark(node, kind, text = "", detail = "", animate = true) {
  if (!node) return;
  node.dataset.kind = kind === "busy" ? "" : kind;
  node.title = detail;
  if (kind === "ok") {
    node.innerHTML = '<svg class="save-check" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg><span>Enregistré</span>';
    if (animate) draw(node.querySelector("path"), 380);
  } else if (kind === "error") {
    node.innerHTML = `${icon("alert", 14)}<span>${escape(text)}</span>`;
  } else {
    node.innerHTML = "<span>Enregistrement…</span>";
  }
}

function invalidInput(message) {
  const error = new Error(message);
  error.invalid = true;
  return error;
}

function autosave(root, save) {
  let timer = 0;
  let dirty = false;
  let queue = Promise.resolve();
  const typed = (target) => target.matches('textarea, input:not([type]), input[type="text"], input[type="number"], input[type="search"], input[type="url"]');
  const skipped = (target) => Boolean(target.closest('[data-autosave="off"]'));

  const show = (kind, text, detail) => saveMark(root.querySelector(".save-state"), kind, text, detail);

  function flush() {
    clearTimeout(timer);
    dirty = false;
    queue = queue.then(async () => {
      show("busy");
      try {
        await save();
        show("ok");
      } catch (error) {
        const message = sentence(error.message || error);
        show("error", error.invalid ? `À corriger${NBSP}: ${message}` : "Non enregistré", message);
        if (!error.invalid) toast(message, "error");
      }
    });
    return queue;
  }

  root.addEventListener("input", (event) => {
    if (skipped(event.target) || !typed(event.target)) return;
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(flush, 700);
  });
  root.addEventListener("change", (event) => {
    if (skipped(event.target)) return;
    // Un champ de texte déjà enregistré après la pause n'a rien de neuf à sa sortie.
    if (typed(event.target) && !dirty) return;
    flush();
  });
  return { flush };
}
