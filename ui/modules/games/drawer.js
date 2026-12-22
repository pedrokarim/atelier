/* --- Bibliothèque : la fiche d'un jeu ---------------------------------- */

/* La fiche latérale de la page Bibliothèque (library.js). `page` porte
   l'état de la page et ce dont la fiche a besoin pour enregistrer et
   redessiner la liste. */
function createDrawer(page) {
  const { ui, ctx, root, byId, drawList, launch, saveEntry, saveSettings } = page;

  // Posés sur la page entière, hors de la zone qui défile.
  const scrim = document.createElement("div");
  scrim.className = "gm-scrim";
  const drawer = document.createElement("aside");
  drawer.className = "gm-drawer";
  drawer.setAttribute("aria-label", "Fiche du jeu");
  drawer.setAttribute("aria-hidden", "true");
  document.body.append(scrim, drawer);
  ctx.onCleanup(() => { scrim.remove(); drawer.remove(); });

  /* Une image de la fiche : un clic la remplace par un fichier ; le cadenas
     la garde telle quelle, une recherche ne la remplace plus. */
  function lockHtml(entry, slot) {
    const on = (entry.art?.locked || []).includes(slot);
    const tip = on ? "Verrouillée : une recherche ne la remplace pas. Clic pour la libérer." : "Suit les mises à jour. Clic pour la garder telle quelle.";
    return `<button class="gm-lock${on ? " on" : ""}" type="button" data-lock="${slot}" aria-pressed="${on}" title="${tip}" aria-label="Verrouiller l’image">${T.icon(on ? "lock" : "unlock", 14)}</button>`;
  }

  function slotHtml(entry, slot, label, box, source) {
    return `<div class="gm-slot"><button class="gm-slot-pick" type="button" data-slot="${slot}" title="Remplacer par un fichier">${box}</button>`
      + `<span class="gm-slot-meta"><b>${label}</b><span title="${esc(source)}">${esc(source)}</span>${lockHtml(entry, slot)}</span></div>`;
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
    const source = (slot) => art.sources?.[slot] || art.source || "";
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
          <div class="gm-sec-head"><h3>Images</h3><button class="btn btn-small" type="button" data-art-refresh data-art-run>${T.icon("refresh", 14)}Chercher à nouveau</button></div>
          <p class="gm-hint">Clic sur une image pour la remplacer par un fichier. Les autres sont cherchées à nouveau chaque semaine ; le cadenas garde une image telle quelle.</p>
          <div class="gm-slots">
            ${slotHtml(entry, "cover", "Jaquette", `<span class="gm-slot-box">${coverHtml(entry)}</span>`, coverMethod(entry))}
            ${slotHtml(entry, "hero", "Bannière", `<span class="gm-slot-box wide">${bannerHtml(entry)}</span>`, art.hero ? source("hero") : "aucune")}
          </div>
          <div class="gm-slots-2">
            ${slotHtml(entry, "logo", "Logo", `<span class="gm-slot-box logo">${art.logo ? artImg(art.logo, "") : "<span>Pas de logo : le nom s’affiche en texte</span>"}</span>`, art.logo ? source("logo") : "aucun")}
            ${slotHtml(entry, "icon", "Icône", `<span class="gm-slot-box icon">${art.icon ? artImg(art.icon, "") : T.icon("image", 20)}</span>`, "")}
          </div>
        </div>

        <div class="gm-d-sec">
          <h3>Lancement</h3>
          <p class="gm-hint">Le launcher passe en premier : il fait les mises à jour. Le jeu direct reste à un clic, sur le bouton à l’éclair, ou à ${T.keyCaps("Shift+Enter")} dans le lanceur.</p>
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
          ${budgetRowHtml()}
        </div>

        <div class="gm-d-sec">
          <h3>Raccourcis</h3>
          <label class="gm-line toggle">
            <span class="gm-line-text">Favori<small>En tête de la bibliothèque et du lanceur</small></span>
            <input type="checkbox" id="gmFavorite" ${entry.favorite ? "checked" : ""}><span class="track"><span class="thumb"></span></span>
          </label>
          ${hotkeyRowHtml()}
          ${pullsRowHtml()}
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
    bindDrawerExtras(drawer, entry, { ctx, settings: ui.settings, save: saveEntry });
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
      // L'interrupteur ou la carte finit son mouvement avant que la fiche se redessine.
      await M.wait(M.still() ? 0 : 220);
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
      if (slot) { chooseImage(entry, slot.dataset.slot); return; }

      const lock = target.closest("[data-lock]");
      if (lock) {
        const on = lock.getAttribute("aria-pressed") !== "true";
        try {
          entry.art = await ctx.request("art.lock", { id: entry.id, slot: lock.dataset.lock, locked: on });
          lock.outerHTML = lockHtml(entry, lock.dataset.lock);
        } catch (error) {
          T.toast(T.sentence(error.message || error), "error");
        }
        return;
      }

      if (target.closest("[data-art-refresh]")) { refreshArt(entry); return; }

      const unrule = target.closest("[data-unrule]");
      if (unrule) {
        const [kind, index] = unrule.dataset.unrule.split(":");
        const key = kind === "launcher" ? "trackLauncher" : "trackGame";
        const rules = [...(entry[key] || [])];
        rules.splice(Number(index), 1);
        await saveEntry({ ...entry, [key]: rules });
        // La puce rétrécit et s'efface, puis la fiche se resynchronise à l'identique.
        const chip = unrule.closest(".gm-proc");
        await M.leave(chip, "shrink");
        M.reorder([...chip.parentElement.children].filter((node) => node !== chip), () => chip.remove());
        openDrawer(entry.id, true);
        return;
      }

      const addRule = target.closest("[data-addrule]");
      if (addRule) {
        const group = addRule.closest(".gm-proc-group");
        if (group.querySelector(".gm-proc-input")) return;
        group.insertAdjacentHTML("beforeend", `<input class="input gm-proc-input" data-autosave="off" data-rulefor="${addRule.dataset.addrule}" placeholder="Nom du programme (jeu.exe) ou dossier suivi de \\*, puis Entrée" aria-label="Processus à ajouter">`);
        const input = group.querySelector(".gm-proc-input");
        input.focus();
        M.grow(input);
        return;
      }

      const altLaunch = target.closest("[data-alt-launch]");
      if (altLaunch) { launch(entry, { alt: Number(altLaunch.dataset.altLaunch) }); return; }

      const altRemove = target.closest("[data-alt-remove]");
      if (altRemove) {
        const alts = [...(entry.altLaunchers || [])];
        alts.splice(Number(altRemove.dataset.altRemove), 1);
        await saveEntry({ ...entry, altLaunchers: alts });
        await M.collapse(altRemove.closest(".gm-alt"));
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
    if (event.key === "Escape") { event.stopPropagation(); M.collapse(input); return; }
    if (event.key !== "Enter") return;
    const value = input.value.trim();
    if (!value) return;
    const entry = byId(ui.open);
    const key = input.dataset.rulefor === "launcher" ? "trackLauncher" : "trackGame";
    try {
      await saveEntry({ ...entry, [key]: [...(entry[key] || []), value] });
      openDrawer(entry.id, true);
      // La nouvelle puce, dernière de son groupe, apparaît.
      const kind = input.dataset.rulefor;
      const chips = drawer.querySelectorAll(`[data-addrule="${kind}"]`)[0]?.parentElement.querySelectorAll(".gm-proc");
      M.enter(chips?.[chips.length - 1], "shrink");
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
      artBusy(true);
      await ctx.request("art.refresh", { id: entry.id });
      T.toast(`Atelier cherche à nouveau les images de ${entry.name}. Celles verrouillées restent.`, "info");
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
              M.grow([...drawer.querySelectorAll(".gm-alt")].pop());
            } catch (error) {
              T.toast(T.sentence(error.message || error), "error");
            }
          },
        },
      ],
    });
  }

  return { drawer, openDrawer, closeDrawer };
}
