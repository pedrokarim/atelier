/* --- Catalogue des applications (noms et icônes) ------------------------ */

const catalog = { version: -1, apps: {}, loading: null };

async function ensureCatalog(request, version) {
  if (version === catalog.version) return;
  if (!catalog.loading) {
    catalog.loading = request("catalog").then((result) => {
      catalog.version = result.version;
      catalog.apps = result.apps;
    }).finally(() => { catalog.loading = null; });
  }
  await catalog.loading;
}

function appName(key) {
  const info = catalog.apps[key];
  if (info) return info.name;
  const file = key.split("\\").pop().replace(/\.exe$/, "");
  return file.charAt(0).toUpperCase() + file.slice(1);
}

function isHidden(key) {
  return Boolean(catalog.apps[key] && catalog.apps[key].hidden);
}

function appIcon(key, size = "") {
  const info = catalog.apps[key];
  const cls = `app-icon${size ? ` ${size}` : ""}`;
  if (info && info.icon) return `<img class="${cls}" src="${info.icon}" alt="" />`;
  return `<span class="${cls} placeholder">${T.escape(appName(key).charAt(0).toUpperCase())}</span>`;
}

/* Nom d'application tronqué si nécessaire, avec le nom complet en infobulle. */
function nameSpan(key, extra = "") {
  const name = T.escape(appName(key));
  return `<span class="name${extra ? ` ${extra}` : ""}" title="${name}">${name}</span>`;
}

