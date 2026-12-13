T.widget({
  id: "screen-time.top",
  module: MODULE,
  title: "Les plus utilisées",
  description: "Le classement des applications du jour, en direct.",
  icon: "apps",
  sizes: ["l", "m"],
  refresh: 15,
  events: ["screen-time.day-changed"],
  async render(el, ctx) {
    const day = await ctx.request("day");
    await ensureCatalog(ctx.request, day.catalogVersion);
    const state = ctx.state;
    headMeta(el, "en direct");
    const apps = day.apps.filter((app) => app.active > 0);
    if (!apps.length) {
      state.mode = "empty";
      el.innerHTML = `<div class="empty">${T.icon("apps", 24)}Rien pour l’instant aujourd’hui</div>`;
      return;
    }
    if (state.mode !== "list") {
      state.mode = "list";
      el.innerHTML = '<div class="scr-wranks"></div>';
      state.list = el.firstElementChild;
      state.rows = new Map();
    }
    // Autant de lignes que la hauteur en accueille (32 px, 8 d'écart).
    const count = Math.max(1, Math.floor((bodyHeight(el, ctx.size) + 8) / 40));
    const shown = apps.slice(0, count);
    const max = Math.max(1, shown[0].active);
    const wanted = new Set(shown.map((app) => app.key));
    const before = [...state.list.children];
    M.reorder(before.filter((row) => wanted.has(row.dataset.key)), () => {
      for (const row of before) if (!wanted.has(row.dataset.key)) { row.remove(); state.rows.delete(row.dataset.key); }
      shown.forEach((app, index) => {
        let row = state.rows.get(app.key);
        if (!row) {
          state.list.insertAdjacentHTML("beforeend", `<div class="scr-wrk" data-key="${T.escape(app.key)}"><span class="scr-wrk-pos"></span>${appIcon(app.key)}<div class="scr-wrk-main">${nameSpan(app.key)}<div class="scr-track"><i></i></div></div><span class="scr-wrk-time"></span></div>`);
          row = state.list.lastElementChild;
          state.rows.set(app.key, row);
        }
        const pos = row.querySelector(".scr-wrk-pos");
        const was = Number(pos.textContent || index + 1);
        row.classList.toggle("up", index + 1 < was);
        pos.textContent = index + 1;
        state.list.appendChild(row);
      });
    });
    const grow = () => shown.forEach((app) => {
      const row = state.rows.get(app.key);
      row.querySelector(".scr-track i").style.width = `${(app.active / max) * 100}%`;
      M.tween(row.querySelector(".scr-wrk-time"), app.active, { format: T.duration, duration: 800, from: state.ready ? undefined : 0 });
    });
    if (state.ready) grow();
    else {
      state.ready = true;
      M.onEnter(el, () => requestAnimationFrame(grow));
    }
  },
});

