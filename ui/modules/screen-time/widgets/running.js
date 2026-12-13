T.widget({
  id: "screen-time.running",
  module: MODULE,
  title: "Applications lancées",
  description: "Ce qui tourne en ce moment, et depuis combien de temps.",
  icon: "hourglass",
  sizes: ["m", "l"],
  refresh: 5,
  async render(el, ctx) {
    const live = await ctx.request("live");
    await ensureCatalog(ctx.request, live.catalogVersion);
    const running = Object.entries(live.running)
      .filter(([key]) => !isHidden(key))
      .sort((a, b) => (a[1] || Infinity) - (b[1] || Infinity));
    if (!running.length) {
      el.innerHTML = `<div class="empty">${T.icon("monitor", 24)}Aucune application lancée</div>`;
      return;
    }
    // Les lignes glissent quand une application arrive ou part.
    M.swap(el, () => fitRows(el, running, ([key, started]) => `
      <div class="w-row" data-key="${T.escape(key)}">${appIcon(key)}<span class="name-cell">${nameSpan(key)}${key === live.foreground ? '<span class="badge live mini">actif</span>' : ""}</span>
      <span class="value">${started ? sinceText(started) : none()}</span></div>`));
  },
});

