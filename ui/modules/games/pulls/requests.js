/* --- Invocations : l'historique des demandes ----------------------------- */

const REQUEST_SOURCES = {
  spt: "Ancienne demande Silver Palace",
  silver_file: "Fichier local de Silver Palace",
  silvertracker: "Sauvegarde de Silver Palace",
  skport: "Connexion à SKPORT",
  gryphline: "Sauvegarde d’Endfield",
  game: "Lien trouvé dans le jeu",
  link: "Lien collé",
  "paimon.moe": "Import de paimon.moe",
  wuwatracker: "Import de WuWa Tracker",
  kuro: "Sauvegarde de Kuro",
  uigf: "Import UIGF",
  atelier: "Import d’Atelier",
};

const REQUEST_STEP = 5;

function requestResult(view, request) {
  const added = request.added ? `${units(view, request.added)} de plus` : "Rien de nouveau";
  const reason = request.error ? T.sentence(request.error) : "";
  return {
    running: "En cours",
    interrupted: "Interrompue avant la fin",
    complete: added,
    partial: `${added}, lecture incomplète. ${reason}`,
    failed: reason,
  }[request.status];
}

function drawRequests(host, view, ui) {
  if (!view.requests.length) {
    host.innerHTML = `<div class="gm-empty">Chaque récupération s’inscrira ici.</div>`;
    return;
  }
  const shown = ui.allRequests ? view.requests : view.requests.slice(0, REQUEST_STEP);
  host.innerHTML = shown.map((request) => {
    const bad = ["failed", "partial", "interrupted"].includes(request.status);
    const result = requestResult(view, request);
    return `<div class="pl-request">
      <span class="pl-request-icon${bad ? " bad" : ""}">${T.icon(bad ? "alert" : request.status === "running" ? "clock" : "check", 16)}</span>
      <div class="pl-request-text"><b title="${esc(dayTime(request.at))}">${T.capitalize(dayTime(request.at))}</b><small title="${esc(REQUEST_SOURCES[request.source] || request.source)}">${REQUEST_SOURCES[request.source] || esc(request.source)}</small></div>
      <span class="pl-request-result" title="${esc(result)}">${esc(result)}</span>
      <span class="pl-request-actions">${request.hasLink ? `
        <button class="btn-icon" type="button" data-copy="${request.id}" title="Copier le lien" aria-label="Copier le lien">${T.icon("clipboard", 16)}</button>
        <button class="btn-icon" type="button" data-again="${request.id}" title="Relancer avec ce lien" aria-label="Relancer avec ce lien">${T.icon("refresh", 16)}</button>` : ""}</span>
    </div>`;
  }).join("") + (view.requests.length > shown.length ? `<div class="pl-more"><button class="btn btn-small" type="button" data-all-requests>Afficher les ${count(view.requests.length)} demandes</button></div>` : "");
}
