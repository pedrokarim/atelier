/* --- Aides ------------------------------------------------------------- */

const HUES = ["blue", "violet", "teal", "green", "amber", "orange", "pink"];

/* Teinte stable d'une fiche, pour les jaquettes composées. */
function tone(entry) {
  let hash = 0;
  for (const char of entry.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `var(--hue-${HUES[hash % HUES.length]})`;
}

const baseName = (path) => String(path || "").split(/[\\/]/).pop();

/* Ce qu'on montre d'une cible : le fichier d'un chemin, l'adresse sinon. */
function targetLabel(path) {
  if (!path) return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path) || path.startsWith("shell:")) return path;
  return baseName(path);
}

/* Images du cache, demandées une fois chacune à la moitié Rust. */
const images = new Map();
function imageUrl(file) {
  if (!images.has(file)) {
    images.set(file, T.request(MODULE, "art.image", { file }).catch(() => {
      images.delete(file);
      return "";
    }));
  }
  return images.get(file);
}

function hydrate(root) {
  for (const img of root.querySelectorAll("img[data-art]:not([src])")) {
    imageUrl(img.dataset.art).then((url) => { if (url) img.src = url; });
  }
}

const artImg = (file, cls, extra = "") => `<img class="${cls}" data-art="${esc(file)}" alt=""${extra}>`;

/* Méthode de la jaquette, montrée dans la liste. */
function coverMethod(entry) {
  const art = entry.art || {};
  if (art.cover) return "Jaquette d’origine";
  if (art.hero) return "Taillée dans la bannière";
  if (art.icon) return "Composée depuis l’icône";
  return "Composée depuis le nom";
}

/* Jaquette verticale : la vraie, sinon taillée dans la bannière avec le logo,
   sinon composée depuis l'icône du programme. */
function coverHtml(entry) {
  const art = entry.art || {};
  if (art.cover) return `<span class="gm-cover">${artImg(art.cover, "gm-img")}</span>`;
  if (art.hero) {
    const focus = art.focus ? ` style="object-position:${esc(art.focus)}"` : "";
    return `<span class="gm-cover">${artImg(art.hero, "gm-img", focus)}<span class="gm-shade"></span>${art.logo ? artImg(art.logo, "gm-cover-logo") : `<span class="gm-cover-title">${esc(entry.name)}</span>`}</span>`;
  }
  const icon = art.icon ? artImg(art.icon, "") : T.icon(entry.kind === "app" ? "apps" : entry.kind === "link" ? "link" : "gamepad", 40);
  return `<span class="gm-cover"><span class="gm-made" style="--tone:${tone(entry)}">${icon}<span>${esc(entry.name)}</span></span></span>`;
}

function bannerHtml(entry) {
  const art = entry.art || {};
  if (art.hero) return `<span class="gm-banner">${artImg(art.hero, "gm-img", art.focus ? ` style="object-position:${esc(art.focus)}"` : "")}</span>`;
  if (art.cover) return `<span class="gm-banner">${artImg(art.cover, "gm-img", ' style="object-position:50% 30%;filter:blur(18px) saturate(1.2);transform:scale(1.2)"')}</span>`;
  return `<span class="gm-banner"><span class="gm-banner-made" style="--tone:${tone(entry)}">${art.icon ? artImg(art.icon, "") : ""}</span></span>`;
}

