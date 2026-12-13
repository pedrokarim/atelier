/* --- Widget Jeux du bureau ---------------------------------------------- */

/* Les jeux installés, favoris d'abord, puis la dernière partie. */
async function loadDeskGames(request) {
  const [library, time, settings, icons] = await Promise.all([
    request("library"),
    request("time", { days: 7 }).catch(() => ({ games: {} })),
    request("settings"),
    request("launcher.icons").catch(() => ({})),
  ]);
  const played = library.played || {};
  const games = library.games
    .filter((entry) => entry.installed !== false && !entry.offline && entry.kind !== "app" && entry.kind !== "link")
    .sort((a, b) => (b.favorite - a.favorite) || ((played[b.id] || 0) - (played[a.id] || 0)) || a.name.localeCompare(b.name, "fr"));
  return { games, played, time: time?.games || {}, icons: icons || {}, settings };
}

T.deskWidget({
  id: "games.shelf",
  module: MODULE,
  title: "Jeux",
  canvas: (settings) => ({ ...(SHELF_FORMS[settings.shelf] || SHELF_FORMS.shelf).canvas, anchor: "bottom-left" }),
  mount(root, ctx) {
    root.classList.add("gd-root");
    let stop = null;
    let form = null;

    async function draw() {
      const data = await loadDeskGames(ctx.request);
      const next = SHELF_FORMS[data.settings.shelf] ? data.settings.shelf : "shelf";
      if (next !== form) await ctx.resize({ ...SHELF_FORMS[next].canvas, anchor: "bottom-left" });
      form = next;
      stop?.();
      stop = SHELF_FORMS[next].view(root, data) || null;
      root.dataset.form = next;
      hydrate(root);
    }

    root.addEventListener("click", async (event) => {
      if (event.target.closest("[data-open-launcher]")) {
        T.request("core", "overlay.open", { id: "games.launcher" }).catch(() => {});
        return;
      }
      const button = event.target.closest("[data-launch], [data-direct]");
      if (!button) return;
      const id = button.dataset.launch || button.dataset.direct;
      try {
        await ctx.request("launch", { id, direct: Boolean(button.dataset.direct) });
        button.classList.add("gd-sent");
        setTimeout(() => button.classList.remove("gd-sent"), 900);
      } catch (error) {
        T.toast(T.sentence(error.message || error), "error");
      }
    });

    T.on("games.settings", draw);
    T.on("games.changed", draw);
    T.on("games.launched", draw);
    draw().catch((error) => {
      root.innerHTML = `<div class="gd-surface gd-error" data-hit data-drag>${esc(T.sentence(error.message || error))}</div>`;
    });
  },
});
