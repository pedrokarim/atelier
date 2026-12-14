/* --- Réglages : sources des jeux et des images -------------------------- */

/* `model` : `{ data, settings, save(change), ctx }`, partagé par la page. */

function sourcesHtml(model) {
  const { data, settings } = model;
  const off = new Set(settings.sourcesOff || []);
  const sources = (data.sources || []).map((source) => `
    <label class="set-row toggle" data-key="source:${esc(source.id)}">
      <span class="set-text"><span class="set-title">${esc(source.name)}</span><span class="set-desc clip" title="${esc(source.how)}">${esc(source.how || (off.has(source.id) ? "Coupée" : ""))}</span></span>
      <span class="set-control">${off.has(source.id) ? "" : `<span class="gm-tag">${source.found} trouvé${source.found > 1 ? "s" : ""}</span>`}
        <input type="checkbox" data-source="${esc(source.id)}" ${off.has(source.id) ? "" : "checked"}><span class="track"><span class="thumb"></span></span></span>
    </label>`).join("");
  const folders = (settings.folders || []).map((folder) => `
    <div class="set-row" data-key="folder:${esc(folder)}">
      <span class="set-text"><span class="set-title">Dossier ajouté</span><span class="set-desc clip" title="${esc(folder)}">${esc(folder)}</span></span>
      <span class="set-control"><button class="btn" type="button" data-unfolder="${esc(folder)}">Retirer</button></span>
    </div>`).join("");
  return sources + folders + `
    <div class="set-row" data-key="add-folder">
      <span class="set-text"><span class="set-title">Ajouter un dossier</span><span class="set-desc">Atelier y reconnaît les jeux à leurs fichiers (Unity, Unreal, Godot…), sur deux niveaux de sous-dossiers.</span></span>
      <span class="set-control"><button class="btn" type="button" data-pick-folder>${T.icon("folder", 15)}Choisir un dossier</button></span>
    </div>
    <div class="set-row" data-key="removed">
      <span class="set-text"><span class="set-title">Fiches retirées</span><span class="set-desc">Les jeux retirés de la bibliothèque ne reviennent pas à la recherche suivante.</span></span>
      <span class="set-control"><button class="btn" type="button" data-removed>Voir la liste</button></span>
    </div>`;
}

function sourcesLede(data) {
  const drives = (data.drives || []).map((drive) => String(drive).replace(/\\$/, ""));
  return `Lu au démarrage, quand un disque est branché ou débranché, et sur demande. Disques lus${NB}: ${drives.join(", ") || "aucun"}. Un jeu trouvé deux fois n’apparaît qu’une fois.`;
}

/* Bascule une valeur dans une liste de réglages (`sourcesOff`, `artOff`). */
async function toggleOff(model, field, id, on, box) {
  const off = new Set(model.settings[field] || []);
  if (on) off.delete(id);
  else off.add(id);
  try {
    await model.save({ [field]: [...off] });
  } catch (error) {
    box.checked = !box.checked;
    T.toast(T.sentence(error.message || error), "error");
  }
}

function bindSources(box, model, redraw) {
  box.addEventListener("change", (event) => {
    const input = event.target.closest("[data-source]");
    if (input) toggleOff(model, "sourcesOff", input.dataset.source, input.checked, input);
  });
  box.addEventListener("click", async (event) => {
    const remove = event.target.closest("[data-unfolder]");
    try {
      if (remove) {
        await model.save({ folders: (model.settings.folders || []).filter((folder) => folder !== remove.dataset.unfolder) });
        await M.collapse(remove.closest(".set-row"));
        redraw();
      } else if (event.target.closest("[data-pick-folder]")) {
        const folder = await model.ctx.request("pick.folder");
        if (folder && !(model.settings.folders || []).includes(folder)) {
          await model.save({ folders: [...(model.settings.folders || []), folder] });
          redraw();
        }
      } else if (event.target.closest("[data-removed]")) {
        openRemoved(model.ctx);
      }
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });
}

async function openRemoved(ctx) {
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
          await M.collapse(button.closest(".gm-alt"));
          if (!body.querySelector(".gm-alt")) close();
        } catch (error) {
          T.toast(T.sentence(error.message || error), "error");
        }
      });
    },
    actions: [{ label: "Fermer", ghost: true }],
  });
}

const ART_TEXT = {
  "steam-cache": "Steam garde les images des jeux installés dans appcache\\librarycache. Rien à télécharger.",
  launcher: "HoYoPlay publie le fond, le logo et l’icône de chacun de ses jeux.",
  "steam-store": "Pour tout jeu vendu sur Steam, même installé ailleurs : jaquette, bannière et logo. Sans compte ni clé.",
  "microsoft-store": "Pour les jeux Xbox, retrouvés par leur paquet : jaquette, bannière et icône. Sans compte ni clé.",
  epic: "Pour les jeux vendus sur Epic : jaquette et bannière officielles. Sans compte ni clé.",
  official: "Le visuel principal du site de l’éditeur, pour quelques jeux connus absents des magasins.",
  steamgriddb: "Des images faites par des joueurs, pour les jeux absents de Steam. Il faut une clé personnelle, gratuite.",
  icon: "En dernier recours, l’icône du programme : la jaquette est composée à partir d’elle.",
};

/* La clé SteamGridDB, sous sa source : elle se crée dans les préférences
   du compte, onglet API. */
function keyRowHtml(model) {
  const key = model.settings.steamgriddbKey || "";
  return `<div class="set-row gm-key-row">
      <span class="gm-order"></span>
      <span class="set-text"><span class="set-title">Clé SteamGridDB</span><span class="set-desc">${key ? "Enregistrée. Les jeux sans image seront cherchés à la prochaine recherche." : "steamgriddb.com, Préférences, onglet API."}</span></span>
      <span class="set-control"><input class="input gm-key" type="password" autocomplete="off" spellcheck="false" placeholder="Coller la clé" value="${esc(key)}" data-sgdb-key aria-label="Clé SteamGridDB"></span>
    </div>`;
}

function artHtml(model) {
  const cache = model.data.cache || {};
  return (model.data.artSources || []).map((source, index) => `
    <label class="set-row toggle">
      <span class="gm-order">${index + 1}</span>
      <span class="set-text"><span class="set-title">${esc(source.name)}</span><span class="set-desc">${esc(ART_TEXT[source.id] || "")}</span></span>
      <span class="set-control"><input type="checkbox" data-art-source="${esc(source.id)}" ${source.enabled ? "checked" : ""}><span class="track"><span class="thumb"></span></span></span>
    </label>${source.id === "steamgriddb" ? keyRowHtml(model) : ""}`).join("") + `
    <div class="set-row">
      <span class="gm-order">${T.icon("folder", 14)}</span>
      <span class="set-text"><span class="set-title">Images gardées</span><span class="set-desc clip" title="${esc(cache.path || "")}">${T.bytes(cache.bytes || 0)} pour ${cache.files || 0} image${cache.files > 1 ? "s" : ""}, dans ${esc(cache.path || "le dossier du module")}</span>
        <span class="set-desc">Cherchées à nouveau chaque semaine, sauf celles verrouillées. ${model.data.artUpdated ? `Dernière mise à jour ${dayTime(model.data.artUpdated)}.` : "Pas encore mises à jour."}</span></span>
      <span class="set-control"><button class="btn" type="button" data-art-folder>Ouvrir le dossier</button><button class="btn" type="button" data-art-all data-art-run>${T.icon("refresh", 15)}Mettre à jour</button></span>
    </div>`;
}

function bindArt(box, model) {
  box.addEventListener("change", async (event) => {
    const input = event.target.closest("[data-art-source]");
    if (input) toggleOff(model, "artOff", input.dataset.artSource, input.checked, input);
    const key = event.target.closest("[data-sgdb-key]");
    if (key) {
      try {
        await model.save({ steamgriddbKey: key.value.trim() });
        key.closest(".gm-key-row").querySelector(".set-desc").textContent = key.value.trim()
          ? "Enregistrée. Les jeux sans image seront cherchés à la prochaine recherche."
          : "steamgriddb.com, Préférences, onglet API.";
      } catch (error) {
        T.toast(T.sentence(error.message || error), "error");
      }
    }
  });
  box.addEventListener("click", async (event) => {
    try {
      if (event.target.closest("[data-art-folder]")) await model.ctx.request("art.folder");
      if (event.target.closest("[data-art-all]")) {
        artBusy(true);
        await model.ctx.request("art.refresh.all");
        T.toast("Atelier cherche à nouveau les images de tous les jeux. Celles verrouillées restent.", "info");
      }
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });
}
