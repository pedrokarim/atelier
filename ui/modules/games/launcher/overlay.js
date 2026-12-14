/* --- Lanceur plein écran : le voile ------------------------------------- */

/* Clavier, partout : flèches pour choisir, Entrée lance (launcher d'abord),
   Maj + Entrée lance le jeu sans launcher, F met en favori, Échap ferme. */
function mountLauncher(root, ctx) {
  const state = launcherState();
  root.innerHTML = `<div class="gl-root" data-mode="list">
    <div class="gl-veil"></div>
    <div class="gl-backdrop"></div>
    <div class="gl-stage">
      <div class="gl-top">
        <label class="gl-search">${T.icon("search", 16)}<input class="gl-q" placeholder="Rechercher un jeu ou un logiciel" autocomplete="off" aria-label="Rechercher un jeu ou un logiciel"></label>
        <div class="gl-chips" role="group" aria-label="Filtrer par launcher"></div>
        <div class="gl-modes" role="group" aria-label="Affichage"></div>
        <button class="gl-close" type="button" title="Fermer (Échap)" aria-label="Fermer">${T.icon("x", 18)}</button>
      </div>
      <div class="gl-view"></div>
      <div class="gl-keys"><div class="gl-hints"></div><span class="gl-grow"></span><span class="gl-status" aria-live="polite"></span>${T.keyHint("Escape", "Fermer")}</div>
    </div>
  </div>`;
  const $ = (selector) => root.querySelector(selector);
  const shell = $(".gl-root");
  const input = $(".gl-q");
  let current = null;
  let list = [];

  const byId = (id) => state.games.find((entry) => entry.id === id);

  /* La scène est dessinée pour 1536 × 864 et suit la taille de l'écran : un
     grand écran l'agrandit, un petit la resserre. */
  const stage = $(".gl-stage");
  function fit() {
    const zoom = Math.min(1.6, Math.max(0.8, Math.min(innerWidth / 1536, innerHeight / 864)));
    stage.style.zoom = zoom;
    stage.style.width = `${innerWidth / zoom}px`;
    stage.style.height = `${innerHeight / zoom}px`;
  }
  fit();
  addEventListener("resize", fit);

  /* Fond : une couche par jeu, créée à la demande ; la bannière choisie en fondu. */
  function backdrop(entry) {
    const box = $(".gl-backdrop");
    if (!entry) {
      box.querySelectorAll(".gl-layer").forEach((node) => node.classList.remove("on"));
      return;
    }
    let layer = box.querySelector(`[data-id="${CSS.escape(entry.id)}"]`);
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "gl-layer";
      layer.dataset.id = entry.id;
      layer.innerHTML = bannerHtml(entry);
      hydrate(layer);
      box.appendChild(layer);
    }
    requestAnimationFrame(() => box.querySelectorAll(".gl-layer").forEach((node) => node.classList.toggle("on", node === layer)));
  }

  function renderChrome() {
    // Mêmes filtres qu'avant : seuls l'état pressé et les nombres changent,
    // le fond du bouton choisi passe en fondu au lieu d'être redessiné.
    const chips = launcherChips(state);
    const host = $(".gl-chips");
    const shown = [...host.querySelectorAll("[data-filter]")];
    if (shown.length === chips.length && chips.every((chip, index) => shown[index].dataset.filter === chip.id)) {
      chips.forEach((chip, index) => {
        shown[index].setAttribute("aria-pressed", String(state.filter === chip.id));
        shown[index].querySelector("small").textContent = chip.count;
      });
    } else host.innerHTML = chips.map((chip) => {
      const sample = state.games.find((entry) => (entry.launcher || entry.launcherName) === chip.id);
      const icon = sample ? launcherIconHtml(state, sample, "") : "";
      return `<button class="gl-chip${icon ? "" : " plain"}" type="button" data-filter="${esc(chip.id)}" aria-pressed="${state.filter === chip.id}">${icon}${esc(chip.label)} <small>${chip.count}</small></button>`;
    }).join("");
    const modes = $(".gl-modes");
    if (modes.children.length) modes.querySelectorAll("[data-mode]").forEach((button) => button.setAttribute("aria-pressed", String(state.mode === button.dataset.mode)));
    else modes.innerHTML = LAUNCHER_MODES.map((mode) =>
      `<button type="button" data-mode="${mode.id}" aria-pressed="${state.mode === mode.id}">${T.icon(mode.icon, 15)}${mode.label}</button>`).join("");
    shell.dataset.mode = state.mode;
    // Les flèches qui servent dans cet affichage, en touches de clavier.
    const arrows = state.mode === "grid" ? "arrows" : state.mode === "carousel" ? "ArrowLeft ArrowRight" : "ArrowUp ArrowDown";
    const hints = $(".gl-hints");
    if (hints.dataset.arrows !== arrows) {
      hints.dataset.arrows = arrows;
      hints.innerHTML = [T.keyHint(arrows, "Choisir", { action: false }), T.keyHint("Enter", "Lancer"),
        T.keyHint("Shift+Enter", "Sans le launcher"), T.keyHint("F", "Favori")].join("");
    }
  }
  // Un clic sur un rappel fait ce que fait la touche.
  T.keyHints($(".gl-keys"), (combo) => {
    const key = combo.split("+").pop();
    root.dispatchEvent(new KeyboardEvent("keydown", { key: key === "F" ? "f" : key, shiftKey: combo.startsWith("Shift+"), bubbles: true }));
  });

  let shownMode = null;
  function render() {
    current?.destroy?.();
    renderChrome();
    list = launcherVisible(state);
    $(".gl-status").textContent = `${list.length} sur ${state.games.length}`;
    current = LAUNCHER_VIEWS[state.mode]({ state, list, root: $(".gl-view"), byId, backdrop });
    current.select(false);
    // Changement d'affichage : la liste et le carrousel entrent comme la grille.
    if (shownMode && shownMode !== state.mode && state.mode !== "grid") {
      T.motion.stagger($(".gl-view").querySelectorAll(".gl-row, .gl-car-card"), { step: 18, y: 12 });
    }
    shownMode = state.mode;
  }

  function move(delta, row = false) {
    if (!list.length) return;
    let index = list.findIndex((entry) => entry.id === state.selected);
    if (row && current.columns) delta *= current.columns();
    index = Math.min(list.length - 1, Math.max(0, index + delta));
    state.selected = list[index].id;
    current.select(true);
  }

  async function launch(id, direct) {
    const entry = byId(id);
    if (!entry) return;
    try {
      const result = await ctx.request("launch", { id, direct });
      $(".gl-status").textContent = launchText(entry, result.via);
      state.played[id] = Date.now();
      setTimeout(() => ctx.close(), 500);
    } catch (error) {
      $(".gl-status").textContent = T.sentence(error.message || error);
    }
  }

  async function toggleFavorite() {
    const entry = byId(state.selected);
    if (!entry) return;
    try {
      const saved = await ctx.request("entry.save", { entry: { ...entry, favorite: !entry.favorite } });
      entry.favorite = saved.favorite;
      render();
    } catch (error) {
      $(".gl-status").textContent = T.sentence(error.message || error);
    }
  }

  root.addEventListener("keydown", (event) => {
    const typing = event.target === input;
    if (event.key === "Escape") {
      event.preventDefault();
      if (state.query) { state.query = ""; input.value = ""; render(); } else ctx.close();
      return;
    }
    const vertical = state.mode !== "carousel";
    if (event.key === "ArrowDown") { event.preventDefault(); move(1, vertical); return; }
    if (event.key === "ArrowUp") { event.preventDefault(); move(-1, vertical); return; }
    if (event.key === "ArrowRight" && (!typing || !state.query)) { event.preventDefault(); move(1); return; }
    if (event.key === "ArrowLeft" && (!typing || !state.query)) { event.preventDefault(); move(-1); return; }
    if (event.key === "Enter") {
      event.preventDefault();
      const entry = byId(state.selected);
      if (entry) launch(entry.id, event.shiftKey && hasLauncher(entry) && Boolean(entry.direct));
      return;
    }
    if (event.key.toLowerCase() === "f" && !state.query && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      toggleFavorite();
    }
  });

  input.addEventListener("input", () => {
    state.query = input.value;
    render();
  });

  root.addEventListener("click", (event) => {
    const direct = event.target.closest("[data-direct]");
    if (direct) { launch(direct.dataset.direct, true); return; }
    const go = event.target.closest("[data-launch]");
    if (go) { launch(go.dataset.launch, false); return; }
    const filter = event.target.closest("[data-filter]");
    if (filter) { state.filter = filter.dataset.filter; render(); return; }
    const mode = event.target.closest("button[data-mode]");
    if (mode) { state.mode = mode.dataset.mode; render(); return; }
    if (event.target.closest(".gl-close")) { ctx.close(); return; }
    const item = event.target.closest("[data-id]");
    if (item) {
      if (item.dataset.id === state.selected && state.mode !== "list") { launch(item.dataset.id, false); return; }
      state.selected = item.dataset.id;
      current.select(true);
    }
  });

  // Survol dans la liste : la goutte suit la souris, seulement quand la souris
  // bouge vraiment. Quand la liste défile sous un curseur immobile, le
  // navigateur signale un survol de la ligne qui passe dessous : le suivre
  // reprendrait la sélection au clavier.
  const pointer = { x: -1, y: -1 };
  root.addEventListener("pointermove", (event) => {
    if (event.clientX === pointer.x && event.clientY === pointer.y) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (state.mode !== "list") return;
    const row = event.target.closest(".gl-row");
    if (row && row.dataset.id !== state.selected) { state.selected = row.dataset.id; current.select(true); }
  });

  return {
    async open() {
      shell.classList.remove("open");
      fit();
      try {
        await loadLauncher(state, ctx.request);
      } catch (error) {
        $(".gl-status").textContent = T.sentence(error.message || error);
      }
      render();
      requestAnimationFrame(() => shell.classList.add("open"));
      input.focus({ preventScroll: true });
    },
    closed() {
      shell.classList.remove("open");
      state.query = "";
      input.value = "";
    },
    destroy() {
      current?.destroy?.();
    },
  };
}

T.overlay({ id: "games.launcher", module: MODULE, mount: mountLauncher });
