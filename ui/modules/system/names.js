/* --- Noms et icônes des applications ----------------------------------- */

/* Ceux du module Temps d'écran, par le noyau (`ui/core/icons.js`). */
const ensureCatalog = T.ensureApps;
const displayName = T.appName;
const appIcon = T.appIcon;

/* Nom tronqué si nécessaire, nom complet en infobulle. */
function nameSpan(item, extra = "") {
  const name = esc(displayName(item));
  return `<span class="name${extra ? ` ${extra}` : ""}" title="${name}">${name}</span>`;
}

