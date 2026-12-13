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

