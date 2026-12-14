/* --- Processus : tris et lignes ---------------------------------------- */

/* Les tris du tableau et le HTML de chaque ligne (groupe, processus,
   application à traiter ou ignorée), pour la page Processus. */

const SORTS = [
  { id: "memory", label: "Mémoire", value: (group) => group.privateBytes },
  { id: "cpu", label: "Processeur", value: (group) => group.cpu },
  { id: "handles", label: "Handles", value: (group) => group.handles },
  { id: "name", label: "Nom" },
];
const HANDLES_ALERT = 50000;
const CELL = {
  memory: (value) => (value >= 1 ? bytes(value) : T.none),
  cpu: (value) => percent(value),
  handles: (value) => count(value),
};

function suspectMeta(suspect) {
  const full = `${suspect.name}${suspect.path ? ` (${suspect.path})` : ""}`;
  // Le nom de l'exécutable, s'il n'est pas déjà le titre de la ligne.
  const parts = displayName(suspect) === suspect.name
    ? []
    : [`<span class="cut" title="${esc(full)}">${esc(suspect.name)}</span>`];
  if (suspect.targets.length === 1) parts.push(`<span>PID ${suspect.targets[0].pid}</span>`);
  else if (suspect.targets.length > 1) parts.push(`<span>${suspect.targets.length}${NB}processus</span>`);
  if (suspect.started) parts.push(`<span class="cut" title="${esc(full)}">lancé il y a ${since(suspect.started)}</span>`);
  return parts.join(T.sep);
}

function suspectInner(suspect) {
  const reasons = suspect.reasons.map((reason) => {
    const info = reasonInfo(reason, suspect);
    return `<div>
      <div class="sys-reason-title ${toneText(reason.tone)}">${T.icon(toneIcon(reason.tone), 14)}<span>${esc(info.title)}</span></div>
      <div class="sys-reason-detail">${esc(info.detail)}</div>
    </div>`;
  }).join("");
  const name = esc(displayName(suspect));
  return `
    ${appIcon(suspect)}
    <div class="sys-sus-main">
      <div class="sys-sus-title"><span class="sys-sus-name" title="${name}">${name}</span>${suspect.protected ? '<span class="sys-flag">protégé</span>' : ""}</div>
      <div class="sys-meta">${suspectMeta(suspect)}</div>
      <div class="sys-reasons">${reasons}</div>
    </div>
    <div class="sys-actions">
      ${suspect.protected || !suspect.targets.length ? "" : `<button class="btn" type="button" data-stop>${T.icon("power", 15)}Arrêter</button>`}
      <button class="btn-icon" type="button" data-menu aria-label="Autres actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>`;
}

function groupRowHtml(group) {
  const multi = group.count > 1;
  const name = esc(displayName(group));
  const sub = displayName(group) === group.name ? (group.path || group.name) : group.name;
  const full = `${group.name}${group.path ? ` (${group.path})` : ""}`;
  return `<div class="sys-grp" data-key="${esc(group.key)}">
    <div class="sys-prow${multi ? " multi" : ""}"${multi ? ' role="button" tabindex="0" aria-expanded="false"' : ""}>
      <span class="sys-chev">${multi ? T.icon("chevronRight", 14) : ""}</span>
      ${appIcon(group)}
      <div class="sys-pname">
        <div class="sys-ptitle"><span class="sys-nm" title="${name}">${name}</span><span class="sys-flag" data-flag></span></div>
        <div class="sys-psub" title="${esc(full)}">${esc(sub)}</div>
      </div>
      <span class="sys-pbar"><i></i></span>
      <span class="sys-n opt" data-col="count"></span>
      <span class="sys-n" data-col="memory"></span>
      <span class="sys-n" data-col="cpu"></span>
      <span class="sys-n" data-col="handles"></span>
      <button class="btn-icon" type="button" data-group-menu aria-label="Actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>
    <div class="sys-kids"><div></div></div>
  </div>`;
}

function childRowHtml(entry) {
  const flags = [entry.windowed ? "fenêtre" : "", entry.orphan ? "resté seul" : ""].filter(Boolean).join(", ");
  return `<div class="sys-prow child" data-pid="${entry.pid}">
    <span></span><span></span>
    <div class="sys-pname">
      <div class="sys-ptitle"><span class="sys-nm">PID ${entry.pid}</span>${flags ? `<span class="sys-flag">${flags}</span>` : ""}</div>
      ${entry.started ? `<div class="sys-psub">depuis ${since(entry.started)}</div>` : ""}
    </div>
    <span class="sys-pbar gap" aria-hidden="true"></span>
    <span class="sys-n opt">${entry.threads}${NB}fils</span>
    <span class="sys-n" data-col="memory">${CELL.memory(entry.privateBytes)}</span>
    <span class="sys-n" data-col="cpu">${CELL.cpu(entry.cpu)}</span>
    <span class="sys-n${entry.handles >= HANDLES_ALERT ? " alert" : ""}" data-col="handles" title="${integer.format(entry.handles)}">${CELL.handles(entry.handles)}</span>
    <button class="btn-icon" type="button" data-process-menu aria-label="Actions sur ce processus" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
  </div>`;
}

function ignoredRowHtml(key) {
  const item = { key, name: key.split("\\").pop() };
  const name = esc(displayName(item));
  return `<div class="sys-ignored-row" data-key="${esc(key)}">
    ${appIcon(item, "md")}
    <div><span class="sys-ignored-name" title="${name}">${name}</span><span class="sys-path" title="${esc(key)}">${esc(key)}</span></div>
    <button class="btn" type="button" data-unignore>Signaler de nouveau</button>
  </div>`;
}
