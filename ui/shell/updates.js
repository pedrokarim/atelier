/* --- Mises à jour --------------------------------------------------------- */

/*
  La liste suit l'état de l'hôte : chaque changement (vérification en cours,
  version trouvée, erreur) arrive par l'événement « core.update ». Les lignes
  sont écrites une fois ; seuls leurs textes changent, et l'offre de mise à
  jour se déplie quand une version sort.
*/
function mountUpdates(list) {
  const NB = A.NBSP;
  let status = null;
  list.innerHTML = `
    <div class="set-row">
      <span class="set-text"><span class="set-title" data-u="title">Recherche…</span><span class="set-desc" data-u="desc"></span></span>
      <span class="set-control"><button class="btn" type="button" id="updateCheck">${A.icon("refresh", 16)}Rechercher maintenant</button></span>
    </div>
    <div class="fold" data-u="offer"><div>
      <div class="set-row">
        <span class="set-text"><span class="set-title" data-u="offerTitle"></span><span class="set-desc" data-u="offerDesc"></span></span>
        <span class="set-control">
          <button class="btn btn-primary" type="button" id="updateInstall">${A.icon("download", 16)}Mettre à jour</button>
          <button class="btn btn-ghost" type="button" id="updateRelease">${A.brand("github", 16)}Voir les nouveautés</button>
        </span>
      </div>
    </div></div>
    ${toggleRow("updateAuto", "Rechercher automatiquement", "Deux fois par jour, avec une notification quand une version sort.", false)}`;
  const part = (name) => list.querySelector(`[data-u="${name}"]`);
  const check = list.querySelector("#updateCheck");
  const install = list.querySelector("#updateInstall");
  const day = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  function lastCheck() {
    const date = new Date(status.lastCheck);
    const today = new Date().toDateString() === date.toDateString();
    const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    return `vérifié ${today ? "aujourd’hui" : `le ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`} à ${time}`;
  }

  function render() {
    if (!list.isConnected || !status) return;
    const available = status.available;
    const title = part("title");
    if (status.installing) title.textContent = `Téléchargement de la version ${available ? available.version : ""}…`;
    else if (status.checking) title.textContent = "Vérification en cours…";
    else if (available) title.innerHTML = `<span class="set-ok">La version ${A.escape(available.version)} est disponible</span>`;
    else if (status.error) title.textContent = "Recherche impossible";
    else if (status.lastCheck) title.textContent = "Atelier est à jour";
    else title.textContent = "Jamais vérifié";
    part("desc").innerHTML = status.error && !status.checking
      ? `<span class="set-error">${A.escape(A.sentence(status.error))}</span>`
      : A.escape(`Version ${status.current}${status.lastCheck ? `, ${lastCheck()}` : ""}`);

    const busy = Boolean(status.checking || status.installing);
    if (check.dataset.busy !== String(busy)) {
      check.dataset.busy = String(busy);
      check.disabled = busy;
      check.innerHTML = status.checking
        ? `${A.icon("refresh", 16, 'class="set-spin"')}Recherche…`
        : `${A.icon("refresh", 16)}Rechercher maintenant`;
    }

    if (available) {
      part("offerTitle").textContent = `Atelier ${available.version}`;
      part("offerDesc").textContent = status.blocked
        ? A.sentence(status.blocked)
        : `${available.published ? `Publiée le ${day(available.published)}. ` : ""}La mise à jour ferme Atelier un instant, puis le relance. Vos données sont conservées.`;
      install.hidden = Boolean(status.blocked);
      install.disabled = Boolean(status.installing);
    }
    part("offer").classList.toggle("open", Boolean(available) && !status.installing);
    list.querySelector("#updateAuto").checked = Boolean(status.autoCheck);

    // À propos : la date de la version en cours, quand GitHub la donne.
    const about = $("aboutDesc");
    if (about && status.latest && status.latest.version === status.current && status.latest.published) {
      about.textContent = `Publiée le ${day(status.latest.published)}`;
      about.hidden = false;
    }
  }

  list.querySelector("#updateAuto").addEventListener("change", async (event) => {
    try {
      status = await saving(A.request("core", "update.auto", { enabled: event.target.checked }));
    } catch {
      event.target.checked = !event.target.checked;
    }
    render();
  });
  check.addEventListener("click", async () => {
    try {
      status = await A.request("core", "update.check");
      render();
      if (!status.available && !status.error) A.toast(`Atelier est à jour${NB}: version ${status.current}.`, "success");
    } catch (error) {
      A.toast(A.sentence(error.message), "error");
    }
  });
  install.addEventListener("click", async () => {
    try {
      await A.request("core", "update.install");
    } catch (error) {
      A.toast(A.sentence(error.message), "error");
    }
  });
  list.querySelector("#updateRelease").addEventListener("click", () => A.request("core", "update.release"));

  cleanups.push(A.on("core.update", (next) => { status = next; render(); }));
  A.request("core", "update.status").then((next) => { status = next; render(); }, () => {});
}
