/* --- Lanceur plein écran : données -------------------------------------- */

/*
  Ctrl + Alt + G pose un voile sur l'écran et ouvre la bibliothèque
  par-dessus (maquette validée : atelier-dev/prototypes/lanceur.html).
  Trois affichages, au choix dans Jeux › Réglages :
  - Liste : les noms en colonne, la sélection est une goutte qui glisse et
    d'où sortent les boutons de lancement ; la bannière remplit l'écran ;
  - Grille : toutes les jaquettes, filtres par launcher ;
  - Carrousel : une grande bannière, une rangée de cartes dessous.
*/

const LAUNCHER_MODES = [
  { id: "list", label: "Liste", icon: "layers" },
  { id: "grid", label: "Grille", icon: "grid" },
  { id: "carousel", label: "Carrousel", icon: "image" },
];

/* Ce que le lanceur sait de la bibliothèque, relu à chaque ouverture. */
function launcherState() {
  return { mode: "list", filter: "all", query: "", selected: null, games: [], played: {}, time: {}, icons: {} };
}

async function loadLauncher(state, request) {
  const [library, time, settings, icons] = await Promise.all([
    request("library"),
    request("time", { days: 7 }).catch(() => ({ games: {} })),
    request("settings"),
    request("launcher.icons").catch(() => ({})),
  ]);
  // Ce qui se lance d'ici : installé, sur un disque branché.
  state.games = library.games.filter((entry) => entry.installed !== false && !entry.offline);
  state.played = library.played || {};
  state.time = time?.games || {};
  state.icons = icons || {};
  if (!state.loaded) state.mode = settings.overlay || "list";
  state.loaded = true;
}

/* Favoris d'abord, puis la dernière partie, puis le nom. */
function launcherVisible(state) {
  const query = state.query.trim().toLowerCase();
  return state.games
    .filter((entry) => state.filter === "all"
      || (state.filter === "fav" ? entry.favorite
        : state.filter === "none" ? !hasLauncher(entry) : (entry.launcher || entry.launcherName) === state.filter))
    .filter((entry) => !query || entry.name.toLowerCase().includes(query))
    .sort((a, b) => (b.favorite - a.favorite)
      || ((state.played[b.id] || 0) - (state.played[a.id] || 0))
      || a.name.localeCompare(b.name, "fr"));
}

/* Les filtres : tout, favoris, chaque launcher présent, sans launcher. */
function launcherChips(state) {
  const counts = new Map();
  let none = 0;
  for (const entry of state.games) {
    if (!hasLauncher(entry)) { none += 1; continue; }
    const key = entry.launcher || entry.launcherName;
    const chip = counts.get(key) || { id: key, label: entry.launcherName || key, count: 0 };
    chip.count += 1;
    counts.set(key, chip);
  }
  return [
    { id: "all", label: "Tout", count: state.games.length },
    { id: "fav", label: "Favoris", count: state.games.filter((entry) => entry.favorite).length },
    ...[...counts.values()].sort((a, b) => b.count - a.count),
    ...(none ? [{ id: "none", label: "Sans launcher", count: none }] : []),
  ];
}

/* Le logo du jeu, sinon son nom en grand. */
function logoHtml(entry) {
  return entry.art?.logo
    ? artImg(entry.art.logo, "gl-logo", ` alt="${esc(entry.name)}"`)
    : `<span class="gl-logo as-text">${esc(entry.name)}</span>`;
}

/* La petite icône d'une ligne : celle du programme, sinon la jaquette. */
function smallIconHtml(entry) {
  return entry.art?.icon ? artImg(entry.art.icon, "gl-ic") : `<span class="gl-ic gl-ic-made">${coverHtml(entry)}</span>`;
}

function launcherIconHtml(state, entry, cls) {
  const icon = entry.launcher && state.icons[entry.launcher];
  return icon ? `<img class="${cls}" src="${icon}" alt="">` : "";
}

/* Le bouton principal passe par le launcher ; l'éclair lance le jeu seul. */
function launchButtonsHtml(state, entry, { goo = false } = {}) {
  const via = usesLauncher(entry);
  const attrs = goo ? ' data-goo data-goo-fade="1"' : "";
  const icon = via ? launcherIconHtml(state, entry, "gl-go-ic") : "";
  const label = via ? `Lancer via ${entry.launcherName || "le launcher"}` : "Lancer";
  return `<button class="gl-go${icon ? "" : " plain"}" type="button"${attrs} data-launch="${esc(entry.id)}" title="${esc(label)}">${icon || T.icon("play", 14)}<span class="gl-go-text">${esc(label)}</span></button>${hasLauncher(entry) && entry.direct ? `<button class="gl-dir" type="button"${attrs} data-direct="${esc(entry.id)}" title="Lancer le jeu sans le launcher (Maj + Entrée)" aria-label="Lancer le jeu sans le launcher">${T.icon("bolt", 18)}</button>` : ""}`;
}

const minutes = (seconds) => (seconds >= 60 ? T.duration(seconds) : `0${NB}min`);
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/* Temps du jour, de la semaine et dernière partie ; la part du launcher. */
function statsHtml(state, entry) {
  const time = state.time[entry.id] || {};
  const today = time.today || { game: 0, launcher: 0, total: 0 };
  const week = time.period || { total: 0 };
  const total = today.game + today.launcher;
  const played = state.played[entry.id];
  const last = played
    ? `<b>${esc(T.capitalize(lastPlayed(played).replace(/^Dernière partie /, "")))}</b><span>dernière partie</span>`
    : "<b>Jamais</b><span>lancé depuis Atelier</span>";
  return `<div class="gl-stats"><div><b>${minutes(today.total)}</b><span>aujourd’hui</span></div><div><b>${minutes(week.total)}</b><span>cette semaine</span></div><div>${last}</div></div>
    ${total && hasLauncher(entry) && today.launcher ? `<div class="gl-split"><i style="width:${(today.game / total) * 100}%"></i><i style="width:${(today.launcher / total) * 100}%"></i></div>
    <div class="gl-split-legend"><span class="game">Jeu ${T.duration(today.game)}</span><span class="via">${esc(entry.launcherName || "Launcher")} ${T.duration(today.launcher)}</span></div>` : ""}`;
}

function pathHtml(entry) {
  if (!hasLauncher(entry)) return `<div class="gl-path">Pas de launcher${NB}: <b>${esc(targetLabel(entry.direct))}</b></div>`;
  const alt = entry.altLaunchers?.length ? ` (ou ${esc(entry.altLaunchers.map((item) => item.name).join(", "))})` : "";
  return `<div class="gl-path">Lancé par <b>${esc(entry.launcherName || targetLabel(entry.launcherPath))}</b>${alt}.${entry.direct ? ` Jeu direct${NB}: <b>${esc(targetLabel(entry.direct))}</b>` : ""}${entry.directWarn ? `<br>${esc(entry.directWarn)}` : ""}</div>`;
}
