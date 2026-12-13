/* --- Mise en forme ----------------------------------------------------- */

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const decimal1 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

const watts = (value) => `${integer.format(value)}${NB}W`;
const celsius = (value) => `${integer.format(value)}${NB}°C`;
const megahertz = (value) => `${integer.format(value)}${NB}MHz`;
const gigahertz = (mhz) => `${decimal.format(mhz / 1000)}${NB}GHz`;
const hertz = (value) => `${integer.format(value)}${NB}Hz`;
const millis = (value) => `${value < 10 ? decimal.format(value) : integer.format(value)}${NB}ms`;
const rate = (value) => `${bytes(value)}/s`;
/* Un ping, sans son unité : une décimale sous 10 ms. */
const pingNumber = (value) => (value < 10 ? decimal1.format(value) : integer.format(value));

/* « 5,6 Go » en deux morceaux : le nombre qui roule, l'unité en retrait. */
function byteParts(value) {
  const [text, unit] = bytes(value).split(NB);
  return { text, unit };
}

/* Graduation d'un débit : « 2,5 Mo », « 500 ko ». */
function rateTick(value) {
  const units = [["To", 1024 ** 4], ["Go", 1024 ** 3], ["Mo", 1024 ** 2], ["ko", 1024]];
  const [unit, size] = units.find(([, step]) => value >= step) || units[units.length - 1];
  return `${decimal.format(value / size)}${NB}${unit}`;
}

function toneName(tone) {
  return { critical: "is-bad", warning: "is-warn" }[tone] || "is-info";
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

/* Le logo du fabricant d'un matériel, dans une case de taille fixe. */
function logoSlot(name, size = 18) {
  return `<span class="perf-logo" style="--perf-logo:${size}px">${T.vendor(name, size)}</span>`;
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

function levelTone(value, warn, alert) {
  if (value >= alert) return "bad";
  if (value >= warn) return "warn";
  return "";
}

function niceMax(value, steps = [1, 2, 2.5, 5, 10]) {
  if (!(value > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return steps.find((step) => step * magnitude >= value) * magnitude;
}

/* « il y a 1 min », pour l'infobulle des courbes. */
function agoLabel(at, now) {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  return seconds < 2 ? "maintenant" : `il y a ${T.duration(seconds)}`;
}

