/*
  Module « Stockage », moitié page : ce qui remplit le disque, et ce qui peut
  partir. Les mesures viennent de la moitié Rust (`src/modules/storage`) ;
  une taille y est toujours la place réellement occupée sur le disque.
*/

const MODULE = "storage";
const T = Atelier;
const NB = T.NBSP;
const { bytes, bytesHtml, percent, sentence, pageHead, fitRows } = T;

/* --- Styles propres au module ------------------------------------------ */

const style = document.createElement("style");
style.textContent = `
.st-glyph { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--text-2); flex: none; }
.st-min { min-width: 0; }
.st-size { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.st-size.muted { color: var(--muted); font-weight: 500; }
.st-size-note { color: var(--muted); font-size: 11px; font-weight: 500; }
.st-detail { margin-top: 2px; color: var(--text-2); font-size: 12px; }
.st-detail code, .st-code { font-family: var(--mono); font-size: 11px; color: var(--text); background: var(--surface-2); padding: 1px 5px; border-radius: 4px; word-break: break-all; }
.st-sub { min-width: 0; overflow: hidden; color: var(--muted); font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }

/* Volumes. */
.st-volumes { display: grid; gap: 14px; }
.st-volume { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 12px; align-items: center; }
.st-volume-head { display: flex; align-items: baseline; gap: 10px; min-width: 0; margin-bottom: 7px; }
.st-volume-head .name { flex: 0 1 auto; }
.st-volume-head .spacer { flex: 1; }
.st-volume-free { flex: none; color: var(--text-2); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-volume-free.soon { color: var(--warning-text); }
.st-volume-free.over { color: var(--critical-text); }

/* Ce qui se vide. */
.st-group + .st-group { margin-top: 18px; }
.st-group-title { margin-bottom: 4px; color: var(--muted); font-size: 11.5px; font-weight: 650; }
.st-spot { display: grid; grid-template-columns: minmax(0, 1fr) 84px 76px; gap: 12px; align-items: center; padding: 10px 0; border-top: 1px solid var(--border); }
.st-group-title + .st-spot { border-top: 0; }
.st-spot-title { font-weight: 600; font-size: 12.5px; }
.st-spot .btn { justify-self: end; }
.st-spot.empty-spot .st-spot-title { color: var(--text-2); font-weight: 550; }

/* Disques virtuels. */
.st-image { display: grid; grid-template-columns: 28px minmax(0, 1fr) 92px 30px; gap: 12px; align-items: start; padding: 11px 0; border-top: 1px solid var(--border); }
.st-image:first-child { border-top: 0; padding-top: 0; }
.st-image .st-size { padding-top: 5px; }
.st-image .btn-icon { margin-top: 1px; }

/* Projets. */
.st-roots { display: grid; gap: 2px; }
.st-root { display: grid; grid-template-columns: 18px minmax(0, 1fr) 30px; gap: 10px; align-items: center; min-height: 36px; border-top: 1px solid var(--border); color: var(--text-2); }
.st-root:first-child { border-top: 0; }
.st-root .path { margin: 0; font-size: 12px; color: var(--text); }
.st-table { display: grid; }
.st-row { display: grid; grid-template-columns: 18px minmax(0, 1fr) 84px 30px; gap: 12px; align-items: center; padding: 10px 8px; border-top: 1px solid var(--border); }
.st-row.head { padding-top: 4px; padding-bottom: 8px; border-top: 0; color: var(--muted); font-size: 11.5px; font-weight: 650; }
.st-row.head .st-size { color: var(--muted); font-weight: 650; }
.st-row.selected { background: color-mix(in srgb, var(--accent) 7%, transparent); }
.st-check { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); cursor: pointer; }
.st-row-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.st-row-title .name { flex: 0 1 auto; }
.st-row-title .badge { flex: none; }
.st-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-top: 6px; min-width: 0; }
.st-chip { display: inline-flex; align-items: baseline; gap: 5px; max-width: 100%; min-width: 0; height: 20px; padding: 0 7px; border-radius: 999px; background: var(--surface-2); font-size: 11px; line-height: 20px; }
.st-chip .kind { min-width: 0; overflow: hidden; font-family: var(--mono); color: var(--text-2); text-overflow: ellipsis; white-space: nowrap; }
.st-chip .size { flex: none; font-weight: 600; font-variant-numeric: tabular-nums; }
.st-when { color: var(--muted); font-size: 11px; white-space: nowrap; }
.st-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

/* Dossiers lourds. */
.st-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; }
.st-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; min-width: 0; flex: 1; }
.st-crumb { max-width: 220px; height: 26px; padding: 0 7px; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--text-2); font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-crumb:hover { background: var(--surface-2); color: var(--text); }
.st-crumb[aria-current="page"] { color: var(--text); cursor: default; }
.st-crumb[aria-current="page"]:hover { background: transparent; }
.st-crumbs .chev { display: inline-grid; place-items: center; color: var(--muted); flex: none; }
.st-total { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 12px; }
.st-entries { display: grid; }
.st-entry { display: grid; grid-template-columns: 28px minmax(0, 1.4fr) minmax(48px, 1fr) 76px 52px 30px; gap: 10px; align-items: center; min-height: 40px; padding: 4px 8px; margin: 0 -8px; border-radius: var(--radius-sm); --audit-bleed: 1; }
.st-entry.clickable { cursor: pointer; }
.st-entry.clickable:hover { background: var(--surface-2); }
.st-entry .st-glyph { width: 26px; height: 26px; }
.st-entry.rest .name { color: var(--text-2); font-style: italic; }
.st-share { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
@media (max-width: 1099px) {
  .st-entry { grid-template-columns: 28px minmax(0, 1fr) 76px 52px 30px; }
  .st-entry .rank-track { display: none; }
}
.st-progress { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; gap: 12px; align-items: center; }
.st-progress-title { font-weight: 600; }
.st-note { display: flex; align-items: center; gap: 10px; color: var(--text-2); font-size: 12.5px; }
.st-note svg { color: var(--accent); flex: none; }

/* Widgets. */
.st-w-volume { display: grid; gap: 5px; min-width: 0; }
.st-w-volume-head { display: flex; align-items: baseline; gap: 8px; min-width: 0; font-size: 12px; }
.st-w-volume-head .name { flex: 0 1 auto; font-weight: 600; }
.st-w-volume-head .spacer { flex: 1; }
.st-w-volume-head .free { flex: none; color: var(--text-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-w-volume-head .free.soon { color: var(--warning-text); }
.st-w-volume-head .free.over { color: var(--critical-text); }
.st-w-volume .meter { height: 6px; }
.st-w-list .w-row { cursor: pointer; }
`;
document.head.appendChild(style);

/* --- Textes ------------------------------------------------------------ */

const GROUPS = [
  { id: "shaders", title: "Shaders des jeux" },
  { id: "packages", title: "Paquets des outils de développement" },
  { id: "windows", title: "Windows et applications" },
];

const SHADERS = "Un jeu recompile les siens à son lancement suivant : quelques saccades, une seule fois.";
const PACKAGES = "Les projets déjà installés ne perdent rien ; la prochaine installation retélécharge ce qui lui manque.";

/* Ce que contient chaque emplacement, et ce que coûte de le vider. */
const SPOTS = {
  "nvidia-shaders": { title: "Shaders NVIDIA", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés et les anciennes versions du pilote. ${SHADERS}` },
  "amd-shaders": { title: "Shaders AMD", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés. ${SHADERS}` },
  "intel-shaders": { title: "Shaders Intel", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés. ${SHADERS}` },
  "directx-shaders": { title: "Shaders DirectX", detail: "Le cache de Windows pour les jeux et applications DirectX. Il se reconstruit à l’usage." },
  npm: { title: "Cache de npm", detail: `Les paquets déjà téléchargés par npm. ${PACKAGES}` },
  bun: { title: "Cache de bun", detail: `Les paquets déjà téléchargés par bun. ${PACKAGES}` },
  yarn: { title: "Cache de Yarn", detail: `Les paquets déjà téléchargés par Yarn. ${PACKAGES}` },
  pip: { title: "Cache de pip", detail: `Les paquets Python déjà téléchargés. ${PACKAGES}` },
  cargo: { title: "Crates de Rust", detail: "Les crates téléchargées et leurs sources décompressées. Cargo les retélécharge à la compilation suivante." },
  gradle: { title: "Cache de Gradle", detail: "Dépendances et résultats de compilation partagés par les projets Java et Android. Le build suivant les retélécharge, ce qui peut prendre plusieurs minutes." },
  go: { title: "Cache de compilation de Go", detail: "Go recompile ce qui manque au build suivant." },
  nuget: { title: "Paquets NuGet", detail: ".NET restaure les paquets au build suivant." },
  temp: { title: "Fichiers temporaires", detail: "Ceux de plus de 7 jours. Les plus récents restent : un programme ouvert peut encore s’en servir." },
  "crash-dumps": { title: "Copies de plantage", detail: "La mémoire de programmes au moment où ils ont planté. Elles ne servent qu’à envoyer un rapport à leur éditeur." },
  "error-reports": { title: "Rapports d’erreurs de Windows", detail: "Rapports déjà envoyés à Microsoft, ou en attente d’envoi." },
  squirrel: { title: "Restes d’installation", detail: "Fichiers laissés par les installateurs Squirrel, ceux de Discord ou de GitHub Desktop par exemple." },
  updaters: { title: "Installateurs de mises à jour", detail: "Les applications Electron gardent l’installateur de leur dernière mise à jour, déjà appliquée." },
  "recycle-bin": { title: "Corbeille", detail: "Ce que vous avez supprimé, sur tous les disques. La vider est définitif." },
};

function spotInfo(id) {
  return SPOTS[id] || { title: id, detail: "" };
}

const code = (text) => `<code>${T.escape(text)}</code>`;

/* Ce qu'est chaque gros fichier, et comment en rendre la place. */
function imageInfo(item) {
  const name = T.escape(item.name);
  switch (item.kind) {
    case "wsl":
      return {
        icon: "layers",
        title: `WSL${NB}: ${item.name}`,
        detail: `Le disque virtuel de la distribution. Il grossit avec ce qu’on y installe, et ne rend pas la place libérée à l’intérieur. ${code(`wsl --manage ${item.name} --set-sparse true`)} la lui fait rendre à l’avenir.`,
      };
    case "docker":
      return {
        icon: "layers",
        title: `Docker${NB}: ${item.name}`,
        detail: `Images, conteneurs et cache de build de Docker. ${code("docker system prune")} retire ce qui ne sert plus ; le disque virtuel ne rétrécit qu’après un compactage.`,
      };
    case "android":
      return {
        icon: "monitor",
        title: `Émulateur Android${NB}: ${item.name}`,
        detail: "Disque, instantanés et mémoire sauvegardée de l’émulateur. Le gestionnaire d’appareils d’Android Studio l’efface ou le supprime.",
      };
    case "play-games":
      return {
        icon: "layers",
        title: "Google Play Jeux",
        detail: "Les jeux Android installés. Le fichier annonce bien plus qu’il n’occupe : seule la place occupée compte ici.",
      };
    case "claude-vm":
      return {
        icon: "layers",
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
        detail: "Le prolongement de la mémoire sur le disque. Windows en règle la taille : mieux vaut le laisser.",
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

function meter(used, total, tone) {
  const share = Math.min(100, (used / Math.max(1, total)) * 100);
  return `<div class="meter${tone ? ` ${tone}` : ""}" role="img" aria-label="${percent(share)} occupés"><div class="meter-fill" style="width:${share}%"></div></div>`;
}

/* Pendant une boîte de dialogue ou un menu, la page ne se redessine pas. */
function interacting() {
  return Boolean(document.querySelector(".backdrop, .popover"));
}

function demoNote(demo) {
  return demo
    ? `<section class="card"><div class="st-note">${T.icon("info", 16)}<span>Mode démonstration${NB}: les mesures sont fictives, et rien n’est supprimé du disque.</span></div></section>`
    : "";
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

/* --- Page : l'espace disque -------------------------------------------- */

function volumeRow(volume) {
  const tone = volumeTone(volume);
  const name = T.escape(volumeName(volume));
  return `
    <div class="st-volume">
      <span class="st-glyph">${T.icon("hardDrive", 15)}</span>
      <div class="st-min">
        <div class="st-volume-head">
          <span class="name medium" title="${name}">${name}</span>
          <span class="spacer"></span>
          <span class="st-volume-free${tone ? ` ${tone}` : ""}">${bytes(volume.free)} libres sur ${bytes(volume.total)}</span>
        </div>
        ${meter(volume.total - volume.free, volume.total, tone)}
      </div>
    </div>`;
}

function spotRow(spot) {
  const info = spotInfo(spot.id);
  const empty = spot.bytes <= 0;
  return `
    <div class="st-spot${empty ? " empty-spot" : ""}" data-id="${T.escape(spot.id)}">
      <div class="st-min">
        <div class="st-spot-title">${T.escape(info.title)}</div>
        <div class="st-detail">${T.escape(info.detail)}</div>
      </div>
      <div class="st-size${empty ? " muted" : ""}">${empty ? "vide" : bytes(spot.bytes)}</div>
      ${empty ? "<span></span>" : `<button class="btn" type="button" data-clear="${T.escape(spot.id)}">Vider</button>`}
    </div>`;
}

function imageRow(item, index) {
  const info = imageInfo(item);
  const title = T.escape(info.title);
  const sparse = item.apparent > item.bytes * 1.5;
  return `
    <div class="st-image" data-index="${index}">
      <span class="st-glyph">${T.icon(info.icon, 15)}</span>
      <div class="st-min">
        <div class="name medium block" title="${title}">${title}</div>
        <div class="st-detail">${info.detail}</div>
        <div class="path" title="${T.escape(item.path)}">${T.escape(item.path)}</div>
      </div>
      <div class="st-size">${bytes(item.bytes)}${sparse ? `<div class="st-size-note">${bytes(item.apparent)} annoncés</div>` : ""}</div>
      <button class="btn-icon" type="button" data-reveal aria-label="Ouvrir l’emplacement" title="Ouvrir l’emplacement">${T.icon("folder", 16)}</button>
    </div>`;
}

function progressText(state) {
  return `${countOf(state.files || 0, "fichier mesuré", "fichiers mesurés")}, ${bytes(state.bytes || 0)}`;
}

async function clearSpot(request, spot, done) {
  const info = spotInfo(spot.id);
  const body = spot.id === "recycle-bin"
    ? `${countOf(spot.files, "élément", "éléments")} de la corbeille, ${bytes(spot.bytes)}, seront supprimés définitivement, sur tous les disques.`
    : `${bytes(spot.bytes)} seront libérés.\n\n${info.detail}`;
  const confirmed = await T.confirm(`Vider «${NB}${info.title}${NB}»${NB}?`, body, "Vider");
  if (!confirmed) return;
  try {
    const result = await request("spots.clear", { id: spot.id });
    T.toast(`${bytes(result.freed)} libérés.`, "success");
    if (result.left > 0 && result.leftFiles > 0) {
      T.toast(`${bytes(result.left)} restent en place${NB}: des fichiers sont ouverts par un programme.`, "info");
    }
  } catch (error) {
    T.toast(sentence(error.message), "error");
  }
  done();
}

async function renderOverview(root, ctx) {
  let data = null;

  async function load() {
    data = await ctx.request("overview");
  }

  function spotsSection() {
    const { spots, job } = data;
    if (!spots) {
      return `
        <div class="st-progress">
          <span class="st-glyph">${T.icon("search", 15)}</span>
          <div class="st-min"><div class="st-progress-title">Mesure en cours</div><div class="st-sub" id="spot-progress">${progressText(job)}</div></div>
          <span></span>
        </div>`;
    }
    if (!spots.length) {
      return `<div class="empty">${T.icon("check", 26)}Rien à vider sur cet ordinateur.</div>`;
    }
    return GROUPS.map((group) => {
      const rows = spots.filter((spot) => spot.group === group.id);
      if (!rows.length) return "";
      rows.sort((a, b) => b.bytes - a.bytes);
      return `<div class="st-group"><div class="st-group-title">${T.escape(group.title)}</div>${rows.map(spotRow).join("")}</div>`;
    }).join("");
  }

  function draw() {
    const { volumes, images, spots, job } = data;
    const reclaimable = (spots || []).reduce((total, spot) => total + spot.bytes, 0);
    const sub = job.running
      ? `Mesure en cours`
      : spots ? `${bytes(reclaimable)} récupérables` : "";

    root.innerHTML = pageHead("Espace disque",
      "La place libre sur chaque disque, ce qui se vide sans rien perdre, et les gros fichiers qu’on ne soupçonne pas.",
      `<button class="btn" id="measure" type="button"${job.running ? " disabled" : ""}>${T.icon("refresh", 15)}Mesurer de nouveau</button>`) + `
      <div class="stack">
        ${demoNote(data.demo)}
        <section class="card">
          <div class="card-head"><div class="card-title">Disques</div></div>
          <div class="st-volumes">${volumes.map(volumeRow).join("")}</div>
        </section>
        <section class="card">
          <div class="card-head"><div class="card-title">À vider sans perte</div><div class="spacer"></div><div class="card-sub" id="spot-sub">${sub}</div></div>
          ${spotsSection()}
        </section>
        <section class="card">
          <div class="card-head"><div class="card-title">Disques virtuels et fichiers du système</div><div class="spacer"></div><div class="card-sub">Ils se gèrent chacun à leur façon</div></div>
          ${images.length
            ? `<div>${images.map(imageRow).join("")}</div>`
            : `<div class="empty">${T.icon("check", 26)}Aucun disque virtuel sur cet ordinateur.</div>`}
        </section>
      </div>`;

    root.querySelector("#measure").addEventListener("click", safely(async () => {
      await ctx.request("spots.scan");
      await load();
      draw();
    }));
    root.querySelectorAll("[data-clear]").forEach((button) => button.addEventListener("click", () => {
      const spot = spots.find((candidate) => candidate.id === button.dataset.clear);
      clearSpot(ctx.request, spot, safely(async () => { await load(); draw(); }));
    }));
    root.querySelectorAll(".st-spot[data-id]").forEach((row) => {
      const spot = (spots || []).find((candidate) => candidate.id === row.dataset.id);
      if (!spot || !spot.paths.length) return;
      T.tip(row.querySelector(".st-spot-title"), `<div class="tooltip-title">Emplacement${spot.paths.length > 1 ? "s" : ""}</div>${spot.paths.map((path) => `<div class="tooltip-row">${T.escape(path)}</div>`).join("")}`);
    });
    root.querySelectorAll(".st-image").forEach((row) => {
      const item = images[Number(row.dataset.index)];
      row.querySelector("[data-reveal]").addEventListener("click", () => reveal(ctx.request, item.path));
    });
  }

  await load();
  if (!data.spots && !data.job.running) {
    await ctx.request("spots.scan");
    await load();
  }
  draw();

  ctx.on("storage.progress", (event) => {
    if (event.job !== "spots") return;
    const node = root.querySelector("#spot-progress");
    if (node) node.textContent = progressText(event);
  });
  ctx.on("storage.changed", safely(async (event) => {
    if (event.job !== "spots" || interacting()) return;
    await load();
    draw();
  }));
  ctx.every(30, safely(async () => {
    if (interacting()) return;
    await load();
    draw();
  }));
}

/* --- Page : les projets ------------------------------------------------ */

/* Inactif depuis plus d'un mois. */
const IDLE_MS = 30 * 86400000;

function relativePath(project) {
  const root = project.root.replace(/\\$/, "");
  return project.path.toLowerCase().startsWith(`${root.toLowerCase()}\\`)
    ? project.path.slice(root.length + 1)
    : project.path;
}

function projectRow(project, selected) {
  const name = T.escape(project.name);
  const idle = project.active && Date.now() - project.active > IDLE_MS;
  const chips = project.artifacts.map((artifact) => `
    <span class="st-chip" title="${T.escape(artifact.path)}"><span class="kind">${T.escape(artifact.kind)}</span><span class="size">${bytes(artifact.bytes)}</span></span>`).join("");
  return `
    <div class="st-row${selected ? " selected" : ""}" data-path="${T.escape(project.path)}">
      <input class="st-check" type="checkbox" ${selected ? "checked" : ""} aria-label="Sélectionner ${name}" />
      <div class="st-min">
        <div class="st-row-title"><span class="name medium" title="${name}">${name}</span>${idle ? '<span class="badge mini">inactif</span>' : ""}</div>
        ${relativePath(project) === project.name ? "" : `<div class="st-sub" title="${T.escape(project.path)}">${T.escape(relativePath(project))}</div>`}
        <div class="st-chips">${chips}${project.active ? `<span class="st-when">modifié ${ago(project.active)}</span>` : ""}</div>
      </div>
      <div class="st-size">${bytes(project.bytes)}</div>
      <button class="btn-icon" type="button" data-menu aria-label="Autres actions" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>`;
}

function confirmClean(request, chosen, done) {
  const paths = chosen.flatMap((project) => project.artifacts.map((artifact) => artifact.path));
  const total = chosen.reduce((sum, project) => sum + project.bytes, 0);
  const shown = paths.slice(0, 6);
  const many = paths.length > 1;

  T.dialog({
    title: `Supprimer ${many ? `${paths.length}${NB}dossiers` : "ce dossier"} de build${NB}?`,
    build(body) {
      body.innerHTML = `
        <div style="color:var(--text-2)">
          <p style="margin:0 0 8px">${bytes(total)} seront libérés. ${many ? "Ils se recréent" : "Il se recrée"} à la prochaine installation ou compilation (${code("npm install")}, ${code("cargo build")}), qui sera plus longue que d’habitude.</p>
        </div>
        ${shown.map((path) => `<div class="path" title="${T.escape(path)}">${T.escape(path)}</div>`).join("")}
        ${paths.length > shown.length ? `<div class="st-sub" style="margin-top:6px">et ${paths.length - shown.length}${NB}autre${paths.length - shown.length > 1 ? "s" : ""}</div>` : ""}`;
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

function editRoots(request, roots, done) {
  T.dialog({
    title: "Ajouter un dossier de projets",
    build(body) {
      body.innerHTML = `
        <div class="field" style="margin:0">
          <label class="field-label" for="root-path">Dossier</label>
          <input class="input" id="root-path" placeholder="D:\\dev" spellcheck="false" />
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
          const value = input.value.trim();
          if (!value) {
            input.classList.add("invalid");
            return;
          }
          try {
            await request("projects.roots", { roots: [...roots, value] });
            close();
            done();
          } catch (error) {
            input.classList.add("invalid");
            T.toast(sentence(error.message), "error");
          }
        },
      },
    ],
  });
}

async function renderProjects(root, ctx) {
  let data = null;
  const selected = new Set();

  root.innerHTML = pageHead("Projets",
    `Les dossiers que l’installation ou la compilation recrée${NB}: ${code("node_modules")}, ${code(".next")}, ${code("target")}. Un dossier n’est proposé que si le fichier de son projet est à côté, et jamais s’il contient un fichier suivi par Git.`,
    '<button class="btn btn-primary" id="scan" type="button"></button>') + `
    <div class="stack">
      <div id="demo"></div>
      <section class="card" id="results"></section>
      <section class="card" id="roots"></section>
      <div id="excluded"></div>
    </div>`;

  const scanButton = root.querySelector("#scan");
  scanButton.addEventListener("click", safely(async () => {
    try {
      await ctx.request("projects.scan");
    } catch (error) {
      T.toast(sentence(error.message), "error");
    }
    await refresh();
  }));

  function projectMenu(anchor, project) {
    T.popover(anchor, [
      { label: "Ouvrir le dossier", icon: "folder", action: () => reveal(ctx.request, project.path) },
      "separator",
      {
        label: "Ne plus proposer ce projet",
        icon: "eyeOff",
        action: safely(async () => {
          try {
            await ctx.request("projects.exclude", { path: project.path, excluded: true });
            selected.delete(project.path);
            T.toast(`${project.name} n’est plus proposé.`, "success");
          } catch (error) {
            T.toast(sentence(error.message), "error");
          }
          await refresh();
        }),
      },
    ]);
  }

  function drawResults() {
    const card = root.querySelector("#results");
    const { job, projects } = data;

    if (job.running) {
      card.innerHTML = `
        <div class="card-head"><div class="card-title">Dossiers de build</div></div>
        <div class="st-progress">
          <span class="st-glyph">${T.icon("search", 15)}</span>
          <div class="st-min"><div class="st-progress-title">Analyse en cours</div><div class="st-sub" id="project-progress">${progressText(job)}</div></div>
          <span></span>
        </div>`;
      return;
    }
    if (!projects) {
      card.innerHTML = `
        <div class="card-head"><div class="card-title">Dossiers de build</div></div>
        <div class="empty">${T.icon("package", 26)}Aucune analyse pour l’instant. « Analyser » cherche les dossiers de build sous les dossiers de projets ci-dessous.</div>`;
      return;
    }
    if (!projects.length) {
      card.innerHTML = `
        <div class="card-head"><div class="card-title">Dossiers de build</div></div>
        <div class="empty">${T.icon("check", 26)}Aucun dossier de build à supprimer.</div>`;
      return;
    }

    for (const path of [...selected]) {
      if (!projects.some((project) => project.path === path)) selected.delete(path);
    }
    const total = projects.reduce((sum, project) => sum + project.bytes, 0);
    const chosen = projects.filter((project) => selected.has(project.path));
    const chosenBytes = chosen.reduce((sum, project) => sum + project.bytes, 0);
    const idle = projects.filter((project) => project.active && Date.now() - project.active > IDLE_MS);
    const all = chosen.length === projects.length;

    card.innerHTML = `
      <div class="card-head">
        <div class="card-title">Dossiers de build</div>
        <div class="card-sub">${countOf(projects.length, "projet", "projets")}, ${bytes(total)}</div>
      </div>
      <div class="st-actions" style="margin-bottom:10px">
        ${idle.length ? `<button class="btn btn-ghost" id="idle" type="button">Sélectionner les inactifs (${idle.length})</button>` : ""}
        <span style="flex:1"></span>
        <button class="btn btn-danger" id="clean" type="button"${chosen.length ? "" : " disabled"}>${T.icon("trash", 15)}${chosen.length ? `Supprimer ${bytes(chosenBytes)}` : "Supprimer"}</button>
      </div>
      <div class="st-table">
        <div class="st-row head">
          <input class="st-check" type="checkbox" id="all" ${all ? "checked" : ""} aria-label="Tout sélectionner" />
          <span>Projet</span><span class="st-size">Taille</span><span></span>
        </div>
        ${projects.map((project) => projectRow(project, selected.has(project.path))).join("")}
      </div>`;

    card.querySelector("#all").addEventListener("change", (event) => {
      selected.clear();
      if (event.target.checked) projects.forEach((project) => selected.add(project.path));
      drawResults();
    });
    card.querySelector("#idle")?.addEventListener("click", () => {
      idle.forEach((project) => selected.add(project.path));
      drawResults();
    });
    card.querySelector("#clean").addEventListener("click", () => confirmClean(ctx.request, chosen, safely(async () => {
      selected.clear();
      await refresh();
    })));
    card.querySelectorAll(".st-row[data-path]").forEach((row) => {
      const project = projects.find((candidate) => candidate.path === row.dataset.path);
      row.querySelector(".st-check").addEventListener("change", (event) => {
        if (event.target.checked) selected.add(project.path);
        else selected.delete(project.path);
        drawResults();
      });
      row.querySelector("[data-menu]").addEventListener("click", (event) => projectMenu(event.currentTarget, project));
    });
  }

  function drawRoots() {
    const card = root.querySelector("#roots");
    card.innerHTML = `
      <div class="card-head">
        <div class="card-title">Dossiers de projets</div>
        <div class="spacer"></div>
        <button class="btn" id="add-root" type="button">${T.icon("plus", 15)}Ajouter un dossier</button>
      </div>
      ${data.roots.length
        ? `<div class="st-roots">${data.roots.map((path, index) => `
            <div class="st-root">
              ${T.icon("folder", 16)}
              <div class="path" title="${T.escape(path)}">${T.escape(path)}</div>
              <button class="btn-icon" type="button" data-remove="${index}" aria-label="Retirer ce dossier" title="Retirer ce dossier">${T.icon("x", 15)}</button>
            </div>`).join("")}</div>`
        : `<div class="empty">${T.icon("folder", 26)}Aucun dossier. Ajoutez celui où vous rangez vos projets.</div>`}`;

    card.querySelector("#add-root").addEventListener("click", () => editRoots(ctx.request, data.roots, safely(refresh)));
    card.querySelectorAll("[data-remove]").forEach((button) => button.addEventListener("click", safely(async () => {
      const roots = data.roots.filter((_, index) => index !== Number(button.dataset.remove));
      try {
        await ctx.request("projects.roots", { roots });
      } catch (error) {
        T.toast(sentence(error.message), "error");
      }
      await refresh();
    })));
  }

  function drawExcluded() {
    const host = root.querySelector("#excluded");
    if (!data.excluded.length) {
      host.innerHTML = "";
      return;
    }
    host.innerHTML = `
      <section class="card">
        <div class="card-head"><div class="card-title">Projets ignorés</div><div class="spacer"></div><div class="card-sub">Jamais analysés</div></div>
        <div class="st-roots">${data.excluded.map((path, index) => `
          <div class="st-root" style="grid-template-columns:18px minmax(0, 1fr) auto">
            ${T.icon("eyeOff", 16)}
            <div class="path" title="${T.escape(path)}">${T.escape(path)}</div>
            <button class="btn" type="button" data-restore="${index}">Proposer de nouveau</button>
          </div>`).join("")}</div>
      </section>`;
    host.querySelectorAll("[data-restore]").forEach((button) => button.addEventListener("click", safely(async () => {
      const path = data.excluded[Number(button.dataset.restore)];
      try {
        await ctx.request("projects.exclude", { path, excluded: false });
        T.toast("Ce projet reviendra à la prochaine analyse.", "success");
      } catch (error) {
        T.toast(sentence(error.message), "error");
      }
      await refresh();
    })));
  }

  function draw() {
    root.querySelector("#demo").innerHTML = demoNote(data.demo);
    scanButton.disabled = data.job.running || !data.roots.length;
    scanButton.innerHTML = `${T.icon("refresh", 15)}${data.job.running ? "Analyse en cours" : "Analyser"}`;
    drawResults();
    drawRoots();
    drawExcluded();
  }

  async function refresh() {
    data = await ctx.request("projects");
    draw();
  }

  await refresh();
  ctx.on("storage.progress", (event) => {
    if (event.job !== "projects") return;
    const node = root.querySelector("#project-progress");
    if (node) node.textContent = progressText(event);
  });
  ctx.on("storage.changed", safely(async (event) => {
    if (event.job !== "projects" || interacting()) return;
    await refresh();
  }));
}

/* --- Page : les dossiers lourds ---------------------------------------- */

/* Le chemin découpé en étapes, de la racine de l'analyse au dossier vu. */
function crumbs(rootPath, path) {
  const steps = [{ label: rootPath, path: rootPath }];
  if (!path.toLowerCase().startsWith(rootPath.toLowerCase())) return steps;
  const rest = path.slice(rootPath.length).replace(/^\\/, "");
  let current = rootPath.replace(/\\$/, "");
  for (const part of rest.split("\\").filter(Boolean)) {
    current = `${current}\\${part}`;
    steps.push({ label: part, path: current });
  }
  return steps;
}

function entryRow(entry, view, largest) {
  const share = (entry.bytes / Math.max(1, view.bytes)) * 100;
  const label = entry.kind === "rest"
    ? (entry.count ? `${countOf(entry.count, "autre élément", "autres éléments")}` : "Le reste")
    : entry.name;
  const icon = entry.kind === "dir" ? "folder" : entry.kind === "file" ? "file" : "layers";
  const name = T.escape(label);
  return `
    <div class="st-entry${entry.kind === "dir" ? " clickable" : ""}${entry.kind === "rest" ? " rest" : ""}" data-path="${T.escape(entry.path)}" data-kind="${entry.kind}">
      <span class="st-glyph">${T.icon(icon, 14)}</span>
      <span class="name${entry.kind === "dir" ? " medium" : ""}" title="${name}">${name}</span>
      <div class="rank-track"><div class="rank-bar" style="width:${(entry.bytes / Math.max(1, largest)) * 100}%"></div></div>
      <span class="st-size">${bytes(entry.bytes)}</span>
      <span class="st-share">${percent(share)}</span>
      ${entry.kind === "rest" ? "<span></span>" : `<button class="btn-icon" type="button" data-reveal aria-label="Ouvrir l’emplacement" title="Ouvrir l’emplacement">${T.icon("folder", 15)}</button>`}
    </div>`;
}

function askFolder(done) {
  T.dialog({
    title: "Analyser un dossier",
    build(body) {
      body.innerHTML = `
        <div class="field" style="margin:0">
          <label class="field-label" for="explore-path">Dossier</label>
          <input class="input" id="explore-path" placeholder="C:\\Users" spellcheck="false" />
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

async function renderExplore(root, ctx) {
  let data = null;
  let path = ctx.params.path || null;
  let target = null;

  async function load() {
    data = await ctx.request("explore", path ? { path } : {});
    const result = data.result;
    if (!target) target = result.root || (data.volumes[0] && data.volumes[0].root) || "C:\\";
  }

  async function scan(folder) {
    try {
      await ctx.request("explore.scan", { root: folder });
      target = folder;
      path = null;
      await load();
      draw();
      return true;
    } catch (error) {
      T.toast(sentence(error.message), "error");
      return false;
    }
  }

  function body() {
    const { job, result } = data;
    if (job.running) {
      return `
        <section class="card">
          <div class="st-progress">
            <span class="st-glyph">${T.icon("search", 15)}</span>
            <div class="st-min">
              <div class="st-progress-title name block" title="${T.escape(job.subject)}">Analyse de ${T.escape(job.subject)}</div>
              <div class="st-sub" id="explore-progress">${progressText(job)}</div>
            </div>
            <button class="btn" id="cancel" type="button">Annuler</button>
          </div>
        </section>`;
    }
    const view = result.view;
    if (!view) {
      return `
        <section class="card">
          <div class="empty">${T.icon("hardDrive", 26)}Choisissez un disque, puis « Analyser ». Un disque entier se mesure en une à quelques minutes.</div>
        </section>`;
    }

    const largest = Math.max(1, ...view.entries.map((entry) => entry.bytes));
    const steps = crumbs(result.root, view.path);
    return `
      <section class="card">
        <div class="card-head" style="align-items:flex-start">
          <nav class="st-crumbs" aria-label="Emplacement">${steps.map((step, index) => `
            ${index ? `<span class="chev">${T.icon("chevronRight", 13)}</span>` : ""}
            <button class="st-crumb" type="button" data-crumb="${T.escape(step.path)}" title="${T.escape(step.path)}"${index === steps.length - 1 ? ' aria-current="page"' : ""}>${T.escape(step.label)}</button>`).join("")}
          </nav>
          <div class="card-sub" style="padding-top:5px;white-space:nowrap">analysé ${ago(result.finished)}</div>
        </div>
        <div class="st-total">
          <div class="hero" style="font-size:34px">${bytesHtml(view.bytes)}</div>
          <div class="stat-note" style="margin:0">${countOf(view.files, "fichier", "fichiers")}</div>
        </div>
        ${view.entries.length
          ? `<div class="st-entries">${view.entries.map((entry) => entryRow(entry, view, largest)).join("")}</div>`
          : `<div class="empty">${T.icon("folder", 26)}Ce dossier est vide.</div>`}
      </section>`;
  }

  function draw() {
    const { job, volumes, result } = data;
    const custom = target && !volumes.some((volume) => volume.root.toLowerCase() === target.toLowerCase());
    root.innerHTML = pageHead("Dossiers lourds",
      "Un disque ou un dossier mesuré en entier, puis parcouru de dossier en dossier. Seule compte la place occupée sur le disque.",
      `<div class="st-toolbar">
        <div class="segmented" id="targets">${volumes.map((volume) => `<button type="button" data-root="${T.escape(volume.root)}" aria-pressed="${!custom && volume.root.toLowerCase() === target.toLowerCase()}" title="${T.escape(volumeName(volume))}">${T.escape(volume.root.slice(0, 2))}</button>`).join("")}</div>
        <button class="btn" id="other" type="button">${T.icon("folder", 15)}Autre dossier</button>
        <button class="btn btn-primary" id="scan" type="button"${job.running ? " disabled" : ""}>${T.icon("refresh", 15)}${result.root && result.root.toLowerCase() === target.toLowerCase() ? "Analyser de nouveau" : "Analyser"}</button>
      </div>`) + `
      <div class="stack">
        ${demoNote(data.demo)}
        ${body()}
      </div>`;

    root.querySelectorAll("#targets button").forEach((button) => button.addEventListener("click", safely(async () => {
      target = button.dataset.root;
      if (data.result.root && data.result.root.toLowerCase() === target.toLowerCase()) {
        path = null;
        await load();
      }
      draw();
    })));
    root.querySelector("#other").addEventListener("click", () => askFolder(scan));
    root.querySelector("#scan").addEventListener("click", () => scan(target));
    root.querySelector("#cancel")?.addEventListener("click", safely(async () => {
      await ctx.request("explore.cancel");
    }));
    root.querySelectorAll("[data-crumb]").forEach((button) => button.addEventListener("click", safely(async () => {
      if (button.getAttribute("aria-current")) return;
      path = button.dataset.crumb;
      await load();
      draw();
    })));
    root.querySelectorAll(".st-entry").forEach((row) => {
      const revealButton = row.querySelector("[data-reveal]");
      if (revealButton) {
        revealButton.addEventListener("click", (event) => {
          event.stopPropagation();
          reveal(ctx.request, row.dataset.path);
        });
      }
      if (row.dataset.kind === "dir") {
        row.addEventListener("click", safely(async () => {
          path = row.dataset.path;
          await load();
          draw();
        }));
      }
    });
  }

  await load();
  draw();

  ctx.on("storage.progress", (event) => {
    if (event.job !== "explore") return;
    const node = root.querySelector("#explore-progress");
    if (node) node.textContent = progressText(event);
  });
  ctx.on("storage.changed", safely(async (event) => {
    if (event.job !== "explore" || interacting()) return;
    path = null;
    await load();
    draw();
  }));
}

/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: MODULE,
  name: "Stockage",
  icon: "hardDrive",
  description: "Ce qui remplit le disque, et ce qui peut partir sans rien perdre.",
  pages: [
    { id: "overview", title: "Espace disque", icon: "hardDrive", render: renderOverview },
    { id: "projects", title: "Projets", icon: "package", render: renderProjects },
    { id: "explore", title: "Dossiers lourds", icon: "folder", render: renderExplore },
  ],
});

/* --- Widgets ----------------------------------------------------------- */

T.widget({
  id: "storage.volumes",
  module: MODULE,
  title: "Espace disque",
  description: "La place libre sur chaque disque.",
  icon: "hardDrive",
  sizes: ["m", "s"],
  refresh: 60,
  async render(el, ctx) {
    const { volumes } = await ctx.request("volumes");
    if (!volumes.length) {
      el.innerHTML = `<div class="empty">${T.icon("hardDrive", 24)}Aucun disque</div>`;
      return;
    }

    if (ctx.size === "s") {
      const volume = volumes[0];
      const tone = volumeTone(volume);
      const name = T.escape(volumeName(volume));
      el.innerHTML = `
        <div class="w-hero" style="font-size:30px">${bytesHtml(volume.free)}</div>
        <div class="w-sub name block" title="${name}">libres sur ${T.escape(volume.root.slice(0, 2))}</div>
        <div class="w-foot" style="padding-top:10px">${meter(volume.total - volume.free, volume.total, tone)}</div>`;
      el.querySelector(".w-hero").addEventListener("click", () => ctx.open("storage/overview"));
      return;
    }

    fitRows(el, volumes, (volume) => {
      const tone = volumeTone(volume);
      const name = T.escape(volumeName(volume));
      return `
        <div class="st-w-volume">
          <div class="st-w-volume-head"><span class="name" title="${name}">${name}</span><span class="spacer"></span><span class="free${tone ? ` ${tone}` : ""}">${bytes(volume.free)} libres</span></div>
          ${meter(volume.total - volume.free, volume.total, tone)}
        </div>`;
    }, { gap: 12 });
    el.querySelectorAll(".st-w-volume").forEach((row) => row.addEventListener("click", () => ctx.open("storage/overview")));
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
    let data = await ctx.request("overview");
    if (!data.spots && !data.job.running) {
      await ctx.request("spots.scan");
      data = await ctx.request("overview");
    }
    if (!data.spots) {
      el.innerHTML = `<div class="empty">${T.icon("search", 24)}Mesure en cours</div>`;
      return;
    }
    const spots = data.spots.filter((spot) => spot.bytes > 0).sort((a, b) => b.bytes - a.bytes);
    if (!spots.length) {
      el.innerHTML = `<div class="empty">${T.icon("check", 24)}Rien à vider</div>`;
      return;
    }
    const total = spots.reduce((sum, spot) => sum + spot.bytes, 0);
    const max = spots[0].bytes;
    el.innerHTML = `
      <div class="w-hero" style="font-size:28px">${bytesHtml(total)}</div>
      <div class="w-sub">récupérables sans rien perdre</div>
      <div id="rows" style="margin-top:10px;flex:1;min-height:0;display:flex;flex-direction:column"></div>`;
    const rows = el.querySelector("#rows");
    fitRows(rows, spots, (spot) => {
      const title = T.escape(spotInfo(spot.id).title);
      return `<div class="w-row"><span class="st-glyph" style="width:20px;height:20px">${T.icon("trash", 12)}</span><span class="name" title="${title}">${title}</span><span class="value">${bytes(spot.bytes)}</span>
        <span></span><div class="bar" style="width:${(spot.bytes / max) * 100}%"></div></div>`;
    }, { gap: 8, listClass: "st-w-list" });
    rows.querySelectorAll(".w-row").forEach((row) => row.addEventListener("click", () => ctx.open("storage/overview")));
  },
});
