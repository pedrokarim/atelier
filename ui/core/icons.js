/* --- Icônes ------------------------------------------------------------ */

/*
  Les icônes viennent du jeu choisi dans Réglages › Apparence, généré par
  scripts/icons/generate.py dans ui/vendor/icon-sets.js. Le code demande un
  concept (« trash »), jamais un nom de bibliothèque. Chaque <svg> garde son
  concept dans data-icon : un changement de jeu les redessine sur place,
  dans toutes les fenêtres, sans recharger la page.
*/
const NO_ICONS = { default: "", sets: {} };

function iconSets() {
  return window.ATELIER_ICONS || NO_ICONS;
}

function activeIconSet() {
  const { sets, default: fallback } = iconSets();
  const chosen = document.documentElement.dataset.icons;
  return sets[chosen] ? chosen : fallback;
}

function shapeOf(setId, name) {
  const set = iconSets().sets[setId];
  if (!set || !set.icons[name]) return null;
  return { body: set.icons[name], viewBox: set.frames[name] || set.viewBox };
}

function svg(shape, size, attributes) {
  const { body, viewBox } = shape || { body: "", viewBox: "0 0 24 24" };
  return `<svg width="${size}" height="${size}" viewBox="${viewBox}" fill="none" focusable="false"${attributes}>${body}</svg>`;
}

/* Un concept absent du jeu choisi se dessine dans le jeu par défaut. */
function icon(name, size = 16, extra = "") {
  const shape = shapeOf(activeIconSet(), name) || shapeOf(iconSets().default, name);
  const hidden = /aria-label|role=/.test(extra) ? "" : ' aria-hidden="true"';
  return svg(shape, size, ` data-icon="${name}"${hidden}${extra ? ` ${extra}` : ""}`);
}

/* Une icône d'un jeu donné, pour l'aperçu des réglages : elle ne suit pas le jeu actif. */
function iconFrom(setId, name, size = 16) {
  return svg(shapeOf(setId, name), size, ' aria-hidden="true"');
}

/* Le logo d'une marque (ui/vendor/brands.js), avec son nom pour les lecteurs d'écran. */
function brand(id, size = 20) {
  const logo = (window.ATELIER_BRANDS || {})[id];
  if (!logo) return "";
  return `<svg class="brand-logo" width="${size}" height="${size}" viewBox="${logo.viewBox}" fill="${logo.fill}" role="img" aria-label="${logo.label}" focusable="false">${logo.body}</svg>`;
}

/*
  Marque d'un matériel d'après son nom (« NVIDIA GeForce RTX 4070 Laptop
  GPU », « Samsung SSD 990 PRO », « VG249Q3R »…) : la table est dans
  vendor/hardware-vendors.js. `vendorOf` rend la fiche ou null, `vendor`
  le logo prêt à poser (vide si la marque est inconnue).
*/
function vendorOf(text) {
  const name = String(text || "");
  if (!name) return null;
  return (window.ATELIER_VENDORS || []).find((entry) => entry.match.some((pattern) => pattern.test(name))) || null;
}

function vendor(text, size = 16) {
  const entry = vendorOf(text);
  if (!entry) return "";
  if (entry.image) {
    return `<img class="brand-logo" src="${entry.image}" width="${size}" height="${size}" alt="${escape(entry.label)}" draggable="false">`;
  }
  return `<svg class="brand-logo" width="${size}" height="${size}" viewBox="${entry.viewBox}" fill="${entry.fill}" role="img" aria-label="${escape(entry.label)}" focusable="false">${entry.body}</svg>`;
}

function setIcons(id) {
  if (!iconSets().sets[id]) id = iconSets().default;
  if (document.documentElement.dataset.icons === id) return;
  document.documentElement.dataset.icons = id;
  document.querySelectorAll("svg[data-icon]").forEach((element) => {
    const shape = shapeOf(id, element.dataset.icon) || shapeOf(iconSets().default, element.dataset.icon);
    if (!shape) return;
    element.setAttribute("viewBox", shape.viewBox);
    element.innerHTML = shape.body;
  });
}

/*
  Petits éléments dessinés plutôt que des caractères Unicode, dont le rendu
  varie d'une police à l'autre : séparateur entre deux informations, et
  marque d'une valeur absente.
*/
const sep = '<span class="sep" aria-hidden="true"></span>';
// Calculée à chaque lecture : au chargement du noyau, les icônes ne sont pas encore là.
const noneMark = () => `<span class="none" aria-label="aucune donnée">${icon("minus", 14)}</span>`;

/* --- Noms et icônes des applications ----------------------------------- */

/*
  Ceux du module Temps d'écran, s'il est présent : ses clés sont le chemin
  de l'exécutable en minuscules. À défaut, le nom de l'exécutable et une
  initiale. `item` : { key, name }.
*/
const appCatalog = { apps: {}, at: 0, loading: null };

async function ensureApps() {
  if (Date.now() - appCatalog.at < 60000) return;
  if (!appCatalog.loading) {
    appCatalog.loading = request("screen-time", "catalog")
      .then((result) => { appCatalog.apps = result.apps || {}; })
      .catch(() => { appCatalog.apps = {}; })
      .finally(() => { appCatalog.at = Date.now(); appCatalog.loading = null; });
  }
  await appCatalog.loading;
}

function appName(item) {
  const info = item.key && appCatalog.apps[item.key];
  return (info && info.name) || item.name;
}

function appIcon(item, size = "") {
  const info = item.key && appCatalog.apps[item.key];
  const cls = `app-icon${size ? ` ${size}` : ""}`;
  if (info && info.icon) return `<img class="${cls}" src="${info.icon}" alt="" />`;
  return `<span class="${cls} placeholder">${escape(appName(item).charAt(0).toUpperCase())}</span>`;
}
