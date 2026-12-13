/*
  Module « Stockage », moitié page : ce qui remplit le disque, et ce qui peut
  partir. Les mesures viennent de la moitié Rust (`src/modules/storage`) ;
  une taille y est toujours la place réellement occupée sur le disque.

  Une seule page, « Espace disque », en trois vues choisies en tête (maquette
  atelier-dev/prototypes/encombrement.html) : la vue d'ensemble, les dossiers
  lourds, les projets. La vue se choisit aussi par la route
  (`storage/overview?view=folders`) ; les anciennes routes `storage/projects`
  et `storage/explore` mènent à la bonne vue.

  Deux endroits bougent fort : les barres des disques, qui rendent la place
  quand on vide un cache, et la carte proportionnelle des dossiers lourds, où
  l'on entre dans un dossier en zoomant sur sa case. Le reste est calme.
*/

const MODULE = "storage";
const T = Atelier;
const M = T.motion;
const NB = T.NBSP;
const { bytes, bytesHtml, percent, sentence, pageHead, fitRows } = T;

/* --- Styles propres au module ------------------------------------------ */

const style = document.createElement("style");
style.textContent = `
.st-view { container-type: inline-size; }
.st-min { min-width: 0; }
.st-grow { flex: 1; min-width: 0; }
/* Un bouton d'en-tête de carte reste centré sur la ligne du titre sans grandir l'en-tête. */
.st-head-btn { margin: -8px 0; --audit-bleed: 1; }
.st-code { padding: 1px 5px; border-radius: 5px; background: var(--surface-2); color: var(--text); font-family: var(--mono); font-size: 11.5px; overflow-wrap: anywhere; }
.st-path { display: block; min-width: 0; margin-top: 4px; overflow: hidden; color: var(--muted); font-family: var(--mono); font-size: 11.5px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; user-select: text; }
.st-note { display: flex; align-items: center; gap: 12px; color: var(--text-2); font-size: 12.5px; }
.st-note svg { color: var(--mod); }

/* Chargement d'une analyse : l'orbe, le texte, et une bande qui traverse. */
.st-progress { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: center; gap: 12px; }
.st-progress-title { overflow: hidden; font-weight: 600; line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }
.st-progress-sub { overflow: hidden; color: var(--muted); font-size: 12.5px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.st-sweep { position: relative; height: 4px; margin-top: 16px; border-radius: 2px; background: var(--surface-2); overflow: hidden; }
.st-sweep::after { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 30%; border-radius: 2px; background: var(--mod); animation: st-sweep 1.3s cubic-bezier(0.65, 0, 0.35, 1) infinite; }
@keyframes st-sweep { from { transform: translateX(-100%); } to { transform: translateX(340%); } }

/* Disques : barres empilées (occupé, à vider sans perte, libre). */
.st-vols { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; }
.st-vol { min-width: 0; }
.st-vol-top { display: flex; align-items: baseline; gap: 12px; min-width: 0; margin-bottom: 12px; }
.st-vol-name { display: flex; align-items: center; align-self: center; gap: 8px; flex: 1; min-width: 0; font-weight: 600; }
.st-vol-name svg { color: var(--mod); }
.st-vol-name span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-vol-free { flex: none; color: var(--muted); font-size: 12.5px; white-space: nowrap; }
.st-vol-free b { margin-right: 2px; color: var(--text); font-family: var(--font-display); font-size: 20px; line-height: 24px; font-weight: 400; letter-spacing: -0.02em; }
.st-vol-free.soon, .st-vol-free.soon b { color: var(--warning-text); }
.st-vol-free.over, .st-vol-free.over b { color: var(--critical-text); }
.st-bar { display: flex; gap: 2px; height: 20px; }
.st-part { width: 0; min-width: 0; border-radius: 5px; transition: width 1000ms var(--ease-out), opacity 160ms ease; }
.st-part.used { background: var(--mod); }
.st-part.reclaim { background: color-mix(in srgb, var(--mod) 38%, var(--surface-2)); }
.st-part.free { flex: 1; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border); }
.st-vols.focus .st-part:not(.hl) { opacity: 0.3; }
.st-legend { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 24px; color: var(--muted); font-size: 12.5px; line-height: 16px; }
.st-legend span { display: inline-flex; align-items: center; gap: 6px; transition: color 140ms ease; }
.st-legend span.hl { color: var(--text); }
.st-legend i { width: 10px; height: 10px; border-radius: 3px; flex: none; }
.st-swatch-used { background: var(--mod); }
.st-swatch-reclaim { background: color-mix(in srgb, var(--mod) 38%, var(--surface-2)); }
.st-swatch-free { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border); }

/* À vider sans perte. */
.st-spots { margin-top: 8px; }
.st-group + .st-group { margin-top: 24px; }
.st-group-title { padding-bottom: 8px; border-bottom: 1px solid var(--border); color: var(--muted); font-size: 12.5px; line-height: 16px; }
.st-spot { display: grid; grid-template-columns: minmax(0, 1fr) 128px 76px 84px; align-items: center; gap: 16px; padding: 12px 0; background: var(--surface); }
.st-spot + .st-spot { border-top: 1px solid var(--border); }
.st-spot-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.st-spot-title { width: fit-content; max-width: 100%; min-width: 0; font-weight: 600; line-height: 20px; }
/* Logo d'une marque : taille fixe, jamais écrasé par le texte voisin. */
.st-logo { display: inline-grid; place-items: center; flex: none; width: 20px; height: 20px; }
.st-logo .brand-logo { display: block; border-radius: 4px; }
.st-spot-title.has-paths { text-decoration: underline dotted var(--border-strong); text-underline-offset: 4px; }
.st-spot-detail { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; }
.st-spot-bar { height: 6px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
.st-spot-bar i { display: block; width: 0; height: 100%; border-radius: 3px; background: var(--mod); transition: width 900ms var(--ease-out); }
.st-spot-size { font-weight: 600; text-align: right; white-space: nowrap; }
.st-spot-action { display: flex; justify-content: flex-end; }
.st-spot.done .st-spot-title { color: var(--text-2); font-weight: 500; }
.st-spot.done .st-spot-size { color: var(--muted); font-weight: 500; }

/* Disques virtuels et fichiers du système. */
.st-img { display: grid; grid-template-columns: 20px minmax(0, 1fr) 104px 32px; align-items: start; gap: 16px; padding: 16px 0; }
.st-img:first-child { padding-top: 0; }
.st-img:last-child { padding-bottom: 0; }
.st-img + .st-img { border-top: 1px solid var(--border); }
.st-img > svg { margin-top: 2px; color: var(--mod); }
.st-img > .st-logo { margin-top: 0; }
.st-img-title { overflow: hidden; font-weight: 600; line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }
.st-img-detail { margin-top: 2px; color: var(--text-2); font-size: 12.5px; line-height: 18px; }
.st-img-size { font-weight: 600; line-height: 20px; text-align: right; white-space: nowrap; }
.st-img-note { color: var(--muted); font-size: 12px; font-weight: 400; line-height: 16px; white-space: normal; }
.st-img .btn-icon { margin-top: -6px; --audit-bleed: 1; }

/* Dossiers lourds. */
.st-ex-head { flex-wrap: wrap; row-gap: 12px; }
.st-ex-grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 24px; }
.st-ex-main { display: flex; flex-direction: column; min-width: 0; }
.st-ex-sum { display: flex; align-items: baseline; gap: 12px; min-width: 0; margin-bottom: 16px; }
.st-ex-big { flex: none; font-family: var(--font-display); font-size: 34px; line-height: 40px; font-weight: 300; letter-spacing: -0.03em; white-space: nowrap; }
.st-ex-big .unit { margin-left: 3px; color: var(--muted); font-size: 15px; font-weight: 400; letter-spacing: 0; }
.st-ex-files { min-width: 0; overflow: hidden; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; }

/* Carte proportionnelle : une case par dossier, son aire suit sa taille. */
.st-map { position: relative; flex: 1; min-height: 400px; max-height: 720px; }
.st-tile { position: absolute; display: flex; flex-direction: column; gap: 1px; padding: 8px 10px; border-radius: 10px; overflow: hidden; background: color-mix(in srgb, var(--mod) var(--mix), var(--surface-2)); transition: opacity 160ms ease, background 160ms ease; }
.st-tile.dir { cursor: pointer; }
.st-tile.dir:hover, .st-tile.dir.hl { background: color-mix(in srgb, var(--mod) calc(var(--mix) + 14%), var(--surface-2)); }
/* En sombre, l'ambre est clair : moins de couleur, pour que le texte garde son contraste. */
:root[data-theme="dark"] .st-tile { background: color-mix(in srgb, var(--mod) calc(var(--mix) * 0.7), var(--surface-2)); }
:root[data-theme="dark"] .st-tile.dir:hover, :root[data-theme="dark"] .st-tile.dir.hl { background: color-mix(in srgb, var(--mod) calc(var(--mix) * 0.7 + 10%), var(--surface-2)); }
.st-map .st-tile.file { background: var(--surface-3); }
.st-map .st-tile.rest { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border); }
.st-tile.tiny { padding: 0; }
.st-tile-name, .st-tile-size { overflow: hidden; color: var(--text); white-space: nowrap; }
.st-tile-name { font-size: 12.5px; font-weight: 600; line-height: 17px; }
.st-tile-size { font-size: 12px; line-height: 16px; }
.st-tile .off { visibility: hidden; }
.st-map.focus .st-tile:not(.hl) { opacity: 0.45; }
.st-map > .empty { position: absolute; inset: 0; align-content: center; border-radius: var(--radius); background: var(--surface-2); }

/* Arborescence à rail : le chemin, puis le contenu du dossier vu. */
.st-tree { position: relative; align-self: start; display: flex; flex-direction: column; min-width: 0; padding-left: 14px; }
.st-tree::before { content: ""; position: absolute; left: 4px; top: 8px; bottom: 8px; width: 1px; background: var(--border-strong); }
.st-rail { position: absolute; top: 0; left: 3px; width: 3px; height: 0; border-radius: 2px; background: var(--ink); transition: transform 300ms var(--ease-out), height 300ms var(--ease-out); }
.st-tree .trail { border-radius: 10px; }
.st-leaves { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.st-leaf { position: relative; z-index: 1; display: grid; grid-template-columns: minmax(0, 1fr) auto 28px; align-items: center; gap: 8px; height: 34px; padding: 0 3px 0 calc(10px + var(--depth) * 14px); border-radius: 10px; color: var(--text-2); cursor: pointer; outline: none; }
.st-leaf:focus-visible { box-shadow: inset 0 0 0 2px var(--accent); }
.st-leaf.current { color: var(--text); font-weight: 600; cursor: default; }
.st-leaf.file, .st-leaf.rest { cursor: default; }
.st-leaf.hl { color: var(--text); }
.st-leaf-name { display: flex; align-items: center; gap: 8px; min-width: 0; }
.st-leaf-name svg { color: var(--muted); }
.st-leaf.ancestor .st-leaf-name svg, .st-leaf.current .st-leaf-name svg { color: var(--mod); }
.st-leaf-name span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-leaf-size { color: var(--muted); font-size: 12.5px; font-weight: 400; white-space: nowrap; }
.st-leaf .btn-icon { width: 28px; height: 28px; opacity: 0; transition: opacity 120ms ease; }
.st-leaf:hover .btn-icon, .st-leaf:focus-within .btn-icon { opacity: 1; }
.st-leaf.rest .btn-icon { visibility: hidden; }

/* Projets. */
.st-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
.st-pair.single { grid-template-columns: minmax(0, 1fr); }
.st-pair > .card { margin-top: 0; }
/* Part de chaque projet dans le total : les cases choisies passent à la couleur du module. */
.st-share { display: flex; gap: 2px; height: 20px; margin-bottom: 16px; }
.st-share i { flex: 0.0001 1 0; min-width: 0; border-radius: 5px; background: color-mix(in srgb, var(--mod) 24%, var(--surface-2)); cursor: pointer; transition: flex-grow 800ms var(--ease-out), background 200ms ease, opacity 160ms ease; }
.st-share i.on { background: var(--mod); }
.st-share.focus i:not(.hl) { opacity: 0.4; }
.st-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px; }
/* Le texte du bouton discret s'aligne sur les cases à cocher du tableau. */
.st-tools > .btn-ghost:first-child { margin-left: -4px; --audit-bleed: 1; }
.st-table { position: relative; display: flex; flex-direction: column; }
.st-table .trail { border-radius: var(--radius); }
.st-row { position: relative; z-index: 1; display: grid; grid-template-columns: 20px minmax(0, 1fr) 88px 32px; align-items: center; gap: 16px; padding: 12px; border-radius: var(--radius); cursor: pointer; transition: background 160ms ease; }
.st-row.head { padding-top: 8px; padding-bottom: 8px; color: var(--muted); font-size: 12.5px; line-height: 16px; cursor: default; }
.st-row.selected { background: color-mix(in srgb, var(--mod) 9%, transparent); }
.st-row-name { overflow: hidden; font-weight: 600; line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }
.st-arts { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; min-width: 0; margin-top: 4px; color: var(--muted); font-size: 12.5px; line-height: 18px; }
.st-art { display: inline-flex; align-items: baseline; gap: 6px; min-width: 0; max-width: 100%; color: var(--text-2); }
.st-when b { color: var(--text-2); font-weight: 600; }
.st-row-size { font-weight: 600; text-align: right; white-space: nowrap; }
.st-right { text-align: right; }

/* Case à cocher : la coche se trace. */
.st-check { position: relative; display: inline-grid; place-items: center; width: 20px; height: 20px; flex: none; cursor: pointer; }
.st-check input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.st-check .box { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 5px; box-shadow: inset 0 0 0 1.5px var(--border-strong); pointer-events: none; transition: background 140ms ease, box-shadow 140ms ease; }
.st-check svg { width: 12px; height: 12px; fill: none; stroke: var(--on-ink); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.st-check .tick { stroke-dasharray: 14; stroke-dashoffset: 14; transition: stroke-dashoffset 220ms cubic-bezier(0.65, 0, 0.35, 1); }
.st-check .dash { display: none; }
.st-check input:checked + .box, .st-check input:indeterminate + .box { background: var(--ink); box-shadow: none; }
.st-check input:checked + .box .tick { stroke-dashoffset: 0; }
.st-check input:indeterminate + .box .tick { display: none; }
.st-check input:indeterminate + .box .dash { display: block; }
.st-check input:focus-visible + .box { outline: 2px solid var(--accent); outline-offset: 2px; }

.st-root { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 44px; }
.st-root + .st-root { border-top: 1px solid var(--border); }
.st-root > svg { color: var(--muted); }
.st-root .st-path { margin: 0; color: var(--text); font-size: 12px; }

/* Largeur de la vue, pas de la fenêtre : la barre latérale repliée compte. */
@container (max-width: 980px) {
  .st-ex-grid { grid-template-columns: minmax(0, 1fr) 260px; }
}
@container (max-width: 860px) {
  .st-pair { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 720px) {
  .st-spot { grid-template-columns: minmax(0, 1fr) 76px 84px; }
  .st-spot-bar { display: none; }
  .st-img { grid-template-columns: 20px minmax(0, 1fr) 88px 32px; }
  .st-ex-grid { grid-template-columns: minmax(0, 1fr); }
  .st-map { min-height: 320px; }
}

/* Widgets. */
.st-w { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; cursor: pointer; }
.st-w-vols { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.st-w-vol { min-width: 0; }
.st-w-top { display: flex; align-items: baseline; gap: 8px; min-width: 0; margin-bottom: 8px; font-size: 12.5px; line-height: 18px; }
.st-w-name { flex: 1; min-width: 0; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.st-w-free { flex: none; color: var(--muted); white-space: nowrap; }
.st-w-free.soon { color: var(--warning-text); }
.st-w-free.over { color: var(--critical-text); }
.st-w .st-bar { height: 14px; }
.st-w .st-part { border-radius: 4px; }
.st-w .st-legend { margin-top: auto; padding-top: 12px; font-size: 12px; }
.st-w-small .w-hero { font-size: 30px; }
.st-w-small .w-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-w-small .st-bar { margin-top: auto; }
.st-w-list .w-row { cursor: pointer; }
.st-w-glyph { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 6px; background: var(--surface-2); color: var(--text-2); }
`;
document.head.appendChild(style);

/* --- Textes ------------------------------------------------------------ */

const GROUPS = [
  { id: "shaders", title: "Shaders des jeux" },
  { id: "packages", title: "Paquets des outils de développement" },
  { id: "windows", title: "Windows et applications" },
];

const SHADERS = `Un jeu recompile les siens à son lancement suivant${NB}: quelques saccades, une seule fois.`;
const PACKAGES = `Les projets déjà installés ne perdent rien${NB}; la prochaine installation retélécharge ce qui lui manque.`;

/* Ce que contient chaque emplacement, et ce que coûte de le vider. */
const SPOTS = {
  "nvidia-shaders": { vendor: "NVIDIA", title: "Shaders NVIDIA", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés et les anciennes versions du pilote. ${SHADERS}` },
  "amd-shaders": { vendor: "AMD", title: "Shaders AMD", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés. ${SHADERS}` },
  "intel-shaders": { vendor: "Intel", title: "Shaders Intel", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés. ${SHADERS}` },
  "directx-shaders": { brand: "microsoft", title: "Shaders DirectX", detail: "Le cache de Windows pour les jeux et applications DirectX. Il se reconstruit à l’usage." },
  npm: { brand: "npm", title: "Cache de npm", detail: `Les paquets déjà téléchargés par npm. ${PACKAGES}` },
  bun: { brand: "bun", title: "Cache de bun", detail: `Les paquets déjà téléchargés par bun. ${PACKAGES}` },
  yarn: { brand: "yarn", title: "Cache de Yarn", detail: `Les paquets déjà téléchargés par Yarn. ${PACKAGES}` },
  pip: { brand: "python", title: "Cache de pip", detail: `Les paquets Python déjà téléchargés. ${PACKAGES}` },
  cargo: { brand: "rust", title: "Crates de Rust", detail: "Les crates téléchargées et leurs sources décompressées. Cargo les retélécharge à la compilation suivante." },
  gradle: { brand: "gradle", title: "Cache de Gradle", detail: "Dépendances et résultats de compilation partagés par les projets Java et Android. Le build suivant les retélécharge, ce qui peut prendre plusieurs minutes." },
  go: { brand: "go", title: "Cache de compilation de Go", detail: "Go recompile ce qui manque au build suivant." },
  nuget: { brand: "nuget", title: "Paquets NuGet", detail: ".NET restaure les paquets au build suivant." },
  temp: { title: "Fichiers temporaires", detail: `Ceux de plus de 7${NB}jours. Les plus récents restent${NB}: un programme ouvert peut encore s’en servir.` },
  "crash-dumps": { title: "Copies de plantage", detail: "La mémoire de programmes au moment où ils ont planté. Elles ne servent qu’à envoyer un rapport à leur éditeur." },
  "error-reports": { brand: "windows", title: "Rapports d’erreurs de Windows", detail: "Rapports déjà envoyés à Microsoft, ou en attente d’envoi." },
  squirrel: { title: "Restes d’installation", detail: "Fichiers laissés par les installateurs Squirrel, ceux de Discord ou de GitHub Desktop par exemple." },
  updaters: { brand: "electron", title: "Installateurs de mises à jour", detail: "Les applications Electron gardent l’installateur de leur dernière mise à jour, déjà appliquée." },
  "recycle-bin": { title: "Corbeille", detail: "Ce que vous avez supprimé, sur tous les disques. La vider est définitif." },
};

function spotInfo(id) {
  return SPOTS[id] || { title: id, detail: "" };
}

/* Le vrai logo de la marque citée (fiche `brand` de brands.js, ou matériel
   reconnu par Atelier.vendor), ou rien : la place n'est prise que s'il existe. */
function logoOf(info, size = 18) {
  if (info.vendor) return T.vendor ? T.vendor(info.vendor, size) : "";
  return info.brand ? T.brand(info.brand, size) : "";
}

const code = (text) => `<code class="st-code">${T.escape(text)}</code>`;

/* Ce qu'est chaque gros fichier, et comment en rendre la place. */
function imageInfo(item) {
  const name = T.escape(item.name);
  switch (item.kind) {
    case "wsl":
      return {
        icon: "layers",
        brand: /ubuntu/i.test(item.name) ? "ubuntu" : "windows",
        title: `WSL${NB}: ${item.name}`,
        detail: `Le disque virtuel de la distribution. Il grossit avec ce qu’on y installe, et ne rend pas la place libérée à l’intérieur. ${code(`wsl --manage ${item.name} --set-sparse true`)} la lui fait rendre à l’avenir.`,
      };
    case "docker":
      return {
        icon: "layers",
        brand: "docker",
        title: `Docker${NB}: ${item.name}`,
        detail: `Images, conteneurs et cache de build de Docker. ${code("docker system prune")} retire ce qui ne sert plus${NB}; le disque virtuel ne rétrécit qu’après un compactage.`,
      };
    case "android":
      return {
        icon: "monitor",
        brand: "android",
        title: `Émulateur Android${NB}: ${item.name}`,
        detail: "Disque, instantanés et mémoire sauvegardée de l’émulateur. Le gestionnaire d’appareils d’Android Studio l’efface ou le supprime.",
      };
    case "play-games":
      return {
        icon: "layers",
        brand: "google-play",
        title: "Google Play Jeux",
        detail: `Les jeux Android installés. Le fichier annonce bien plus qu’il n’occupe${NB}: seule la place occupée compte ici.`,
      };
    case "claude-vm":
      return {
        icon: "layers",
        brand: "claude",
        title: "Machine virtuelle de Claude",
        detail: `Sert à Claude Desktop pour exécuter du code (${name}). Supprimée, elle se retélécharge au besoin.`,
      };
    case "hibernation":
      return {
        icon: "power",
        title: "Fichier d’hibernation",
        detail: `Sert à la veille prolongée et au démarrage rapide. ${code("powercfg /h /type reduced")}, en administrateur, le réduit de moitié en gardant le démarrage rapide.`,
      };
    case "pagefile":
      return {
        icon: "memory",
        title: "Fichier d’échange",
        detail: `Le prolongement de la mémoire sur le disque. Windows en règle la taille${NB}: mieux vaut le laisser.`,
      };
    case "swapfile":
      return {
        icon: "memory",
        title: "Fichier d’échange des applications",
        detail: "Utilisé par les applications du Microsoft Store. Windows le gère.",
      };
    default:
      return { icon: "file", title: item.name, detail: "" };
  }
}

/* Les trois vues de la page, et leur chapeau. */
const VIEWS = {
  space: {
    label: "Vue d’ensemble",
    lede: "La place libre sur chaque disque, ce qui se vide sans rien perdre, et les gros fichiers qu’on ne soupçonne pas.",
  },
  folders: {
    label: "Dossiers lourds",
    lede: "Un disque ou un dossier mesuré en entier, puis parcouru de dossier en dossier. Seule compte la place occupée sur le disque.",
  },
  projects: {
    label: "Projets",
    lede: `Les dossiers que l’installation ou la compilation recrée${NB}: ${code("node_modules")}, ${code(".next")}, ${code("target")}. Proposés seulement si le fichier du projet est à côté, et jamais s’ils contiennent un fichier suivi par Git.`,
  },
};

/* Quelle vue suit quelle analyse de fond. */
const JOB_VIEWS = { spots: "space", explore: "folders", projects: "projects" };

/* --- Mise en forme ----------------------------------------------------- */

const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/* « 1 fichier », « 12 400 fichiers ». */
function countOf(value, singular, plural) {
  return `${integer.format(value)}${NB}${value > 1 ? plural : singular}`;
}

/* « aujourd’hui », « il y a 3 mois ». */
function ago(milliseconds) {
  if (!milliseconds) return "";
  const days = Math.floor((Date.now() - milliseconds) / 86400000);
  if (days < 1) return "aujourd’hui";
  if (days < 2) return "hier";
  if (days < 31) return `il y a ${days}${NB}jours`;
  const months = Math.floor(days / 30.4);
  if (months < 12) return `il y a ${months}${NB}mois`;
  const years = Math.floor(days / 365);
  return `il y a ${years}${NB}an${years > 1 ? "s" : ""}`;
}

/* Plus fin pour une analyse : « à l’instant », « il y a 4 min ». */
function since(milliseconds) {
  if (!milliseconds) return "";
  const minutes = Math.floor((Date.now() - milliseconds) / 60000);
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes}${NB}min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours}${NB}h`;
  return ago(milliseconds);
}

function volumeName(volume) {
  const letter = volume.root.slice(0, 2);
  if (volume.label) return `${volume.label} (${letter})`;
  return volume.removable ? `Disque amovible (${letter})` : `Disque local (${letter})`;
}

/* Moins de 15 % libres : à surveiller ; moins de 7 % : critique. */
function volumeTone(volume) {
  const share = volume.free / Math.max(1, volume.total);
  return share < 0.07 ? "over" : share < 0.15 ? "soon" : "";
}

/* Les trois parts d'une barre de disque. Ce qui se vide sans perte occupe le
   disque système : la barre le montre à part. `reclaim` vaut null tant que
   la mesure n'a pas eu lieu. */
function partsOf(volume, reclaim) {
  const occupied = Math.max(0, volume.total - volume.free);
  const spare = volume.system && reclaim ? Math.min(occupied, reclaim) : 0;
  return { used: occupied - spare, reclaim: spare, free: volume.free };
}

const PART_LABELS = { used: "Occupé", reclaim: "À vider sans perte", free: "Libre" };

function barHtml(volume) {
  return `<div class="st-bar" role="img" aria-label="Occupation de ${T.escape(volumeName(volume))}">
    <i class="st-part used" data-part="used"></i><i class="st-part reclaim" data-part="reclaim"></i><i class="st-part free" data-part="free"></i>
  </div>`;
}

/* Pose les largeurs d'une barre ; la transition CSS fait glisser les parts. */
function setBar(bar, volume, parts, delay = 0) {
  for (const part of bar.querySelectorAll(".st-part:not(.free)")) {
    part.style.transitionDelay = `${delay}ms`;
    part.style.width = `${(parts[part.dataset.part] / Math.max(1, volume.total)) * 100}%`;
  }
  bar.querySelector(".reclaim").hidden = !parts.reclaim;
}

function legendHtml(withReclaim) {
  return ["used", ...(withReclaim ? ["reclaim"] : []), "free"]
    .map((part) => `<span data-part="${part}"><i class="st-swatch-${part}"></i>${PART_LABELS[part]}</span>`).join("");
}

/* Survol : la part ressort dans toutes les barres et dans la légende. */
function bindPartHighlight(vols, legend) {
  const highlight = (part) => {
    vols.classList.toggle("focus", Boolean(part));
    for (const el of [...vols.querySelectorAll(".st-part"), ...legend.querySelectorAll("span[data-part]")]) {
      el.classList.toggle("hl", el.dataset.part === part);
    }
  };
  vols.addEventListener("pointerover", (event) => highlight(event.target.closest(".st-part")?.dataset.part));
  vols.addEventListener("pointerleave", () => highlight(null));
  legend.addEventListener("pointerover", (event) => highlight(event.target.closest("span[data-part]")?.dataset.part));
  legend.addEventListener("pointerleave", () => highlight(null));
}

function partTip(volume, parts, part) {
  const value = parts[part];
  return `<div class="tooltip-title">${PART_LABELS[part]}</div><div class="tooltip-row"><b>${bytes(value)}</b><span>${percent((value / Math.max(1, volume.total)) * 100)} de ${T.escape(volume.root.slice(0, 2))}</span></div>`;
}

function progressText(state) {
  return `${countOf(state.files || 0, "fichier mesuré", "fichiers mesurés")}, ${bytes(state.bytes || 0)}`;
}

function progressHtml(title, state, action = "") {
  return `
    <div class="st-progress">
      ${T.orb("searching", 28)}
      <div class="st-min">
        <div class="st-progress-title" title="${T.escape(title)}">${T.escape(title)}</div>
        <div class="st-progress-sub" data-progress>${progressText(state)}</div>
      </div>
      ${action || "<span></span>"}
    </div>
    <div class="st-sweep" aria-hidden="true"></div>`;
}

function emptyHtml(icon, text) {
  return `<div class="empty">${T.icon(icon, 26)}<span>${text}</span></div>`;
}

/* Case à cocher dont la coche se trace. */
function checkbox(attributes) {
  return `<label class="st-check"><input type="checkbox" ${attributes} /><span class="box"><svg viewBox="0 0 12 12" aria-hidden="true"><path class="tick" d="M2.5 6.4l2.4 2.4 4.6-5.3"/><path class="dash" d="M3 6h6"/></svg></span></label>`;
}

/* Pendant une boîte de dialogue ou un menu, la page ne se redessine pas. */
function interacting() {
  return Boolean(document.querySelector(".backdrop, .popover"));
}

async function reveal(request, path) {
  try {
    await request("reveal", { path });
  } catch (error) {
    T.toast(sentence(error.message), "error");
  }
}

/* Les erreurs d'un événement ne doivent pas rester silencieuses. */
function safely(fn) {
  return (...args) => Promise.resolve(fn(...args)).catch((error) => console.error(error));
}

const samePath = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();

/* --- Lignes qui partent ou arrivent ------------------------------------ */

const { collapse, grow } = M;

/* État de l'enregistrement dans l'en-tête, pour les réglages sans formulaire
   (dossiers de projets, projets ignorés). */
async function saving(root, work) {
  const node = root.querySelector(".save-state");
  const show = (kind, text) => {
    if (!node) return;
    node.dataset.kind = kind;
    node.innerHTML = `${kind === "ok" ? T.icon("check", 14) : kind === "error" ? T.icon("alert", 14) : ""}<span>${T.escape(text)}</span>`;
  };
  show("", "Enregistrement…");
  try {
    const result = await work();
    show("ok", "Enregistré");
    return result;
  } catch (error) {
    show("error", "Non enregistré");
    T.toast(sentence(error.message), "error");
    throw error;
  }
}

/* --- Vue d'ensemble : disques, ce qui se vide, disques virtuels -------- */

function spotRow(spot) {
  const info = spotInfo(spot.id);
  const id = T.escape(spot.id);
  const done = spot.bytes <= 0;
  const located = spot.paths.length > 0;
  return `
    <div class="st-spot${done ? " done" : ""}" data-id="${id}">
      <div class="st-min">
        <div class="st-spot-head">${logoOf(info) ? `<span class="st-logo">${logoOf(info)}</span>` : ""}<div class="st-spot-title${located ? " has-paths" : ""}"${located ? ' tabindex="0"' : ""}>${T.escape(info.title)}</div></div>
        <div class="st-spot-detail">${T.escape(info.detail)}</div>
      </div>
      <div class="st-spot-bar" aria-hidden="true"><i></i></div>
      <div class="st-spot-size">${done ? "vide" : ""}</div>
      <div class="st-spot-action">${done ? "" : `<button class="btn" type="button" data-clear="${id}">Vider</button>`}</div>
    </div>`;
}

function imageRow(item, index) {
  const info = imageInfo(item);
  const title = T.escape(info.title);
  const sparse = item.apparent > item.bytes * 1.5;
  return `
    <div class="st-img" data-index="${index}">
      ${logoOf(info, 20) ? `<span class="st-logo">${logoOf(info, 20)}</span>` : T.icon(info.icon, 18)}
      <div class="st-min">
        <div class="st-img-title" title="${title}">${title}</div>
        ${info.detail ? `<div class="st-img-detail">${info.detail}</div>` : ""}
        <span class="st-path" title="${T.escape(item.path)}">${T.escape(item.path)}</span>
      </div>
      <div class="st-img-size">${bytes(item.bytes)}${sparse ? `<div class="st-img-note">${bytes(item.apparent)} annoncés</div>` : ""}</div>
      <button class="btn-icon" type="button" data-reveal aria-label="Ouvrir l’emplacement" title="Ouvrir l’emplacement">${T.icon("folder", 16)}</button>
    </div>`;
}

function createSpace(el, ctx, page) {
  let data = null;
  let volumesKey = "";
  let spotsKey = "";
  let imagesKey = "";
  let spotScale = 1;

  el.innerHTML = `
    <section class="card">
      <div class="card-head"><div class="card-title">Disques</div><div class="spacer"></div><div class="card-sub" data-meta="volumes"></div></div>
      <div class="st-vols"></div>
      <div class="st-legend"></div>
    </section>
    <section class="card">
      <div class="card-head">
        <div class="card-title">À vider sans perte</div>
        <div class="spacer"></div>
        <div class="card-sub" data-meta="spots"></div>
        <button class="btn st-head-btn" id="measure" type="button">${T.icon("refresh", 15)}Mesurer de nouveau</button>
      </div>
      <div class="st-spots"></div>
    </section>
    <section class="card">
      <div class="card-head"><div class="card-title">Disques virtuels et fichiers du système</div><div class="spacer"></div><div class="card-sub">Chacun se gère à sa façon</div></div>
      <div class="st-images"></div>
    </section>`;

  const vols = el.querySelector(".st-vols");
  const legend = el.querySelector(".st-legend");
  const spotsHost = el.querySelector(".st-spots");
  const imagesHost = el.querySelector(".st-images");
  const measure = el.querySelector("#measure");
  const spotsMeta = el.querySelector('[data-meta="spots"]');

  async function load() {
    data = await ctx.request("overview");
    page.demo(data.demo);
  }

  const reclaimable = () => (data.spots ? data.spots.reduce((total, spot) => total + spot.bytes, 0) : null);

  /* Disques : le gabarit une fois, puis les barres glissent et les chiffres défilent. */
  function drawVolumes() {
    const { volumes } = data;
    const key = volumes.map((volume) => volume.root).join("|");
    const first = key !== volumesKey;
    if (first) {
      volumesKey = key;
      vols.innerHTML = volumes.length
        ? volumes.map((volume) => {
          const name = T.escape(volumeName(volume));
          return `
            <div class="st-vol" data-root="${T.escape(volume.root)}">
              <div class="st-vol-top">
                <span class="st-vol-name">${T.icon("hardDrive", 16)}<span title="${name}">${name}</span></span>
                <span class="st-vol-free"><b data-free></b> libres sur <span data-total></span></span>
              </div>
              ${barHtml(volume)}
            </div>`;
        }).join("")
        : emptyHtml("hardDrive", "Aucun disque.");
    }
    el.querySelector('[data-meta="volumes"]').textContent = volumes.length ? countOf(volumes.length, "disque", "disques") : "";
    const reclaim = reclaimable();
    legend.innerHTML = volumes.length ? legendHtml(volumes.some((volume) => partsOf(volume, reclaim).reclaim > 0)) : "";

    // Toujours les dernières valeurs : la première pose peut attendre l'écran.
    const apply = (fromZero) => data.volumes.forEach((volume, index) => {
      const row = vols.querySelector(`.st-vol[data-root="${CSS.escape(volume.root)}"]`);
      if (!row) return;
      const free = row.querySelector(".st-vol-free");
      free.className = `st-vol-free${volumeTone(volume) ? ` ${volumeTone(volume)}` : ""}`;
      row.querySelector("[data-total]").textContent = bytes(volume.total);
      M.tween(row.querySelector("[data-free]"), volume.free, { format: bytes, duration: 1000, from: fromZero ? 0 : undefined });
      setBar(row.querySelector(".st-bar"), volume, partsOf(volume, reclaimable()), fromZero ? index * 120 : 0);
    });
    // Première pose : les barres partent de zéro quand la carte entre à l'écran.
    if (first) M.onEnter(vols, () => requestAnimationFrame(() => requestAnimationFrame(() => apply(true))));
    else if (vols.querySelector("[data-free]")?.dataset.value !== undefined) apply(false);
  }

  /* Ce qui se vide : reconstruit si la liste change, sinon les valeurs bougent. */
  function drawSpots() {
    const { spots, job } = data;
    measure.disabled = job.running;
    if (job.running || !spots) {
      spotsMeta.textContent = "Mesure en cours";
      if (spotsKey !== "progress") {
        spotsKey = "progress";
        spotsHost.innerHTML = progressHtml("Mesure en cours", job);
      }
      return;
    }
    const total = reclaimable();
    if (!spots.some((spot) => spot.bytes > 0)) {
      spotsMeta.textContent = "";
      if (spotsKey !== "empty") {
        spotsKey = "empty";
        spotsHost.innerHTML = emptyHtml("check", "Rien à vider sur cet ordinateur.");
        M.stagger(spotsHost.children);
      }
      return;
    }
    const key = GROUPS.map((group) => spots.filter((spot) => spot.group === group.id).map((spot) => spot.id).sort().join(",")).join("|");
    if (key !== spotsKey) {
      spotsKey = key;
      spotScale = Math.max(1, ...spots.map((spot) => spot.bytes));
      spotsMeta.innerHTML = '<span data-total></span> récupérables';
      spotsHost.innerHTML = GROUPS.map((group) => {
        const rows = spots.filter((spot) => spot.group === group.id).sort((a, b) => b.bytes - a.bytes);
        return rows.length ? `<div class="st-group" data-group="${group.id}"><div class="st-group-title">${T.escape(group.title)}</div><div class="st-group-list">${rows.map(spotRow).join("")}</div></div>` : "";
      }).join("");
      // Entrée : les barres poussent l'une après l'autre, les tailles comptent depuis zéro.
      [...spotsHost.querySelectorAll(".st-spot")].forEach((row, index) => {
        const spot = spots.find((candidate) => candidate.id === row.dataset.id);
        const bar = row.querySelector(".st-spot-bar i");
        const delay = 120 + index * 55;
        bar.style.transitionDelay = `${delay}ms`;
        requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = `${(spot.bytes / spotScale) * 100}%`; }));
        if (spot.bytes > 0) M.tween(row.querySelector(".st-spot-size"), spot.bytes, { format: bytes, duration: 900, from: 0 });
      });
      M.tween(spotsMeta.querySelector("[data-total]"), total, { format: bytes, duration: 1100, from: 0 });
      return;
    }

    // Même liste : la ligne vidée rend sa place, puis glisse à son nouveau rang.
    M.tween(spotsMeta.querySelector("[data-total]"), total, { format: bytes, duration: 900 });
    for (const row of spotsHost.querySelectorAll(".st-spot")) {
      const spot = spots.find((candidate) => candidate.id === row.dataset.id);
      const done = spot.bytes <= 0;
      const bar = row.querySelector(".st-spot-bar i");
      bar.style.transitionDelay = "0ms";
      bar.style.width = `${(spot.bytes / spotScale) * 100}%`;
      const size = row.querySelector(".st-spot-size");
      M.tween(size, spot.bytes, { format: (value) => (value < 1 && done ? "vide" : bytes(value)), duration: 900 });
      row.classList.toggle("done", done);
      const action = row.querySelector(".st-spot-action");
      const button = action.querySelector("[data-clear]");
      if (done) action.innerHTML = "";
      else if (button) Object.assign(button, { disabled: false, textContent: "Vider" });
      else action.innerHTML = `<button class="btn" type="button" data-clear="${T.escape(spot.id)}">Vider</button>`;
    }
    setTimeout(() => {
      for (const list of spotsHost.querySelectorAll(".st-group-list")) {
        const rows = [...list.children];
        const size = (row) => spots.find((spot) => spot.id === row.dataset.id)?.bytes || 0;
        const sorted = [...rows].sort((a, b) => size(b) - size(a));
        if (sorted.some((row, index) => row !== rows[index])) M.reorder(rows, () => sorted.forEach((row) => list.append(row)));
      }
    }, M.still() ? 0 : 950);
  }

  function drawImages() {
    const { images } = data;
    const key = images.map((item) => `${item.path}:${item.bytes}`).join("|");
    if (key === imagesKey) return;
    imagesKey = key;
    imagesHost.innerHTML = images.length
      ? images.map(imageRow).join("")
      : emptyHtml("check", "Aucun disque virtuel sur cet ordinateur.");
  }

  function draw() {
    drawVolumes();
    drawSpots();
    drawImages();
  }

  async function clear(id) {
    const spot = data.spots.find((candidate) => candidate.id === id);
    if (!spot) return;
    const info = spotInfo(spot.id);
    const body = spot.id === "recycle-bin"
      ? `${countOf(spot.files, "élément", "éléments")} de la corbeille, ${bytes(spot.bytes)}, seront supprimés définitivement, sur tous les disques.`
      : `${bytes(spot.bytes)} seront libérés.\n\n${info.detail}`;
    const confirmed = await T.confirm(`Vider «${NB}${info.title}${NB}»${NB}?`, body, "Vider");
    if (!confirmed) return;
    const button = spotsHost.querySelector(`[data-clear="${CSS.escape(id)}"]`);
    if (button) Object.assign(button, { disabled: true, textContent: "Vidage…" });
    try {
      const result = await ctx.request("spots.clear", { id });
      T.toast(`${bytes(result.freed)} libérés.`, "success");
      if (result.left > 0 && result.leftFiles > 0) {
        T.toast(`${bytes(result.left)} restent en place${NB}: des fichiers sont ouverts par un programme.`, "info");
      }
    } catch (error) {
      T.toast(sentence(error.message), "error");
    }
    await load();
    draw();
  }

  measure.addEventListener("click", safely(async () => {
    measure.disabled = true;
    try {
      await ctx.request("spots.scan");
    } catch (error) {
      T.toast(sentence(error.message), "error");
    }
    await load();
    draw();
  }));
  spotsHost.addEventListener("click", (event) => {
    const button = event.target.closest("[data-clear]");
    if (button) safely(clear)(button.dataset.clear);
  });
  imagesHost.addEventListener("click", (event) => {
    const button = event.target.closest("[data-reveal]");
    if (!button) return;
    const item = data.images[Number(button.closest(".st-img").dataset.index)];
    if (item) reveal(ctx.request, item.path);
  });
  // Emplacements dans l'infobulle, au survol du nom.
  T.tip(spotsHost, (event) => {
    const title = event.target.closest(".st-spot-title.has-paths");
    const spot = title && data.spots?.find((candidate) => candidate.id === title.closest(".st-spot").dataset.id);
    if (!spot) return "";
    return `<div class="tooltip-title">Emplacement${spot.paths.length > 1 ? "s" : ""}</div>${spot.paths.map((path) => `<div class="tooltip-row">${T.escape(path)}</div>`).join("")}`;
  });
  T.tip(vols, (event) => {
    const part = event.target.closest(".st-part");
    const volume = part && data.volumes.find((candidate) => candidate.root === part.closest(".st-vol").dataset.root);
    return volume ? partTip(volume, partsOf(volume, reclaimable()), part.dataset.part) : "";
  });
  bindPartHighlight(vols, legend);

  return {
    async mount() {
      await load();
      if (!data.spots && !data.job.running) {
        await ctx.request("spots.scan");
        await load();
      }
      draw();
    },
    show() {
      M.stagger(el.children, { step: 45 });
    },
    async refresh() {
      await load();
      draw();
    },
    progress(event) {
      const node = spotsHost.querySelector("[data-progress]");
      if (node) node.textContent = progressText(event);
    },
    async changed() {
      await load();
      draw();
    },
  };
}

/* --- Dossiers lourds --------------------------------------------------- */

/* Le chemin découpé en étapes, de la racine de l'analyse au dossier vu. */
function crumbs(rootPath, path) {
  const steps = [rootPath];
  if (!path.toLowerCase().startsWith(rootPath.toLowerCase())) return steps;
  const rest = path.slice(rootPath.length).replace(/^\\/, "");
  let current = rootPath.replace(/\\$/, "");
  for (const part of rest.split("\\").filter(Boolean)) {
    current = `${current}\\${part}`;
    steps.push(current);
  }
  return steps;
}

function entryLabel(entry) {
  if (entry.kind !== "rest") return entry.name;
  return entry.count ? countOf(entry.count, "autre élément", "autres éléments") : "Le reste";
}

/* Découpe en cases presque carrées (« squarified »). */
function squarify(items, x, y, w, h) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  let rest = items.map((item) => ({ item, area: (item.value / total) * w * h }));
  const rects = [];
  const worst = (row, side) => {
    const sum = row.reduce((a, n) => a + n.area, 0);
    const max = Math.max(...row.map((n) => n.area));
    const min = Math.min(...row.map((n) => n.area));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    rest = rest.slice(i);
    const area = row.reduce((a, n) => a + n.area, 0);
    if (w >= h) {
      const cw = area / h;
      let cy = y;
      row.forEach((n) => { const nh = n.area / cw; rects.push({ item: n.item, x, y: cy, w: cw, h: nh }); cy += nh; });
      x += cw;
      w -= cw;
    } else {
      const rh = area / w;
      let cx = x;
      row.forEach((n) => { const nw = n.area / rh; rects.push({ item: n.item, x: cx, y, w: nw, h: rh }); cx += nw; });
      y += rh;
      h -= rh;
    }
  }
  return rects;
}

const GAP = 3;
const MIXES = [56, 47, 40, 34, 29, 25, 22];

function askFolder(done) {
  T.dialog({
    title: "Analyser un dossier",
    build(body) {
      body.innerHTML = `
        <div class="field" style="margin:0">
          <label class="field-label" for="explore-path">Dossier</label>
          <input class="input" id="explore-path" placeholder="C:\\Users" spellcheck="false" autocomplete="off" />
          <div class="field-hint">Collez son chemin depuis l’Explorateur.</div>
        </div>`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Analyser",
        primary: true,
        run: async (close) => {
          const input = document.querySelector("#explore-path");
          const value = input.value.trim().replace(/^"|"$/g, "");
          if (!value) {
            input.classList.add("invalid");
            return;
          }
          if (await done(value)) close();
          else input.classList.add("invalid");
        },
      },
    ],
  });
}

function createFolders(el, ctx, page) {
  let data = null;
  let target = null;
  let stack = [];
  let body = "";
  let laidOut = "";
  let busy = false;
  let cancelling = false;
  let targetsKey = "";
  const views = new Map();

  el.innerHTML = `
    <section class="card">
      <div class="card-head st-ex-head">
        <div class="segmented" id="targets" role="group" aria-label="Disque à analyser"></div>
        <button class="btn" id="other" type="button">${T.icon("folder", 15)}Autre dossier</button>
        <span class="spacer"></span>
        <span class="card-sub" data-when></span>
        <button class="btn btn-primary" id="scan-folder" type="button">${T.icon("refresh", 15)}<span>Analyser</span></button>
      </div>
      <div class="st-ex-body"></div>
    </section>`;

  const host = el.querySelector(".st-ex-body");
  const targets = el.querySelector("#targets");
  const scanButton = el.querySelector("#scan-folder");
  const current = () => stack[stack.length - 1];
  const analyzed = () => Boolean(data?.result.root) && samePath(data.result.root, target);

  function remember(view) {
    if (view) views.set(view.path.toLowerCase(), view);
    return view;
  }

  /* Un dossier de l'analyse, ou null s'il n'y est pas. */
  async function folder(path) {
    const known = views.get(String(path).toLowerCase());
    if (known) return known;
    const response = await ctx.request("explore", { path });
    const view = response.result.view;
    return view && samePath(view.path, path) ? remember(view) : null;
  }

  async function load(path = null) {
    data = await ctx.request("explore", path ? { path } : {});
    page.demo(data.demo);
    if (!target) {
      const system = data.volumes.find((volume) => volume.system) || data.volumes[0];
      target = data.result.root || (system ? system.root : "C:\\");
    }
    const view = remember(data.result.view);
    if (!view || !data.result.root) {
      stack = [];
      return;
    }
    // Le chemin depuis la racine : chaque dossier traversé, avec sa taille.
    const steps = crumbs(data.result.root, view.path);
    const found = await Promise.all(steps.map((step) => (samePath(step, view.path) ? view : folder(step).catch(() => null))));
    stack = found.map((entry, index) => entry || { path: steps[index], bytes: 0, files: 0, entries: [] });
  }

  function drawTargets() {
    const key = data.volumes.map((volume) => volume.root).join("|");
    if (key !== targetsKey) {
      targetsKey = key;
      // Seuls les boutons changent : le fond qui glisse (posé par le noyau) reste.
      targets.querySelectorAll("button").forEach((button) => button.remove());
      targets.insertAdjacentHTML("beforeend", data.volumes.map((volume) => `<button type="button" data-root="${T.escape(volume.root)}" title="${T.escape(volumeName(volume))}">${T.escape(volume.root.slice(0, 2))}</button>`).join(""));
    }
    for (const button of targets.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(samePath(button.dataset.root, target)));
    }
  }

  function draw(mode = "enter") {
    const { job, result } = data;
    drawTargets();
    el.querySelector("[data-when]").textContent = !job.running && analyzed() && result.finished ? `analysé ${since(result.finished)}` : "";
    scanButton.disabled = job.running;
    scanButton.querySelector("span").textContent = analyzed() ? "Analyser de nouveau" : "Analyser";

    if (job.running) {
      body = "running";
      host.innerHTML = progressHtml(`Analyse de ${job.subject}`, job, '<button class="btn" id="cancel" type="button">Annuler</button>');
      host.querySelector("#cancel").addEventListener("click", safely(async () => {
        cancelling = true;
        await ctx.request("explore.cancel");
      }));
      return;
    }
    if (!analyzed() || !stack.length) {
      body = "empty";
      host.innerHTML = emptyHtml("hardDrive", result.root && !analyzed()
        ? `${T.escape(target)} n’est pas encore analysé. «${NB}Analyser${NB}» le mesure en une à quelques minutes.`
        : `Choisissez un disque, puis «${NB}Analyser${NB}». Un disque entier se mesure en une à quelques minutes.`);
      M.stagger(host.children);
      return;
    }
    if (body !== "grid") {
      body = "grid";
      host.innerHTML = `
        <div class="st-ex-grid">
          <div class="st-ex-main">
            <div class="st-ex-sum"><span class="st-ex-big" data-total></span><span class="st-ex-files"></span></div>
            <div class="st-map"></div>
          </div>
          <div class="st-tree"><span class="st-rail" aria-hidden="true"></span><div class="st-leaves"></div></div>
        </div>`;
      bindGrid();
      laidOut = "";
    }
    drawFolder(mode);
  }

  /* Le total, l'arborescence, puis la carte. */
  function drawFolder(mode, from) {
    const node = current();
    M.tween(host.querySelector("[data-total]"), node.bytes, { format: bytesHtml, duration: 700 });
    const files = host.querySelector(".st-ex-files");
    files.textContent = countOf(node.files, "fichier", "fichiers");
    files.title = node.path;
    drawTree(mode);
    drawMap(mode, from);
  }

  function drawTree(mode) {
    const node = current();
    const depth = stack.length - 1;
    const leaf = (entry, level, role, index) => {
      const top = level === 0 && role !== "child";
      const label = top ? entry.path : role === "child" ? entryLabel(entry) : entry.path.split("\\").filter(Boolean).pop();
      const kind = role === "child" ? entry.kind : "dir";
      const glyph = top && /^[a-z]:\\?$/i.test(entry.path) ? "hardDrive" : kind === "file" ? "file" : kind === "rest" ? "layers" : "folder";
      const full = kind === "rest" ? label : entry.path;
      const size = entry.bytes > 0 ? bytes(entry.bytes) : "vide";
      const active = role !== "current" && kind === "dir";
      return `
        <div class="st-leaf ${role} ${kind}" style="--depth:${Math.min(level, 5)}" data-depth="${level}"${index != null ? ` data-i="${index}"` : ""}
          ${active ? 'role="button" tabindex="0"' : ""} aria-label="${T.escape(label)}, ${size}">
          <span class="st-leaf-name">${T.icon(glyph, 15)}<span title="${T.escape(full)}">${T.escape(label)}</span></span>
          <span class="st-leaf-size">${size}</span>
          <button class="btn-icon" type="button" data-reveal tabindex="-1" title="Ouvrir l’emplacement" aria-label="Ouvrir l’emplacement">${T.icon("folder", 15)}</button>
        </div>`;
    };
    host.querySelector(".st-leaves").innerHTML = stack.map((entry, level) => leaf(entry, level, level === depth ? "current" : "ancestor")).join("")
      + node.entries.map((entry, index) => leaf(entry, depth + 1, "child", index)).join("");
    placeRail(mode === "enter");
    M.stagger(host.querySelectorAll(".st-leaf.child"), { step: 25, y: 4, duration: 300 });
  }

  /* Le repère glisse sur le rail jusqu'au dossier vu. */
  function placeRail(instant) {
    const rail = host.querySelector(".st-rail");
    const leaf = host.querySelector(".st-leaf.current");
    if (!rail || !leaf) return;
    if (instant || M.still()) {
      rail.style.transition = "none";
      requestAnimationFrame(() => { rail.style.transition = ""; });
    }
    rail.style.transform = `translateY(${leaf.offsetTop + 7}px)`;
    rail.style.height = `${Math.max(0, leaf.offsetHeight - 14)}px`;
  }

  /* Un libellé ne se pose que s'il tient en entier dans sa case. */
  function fitLabels(tile) {
    const name = tile.querySelector(".st-tile-name");
    const size = tile.querySelector(".st-tile-size");
    const innerHeight = tile.clientHeight - 16;
    const nameFits = name.scrollWidth <= name.clientWidth + 0.5 && innerHeight >= 17;
    const sizeFits = nameFits && size.scrollWidth <= size.clientWidth + 0.5 && innerHeight >= 34;
    name.classList.toggle("off", !nameFits);
    size.classList.toggle("off", !sizeFits);
  }

  function drawMap(mode, from) {
    const map = host.querySelector(".st-map");
    if (!map) return;
    const W = map.clientWidth;
    const H = map.clientHeight;
    if (!W || !H) return;
    // Le redimensionnement ne redessine que si la taille a vraiment changé.
    if (mode === "resize" && laidOut === `${W}x${H}`) return;
    laidOut = `${W}x${H}`;
    map.classList.remove("focus");
    const list = current().entries.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.bytes > 0);
    if (!list.length) {
      map.innerHTML = emptyHtml("folder", "Ce dossier est vide.");
      M.stagger(map.children);
      return;
    }
    const rects = squarify(list.map((item) => ({ ...item, value: item.entry.bytes })), 0, 0, W + GAP, H + GAP);
    let rank = 0;
    // Une case de moins de 6 px ne se voit pas : l'infobulle et l'arborescence suffisent.
    map.innerHTML = rects.filter(({ w, h }) => w - GAP >= 6 && h - GAP >= 6).map(({ item, x, y, w, h }) => {
      const { entry, index } = item;
      const mix = entry.kind === "dir" ? MIXES[Math.min(rank++, MIXES.length - 1)] : 0;
      const tw = Math.max(0, w - GAP);
      const th = Math.max(0, h - GAP);
      const tiny = tw < 40 || th < 30;
      return `<div class="st-tile ${entry.kind}${tiny ? " tiny" : ""}" data-i="${index}" style="left:${x}px;top:${y}px;width:${tw}px;height:${th}px;--mix:${mix}%;border-radius:${Math.min(10, th / 2, tw / 2)}px"
          ${entry.kind === "dir" ? 'role="button"' : ""} aria-label="${T.escape(entryLabel(entry))}, ${bytes(entry.bytes)}">
        <span class="st-tile-name${tiny ? " off" : ""}">${T.escape(entryLabel(entry))}</span><span class="st-tile-size${tiny ? " off" : ""}">${bytes(entry.bytes)}</span></div>`;
    }).join("");
    const tiles = [...map.querySelectorAll(".st-tile")];
    tiles.filter((tile) => !tile.classList.contains("tiny")).forEach(fitLabels);
    if (M.still() || mode === "resize") return;
    if (mode === "up" && from) {
      // On remonte : la case du dossier quitté rétrécit depuis toute la carte jusqu'à sa place.
      const tile = tiles.find((candidate) => samePath(current().entries[candidate.dataset.i]?.path, from.path));
      if (tile) {
        tile.style.zIndex = 2;
        tile.animate([
          { left: "0px", top: "0px", width: `${W}px`, height: `${H}px` },
          { left: tile.style.left, top: tile.style.top, width: tile.style.width, height: tile.style.height },
        ], { duration: 420, easing: M.token("--ease-out") }).onfinish = () => { tile.style.zIndex = ""; };
      }
      tiles.filter((candidate) => candidate !== tile).forEach((candidate, i) => candidate.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 160 + i * 15, fill: "backwards" }));
      return;
    }
    tiles.forEach((tile, i) => tile.animate(
      [{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }],
      { duration: 380, delay: (mode === "down" ? 0 : 80) + i * 28, easing: M.token("--ease-out"), fill: "backwards" },
    ));
  }

  /* On entre dans un dossier : sa case grandit jusqu'à remplir la carte, puis son contenu apparaît. */
  async function openFolder(index) {
    const entry = current().entries[index];
    if (!entry || entry.kind !== "dir" || busy) return;
    busy = true;
    const map = host.querySelector(".st-map");
    const tile = map.querySelector(`.st-tile[data-i="${index}"]`);
    let zoom = Promise.resolve();
    if (tile && !M.still()) {
      map.classList.remove("focus");
      tile.style.zIndex = 2;
      tile.querySelectorAll("span").forEach((span) => span.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" }));
      map.querySelectorAll(".st-tile").forEach((other) => {
        if (other !== tile) other.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" });
      });
      zoom = tile.animate([
        { left: tile.style.left, top: tile.style.top, width: tile.style.width, height: tile.style.height },
        { left: "0px", top: "0px", width: `${map.clientWidth}px`, height: `${map.clientHeight}px` },
      ], { duration: 340, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" }).finished.catch(() => {});
      M.tween(host.querySelector("[data-total]"), entry.bytes, { format: bytesHtml, duration: 600 });
    }
    try {
      const [view] = await Promise.all([folder(entry.path).catch(() => null), zoom]);
      if (view) {
        stack.push(view);
        drawFolder("down");
      } else {
        T.toast("Ce dossier n’est pas détaillé dans l’analyse.", "info");
        drawFolder("enter");
      }
    } finally {
      busy = false;
    }
  }

  function goUp(depth) {
    const from = stack[depth + 1];
    stack = stack.slice(0, depth + 1);
    drawFolder("up", from);
  }

  function bindGrid() {
    const map = host.querySelector(".st-map");
    const tree = host.querySelector(".st-tree");
    M.trail(tree, ".st-leaf:not(.current)");
    const highlight = (index) => {
      map.classList.toggle("focus", index != null);
      map.querySelectorAll(".st-tile").forEach((tile) => tile.classList.toggle("hl", tile.dataset.i === index));
      tree.querySelectorAll(".st-leaf.child").forEach((leaf) => leaf.classList.toggle("hl", leaf.dataset.i === index));
    };
    map.addEventListener("click", (event) => {
      const tile = event.target.closest(".st-tile.dir");
      if (tile) safely(openFolder)(Number(tile.dataset.i));
    });
    T.tip(map, (event) => {
      const tile = event.target.closest(".st-tile");
      const node = current();
      const entry = tile && node.entries[tile.dataset.i];
      if (!entry) {
        highlight(null);
        return "";
      }
      highlight(tile.dataset.i);
      const share = (entry.bytes / Math.max(1, node.bytes)) * 100;
      const detail = entry.kind === "rest" ? "" : `<div class="tooltip-row">${entry.kind === "file" ? "Fichier" : countOf(entry.count, "fichier", "fichiers")}</div>`;
      return `<div class="tooltip-title">${T.escape(entryLabel(entry))}</div><div class="tooltip-row"><b>${bytes(entry.bytes)}</b><span>${percent(share)}</span></div>${detail}`;
    });
    map.addEventListener("pointerleave", () => highlight(null));
    tree.addEventListener("pointerover", (event) => highlight(event.target.closest(".st-leaf.child")?.dataset.i ?? null));
    tree.addEventListener("pointerleave", () => highlight(null));
    const activate = (leaf) => {
      if (leaf.classList.contains("ancestor")) goUp(Number(leaf.dataset.depth));
      else if (leaf.classList.contains("child") && leaf.classList.contains("dir")) safely(openFolder)(Number(leaf.dataset.i));
    };
    tree.addEventListener("click", (event) => {
      const leaf = event.target.closest(".st-leaf");
      if (!leaf) return;
      if (event.target.closest("[data-reveal]")) {
        const entry = leaf.classList.contains("child") ? current().entries[leaf.dataset.i] : stack[leaf.dataset.depth];
        if (entry && entry.kind !== "rest") reveal(ctx.request, entry.path);
        return;
      }
      activate(leaf);
    });
    tree.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && event.target.matches(".st-leaf")) {
        event.preventDefault();
        activate(event.target);
      }
    });
    // La carte suit la largeur de la fenêtre tant qu'elle est dans la page.
    const observer = new ResizeObserver(() => {
      if (map.isConnected) drawMap("resize");
      else observer.disconnect();
    });
    observer.observe(map);
    ctx.onCleanup(() => observer.disconnect());
  }

  async function scan(path) {
    try {
      await ctx.request("explore.scan", { root: path });
    } catch (error) {
      T.toast(sentence(error.message), "error");
      return false;
    }
    target = path;
    views.clear();
    await load();
    draw();
    return true;
  }

  targets.addEventListener("click", safely(async (event) => {
    const button = event.target.closest("button[data-root]");
    if (!button || samePath(button.dataset.root, target)) return;
    target = button.dataset.root;
    if (analyzed()) await load();
    draw();
  }));
  el.querySelector("#other").addEventListener("click", () => askFolder(scan));
  scanButton.addEventListener("click", () => safely(scan)(target));

  return {
    async mount() {
      await load(ctx.params.path || null);
      draw();
    },
    show() {
      M.stagger(el.children, { step: 45 });
      // La carte et le rail se posent quand leur taille est connue.
      if (body === "grid") requestAnimationFrame(() => { laidOut = ""; placeRail(true); drawMap("enter"); });
    },
    async refresh() {},
    progress(event) {
      const node = host.querySelector("[data-progress]");
      if (node) node.textContent = progressText(event);
    },
    async changed() {
      views.clear();
      target = null;
      await load();
      if (cancelling) {
        cancelling = false;
        T.toast("Analyse annulée.", "info");
      }
      draw();
    },
  };
}

/* --- Projets ----------------------------------------------------------- */

/* Inactif depuis plus d'un mois. */
const IDLE_MS = 30 * 86400000;

function relativePath(project) {
  const root = project.root.replace(/\\$/, "");
  return project.path.toLowerCase().startsWith(`${root.toLowerCase()}\\`)
    ? project.path.slice(root.length + 1)
    : project.path;
}

const isIdle = (project) => Boolean(project.active) && Date.now() - project.active > IDLE_MS;

function projectRow(project) {
  const name = T.escape(project.name);
  const relative = relativePath(project);
  const arts = project.artifacts.map((artifact) => `<span class="st-art" title="${T.escape(artifact.path)}">${code(artifact.kind)}${bytes(artifact.bytes)}</span>`).join("");
  const when = project.active ? `<span class="st-when">${isIdle(project) ? "<b>inactif</b>, " : ""}modifié ${ago(project.active)}</span>` : "";
  return `
    <div class="st-row" data-path="${T.escape(project.path)}">
      ${checkbox(`aria-label="Sélectionner ${name}"`)}
      <div class="st-min">
        <div class="st-row-name" title="${name}">${name}</div>
        ${relative === project.name ? "" : `<span class="st-path" title="${T.escape(project.path)}">${T.escape(relative)}</span>`}
        <div class="st-arts">${arts}${when}</div>
      </div>
      <div class="st-row-size">${bytes(project.bytes)}</div>
      <button class="btn-icon" type="button" data-menu aria-label="Autres actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>`;
}

function confirmClean(request, chosen, done) {
  const paths = chosen.flatMap((project) => project.artifacts.map((artifact) => artifact.path));
  const total = chosen.reduce((sum, project) => sum + project.bytes, 0);
  const shown = paths.slice(0, 6);
  const many = paths.length > 1;
  const more = paths.length - shown.length;

  T.dialog({
    title: `Supprimer ${many ? `${paths.length}${NB}dossiers` : "ce dossier"} de build${NB}?`,
    build(body) {
      body.innerHTML = `
        <p style="margin:0 0 12px;color:var(--text-2)">${bytes(total)} seront libérés. ${many ? "Ils se recréent" : "Il se recrée"} à la prochaine installation ou compilation (${code("npm install")}, ${code("cargo build")}), qui sera plus longue que d’habitude.</p>
        ${shown.map((path) => `<span class="st-path" title="${T.escape(path)}">${T.escape(path)}</span>`).join("")}
        ${more ? `<div class="field-hint" style="margin-top:4px">et ${more}${NB}autre${more > 1 ? "s" : ""}</div>` : ""}`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Supprimer",
        danger: true,
        icon: "trash",
        run: async (close) => {
          close();
          try {
            const result = await request("projects.clean", { paths });
            T.toast(`${bytes(result.freed)} libérés.`, "success");
            if (result.errors.length) {
              T.toast(sentence(result.errors[0]) + (result.errors.length > 1 ? ` (${result.errors.length}${NB}dossiers concernés)` : ""), "error");
            }
          } catch (error) {
            T.toast(sentence(error.message), "error");
          }
          done();
        },
      },
    ],
  });
}

function addRoot(request, roots, done) {
  T.dialog({
    title: "Ajouter un dossier de projets",
    build(body) {
      body.innerHTML = `
        <div class="field" style="margin:0">
          <label class="field-label" for="root-path">Dossier</label>
          <input class="input" id="root-path" placeholder="D:\\dev" spellcheck="false" autocomplete="off" />
          <div class="field-hint">Collez son chemin depuis l’Explorateur. La recherche descend jusqu’à 8${NB}niveaux.</div>
        </div>`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Ajouter",
        primary: true,
        run: async (close) => {
          const input = document.querySelector("#root-path");
          const value = input.value.trim().replace(/^"|"$/g, "");
          if (!value) {
            input.classList.add("invalid");
            return;
          }
          if (roots.some((root) => samePath(root.replace(/\\$/, ""), value.replace(/\\$/, "")))) {
            input.classList.add("invalid");
            T.toast("Ce dossier est déjà dans la liste.", "info");
            return;
          }
          try {
            await done([...roots, value]);
            close();
          } catch {
            input.classList.add("invalid");
          }
        },
      },
    ],
  });
}

function createProjects(el, ctx, page) {
  let data = null;
  let shown = null;
  let buildKey = "";
  let rootsKey = null;
  let excludedKey = null;
  const selected = new Set();

  el.innerHTML = `
    <section class="card">
      <div class="card-head">
        <div class="card-title">Dossiers de build</div>
        <div class="spacer"></div>
        <div class="card-sub" data-meta></div>
        <button class="btn btn-primary st-head-btn" id="scan-projects" type="button">${T.icon("refresh", 15)}<span>Analyser</span></button>
      </div>
      <div class="st-build"></div>
    </section>
    <div class="st-pair">
      <section class="card">
        <div class="card-head">
          <div class="card-title">Dossiers de projets</div>
          <div class="spacer"></div>
          <button class="btn st-head-btn" id="add-root" type="button">${T.icon("plus", 15)}Ajouter un dossier</button>
        </div>
        <div class="st-roots"></div>
      </section>
      <section class="card" data-card="excluded" hidden>
        <div class="card-head"><div class="card-title">Projets ignorés</div><div class="spacer"></div><div class="card-sub">Jamais analysés</div></div>
        <div class="st-excluded"></div>
      </section>
    </div>`;

  const build = el.querySelector(".st-build");
  const meta = el.querySelector("[data-meta]");
  const scanButton = el.querySelector("#scan-projects");
  const rootsHost = el.querySelector(".st-roots");
  const excludedHost = el.querySelector(".st-excluded");
  const projects = () => shown || [];

  async function load() {
    data = await ctx.request("projects");
    page.demo(data.demo);
  }

  /* Le tableau et la barre de parts, posés d'un coup. */
  function writeTable(list, enter) {
    shown = list;
    build.innerHTML = `
      <div class="st-share" role="img" aria-label="Part de chaque projet">${list.map((project) => `<i data-path="${T.escape(project.path)}"></i>`).join("")}</div>
      <div class="st-tools">
        <button class="btn btn-ghost" id="idle" type="button"></button>
        <span class="st-grow"></span>
        <button class="btn btn-danger" id="clean" type="button">${T.icon("trash", 15)}<span data-clean>Supprimer</span></button>
      </div>
      <div class="st-table">
        <div class="st-row head">${checkbox('id="all" aria-label="Tout sélectionner"')}<span>Projet</span><span class="st-right">Taille</span><span></span></div>
        ${list.map(projectRow).join("")}
      </div>`;
    M.trail(build.querySelector(".st-table"), ".st-row:not(.head)");
    const segments = [...build.querySelectorAll(".st-share i")];
    if (enter) {
      requestAnimationFrame(() => requestAnimationFrame(() => segments.forEach((segment, i) => {
        segment.style.transitionDelay = `${i * 60}ms`;
        segment.style.flexGrow = list[i].bytes;
      })));
      M.stagger(build.querySelectorAll(".st-row:not(.head)"), { step: 35 });
    } else {
      segments.forEach((segment, i) => {
        segment.style.transition = "none";
        segment.style.flexGrow = list[i].bytes;
        requestAnimationFrame(() => { segment.style.transition = ""; });
      });
    }
  }

  /* La sélection change sans redessiner : les coches se tracent, les cases de la barre s'allument. */
  function updateSelection() {
    const list = projects();
    for (const path of [...selected]) if (!list.some((project) => project.path === path)) selected.delete(path);
    const all = build.querySelector("#all");
    if (!all) return;
    const chosen = list.filter((project) => selected.has(project.path));
    const idle = list.filter(isIdle);
    for (const row of build.querySelectorAll(".st-row[data-path]")) {
      const on = selected.has(row.dataset.path);
      row.classList.toggle("selected", on);
      row.querySelector("input").checked = on;
    }
    build.querySelectorAll(".st-share i").forEach((segment) => segment.classList.toggle("on", selected.has(segment.dataset.path)));
    all.checked = list.length > 0 && chosen.length === list.length;
    all.indeterminate = chosen.length > 0 && chosen.length < list.length;
    const idleButton = build.querySelector("#idle");
    idleButton.textContent = `Sélectionner les inactifs (${idle.length})`;
    idleButton.hidden = !idle.length;
    build.querySelector("#clean").disabled = !chosen.length;
    M.tween(build.querySelector("[data-clean]"), chosen.reduce((sum, project) => sum + project.bytes, 0), {
      format: (value) => (value < 1 ? "Supprimer" : `Supprimer ${bytes(value)}`),
      duration: 500,
    });
  }

  function drawMeta(list) {
    if (!list || !list.length) {
      meta.textContent = "";
      return;
    }
    if (!meta.querySelector("[data-total]")) meta.innerHTML = '<span data-count></span>, <span data-total></span>';
    meta.querySelector("[data-count]").textContent = countOf(list.length, "projet", "projets");
    M.tween(meta.querySelector("[data-total]"), list.reduce((sum, project) => sum + project.bytes, 0), { format: bytes, duration: 700 });
  }

  /* Les projets partis (supprimés, ignorés) s'effacent ; leurs cases se referment. */
  async function removeRows(paths) {
    await Promise.all(paths.map((path, i) => {
      const segment = build.querySelector(`.st-share i[data-path="${CSS.escape(path)}"]`);
      if (segment) {
        segment.style.transitionDelay = `${i * 80}ms`;
        segment.style.flexGrow = 0.0001;
        segment.style.opacity = 0;
        setTimeout(() => segment.remove(), M.still() ? 0 : 900 + i * 80);
      }
      selected.delete(path);
      return collapse(build.querySelector(`.st-row[data-path="${CSS.escape(path)}"]`), i * 80);
    }));
  }

  async function drawBuild() {
    const { job, projects: list } = data;
    scanButton.disabled = job.running || !data.roots.length;
    scanButton.querySelector("span").textContent = job.running ? "Analyse en cours" : "Analyser";

    let state = "list";
    if (job.running) state = "running";
    else if (!list) state = "none";
    else if (!list.length) state = "empty";

    if (state !== "list") {
      drawMeta(null);
      if (buildKey === state) return;
      buildKey = state;
      shown = null;
      if (state === "running") build.innerHTML = progressHtml("Analyse en cours", job);
      else {
        build.innerHTML = state === "none"
          ? emptyHtml("package", `Aucune analyse pour l’instant. «${NB}Analyser${NB}» cherche les dossiers de build sous les dossiers de projets.`)
          : emptyHtml("check", "Aucun dossier de build à supprimer.");
        M.stagger(build.children);
      }
      return;
    }

    const before = buildKey === "list" ? projects() : null;
    buildKey = "list";
    drawMeta(list);
    const same = (a, b) => a.length === b.length && a.every((project, i) => project.path === b[i].path && project.bytes === b[i].bytes);
    if (!before || list.some((project) => !before.some((old) => old.path === project.path))) {
      writeTable(list, true);
    } else {
      const gone = before.filter((old) => !list.some((project) => project.path === old.path)).map((old) => old.path);
      if (gone.length) {
        shown = before.filter((old) => !gone.includes(old.path));
        updateSelection();
        await removeRows(gone);
      }
      if (!same(projects(), list)) writeTable(list, false);
      shown = list;
    }
    updateSelection();
  }

  function rootRow(path) {
    return `
      <div class="st-root" data-root="${T.escape(path)}">
        ${T.icon("folder", 16)}
        <span class="st-path" title="${T.escape(path)}">${T.escape(path)}</span>
        <button class="btn-icon" type="button" data-remove aria-label="Retirer ce dossier" title="Retirer ce dossier">${T.icon("x", 15)}</button>
      </div>`;
  }

  function excludedRow(path) {
    return `
      <div class="st-root" data-path="${T.escape(path)}">
        ${T.icon("eyeOff", 16)}
        <span class="st-path" title="${T.escape(path)}">${T.escape(path)}</span>
        <button class="btn" type="button" data-restore>Proposer de nouveau</button>
      </div>`;
  }

  /* Une liste de chemins : une ligne ajoutée s'ouvre, une ligne retirée se referme. */
  async function syncList(hostNode, paths, previous, row, attribute, empty) {
    if (previous && paths.length && previous.length) {
      const removed = previous.filter((path) => !paths.includes(path));
      const added = paths.filter((path) => !previous.includes(path));
      await Promise.all(removed.map((path) => collapse(hostNode.querySelector(`[${attribute}="${CSS.escape(path)}"]`))));
      for (const path of added) {
        hostNode.insertAdjacentHTML("beforeend", row(path));
        grow(hostNode.lastElementChild);
      }
      return;
    }
    hostNode.innerHTML = paths.length ? paths.map(row).join("") : empty;
    if (previous) M.stagger(hostNode.children);
  }

  async function drawRoots() {
    const previous = rootsKey;
    rootsKey = [...data.roots];
    if (previous && previous.join("|") === rootsKey.join("|")) return;
    await syncList(rootsHost, rootsKey, previous, rootRow, "data-root",
      emptyHtml("folder", "Aucun dossier. Ajoutez celui où vous rangez vos projets."));
  }

  async function drawExcluded() {
    const previous = excludedKey;
    excludedKey = [...data.excluded];
    if (previous && previous.join("|") === excludedKey.join("|")) return;
    const card = el.querySelector('[data-card="excluded"]');
    if (excludedKey.length) {
      card.hidden = false;
      el.querySelector(".st-pair").classList.remove("single");
    }
    await syncList(excludedHost, excludedKey, previous, excludedRow, "data-path", "");
    if (!excludedKey.length) {
      card.hidden = true;
      el.querySelector(".st-pair").classList.add("single");
    }
  }

  async function draw() {
    await Promise.all([drawBuild(), drawRoots(), drawExcluded()]);
  }

  async function refresh() {
    await load();
    await draw();
  }

  function toggle(path, on) {
    if (on) selected.add(path);
    else selected.delete(path);
    updateSelection();
  }

  function projectMenu(anchor, project) {
    T.popover(anchor, [
      { label: "Ouvrir le dossier", icon: "folder", action: () => reveal(ctx.request, project.path) },
      "separator",
      {
        label: "Ne plus proposer ce projet",
        icon: "eyeOff",
        action: safely(async () => {
          try {
            await saving(page.root, () => ctx.request("projects.exclude", { path: project.path, excluded: true }));
            T.toast(`${project.name} n’est plus proposé.`, "success");
          } catch {
            return;
          }
          await refresh();
        }),
      },
    ]);
  }

  build.addEventListener("change", (event) => {
    if (event.target.id === "all") {
      selected.clear();
      if (event.target.checked) projects().forEach((project) => selected.add(project.path));
      updateSelection();
      return;
    }
    const row = event.target.closest(".st-row[data-path]");
    if (row) toggle(row.dataset.path, event.target.checked);
  });
  build.addEventListener("click", (event) => {
    if (event.target.closest("#idle")) {
      projects().filter(isIdle).forEach((project) => selected.add(project.path));
      updateSelection();
      return;
    }
    if (event.target.closest("#clean")) {
      const chosen = projects().filter((project) => selected.has(project.path));
      if (chosen.length) confirmClean(ctx.request, chosen, safely(refresh));
      return;
    }
    const segment = event.target.closest(".st-share i");
    if (segment) {
      toggle(segment.dataset.path, !selected.has(segment.dataset.path));
      return;
    }
    const row = event.target.closest(".st-row[data-path]");
    if (!row) return;
    const menu = event.target.closest("[data-menu]");
    if (menu) {
      const project = projects().find((candidate) => candidate.path === row.dataset.path);
      if (project) projectMenu(menu, project);
      return;
    }
    // Toute la ligne coche sa case.
    if (!event.target.closest(".st-check")) toggle(row.dataset.path, !selected.has(row.dataset.path));
  });
  // La ligne survolée ressort dans la barre de parts.
  const focusProject = (path) => {
    const share = build.querySelector(".st-share");
    if (!share) return;
    share.classList.toggle("focus", Boolean(path));
    share.querySelectorAll("i").forEach((segment) => segment.classList.toggle("hl", segment.dataset.path === path));
  };
  build.addEventListener("pointerover", (event) => focusProject(event.target.closest("[data-path]")?.dataset.path));
  build.addEventListener("pointerleave", () => focusProject(null));
  T.tip(build, (event) => {
    const segment = event.target.closest(".st-share i");
    const list = projects();
    const project = segment && list.find((candidate) => candidate.path === segment.dataset.path);
    if (!project) return "";
    const total = list.reduce((sum, candidate) => sum + candidate.bytes, 0);
    return `<div class="tooltip-title">${T.escape(project.name)}</div><div class="tooltip-row"><b>${bytes(project.bytes)}</b><span>${percent((project.bytes / Math.max(1, total)) * 100)}</span></div>`;
  });

  scanButton.addEventListener("click", safely(async () => {
    scanButton.disabled = true;
    try {
      await ctx.request("projects.scan");
    } catch (error) {
      T.toast(sentence(error.message), "error");
    }
    await refresh();
  }));
  el.querySelector("#add-root").addEventListener("click", () => addRoot(ctx.request, data.roots, async (roots) => {
    await saving(page.root, () => ctx.request("projects.roots", { roots }));
    await refresh();
  }));
  rootsHost.addEventListener("click", safely(async (event) => {
    const button = event.target.closest("[data-remove]");
    if (!button) return;
    const path = button.closest(".st-root").dataset.root;
    try {
      await saving(page.root, () => ctx.request("projects.roots", { roots: data.roots.filter((root) => root !== path) }));
    } catch {
      return;
    }
    await refresh();
  }));
  excludedHost.addEventListener("click", safely(async (event) => {
    const button = event.target.closest("[data-restore]");
    if (!button) return;
    try {
      await saving(page.root, () => ctx.request("projects.exclude", { path: button.closest(".st-root").dataset.path, excluded: false }));
      T.toast("Ce projet reviendra à la prochaine analyse.", "success");
    } catch {
      return;
    }
    await refresh();
  }));

  return {
    async mount() {
      await refresh();
    },
    show() {
      M.stagger(el.children, { step: 45 });
    },
    async refresh() {},
    progress(event) {
      const node = build.querySelector("[data-progress]");
      if (node) node.textContent = progressText(event);
    },
    async changed() {
      await refresh();
    },
  };
}

/* --- La page ----------------------------------------------------------- */

const CREATORS = { space: createSpace, folders: createFolders, projects: createProjects };

async function renderStorage(root, ctx) {
  let current = VIEWS[ctx.params.view] ? ctx.params.view : "space";
  const controllers = {};
  const mounting = {};

  root.innerHTML = pageHead("Espace disque", VIEWS[current].lede,
    `${T.saveState()}<div class="segmented" id="st-views" role="group" aria-label="Vue">${Object.entries(VIEWS).map(([id, view]) => `<button type="button" data-view="${id}" aria-pressed="${id === current}">${T.escape(view.label)}</button>`).join("")}</div>`) + `
    <div class="stack">
      <div data-demo hidden></div>
      <div data-wait hidden>${T.loading("Mesure en cours…", "searching", 48)}</div>
      ${Object.keys(VIEWS).map((id) => `<div class="st-view stack" data-view="${id}" hidden></div>`).join("")}
    </div>`;

  const lede = root.querySelector(".page-lede");
  const page = {
    root,
    demo(on) {
      const node = root.querySelector("[data-demo]");
      if (!on || !node.hidden) return;
      node.hidden = false;
      node.innerHTML = `<section class="card"><div class="st-note">${T.icon("info", 16)}<span>Mode démonstration${NB}: les mesures sont fictives, et rien n’est supprimé du disque.</span></div></section>`;
    },
  };

  /* Chaque vue se prépare à sa première visite, cachée tant que ses données manquent. */
  function ensure(id) {
    if (!mounting[id]) {
      const host = root.querySelector(`.st-view[data-view="${id}"]`);
      const controller = CREATORS[id](host, ctx, page);
      mounting[id] = controller.mount().then(() => {
        controllers[id] = controller;
        return controller;
      }).catch((error) => {
        delete mounting[id];
        throw error;
      });
    }
    return mounting[id];
  }

  async function show(id, first = false) {
    current = id;
    root.querySelectorAll("#st-views button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === id)));
    root.querySelectorAll(".st-view").forEach((view) => { view.hidden = true; });
    lede.innerHTML = VIEWS[id].lede;
    if (!first) M.stagger([lede], { y: 4, duration: 260 });
    const wait = root.querySelector("[data-wait]");
    wait.hidden = Boolean(controllers[id]);
    if (!wait.hidden) wait.innerHTML = T.loading("Mesure en cours…", "searching", 48);
    let controller;
    try {
      controller = await ensure(id);
    } catch (error) {
      if (current === id) wait.innerHTML = emptyHtml("alert", T.escape(sentence(error.message || error)));
      return;
    }
    if (current !== id) return;
    wait.hidden = true;
    root.querySelector(`.st-view[data-view="${id}"]`).hidden = false;
    controller.show();
  }

  root.querySelector("#st-views").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-view]");
    if (button && button.dataset.view !== current) safely(show)(button.dataset.view);
  });

  ctx.on("storage.progress", (event) => controllers[JOB_VIEWS[event.job]]?.progress(event));
  ctx.on("storage.changed", safely(async (event) => {
    const controller = controllers[JOB_VIEWS[event.job]];
    if (controller && !interacting()) await controller.changed(event);
  }));
  ctx.every(30, safely(async () => {
    if (current === "space" && controllers.space && !interacting()) await controllers.space.refresh();
  }));

  await show(current, true);
}

/* Les anciennes pages mènent à leur vue. */
function redirect(view) {
  return (root, ctx) => {
    ctx.navigate("overview", { ...ctx.params, view });
  };
}

/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: MODULE,
  name: "Stockage",
  icon: "hardDrive",
  color: "amber",
  // Demandes proposées par le panneau de l’assistant sur ses pages.
  assist: {
    suggestions: [
      "Quels caches je peux vider, et combien ça libère ?",
      "Qu’est-ce qui remplit le disque ?",
    ],
  },
  description: "Ce qui remplit le disque, et ce qui peut partir sans rien perdre.",
  pages: [
    { id: "overview", title: "Espace disque", icon: "hardDrive", render: renderStorage },
    { id: "projects", title: "Espace disque", icon: "package", hidden: true, render: redirect("projects") },
    { id: "explore", title: "Espace disque", icon: "folder", hidden: true, render: redirect("folders") },
    { id: "folders", title: "Espace disque", icon: "folder", hidden: true, render: redirect("folders") },
  ],
});

/* --- Widgets ----------------------------------------------------------- */

T.widget({
  id: "storage.volumes",
  module: MODULE,
  title: "Espace disque",
  description: "La place libre sur chaque disque, et ce qui se vide sans perte.",
  icon: "hardDrive",
  sizes: ["m", "s"],
  refresh: 60,
  async render(el, ctx) {
    const { state } = ctx;
    const { volumes, reclaimable } = await ctx.request("volumes");
    if (!volumes.length) {
      state.key = null;
      el.innerHTML = `<div class="empty">${T.icon("hardDrive", 24)}Aucun disque</div>`;
      return;
    }
    const open = () => ctx.open("storage/overview");

    if (ctx.size === "s") {
      // Petit : la place libre du disque système, et sa barre.
      const volume = volumes.find((candidate) => candidate.system) || volumes[0];
      const parts = partsOf(volume, reclaimable);
      const first = state.key !== `s:${volume.root}`;
      if (first) {
        state.key = `s:${volume.root}`;
        const name = T.escape(volumeName(volume));
        el.innerHTML = `
          <div class="st-w st-w-small">
            <div class="w-hero" data-free></div>
            <div class="w-sub" title="${name}">libres sur ${T.escape(volume.root.slice(0, 2))}</div>
            ${barHtml(volume)}
          </div>`;
        el.firstElementChild.addEventListener("click", open);
        T.tip(el.querySelector(".st-bar"), (event) => {
          const part = event.target.closest(".st-part");
          return part && state.volume ? partTip(state.volume, partsOf(state.volume, state.reclaim), part.dataset.part) : "";
        });
      }
      state.volume = volume;
      state.reclaim = reclaimable;
      M.tween(el.querySelector("[data-free]"), volume.free, { format: bytesHtml, duration: 1000, from: first ? 0 : undefined });
      const bar = el.querySelector(".st-bar");
      if (first) requestAnimationFrame(() => requestAnimationFrame(() => setBar(bar, volume, parts)));
      else setBar(bar, volume, parts);
      return;
    }

    // Moyen : une barre empilée par disque, autant qu'il en tient, puis la légende.
    const withReclaim = volumes.some((volume) => partsOf(volume, reclaimable).reclaim > 0);
    const key = `m:${volumes.map((volume) => volume.root).join("|")}:${withReclaim}`;
    const first = state.key !== key;
    if (first) {
      state.key = key;
      el.innerHTML = `
        <div class="st-w">
          <div class="st-w-vols">${volumes.map((volume) => {
            const name = T.escape(volumeName(volume));
            return `
              <div class="st-w-vol" data-root="${T.escape(volume.root)}">
                <div class="st-w-top"><span class="st-w-name" title="${name}">${name}</span><span class="st-w-free" data-free></span></div>
                ${barHtml(volume)}
              </div>`;
          }).join("")}</div>
          <div class="st-legend">${legendHtml(withReclaim)}</div>
        </div>`;
      const box = el.firstElementChild;
      const list = box.querySelector(".st-w-vols");
      const legend = box.querySelector(".st-legend");
      // Autant de disques qu'il en tient ; la légende part en dernier.
      const overflowing = () => el.scrollHeight > el.clientHeight + 0.5;
      let hidden = 0;
      const note = () => {
        legend.querySelector(".st-w-more")?.remove();
        if (hidden) legend.insertAdjacentHTML("beforeend", `<span class="st-w-more">et ${hidden}${NB}autre${hidden > 1 ? "s" : ""}</span>`);
      };
      while (overflowing() && list.children.length > 1) {
        list.lastElementChild.remove();
        hidden += 1;
        note();
      }
      if (overflowing()) legend.remove();
      box.addEventListener("click", open);
      bindPartHighlight(list, box.querySelector(".st-legend") || document.createElement("div"));
      T.tip(list, (event) => {
        const part = event.target.closest(".st-part");
        const volume = part && state.volumes?.find((candidate) => candidate.root === part.closest(".st-w-vol").dataset.root);
        return volume ? partTip(volume, partsOf(volume, state.reclaim), part.dataset.part) : "";
      });
    }
    state.volumes = volumes;
    state.reclaim = reclaimable;
    const apply = () => volumes.forEach((volume, index) => {
      const row = el.querySelector(`.st-w-vol[data-root="${CSS.escape(volume.root)}"]`);
      if (!row) return;
      const free = row.querySelector("[data-free]");
      free.className = `st-w-free${volumeTone(volume) ? ` ${volumeTone(volume)}` : ""}`;
      M.tween(free, volume.free, { format: (value) => `${bytes(value)} libres`, duration: 1000, from: first ? 0 : undefined });
      setBar(row.querySelector(".st-bar"), volume, partsOf(volume, reclaimable), first ? index * 90 : 0);
    });
    if (first) requestAnimationFrame(() => requestAnimationFrame(apply));
    else apply();
  },
});

T.widget({
  id: "storage.reclaim",
  module: MODULE,
  title: "À vider",
  description: "Ce qui peut partir sans rien perdre : caches de shaders et de paquets, fichiers temporaires, corbeille.",
  icon: "trash",
  sizes: ["m", "l"],
  events: ["storage.changed"],
  refresh: 300,
  async render(el, ctx) {
    const { state } = ctx;
    let data = await ctx.request("overview");
    if (!data.spots && !data.job.running) {
      await ctx.request("spots.scan");
      data = await ctx.request("overview");
    }
    if (!data.spots) {
      state.built = false;
      el.innerHTML = `<div class="empty">${T.icon("search", 24)}Mesure en cours</div>`;
      return;
    }
    const spots = data.spots.filter((spot) => spot.bytes > 0).sort((a, b) => b.bytes - a.bytes);
    if (!spots.length) {
      state.built = false;
      el.innerHTML = `<div class="empty">${T.icon("check", 24)}Rien à vider</div>`;
      return;
    }
    const total = spots.reduce((sum, spot) => sum + spot.bytes, 0);
    const first = !state.built;
    if (first) {
      state.built = true;
      el.innerHTML = `
        <div class="w-hero" style="font-size:28px" data-total></div>
        <div class="w-sub">récupérables sans rien perdre</div>
        <div data-rows style="margin-top:12px;flex:1;min-height:0;display:flex;flex-direction:column"></div>`;
      // Le chiffre occupe sa hauteur avant que les lignes se comptent.
      el.querySelector("[data-total]").innerHTML = bytesHtml(0);
    }
    M.tween(el.querySelector("[data-total]"), total, { format: bytesHtml, duration: 900, from: first ? 0 : undefined });
    const rows = el.querySelector("[data-rows]");
    const max = spots[0].bytes;
    fitRows(rows, spots, (spot) => {
      const title = T.escape(spotInfo(spot.id).title);
      return `<div class="w-row">${logoOf(spotInfo(spot.id), 20) ? `<span class="st-logo">${logoOf(spotInfo(spot.id), 20)}</span>` : `<span class="st-w-glyph">${T.icon("trash", 12)}</span>`}<span class="name" title="${title}">${title}</span><span class="value">${bytes(spot.bytes)}</span>
        <span></span><div class="bar" style="width:${(spot.bytes / max) * 100}%"></div></div>`;
    }, { gap: 8, listClass: "st-w-list" });
    rows.querySelectorAll(".w-row").forEach((row) => row.addEventListener("click", () => ctx.open("storage/overview")));
  },
});
