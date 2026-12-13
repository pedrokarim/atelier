T.widget({
  id: "storage.reclaim",
  module: MODULE,
  title: "À vider",
  description: "Ce qui peut partir sans rien perdre : caches de shaders et de paquets, fichiers temporaires, corbeille.",
  icon: "trash",
  sizes: ["m", "l"],
  events: ["storage.changed"],
  refresh: 300,
  async render(el, ctx) {
    const { state } = ctx;
    let data = await ctx.request("overview");
    if (!data.spots && !data.job.running) {
      await ctx.request("spots.scan");
      data = await ctx.request("overview");
    }
    if (!data.spots) {
      state.built = false;
      el.innerHTML = `<div class="empty">${T.icon("search", 24)}Mesure en cours</div>`;
      return;
    }
    const spots = data.spots.filter((spot) => spot.bytes > 0).sort((a, b) => b.bytes - a.bytes);
    if (!spots.length) {
      state.built = false;
      el.innerHTML = `<div class="empty">${T.icon("check", 24)}Rien à vider</div>`;
      return;
    }
    const total = spots.reduce((sum, spot) => sum + spot.bytes, 0);
    const first = !state.built;
    if (first) {
      state.built = true;
      el.innerHTML = `
        <div class="w-hero" style="font-size:28px" data-total></div>
        <div class="w-sub">récupérables sans rien perdre</div>
        <div data-rows style="margin-top:12px;flex:1;min-height:0;display:flex;flex-direction:column"></div>`;
      // Le chiffre occupe sa hauteur avant que les lignes se comptent.
      el.querySelector("[data-total]").innerHTML = bytesHtml(0);
    }
    M.tween(el.querySelector("[data-total]"), total, { format: bytesHtml, duration: 900, from: first ? 0 : undefined });
    const rows = el.querySelector("[data-rows]");
    const max = spots[0].bytes;
    fitRows(rows, spots, (spot) => {
      const title = T.escape(spotInfo(spot.id).title);
      return `<div class="w-row">${logoOf(spotInfo(spot.id), 20) ? `<span class="st-logo">${logoOf(spotInfo(spot.id), 20)}</span>` : `<span class="st-w-glyph">${T.icon("trash", 12)}</span>`}<span class="name" title="${title}">${title}</span><span class="value">${bytes(spot.bytes)}</span>
        <span></span><div class="bar" style="width:${(spot.bytes / max) * 100}%"></div></div>`;
    }, { gap: 8, listClass: "st-w-list" });
    rows.querySelectorAll(".w-row").forEach((row) => row.addEventListener("click", () => ctx.open("storage/overview")));
  },
});
