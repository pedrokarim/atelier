/*
  Module « Jeux », moitié page : la bibliothèque des jeux et logiciels
  qu'Atelier lance. Les fiches viennent de la moitié Rust (`src/modules/games`).

  Une page, « Bibliothèque » (maquette validée en décembre 2026,
  atelier-dev/prototypes/jeux.html) :

  - la liste : un jeu par ligne, son launcher, ce que fait le clic, son
    temps de la semaine et l'origine de sa jaquette ;
  - la fiche d'un jeu, dans un panneau à droite : images, lancement,
    processus comptés dans le temps d'écran, favori ;
  - où Atelier cherche les jeux, d'où viennent les images.

  Chaque modification part tout de suite (`entry.save`) ; la moitié Rust la
  garde à part et la réapplique après chaque détection.

  shortcut: section Apparence (lanceur plein écran, widgets du bureau) absente,
  à ajouter avec ces affichages (phases 3 et 4 de l'intégration).
*/

const MODULE = "games";
const T = Atelier;
const NB = T.NBSP;
const esc = T.escape;
const { pageHead } = T;

/* --- Styles propres au module ------------------------------------------ */

const style = document.createElement("style");
style.textContent = `
.gm-page { container: gm-page / inline-size; }
.gm-section + .gm-section { margin-top: var(--space-section); }
.gm-section-head { margin-bottom: 12px; }
.gm-section-head h2 { margin: 0; font-size: 15px; line-height: 20px; font-weight: 600; }
.gm-section-head p { margin: 4px 0 0; color: var(--muted); }

/* Outils de la liste */
.gm-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 12px; }
.gm-tools .input { width: 260px; max-width: 100%; }
.gm-count { margin-left: auto; color: var(--muted); font-size: 12.5px; }

/* Liste */
.gm-lib { border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-md), var(--highlight); overflow: hidden; }
.gm-head, .gm-row { display: grid; grid-template-columns: 44px minmax(0, 1.6fr) minmax(0, 1.2fr) 196px 92px minmax(0, 1.1fr) 36px; align-items: center; gap: 16px; padding: 0 20px; }
.gm-head { height: 40px; color: var(--muted); font-size: 12px; border-bottom: 1px solid var(--border); }
.gm-head .num { text-align: right; }
.gm-row { position: relative; min-height: 76px; cursor: pointer; }
.gm-row + .gm-row::before { content: ""; position: absolute; top: 0; left: 20px; right: 20px; height: 1px; background: var(--border); }
.gm-row:hover, .gm-row[aria-selected="true"] { background: var(--surface-2); }
.gm-row:focus-visible { outline: none; box-shadow: inset var(--ring); }
.gm-row .gm-cover { width: 44px; border-radius: 8px; }
.gm-row .gm-cover :is(.gm-cover-logo, .gm-cover-title), .gm-row .gm-made span { display: none; }
.gm-name { min-width: 0; }
.gm-name b { display: flex; align-items: center; gap: 6px; min-width: 0; font-weight: 600; }
.gm-name b span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-name b svg { flex: none; color: var(--warning); }
.gm-name small, .gm-cell small { display: block; color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-name small.off { color: var(--warning-text); }
.gm-cell { min-width: 0; display: flex; align-items: center; gap: 8px; }
.gm-cell > div { min-width: 0; }
.gm-cell .gm-none { color: var(--muted); }
.gm-time { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.gm-time small { display: block; color: var(--muted); font-weight: 400; font-size: 12px; }
.gm-tag { display: inline-flex; align-items: center; max-width: 100%; height: 22px; padding: 0 8px; border-radius: 7px; background: var(--surface-2); color: var(--text-2); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-row .segmented button { height: 26px; padding: 0 10px; font-size: 12.5px; }
.gm-row .segmented button[disabled] { opacity: 0.4; cursor: default; }
/* Au repos, la colonne dit ce que fait le clic ; le choix s'ouvre sur la
   ligne survolée ou atteinte au clavier. */
.gm-click { min-width: 0; display: flex; }
.gm-click-val { min-width: 0; color: var(--text-2); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-row:not(:hover):not(:focus-within) .gm-click .segmented { display: none; }
.gm-row:is(:hover, :focus-within) .gm-click-val { display: none; }
.gm-empty { padding: 40px 20px; text-align: center; color: var(--muted); }
.gm-empty b { display: block; margin-bottom: 4px; color: var(--text); font-weight: 600; }
.gm-empty .btn { margin-top: 12px; }
@container gm-page (max-width: 1000px) {
  .gm-head, .gm-row { grid-template-columns: 44px minmax(0, 1fr) minmax(0, 1fr) 196px 36px; }
  .gm-head > :nth-child(5), .gm-row > :nth-child(5), .gm-head > :nth-child(6), .gm-row > :nth-child(6) { display: none; }
}
@container gm-page (max-width: 720px) {
  .gm-head, .gm-row { grid-template-columns: 44px minmax(0, 1fr) 36px; }
  .gm-head > :is(:nth-child(3), :nth-child(4)), .gm-row > :is(:nth-child(3), :nth-child(4)) { display: none; }
}

/* Jaquettes et bannières */
.gm-cover { position: relative; display: block; overflow: hidden; aspect-ratio: 2 / 3; border-radius: 12px; background: var(--surface-3); isolation: isolate; }
.gm-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.gm-img:not([src]) { visibility: hidden; }
.gm-shade { position: absolute; inset: 0; background: linear-gradient(to top, rgb(0 0 0 / 72%), rgb(0 0 0 / 0%) 55%); }
.gm-cover-logo { position: absolute; left: 10%; bottom: 8%; width: 80%; max-height: 32%; object-fit: contain; object-position: center bottom; filter: drop-shadow(0 2px 6px rgb(0 0 0 / 50%)); }
.gm-cover-title { position: absolute; left: 10px; right: 10px; bottom: 10px; color: #fff; font-weight: 650; font-size: 13px; line-height: 16px; text-shadow: 0 1px 4px rgb(0 0 0 / 60%); overflow-wrap: anywhere; }
/* Jaquette composée : l'icône du programme sur un fond de sa teinte. */
.gm-made { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 12px; background: radial-gradient(120% 80% at 50% 30%, color-mix(in srgb, var(--tone) 70%, #000) 0%, color-mix(in srgb, var(--tone) 25%, #0a0a0c) 100%); color: #fff; text-align: center; font-weight: 650; font-size: 13px; line-height: 16px; overflow-wrap: anywhere; }
.gm-made img { width: 46%; aspect-ratio: 1; border-radius: 22%; box-shadow: 0 8px 24px rgb(0 0 0 / 40%); }
.gm-made svg { width: 40%; height: auto; opacity: 0.85; }
.gm-banner { position: relative; display: block; overflow: hidden; background: var(--surface-3); isolation: isolate; }
.gm-banner-made { position: absolute; inset: 0; display: grid; place-items: center; background: linear-gradient(120deg, color-mix(in srgb, var(--tone) 65%, #000), color-mix(in srgb, var(--tone) 20%, #0a0a0c)); }
.gm-banner-made img { width: 22%; max-width: 96px; aspect-ratio: 1; border-radius: 22%; box-shadow: 0 8px 24px rgb(0 0 0 / 40%); }

/* Fiche d'un jeu : panneau qui glisse depuis la droite. */
/* Fermés, le voile et le panneau sont cachés : hors de l'écran, ils ne
   comptent ni pour le clavier ni pour l'audit. */
.gm-scrim { position: fixed; inset: 0; z-index: 40; background: rgb(0 0 0 / 30%); opacity: 0; visibility: hidden; transition: opacity var(--dur-base) var(--ease-out), visibility 0s linear var(--dur-base); }
.gm-scrim.open { opacity: 1; visibility: visible; transition: opacity var(--dur-base) var(--ease-out); }
.gm-drawer { position: fixed; top: 8px; right: 8px; bottom: 8px; z-index: 41; width: min(520px, calc(100vw - 16px)); display: flex; flex-direction: column; border-radius: var(--radius-lg); background: var(--panel); box-shadow: var(--shadow-lg); transform: translateX(calc(100% + 16px)); visibility: hidden; transition: transform var(--dur-slow) var(--ease-out), visibility 0s linear var(--dur-slow); overflow: hidden; }
.gm-drawer.open { transform: none; visibility: visible; transition: transform var(--dur-slow) var(--ease-out); }
.gm-d-hero { position: relative; flex: none; height: 168px; overflow: hidden; }
.gm-d-hero > .gm-banner { position: absolute; inset: 0; }
.gm-d-hero::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, var(--panel) 0%, rgb(0 0 0 / 0%) 70%); }
.gm-d-title { position: absolute; left: 24px; right: 64px; bottom: 12px; z-index: 1; display: flex; align-items: flex-end; gap: 12px; }
.gm-d-title .gm-cover { width: 64px; flex: none; border-radius: 10px; box-shadow: var(--shadow-lg); }
.gm-d-title .gm-cover :is(.gm-cover-logo, .gm-cover-title), .gm-d-title .gm-made span { display: none; }
.gm-d-title > div { min-width: 0; padding-bottom: 4px; }
.gm-d-title h2 { margin: 0; font-size: 20px; line-height: 26px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-d-title small { display: block; color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-d-close { position: absolute; top: 12px; right: 12px; z-index: 2; display: grid; place-items: center; width: 34px; height: 34px; border: 0; border-radius: 17px; background: rgb(0 0 0 / 45%); color: #fff; cursor: pointer; }
.gm-d-close:hover { background: rgb(0 0 0 / 60%); }
.gm-d-body { flex: 1; min-height: 0; overflow: hidden auto; padding: 16px 24px 32px; }
.gm-d-sec + .gm-d-sec { margin-top: 24px; }
.gm-d-sec h3 { margin: 0 0 12px; font-size: 13.5px; font-weight: 600; }
.gm-hint { margin: -8px 0 12px; color: var(--muted); font-size: 12.5px; }
.gm-hint.after { margin: 8px 0 0; }
.gm-slots { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 12px; align-items: start; }
.gm-slots-2 { display: grid; grid-template-columns: minmax(0, 1fr) 56px; gap: 12px; align-items: end; margin-top: 12px; }
.gm-slot { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 0; border: 0; background: none; color: inherit; text-align: left; cursor: pointer; }
.gm-slot-box { position: relative; overflow: hidden; width: 100%; border-radius: 12px; background: var(--surface-2); }
.gm-slot:hover .gm-slot-box, .gm-slot:focus-visible .gm-slot-box { box-shadow: 0 0 0 2px var(--border-strong); }
.gm-slot:focus-visible { outline: none; }
.gm-slot-box .gm-cover, .gm-slot-box .gm-banner { border-radius: 0; }
.gm-slot-box.wide { aspect-ratio: 16 / 9; }
.gm-slot-box.wide .gm-banner { position: absolute; inset: 0; }
.gm-slot-box.logo { height: 56px; display: grid; place-items: center; padding: 8px; background: repeating-conic-gradient(var(--surface-2) 0 25%, var(--surface-3) 0 50%) 0 0 / 12px 12px; }
.gm-slot-box.logo img { max-width: 100%; max-height: 40px; object-fit: contain; }
.gm-slot-box.logo span { color: var(--muted); font-size: 12px; text-align: center; }
.gm-slot-box.icon { width: 56px; height: 56px; display: grid; place-items: center; color: var(--muted); }
.gm-slot-box.icon img { width: 44px; height: 44px; border-radius: 10px; }
.gm-slot-meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; font-size: 12px; color: var(--muted); }
.gm-slot-meta b { flex: none; color: var(--text); font-weight: 600; }
.gm-slot-meta span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* La jaquette est étroite : sa méthode passe sous le libellé. */
.gm-slots > .gm-slot:first-child .gm-slot-meta { flex-direction: column; align-items: flex-start; gap: 2px; }
.gm-slots > .gm-slot:first-child .gm-slot-meta span { white-space: normal; }
.gm-field { display: grid; gap: 6px; min-width: 0; }
.gm-field + .gm-field { margin-top: 12px; }
.gm-field > label { font-size: 12.5px; color: var(--text-2); }
.gm-field .input { font-size: 12.5px; }
.gm-with-btn { display: flex; gap: 8px; min-width: 0; }
.gm-with-btn .input { flex: 1; min-width: 0; }
.gm-choice { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
.gm-choice.three { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 16px; }
.gm-choice label { position: relative; display: flex; align-items: center; gap: 10px; min-width: 0; padding: 10px 12px; border-radius: 14px; background: var(--surface); box-shadow: var(--shadow-sm), var(--highlight); cursor: pointer; }
.gm-choice label > div { min-width: 0; }
.gm-choice label b { display: block; font-weight: 600; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-choice label small { display: block; color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-choice.three label small { white-space: normal; }
.gm-choice svg { flex: none; }
.gm-choice input { position: absolute; opacity: 0; pointer-events: none; }
.gm-choice label:has(input:checked) { box-shadow: 0 0 0 2px var(--ink); }
.gm-choice label:has(input:focus-visible) { box-shadow: var(--ring); }
.gm-choice label.disabled { opacity: 0.45; cursor: default; }
.gm-alts { display: grid; gap: 8px; margin-top: 12px; }
.gm-alt { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 8px 8px 8px 12px; border-radius: 12px; background: var(--surface-2); }
.gm-alt > div { flex: 1; min-width: 0; }
.gm-alt b { display: block; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-alt small { display: block; color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-procs { display: grid; gap: 12px; }
.gm-proc-group { padding: 12px; border-radius: 14px; background: var(--surface); box-shadow: var(--shadow-sm), var(--highlight); }
.gm-proc-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 12.5px; color: var(--text-2); }
.gm-proc-head b { color: var(--text); font-weight: 600; }
.gm-proc-head span { margin-left: auto; color: var(--muted); white-space: nowrap; }
.gm-proc-list { display: flex; flex-wrap: wrap; gap: 6px; }
.gm-proc { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; min-width: 0; height: 28px; padding: 0 4px 0 10px; border-radius: 9px; background: var(--surface-2); font-size: 12.5px; }
.gm-proc span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-proc button { flex: none; display: grid; place-items: center; width: 20px; height: 20px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
.gm-proc button:hover { background: var(--surface-3); color: var(--text); }
.gm-proc-add { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px dashed var(--border-strong); border-radius: 9px; background: transparent; color: var(--text-2); font-size: 12.5px; cursor: pointer; }
.gm-proc-input { width: 100%; height: 30px; margin-top: 8px; font-size: 12.5px; }
.gm-proc-none { color: var(--muted); font-size: 12.5px; line-height: 28px; }
.gm-line { display: flex; align-items: center; gap: 12px; min-height: 52px; }
.gm-line + .gm-line { border-top: 1px solid var(--border); }
.gm-line.toggle { padding: 0; border-bottom: 0; }
.gm-line-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.gm-line-text small { color: var(--muted); font-size: 12px; }
.gm-d-foot { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 24px; border-top: 1px solid var(--border); }

/* Bouton de lancement : le launcher d'abord, le jeu direct à côté. */
.gm-launch { display: inline-flex; align-items: stretch; height: 36px; border-radius: 18px; background: var(--ink); color: var(--on-ink); overflow: hidden; }
.gm-launch button { display: inline-flex; align-items: center; gap: 8px; border: 0; background: transparent; color: inherit; font-weight: 600; cursor: pointer; white-space: nowrap; }
.gm-launch-main { min-width: 0; padding: 0 16px; }
.gm-launch-main span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.gm-launch-direct { justify-content: center; width: 40px; border-left: 1px solid color-mix(in srgb, var(--on-ink) 20%, transparent) !important; }
.gm-launch button:hover { background: color-mix(in srgb, var(--on-ink) 12%, transparent); }
.gm-launch button:disabled { opacity: 0.5; cursor: default; }

/* Sources */
.gm-set-list { border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-md), var(--highlight); overflow: hidden; }
.gm-set-row { position: relative; display: flex; align-items: center; gap: 16px; min-height: 64px; padding: 12px 20px; }
.gm-set-row + .gm-set-row::before { content: ""; position: absolute; top: 0; left: 20px; right: 20px; height: 1px; background: var(--border); }
.gm-set-row.toggle { border: 0; }
label.gm-set-row { cursor: pointer; }
label.gm-set-row:hover { background: color-mix(in srgb, var(--surface-2) 50%, transparent); }
.gm-set-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.gm-set-title { font-size: 14px; line-height: 20px; font-weight: 500; }
.gm-set-desc { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gm-set-desc.wrap { white-space: normal; }
.gm-set-control { flex: none; display: flex; align-items: center; gap: 12px; }
.gm-order { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border-radius: 8px; background: var(--surface-2); color: var(--text-2); font-weight: 650; font-size: 12.5px; }
.gm-drop { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 12px; margin-top: 12px; }
`;
document.head.appendChild(style);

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

/* « Dernière partie hier, 23 h 12 », d'après les lancements faits par Atelier. */
function lastPlayed(ms) {
  if (!ms) return "Pas encore lancé depuis Atelier";
  const date = new Date(ms);
  const time = `${date.getHours()}${NB}h${NB}${String(date.getMinutes()).padStart(2, "0")}`;
  const day = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((day(new Date()) - day(date)) / 86_400_000);
  if (days === 0) return `Dernière partie aujourd’hui, ${time}`;
  if (days === 1) return `Dernière partie hier, ${time}`;
  if (days < 7) return `Dernière partie ${date.toLocaleDateString("fr-FR", { weekday: "long" })}, ${time}`;
  return `Dernière partie le ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`;
}

function subline(entry, played) {
  if (entry.offline) return '<small class="off">Sur un disque débranché</small>';
  return `<small>${esc(lastPlayed(played[entry.id]))}</small>`;
}

const hasLauncher = (entry) => Boolean(entry.launcherPath);
const usesLauncher = (entry) => hasLauncher(entry) && entry.click !== "direct";

function launcherCell(entry) {
  if (hasLauncher(entry)) {
    const name = entry.launcherName || targetLabel(entry.launcherPath);
    const extra = entry.altLaunchers?.length
      ? `ou ${entry.altLaunchers.map((alt) => alt.name).join(", ")}`
      : targetLabel(entry.launcherPath);
    return `<div title="${esc(entry.launcherPath)}">${esc(name)}<small>${esc(extra)}</small></div>`;
  }
  return `<div class="gm-none" title="${esc(entry.direct || "")}">Sans launcher<small>${esc(targetLabel(entry.direct))}</small></div>`;
}

/* --- Page --------------------------------------------------------------- */

async function renderLibrary(root, ctx) {
  root.classList.add("gm-page");
  const ui = { filter: "all", q: "", open: null, data: null, time: { games: {} }, settings: null };
  const $ = (selector) => root.querySelector(selector);

  root.innerHTML = pageHead("Jeux", "Les jeux et logiciels qu’Atelier lance, et le temps passé dans chacun.", `
      <button class="btn" type="button" id="gmScan">${T.icon("refresh", 15)}<span>Chercher de nouveaux jeux</span></button>
      <button class="btn btn-primary" type="button" id="gmAdd">${T.icon("plus", 15)}Ajouter</button>`) + `
    <section class="gm-section">
      <div class="gm-tools">
        <input class="input" id="gmQuery" type="search" placeholder="Rechercher dans la bibliothèque" aria-label="Rechercher dans la bibliothèque">
        <div class="segmented" id="gmFilter" role="group" aria-label="Filtrer">
          <button type="button" data-f="all" aria-pressed="true">Tout</button><button type="button" data-f="installed" aria-pressed="false">Installés</button><button type="button" data-f="fav" aria-pressed="false">Favoris</button><button type="button" data-f="app" aria-pressed="false">Logiciels</button>
        </div>
        <span class="gm-count" id="gmCount"></span>
      </div>
      <div class="gm-lib" role="listbox" aria-label="Bibliothèque">
        <div class="gm-head"><span></span><span>Nom</span><span>Launcher</span><span>Au clic</span><span class="num">Semaine</span><span>Jaquette</span><span></span></div>
        <div id="gmRows">${T.loading("Lecture de la bibliothèque…")}</div>
      </div>
    </section>
    <section class="gm-section">
      <div class="gm-section-head"><h2>Où Atelier cherche les jeux</h2><p id="gmSourcesLede"></p></div>
      <div class="gm-set-list" id="gmSources"></div>
    </section>
    <section class="gm-section">
      <div class="gm-section-head"><h2>Jaquettes et bannières</h2><p>Atelier essaie les sources dans cet ordre, et chaque image garde la première trouvée. Elles restent sur le disque : rien n’est retéléchargé.</p></div>
      <div class="gm-set-list" id="gmArt"></div>
    </section>
`;

  /* --- Données --- */

  async function load() {
    const [data, time, settings] = await Promise.all([
      ctx.request("library"),
      ctx.request("time", { days: 7 }).catch(() => ({ games: {} })),
      ctx.request("settings"),
    ]);
    ui.data = data;
    ui.time = time || { games: {} };
    ui.settings = settings;
    drawList();
    drawSources();
    drawArt();
    drawScan();
    if (ui.open) {
      const typing = drawer.contains(document.activeElement) && document.activeElement.matches("input");
      if (!byId(ui.open)) closeDrawer();
      else if (!typing) openDrawer(ui.open, true);
    }
  }

  const byId = (id) => ui.data?.games.find((entry) => entry.id === id);

  async function saveEntry(entry) {
    ui.ownEdit = Date.now();
    const saved = await ctx.request("entry.save", { entry });
    const index = ui.data.games.findIndex((game) => game.id === saved.id);
    if (index >= 0) ui.data.games[index] = { ...ui.data.games[index], ...saved, art: ui.data.games[index].art };
    return saved;
  }

  async function saveSettings(change) {
    ui.settings = await ctx.request("settings.save", { settings: { ...ui.settings, ...change } });
  }

  async function launch(entry, options = {}) {
    try {
      const result = await ctx.request("launch", { id: entry.id, ...options });
      const text = result.via === "launcher"
        ? `${entry.launcherName || "Le launcher"} s’ouvre pour ${entry.name}.`
        : result.via === "alt" ? `${entry.altLaunchers[options.alt]?.name || "Le launcher"} s’ouvre pour ${entry.name}.`
          : `${entry.name} démarre sans son launcher.`;
      T.toast(text, "success");
      ui.data.played = { ...ui.data.played, [entry.id]: Date.now() };
      drawList();
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  }

  /* --- Liste --- */

  function rows() {
    const query = ui.q.trim().toLowerCase();
    return ui.data.games
      .filter((entry) => ui.filter === "all"
        || (ui.filter === "installed" ? entry.installed && !entry.offline
          : ui.filter === "fav" ? entry.favorite : entry.kind === "app"))
      .filter((entry) => !query || entry.name.toLowerCase().includes(query));
  }

  function drawList() {
    const all = ui.data.games;
    const list = rows();
    const installed = all.filter((entry) => entry.installed && !entry.offline).length;
    $("#gmCount").textContent = all.length
      ? `${list.length} sur ${all.length}, dont ${installed} installé${installed > 1 ? "s" : ""} sur ce PC`
      : "";
    if (!all.length) {
      $("#gmRows").innerHTML = `<div class="gm-empty"><b>Aucun jeu trouvé pour l’instant</b>${ui.data.scanning ? "La recherche est en cours." : "Atelier n’a reconnu aucun jeu sur ce PC. Un jeu, un logiciel ou un lien s’ajoute à la main."}${ui.data.scanning ? "" : `<br><button class="btn" type="button" data-add>${T.icon("plus", 15)}Ajouter</button>`}</div>`;
      return;
    }
    if (!list.length) {
      $("#gmRows").innerHTML = `<div class="gm-empty"><b>Aucun résultat</b>Rien ne correspond à ce filtre${ui.q.trim() ? ` ni à «${NB}${esc(ui.q.trim())}${NB}»` : ""}.</div>`;
      return;
    }
    $("#gmRows").innerHTML = list.map((entry) => {
      const time = ui.time.games?.[entry.id];
      const week = time?.period?.total || 0;
      const today = time?.today?.total || 0;
      const launcherName = entry.launcherName || targetLabel(entry.launcherPath);
      return `<div class="gm-row" role="option" tabindex="0" data-id="${esc(entry.id)}" aria-selected="${ui.open === entry.id}">
        ${coverHtml(entry)}
        <span class="gm-name" title="${esc(entry.name)}"><b><span>${esc(entry.name)}</span>${entry.favorite ? T.icon("star", 14, 'aria-label="Favori"') : ""}</b>${subline(entry, ui.data.played || {})}</span>
        <span class="gm-cell">${launcherCell(entry)}</span>
        <span class="gm-click"><span class="gm-click-val" title="${usesLauncher(entry) ? `Ouvre ${esc(launcherName)}` : "Lance le jeu"}">${usesLauncher(entry) ? `Ouvre ${esc(launcherName)}` : "Lance le jeu"}</span><span class="segmented" role="group" aria-label="Au clic"><button type="button" data-click="launcher" aria-pressed="${usesLauncher(entry)}"${hasLauncher(entry) ? "" : " disabled"}>Launcher</button><button type="button" data-click="direct" aria-pressed="${!usesLauncher(entry)}"${entry.direct ? "" : " disabled"}>Jeu direct</button></span></span>
        <span class="gm-time">${week ? T.duration(week) : "–"}<small>${today ? `${T.duration(today)} auj.` : NB}</small></span>
        <span><span class="gm-tag" title="${esc(entry.art?.source || "")}">${coverMethod(entry)}</span></span>
        <button class="btn-icon" type="button" data-edit title="Modifier" aria-label="Modifier ${esc(entry.name)}">${T.icon("edit", 16)}</button>
      </div>`;
    }).join("");
    hydrate($("#gmRows"));
  }

  $("#gmRows").addEventListener("click", async (event) => {
    if (event.target.closest("[data-add]")) { openAdd(); return; }
    const row = event.target.closest(".gm-row");
    if (!row) return;
    const mode = event.target.closest("[data-click]");
    if (mode) {
      event.stopPropagation();
      if (mode.disabled) return;
      const entry = byId(row.dataset.id);
      if (!entry || entry.click === mode.dataset.click) return;
      try {
        await saveEntry({ ...entry, click: mode.dataset.click });
        drawList();
      } catch (error) {
        T.toast(T.sentence(error.message || error), "error");
      }
      return;
    }
    openDrawer(row.dataset.id);
  });
  $("#gmRows").addEventListener("keydown", (event) => {
    const row = event.target.closest(".gm-row");
    if (row && event.target === row && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openDrawer(row.dataset.id);
    }
  });
  $("#gmQuery").addEventListener("input", (event) => { ui.q = event.target.value; drawList(); });
  $("#gmFilter").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    ui.filter = button.dataset.f;
    event.currentTarget.querySelectorAll("button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    drawList();
  });

  /* --- Recherche --- */

  function drawScan() {
    const button = $("#gmScan");
    button.disabled = Boolean(ui.data?.scanning);
    button.querySelector("span").textContent = ui.data?.scanning ? "Recherche en cours…" : "Chercher de nouveaux jeux";
  }
  $("#gmScan").addEventListener("click", async () => {
    ui.data.scanning = true;
    drawScan();
    try {
      await ctx.request("scan");
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });
  ctx.on("games.scanning", () => { if (ui.data) { ui.data.scanning = true; drawScan(); } });

  let reloading = 0;
  ctx.on("games.changed", (payload) => {
    // Une modification faite ici est déjà affichée : la relire couperait la saisie.
    if (payload?.reason === "edit" && Date.now() - (ui.ownEdit || 0) < 1500) return;
    // Les images arrivent par lots : une seule relecture à la fois.
    if (payload?.reason === "art") images.clear();
    clearTimeout(reloading);
    reloading = setTimeout(() => load().catch(() => {}), 150);
  });

  /* --- Sources --- */

  function drawSources() {
    const drives = (ui.data.drives || []).map((drive) => String(drive).replace(/\\$/, ""));
    $("#gmSourcesLede").textContent = `Lu au démarrage, quand un disque est branché ou débranché, et sur demande. Disques lus${NB}: ${drives.join(", ") || "aucun"}. Un jeu trouvé deux fois n’apparaît qu’une fois.`;
    const off = new Set(ui.settings.sourcesOff || []);
    const sources = (ui.data.sources || []).map((source) => `
      <label class="gm-set-row toggle">
        <span class="gm-set-text"><span class="gm-set-title">${esc(source.name)}</span><span class="gm-set-desc" title="${esc(source.how)}">${esc(source.how || (off.has(source.id) ? "Coupée" : ""))}</span></span>
        <span class="gm-set-control">${off.has(source.id) ? "" : `<span class="gm-tag">${source.found} trouvé${source.found > 1 ? "s" : ""}</span>`}
          <input type="checkbox" data-source="${esc(source.id)}" ${off.has(source.id) ? "" : "checked"}><span class="track"><span class="thumb"></span></span></span>
      </label>`).join("");
    const folders = (ui.settings.folders || []).map((folder) => `
      <div class="gm-set-row">
        <span class="gm-set-text"><span class="gm-set-title">Dossier ajouté</span><span class="gm-set-desc" title="${esc(folder)}">${esc(folder)}</span></span>
        <span class="gm-set-control"><button class="btn" type="button" data-unfolder="${esc(folder)}">Retirer</button></span>
      </div>`).join("");
    $("#gmSources").innerHTML = sources + folders + `
      <div class="gm-set-row">
        <span class="gm-set-text"><span class="gm-set-title">Ajouter un dossier</span><span class="gm-set-desc wrap">Atelier y reconnaît les jeux à leurs fichiers (Unity, Unreal, Godot…), sur deux niveaux de sous-dossiers.</span></span>
        <span class="gm-set-control"><button class="btn" type="button" id="gmFolder">${T.icon("folder", 15)}Choisir un dossier</button></span>
      </div>
      <div class="gm-set-row">
        <span class="gm-set-text"><span class="gm-set-title">Fiches retirées</span><span class="gm-set-desc wrap">Les jeux retirés de la bibliothèque ne reviennent pas à la recherche suivante.</span></span>
        <span class="gm-set-control"><button class="btn" type="button" id="gmRemoved">Voir la liste</button></span>
      </div>`;
  }

  $("#gmSources").addEventListener("change", async (event) => {
    const box = event.target.closest("[data-source]");
    if (!box) return;
    const off = new Set(ui.settings.sourcesOff || []);
    if (box.checked) off.delete(box.dataset.source);
    else off.add(box.dataset.source);
    try {
      await saveSettings({ sourcesOff: [...off] });
    } catch (error) {
      box.checked = !box.checked;
      T.toast(T.sentence(error.message || error), "error");
    }
  });
  $("#gmSources").addEventListener("click", async (event) => {
    const remove = event.target.closest("[data-unfolder]");
    try {
      if (remove) {
        await saveSettings({ folders: (ui.settings.folders || []).filter((folder) => folder !== remove.dataset.unfolder) });
        drawSources();
      } else if (event.target.closest("#gmFolder")) {
        const folder = await ctx.request("pick.folder");
        if (folder && !(ui.settings.folders || []).includes(folder)) {
          await saveSettings({ folders: [...(ui.settings.folders || []), folder] });
          drawSources();
        }
      } else if (event.target.closest("#gmRemoved")) {
        openRemoved();
      }
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  async function openRemoved() {
    const list = await ctx.request("removed");
    T.dialog({
      title: "Fiches retirées",
      subtitle: list.length ? "Rétablir une fiche la remet dans la bibliothèque, telle que la recherche la trouve." : "",
      build(body, close) {
        if (!list.length) {
          body.innerHTML = '<p style="margin:0;color:var(--text-2)">Aucune fiche retirée.</p>';
          return;
        }
        body.innerHTML = `<div class="gm-alts">${list.map((entry) => `
          <div class="gm-alt"><div><b>${esc(entry.name)}</b><small>${esc(entry.source)}</small></div><button class="btn" type="button" data-restore="${esc(entry.id)}">Rétablir</button></div>`).join("")}</div>`;
        body.addEventListener("click", async (event) => {
          const button = event.target.closest("[data-restore]");
          if (!button) return;
          try {
            await ctx.request("entry.reset", { id: button.dataset.restore });
            button.closest(".gm-alt").remove();
            if (!body.querySelector(".gm-alt")) close();
          } catch (error) {
            T.toast(T.sentence(error.message || error), "error");
          }
        });
      },
      actions: [{ label: "Fermer", ghost: true }],
    });
  }

  /* --- Images --- */

  const ART_TEXT = {
    "steam-cache": "Steam garde les images des jeux installés dans appcache\\librarycache. Rien à télécharger.",
    launcher: "HoYoPlay publie le fond, le logo et l’icône de chacun de ses jeux.",
    "steam-store": "Pour tout jeu vendu sur Steam, même installé ailleurs : jaquette, bannière et logo. Sans compte ni clé.",
    icon: "En dernier recours, l’icône du programme : la jaquette est composée à partir d’elle.",
  };

  function drawArt() {
    const cache = ui.data.cache || {};
    $("#gmArt").innerHTML = (ui.data.artSources || []).map((source, index) => `
      <label class="gm-set-row toggle">
        <span class="gm-order">${index + 1}</span>
        <span class="gm-set-text"><span class="gm-set-title">${esc(source.name)}</span><span class="gm-set-desc wrap">${esc(ART_TEXT[source.id] || "")}</span></span>
        <span class="gm-set-control"><input type="checkbox" data-art-source="${esc(source.id)}" ${source.enabled ? "checked" : ""}><span class="track"><span class="thumb"></span></span></span>
      </label>`).join("") + `
      <div class="gm-set-row">
        <span class="gm-order">${T.icon("folder", 14)}</span>
        <span class="gm-set-text"><span class="gm-set-title">Images gardées</span><span class="gm-set-desc" title="${esc(cache.path || "")}">${T.bytes(cache.bytes || 0)} pour ${cache.files || 0} image${cache.files > 1 ? "s" : ""}, dans ${esc(cache.path || "le dossier du module")}</span></span>
        <span class="gm-set-control"><button class="btn" type="button" id="gmArtFolder">Ouvrir le dossier</button><button class="btn" type="button" id="gmArtAll">Tout rechercher à nouveau</button></span>
      </div>`;
  }

  $("#gmArt").addEventListener("change", async (event) => {
    const box = event.target.closest("[data-art-source]");
    if (!box) return;
    const off = new Set(ui.settings.artOff || []);
    if (box.checked) off.delete(box.dataset.artSource);
    else off.add(box.dataset.artSource);
    try {
      await saveSettings({ artOff: [...off] });
    } catch (error) {
      box.checked = !box.checked;
      T.toast(T.sentence(error.message || error), "error");
    }
  });
  $("#gmArt").addEventListener("click", async (event) => {
    try {
      if (event.target.closest("#gmArtFolder")) await ctx.request("art.folder");
      if (event.target.closest("#gmArtAll")) {
        await ctx.request("art.refresh.all");
        T.toast("Atelier cherche à nouveau toutes les images. Celles choisies à la main restent.", "info");
      }
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  /* --- Fiche d'un jeu --- */

  // Posés sur la page entière, hors de la zone qui défile.
  const scrim = document.createElement("div");
  scrim.className = "gm-scrim";
  const drawer = document.createElement("aside");
  drawer.className = "gm-drawer";
  drawer.setAttribute("aria-label", "Fiche du jeu");
  drawer.setAttribute("aria-hidden", "true");
  document.body.append(scrim, drawer);
  ctx.onCleanup(() => { scrim.remove(); drawer.remove(); });

  function slotMeta(label, source) {
    return `<span class="gm-slot-meta"><b>${label}</b><span title="${esc(source)}">${esc(source)}</span></span>`;
  }

  function procGroup(entry, kind, seconds) {
    const rules = kind === "launcher" ? entry.trackLauncher : entry.trackGame;
    const chips = (rules || []).map((rule, index) => `<span class="gm-proc" title="${esc(rule)}"><span>${esc(rule.endsWith("\\*") ? `${rule.slice(0, -2)} (tout le dossier)` : rule)}</span><button type="button" data-unrule="${kind}:${index}" aria-label="Retirer ${esc(rule)}" title="Retirer">${T.icon("x", 12)}</button></span>`).join("");
    return `<div class="gm-proc-group">
      <div class="gm-proc-head">${T.icon(kind === "launcher" ? "layers" : "gamepad", 16)}<b>${kind === "launcher" ? "Launcher" : "Jeu"}</b><span>${T.duration(seconds)} aujourd’hui</span></div>
      <div class="gm-proc-list">${chips || '<span class="gm-proc-none">Aucun</span>'}<button class="gm-proc-add" type="button" data-addrule="${kind}">${T.icon("plus", 12)}Ajouter</button></div>
    </div>`;
  }

  function openDrawer(id, refresh = false) {
    const entry = byId(id);
    if (!entry) return;
    const keepScroll = refresh ? drawer.querySelector(".gm-d-body")?.scrollTop || 0 : 0;
    ui.open = id;
    for (const row of root.querySelectorAll(".gm-row")) row.setAttribute("aria-selected", String(row.dataset.id === id));
    const art = entry.art || {};
    const time = ui.time.games?.[entry.id]?.today || { game: 0, launcher: 0 };
    const launcherName = entry.launcherName || targetLabel(entry.launcherPath);
    const viaLauncher = usesLauncher(entry);

    drawer.innerHTML = `
      <div class="gm-d-hero">${bannerHtml(entry)}
        <div class="gm-d-title">${coverHtml(entry)}<div><h2 title="${esc(entry.name)}">${esc(entry.name)}</h2>${subline(entry, ui.data.played || {})}</div></div>
        <button class="gm-d-close" type="button" data-close aria-label="Fermer" title="Fermer">${T.icon("x", 16)}</button>
      </div>
      <div class="gm-d-body">
        <div class="gm-field" style="margin-bottom:24px"><label for="gmName">Nom</label><input class="input" id="gmName" value="${esc(entry.name)}"></div>

        <div class="gm-d-sec">
          <h3>Images</h3>
          <p class="gm-hint">Clic sur une image pour la remplacer par un fichier, ou la chercher à nouveau en ligne.</p>
          <div class="gm-slots">
            <button class="gm-slot" type="button" data-slot="cover"><span class="gm-slot-box">${coverHtml(entry)}</span>${slotMeta("Jaquette", coverMethod(entry))}</button>
            <button class="gm-slot" type="button" data-slot="hero"><span class="gm-slot-box wide">${bannerHtml(entry)}</span>${slotMeta("Bannière", art.hero ? art.source : "aucune")}</button>
          </div>
          <div class="gm-slots-2">
            <button class="gm-slot" type="button" data-slot="logo"><span class="gm-slot-box logo">${art.logo ? artImg(art.logo, "") : "<span>Pas de logo : le nom s’affiche en texte</span>"}</span>${slotMeta("Logo", art.logo ? art.source : "aucun")}</button>
            <button class="gm-slot" type="button" data-slot="icon"><span class="gm-slot-box icon">${art.icon ? artImg(art.icon, "") : T.icon("image", 20)}</span>${slotMeta("Icône", "")}</button>
          </div>
        </div>

        <div class="gm-d-sec">
          <h3>Lancement</h3>
          <p class="gm-hint">Le launcher passe en premier : il fait les mises à jour. Le jeu direct reste à un clic, sur le bouton à l’éclair.</p>
          <div class="gm-choice" role="radiogroup" aria-label="Au clic">
            <label class="${hasLauncher(entry) ? "" : "disabled"}"><input type="radio" name="gmVia" value="launcher" ${viaLauncher ? "checked" : ""} ${hasLauncher(entry) ? "" : "disabled"}>${T.icon("layers", 20)}<div><b>${esc(hasLauncher(entry) ? launcherName : "Launcher")}</b><small>${esc(hasLauncher(entry) ? targetLabel(entry.launcherPath) : "Aucun pour ce jeu")}</small></div></label>
            <label class="${entry.direct ? "" : "disabled"}" title="${esc(entry.direct || "")}"><input type="radio" name="gmVia" value="direct" ${viaLauncher ? "" : "checked"} ${entry.direct ? "" : "disabled"}>${T.icon("bolt", 20)}<div><b>Jeu direct</b><small>${esc(entry.direct ? targetLabel(entry.direct) : "Programme inconnu")}</small></div></label>
          </div>
          <div class="gm-field"><label for="gmLauncher">Launcher</label><div class="gm-with-btn"><input class="input" id="gmLauncher" value="${esc(entry.launcherPath || "")}" placeholder="Programme ou adresse (steam://…), vide s’il n’y en a pas"><button class="btn" type="button" data-browse="gmLauncher">Parcourir</button></div></div>
          <div class="gm-field"><label for="gmLauncherArgs">Arguments du launcher (facultatif)</label><input class="input" id="gmLauncherArgs" value="${esc(entry.launcherArgs || "")}"></div>
          <div class="gm-field"><label for="gmDirect">Jeu direct</label><div class="gm-with-btn"><input class="input" id="gmDirect" value="${esc(entry.direct || "")}" placeholder="Programme du jeu"><button class="btn" type="button" data-browse="gmDirect">Parcourir</button></div></div>
          ${entry.directWarn ? `<p class="gm-hint after">${esc(entry.directWarn)}</p>` : ""}
          <div class="gm-field"><label for="gmDirectArgs">Arguments du jeu (facultatif)</label><input class="input" id="gmDirectArgs" value="${esc(entry.directArgs || "")}" placeholder="-dx12, -windowed…"></div>
          <div class="gm-alts">${(entry.altLaunchers || []).map((alt, index) => `
            <div class="gm-alt"><div><b>${esc(alt.name)}</b><small title="${esc(`${alt.path} ${alt.args}`)}">${esc(`${targetLabel(alt.path)} ${alt.args}`.trim())}</small></div>
              <button class="btn" type="button" data-alt-launch="${index}">${T.icon("play", 14)}Lancer</button>
              <button class="btn-icon" type="button" data-alt-remove="${index}" aria-label="Retirer ${esc(alt.name)}" title="Retirer">${T.icon("trash", 15)}</button></div>`).join("")}
            <button class="btn" type="button" data-alt-add>${T.icon("plus", 15)}Autre launcher</button>
          </div>
        </div>

        <div class="gm-d-sec">
          <h3>Temps d’écran</h3>
          <p class="gm-hint">Ces processus sont rangés sous ${esc(entry.name)}. Le launcher et le jeu sont comptés à part. Un nom seul vaut partout, un chemin se termine par le programme ou par «${NB}\\*${NB}» pour tout un dossier.</p>
          <div class="gm-procs">${procGroup(entry, "launcher", time.launcher)}${procGroup(entry, "game", time.game)}</div>
          <label class="gm-line toggle" style="margin-top:8px" data-autosave="off">
            <span class="gm-line-text">Compter le launcher dans le temps de jeu<small>Pour tous les jeux. Sinon, il compte à part.</small></span>
            <input type="checkbox" id="gmCountLauncher" ${ui.settings.countLauncher ? "checked" : ""}><span class="track"><span class="thumb"></span></span>
          </label>
        </div>

        <div class="gm-d-sec">
          <h3>Raccourcis</h3>
          <label class="gm-line toggle">
            <span class="gm-line-text">Favori<small>En tête de la bibliothèque</small></span>
            <input type="checkbox" id="gmFavorite" ${entry.favorite ? "checked" : ""}><span class="track"><span class="thumb"></span></span>
          </label>
        </div>
      </div>
      <div class="gm-d-foot">
        <button class="btn btn-ghost" type="button" data-remove>Retirer de la bibliothèque</button>
        <span class="gm-launch">
          <button class="gm-launch-main" type="button" data-launch ${entry.offline ? "disabled" : ""}>${T.icon("play", 14)}<span>${hasLauncher(entry) && viaLauncher ? `Lancer via ${esc(launcherName)}` : "Lancer"}</span></button>
          ${hasLauncher(entry) && entry.direct ? `<button class="gm-launch-direct" type="button" data-direct title="Lancer sans le launcher" aria-label="Lancer sans le launcher" ${entry.offline ? "disabled" : ""}>${T.icon("bolt", 16)}</button>` : ""}
        </span>
      </div>`;
    hydrate(drawer);
    drawer.querySelector(".gm-d-body").scrollTop = keepScroll;
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    scrim.classList.add("open");
    if (!refresh) drawer.querySelector("[data-close]").focus();
  }

  function closeDrawer() {
    if (!ui.open) return;
    const id = ui.open;
    ui.open = null;
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    scrim.classList.remove("open");
    for (const row of root.querySelectorAll(".gm-row")) row.setAttribute("aria-selected", "false");
    root.querySelector(`.gm-row[data-id="${CSS.escape(id)}"]`)?.focus();
  }

  scrim.addEventListener("click", closeDrawer);
  const onKey = (event) => {
    if (event.key === "Escape" && ui.open && !document.querySelector(".backdrop, .popover")) closeDrawer();
  };
  document.addEventListener("keydown", onKey);
  ctx.onCleanup(() => document.removeEventListener("keydown", onKey));

  /* Lit les champs de la fiche ouverte et l'enregistre. */
  async function saveDrawer() {
    const entry = byId(ui.open);
    if (!entry) return;
    const field = (id) => drawer.querySelector(`#${id}`).value.trim();
    const name = field("gmName");
    if (!name) throw T.invalidInput("le nom ne peut pas être vide");
    const launcherPath = field("gmLauncher");
    const changed = {
      ...entry,
      name,
      launcherPath: launcherPath || null,
      launcherName: launcherPath ? (launcherPath === entry.launcherPath ? entry.launcherName : targetLabel(launcherPath)) : null,
      launcherArgs: field("gmLauncherArgs"),
      direct: field("gmDirect") || null,
      directArgs: field("gmDirectArgs"),
      click: drawer.querySelector('input[name="gmVia"]:checked')?.value || entry.click,
      favorite: drawer.querySelector("#gmFavorite").checked,
    };
    await saveEntry(changed);
    drawList();
  }

  const autosave = T.autosave(drawer, saveDrawer);

  drawer.addEventListener("change", async (event) => {
    if (event.target.id === "gmCountLauncher") {
      try {
        await saveSettings({ countLauncher: event.target.checked });
        ui.time = await ctx.request("time", { days: 7 }).catch(() => ui.time);
        drawList();
      } catch (error) {
        event.target.checked = !event.target.checked;
        T.toast(T.sentence(error.message || error), "error");
      }
      return;
    }
    // Le choix du clic et le favori changent ce que montre la fiche.
    if (event.target.name === "gmVia" || event.target.id === "gmFavorite") {
      await autosave.flush();
      openDrawer(ui.open, true);
    }
  });

  drawer.addEventListener("click", async (event) => {
    const entry = byId(ui.open);
    if (!entry) return;
    const target = event.target;
    try {
      if (target.closest("[data-close]")) { closeDrawer(); return; }
      if (target.closest("[data-launch]")) { await autosave.flush(); launch(byId(entry.id)); return; }
      if (target.closest("[data-direct]")) { await autosave.flush(); launch(byId(entry.id), { direct: true }); return; }

      const browse = target.closest("[data-browse]");
      if (browse) {
        const path = await ctx.request("pick.file", { kind: "program" });
        if (path) {
          drawer.querySelector(`#${browse.dataset.browse}`).value = path;
          await autosave.flush();
          openDrawer(entry.id, true);
        }
        return;
      }

      const slot = target.closest("[data-slot]");
      if (slot) {
        T.popover(slot, [
          { label: "Choisir un fichier…", icon: "image", action: () => chooseImage(entry, slot.dataset.slot) },
          { label: "Chercher à nouveau en ligne", icon: "refresh", action: () => refreshArt(entry) },
        ]);
        return;
      }

      const unrule = target.closest("[data-unrule]");
      if (unrule) {
        const [kind, index] = unrule.dataset.unrule.split(":");
        const key = kind === "launcher" ? "trackLauncher" : "trackGame";
        const rules = [...(entry[key] || [])];
        rules.splice(Number(index), 1);
        await saveEntry({ ...entry, [key]: rules });
        openDrawer(entry.id, true);
        return;
      }

      const addRule = target.closest("[data-addrule]");
      if (addRule) {
        const group = addRule.closest(".gm-proc-group");
        if (group.querySelector(".gm-proc-input")) return;
        group.insertAdjacentHTML("beforeend", `<input class="input gm-proc-input" data-autosave="off" data-rulefor="${addRule.dataset.addrule}" placeholder="Nom du programme (jeu.exe) ou dossier suivi de \\*, puis Entrée" aria-label="Processus à ajouter">`);
        group.querySelector(".gm-proc-input").focus();
        return;
      }

      const altLaunch = target.closest("[data-alt-launch]");
      if (altLaunch) { launch(entry, { alt: Number(altLaunch.dataset.altLaunch) }); return; }

      const altRemove = target.closest("[data-alt-remove]");
      if (altRemove) {
        const alts = [...(entry.altLaunchers || [])];
        alts.splice(Number(altRemove.dataset.altRemove), 1);
        await saveEntry({ ...entry, altLaunchers: alts });
        openDrawer(entry.id, true);
        return;
      }

      if (target.closest("[data-alt-add]")) { openAltLauncher(entry); return; }

      if (target.closest("[data-remove]")) {
        const custom = entry.source === "custom";
        const ok = await T.confirm(
          `Retirer ${entry.name}${NB}?`,
          custom
            ? "L’entrée ajoutée à la main est supprimée."
            : "La fiche quitte la bibliothèque et ne revient pas à la recherche suivante. Elle se rétablit dans « Fiches retirées ».",
          "Retirer",
        );
        if (!ok) return;
        await ctx.request("entry.remove", { id: entry.id });
        closeDrawer();
      }
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  drawer.addEventListener("keydown", async (event) => {
    const input = event.target.closest(".gm-proc-input");
    if (!input) return;
    if (event.key === "Escape") { event.stopPropagation(); input.remove(); return; }
    if (event.key !== "Enter") return;
    const value = input.value.trim();
    if (!value) return;
    const entry = byId(ui.open);
    const key = input.dataset.rulefor === "launcher" ? "trackLauncher" : "trackGame";
    try {
      await saveEntry({ ...entry, [key]: [...(entry[key] || []), value] });
      openDrawer(entry.id, true);
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  async function chooseImage(entry, slot) {
    try {
      const path = await ctx.request("pick.file", { kind: "image" });
      if (!path) return;
      const art = await ctx.request("art.import", { id: entry.id, slot, path });
      images.clear();
      entry.art = art;
      openDrawer(entry.id, true);
      drawList();
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  }

  async function refreshArt(entry) {
    try {
      await ctx.request("art.refresh", { id: entry.id });
      T.toast(`Atelier cherche à nouveau les images de ${entry.name}.`, "info");
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  }

  function openAltLauncher(entry) {
    T.dialog({
      title: "Autre launcher",
      subtitle: `Un programme qui lance ${entry.name} : un patch, un outil, un script.`,
      build(body) {
        body.innerHTML = `
          <div class="gm-field"><label for="gmAltName">Nom</label><input class="input" id="gmAltName" placeholder="Par exemple : Patch FR"></div>
          <div class="gm-field"><label for="gmAltPath">Programme</label><div class="gm-with-btn"><input class="input" id="gmAltPath" placeholder="C:\\…\\programme.exe, ou node"><button class="btn" type="button" id="gmAltBrowse">Parcourir</button></div></div>
          <div class="gm-field"><label for="gmAltArgs">Arguments (facultatif)</label><input class="input" id="gmAltArgs"></div>`;
        body.querySelector("#gmAltBrowse").addEventListener("click", async () => {
          const path = await ctx.request("pick.file", { kind: "program" });
          if (path) body.querySelector("#gmAltPath").value = path;
        });
      },
      actions: [
        { label: "Annuler", ghost: true },
        {
          label: "Ajouter", primary: true,
          async run(close) {
            const modal = document.querySelector(".modal");
            const value = (id) => modal.querySelector(`#${id}`).value.trim();
            const alt = { name: value("gmAltName"), path: value("gmAltPath"), args: value("gmAltArgs") };
            if (!alt.path) { T.toast("Le programme est vide.", "error"); return; }
            if (!alt.name) alt.name = targetLabel(alt.path);
            try {
              await saveEntry({ ...entry, altLaunchers: [...(entry.altLaunchers || []), alt] });
              close();
              openDrawer(entry.id, true);
            } catch (error) {
              T.toast(T.sentence(error.message || error), "error");
            }
          },
        },
      ],
    });
  }

  /* --- Ajouter --- */

  function openAdd() {
    const kinds = [
      ["game", "Jeu", "gamepad", "Avec ou sans launcher"],
      ["app", "Logiciel", "apps", "N’importe quel programme"],
      ["link", "Lien", "link", "steam://, https://, raccourci"],
    ];
    T.dialog({
      title: "Ajouter à la bibliothèque",
      subtitle: "Un jeu que la recherche n’a pas trouvé, un logiciel ou un lien.",
      wide: true,
      build(body) {
        body.innerHTML = `
          <div class="gm-choice three" role="radiogroup" aria-label="Type">${kinds.map(([id, title, icon, desc], index) => `
            <label><input type="radio" name="gmKind" value="${id}" ${index ? "" : "checked"}>${T.icon(icon, 20)}<div><b>${title}</b><small>${desc}</small></div></label>`).join("")}</div>
          <div class="gm-field"><label for="gmAddName">Nom</label><input class="input" id="gmAddName" placeholder="Par exemple : Blender"></div>
          <div class="gm-field"><label for="gmAddPath">Programme ou lien</label><div class="gm-with-btn"><input class="input" id="gmAddPath" placeholder="C:\\Program Files\\…\\programme.exe, steam://… ou https://…"><button class="btn" type="button" data-pick="gmAddPath">Parcourir</button></div></div>
          <div class="gm-field"><label for="gmAddLauncher">Launcher (facultatif)</label><div class="gm-with-btn"><input class="input" id="gmAddLauncher" placeholder="Vide si le programme se lance seul"><button class="btn" type="button" data-pick="gmAddLauncher">Parcourir</button></div></div>
          <p class="gm-hint after">Les images se cherchent en ligne d’après le nom ; elles se remplacent ensuite dans la fiche.</p>`;
        body.addEventListener("click", async (event) => {
          const pick = event.target.closest("[data-pick]");
          if (!pick) return;
          const path = await ctx.request("pick.file", { kind: "program" });
          if (!path) return;
          body.querySelector(`#${pick.dataset.pick}`).value = path;
          const name = body.querySelector("#gmAddName");
          if (!name.value.trim() && pick.dataset.pick === "gmAddPath") name.value = baseName(path).replace(/\.[^.]+$/, "");
        });
      },
      actions: [
        { label: "Annuler", ghost: true },
        {
          label: "Ajouter", primary: true,
          async run(close) {
            const modal = document.querySelector(".modal");
            const value = (id) => modal.querySelector(`#${id}`).value.trim();
            const launcherPath = value("gmAddLauncher");
            const entry = {
              id: "",
              name: value("gmAddName"),
              kind: modal.querySelector('input[name="gmKind"]:checked').value,
              direct: value("gmAddPath") || null,
              launcherPath: launcherPath || null,
              launcherName: launcherPath ? targetLabel(launcherPath) : null,
              click: launcherPath ? "launcher" : "direct",
            };
            if (!entry.name) { T.toast("Le nom est vide.", "error"); return; }
            if (!entry.direct && !entry.launcherPath) { T.toast("Il faut un programme, un lien ou un launcher.", "error"); return; }
            try {
              const saved = await ctx.request("entry.save", { entry });
              close();
              T.toast(`${saved.name} est dans la bibliothèque.`, "success");
            } catch (error) {
              T.toast(T.sentence(error.message || error), "error");
            }
          },
        },
      ],
    });
  }
  $("#gmAdd").addEventListener("click", openAdd);

  await load();
}

/* --- Déclaration -------------------------------------------------------- */

T.module({
  id: MODULE,
  name: "Jeux",
  icon: "gamepad",
  color: "teal",
  description: "Tous les jeux du PC, leur lancement et le temps passé dans chacun.",
  pages: [
    { id: "library", title: "Bibliothèque", icon: "gamepad", render: renderLibrary },
  ],
});
