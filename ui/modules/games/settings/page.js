/* --- Page : Réglages ---------------------------------------------------- */

async function renderSettings(root, ctx) {
  root.classList.add("gm-page");
  root.innerHTML = pageHead("Réglages des jeux", "Le lanceur plein écran, les widgets du bureau, et où Atelier cherche les jeux et leurs images.", "") +
    `<div id="gmSettings">${T.loading("Lecture des réglages…")}</div>`;
  const [data, settings, shortcuts, layout] = await Promise.all([
    ctx.request("library"),
    ctx.request("settings"),
    ctx.request("shortcuts").catch(() => ({ launcher: {} })),
    T.request("core", "layout").catch(() => ({ desktop: [] })),
  ]);
  const pinned = new Set(layout.desktop.map((item) => item.widget));
  const model = {
    data, settings, ctx,
    async save(change) {
      model.settings = await ctx.request("settings.save", { settings: { ...model.settings, ...change } });
    },
  };

  root.querySelector("#gmSettings").innerHTML = `
    <section class="gm-section">
      <div class="set-head"><h2>Apparence</h2><p>Chaque affichage se choisit à part, et change aussitôt.</p></div>
      <div class="gm-looks" id="gmLooks">${looksHtml(settings, pinned)}</div>
    </section>
    <section class="gm-section">
      <div class="set-head"><h2>Temps de jeu</h2><p>Lu dans le module Temps d’écran. Le budget de chaque jeu se règle dans sa fiche.</p></div>
      <div class="set-list">
        <label class="set-row toggle">
          <span class="set-text"><span class="set-title">Compter le launcher dans le temps de jeu</span><span class="set-desc">Sinon, le temps passé dans Steam ou HoYoPlay compte à part.</span></span>
          <span class="set-control"><input type="checkbox" id="gmCount" ${settings.countLauncher ? "checked" : ""}><span class="track"><span class="thumb"></span></span></span>
        </label>
      </div>
    </section>
    <section class="gm-section">
      <div class="set-head"><h2>Où Atelier cherche les jeux</h2><p id="gmSourcesLede">${esc(sourcesLede(data))}</p></div>
      <div class="set-list" id="gmSources">${sourcesHtml(model)}</div>
    </section>
    <section class="gm-section">
      <div class="set-head"><h2>Jaquettes et bannières</h2><p>Atelier essaie les sources dans cet ordre, et chaque image garde la première trouvée. Elles restent sur le disque et sont cherchées à nouveau au bout d’une semaine, sauf celles verrouillées dans la fiche du jeu.</p></div>
      <div class="set-list" id="gmArt">${artHtml(model)}</div>
    </section>`;

  const looks = root.querySelector("#gmLooks");
  loadPreviews(looks, ctx);
  bindLooks(looks, model);
  const sources = root.querySelector("#gmSources");
  // Les lignes gardées glissent, une ligne nouvelle (dossier ajouté) arrive en fondu.
  const redrawSources = () => M.swap(sources, () => { sources.innerHTML = sourcesHtml(model); });
  bindSources(sources, model, redrawSources);
  bindArt(root.querySelector("#gmArt"), model);

  root.querySelector("#gmCount").addEventListener("change", async (event) => {
    try {
      await model.save({ countLauncher: event.target.checked });
    } catch (error) {
      event.target.checked = !event.target.checked;
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  const hotkey = T.hotkeyField(root.querySelector('[data-hk="launcher"]'), { spec: settings.hotkey, status: shortcuts.launcher }, {
    suspend: () => ctx.request("hotkey.suspend"),
    resume: () => ctx.request("hotkey.resume"),
    onCleanup: ctx.onCleanup,
  }, async (spec) => {
    try {
      await model.save({ hotkey: spec });
      const fresh = await ctx.request("shortcuts");
      hotkey.update(model.settings.hotkey, fresh.launcher, { pop: true });
    } catch (error) {
      const fresh = await ctx.request("shortcuts").catch(() => ({ launcher: {} }));
      hotkey.update(model.settings.hotkey, { ...fresh.launcher, error: error.message || String(error) });
    }
  });

  ctx.on("games.changed", async () => {
    model.data = await ctx.request("library").catch(() => model.data);
    root.querySelector("#gmSourcesLede").textContent = sourcesLede(model.data);
    redrawSources();
    root.querySelector("#gmArt").innerHTML = artHtml(model);
    artBusy(Boolean(model.data.artRunning));
  });
  ctx.on("games.art", (payload) => artBusy(Boolean(payload?.running)));
  artBusy(Boolean(model.data.artRunning));

  T.motion.stagger(root.querySelectorAll(".gm-section"), { step: 45 });
}
