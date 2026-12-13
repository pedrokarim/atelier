T.widget({
  id: "screen-time.now",
  module: MODULE,
  title: "En ce moment",
  description: "L’application au premier plan, depuis quand, et son total du jour.",
  icon: "activity",
  sizes: ["s", "m"],
  refresh: 2,
  async render(el, ctx) {
    const live = await ctx.request("live");
    await ensureCatalog(ctx.request, live.catalogVersion);
    const state = ctx.state;
    const key = live.foreground;
    const empty = live.paused || !key;

    if (empty) {
      if (state.mode !== "empty") {
        state.mode = "empty";
        el.innerHTML = `<div class="empty" style="flex:1">${T.icon(live.paused ? "pause" : "monitor", 24)}<span></span></div>`;
      }
      el.querySelector(".empty span").textContent = live.paused ? "Suivi suspendu" : "Aucune application au premier plan";
      clearInterval(el._scrTick);
      return;
    }

    const wide = ctx.size === "m";
    if (state.mode !== "app") {
      state.mode = "app";
      state.key = null;
      el.innerHTML = wide
        ? `<div class="scr-wnow wide">
            <div class="scr-now-app"></div>
            <div class="scr-now-grid">
              <div><div class="scr-now-label">Sans interruption</div><div class="scr-now-big" data-since></div></div>
              <div><div class="scr-now-label">Aujourd’hui</div><div class="scr-now-big" data-today></div><div class="scr-share"><i></i></div></div>
              <div><div class="scr-now-label">Lancée depuis</div><div class="scr-now-big" data-started></div></div>
            </div>
          </div>`
        : `<div class="scr-wnow">
            <div class="scr-now-app"></div>
            <div class="scr-now-timer">
              <div class="scr-now-big" data-since></div>
              <div class="scr-now-line" data-line></div>
              <div class="scr-share"><i></i></div>
            </div>
          </div>`;
    }

    // L'application change : elle entre par le bas, floue puis nette.
    const appBox = el.querySelector(".scr-now-app");
    if (state.key !== key) {
      state.key = key;
      appBox.innerHTML = `${appIcon(key, wide ? "lg" : "md")}<div style="min-width:0;flex:1">${nameSpan(key, "block scr-now-name")}<div class="scr-now-sub" data-status></div></div>`;
      replay(appBox, "swap-in");
    }
    appBox.querySelector("[data-status]").textContent = live.idle ? "absence détectée" : "au premier plan";

    state.live = live;
    state.fetched = Date.now();
    const tick = () => {
      const current = state.live;
      if (!current) return;
      const elapsed = current.idle ? 0 : (Date.now() - state.fetched) / 1000;
      const since = current.foregroundSince != null ? Math.max(0, nowSeconds() - current.foregroundSince) : 0;
      const today = current.foregroundToday + elapsed;
      const total = Math.max(1, current.total + elapsed);
      const sinceNode = el.querySelector("[data-since]");
      if (current.idle) {
        sinceNode._roll = null;
        sinceNode.textContent = "–";
      } else {
        rollTo(sinceNode, stopwatch(since));
      }
      const share = Math.min(100, Math.round((today / total) * 100));
      el.querySelector(".scr-share i").style.width = `${share}%`;
      el.querySelector(".scr-share").title = `${share}${NB}% du temps d’écran du jour`;
      const line = el.querySelector("[data-line]");
      if (line) {
        line.innerHTML = `<b>${T.duration(today)}</b> aujourd’hui, ${share}${NB}%`;
        line.title = `${T.duration(today)} aujourd’hui, ${share}${NB}% du temps d’écran du jour`;
      }
      const todayNode = el.querySelector("[data-today]");
      if (todayNode) rollTo(todayNode, hm(today));
      const startedNode = el.querySelector("[data-started]");
      if (startedNode) {
        const started = current.running[current.foreground];
        if (started) rollTo(startedNode, hm((Date.now() - started) / 1000));
        else { startedNode._roll = null; startedNode.textContent = "–"; }
      }
    };
    tick();
    // Le chronomètre avance chaque seconde entre deux lectures.
    clearInterval(el._scrTick);
    el._scrTick = setInterval(() => {
      if (!el.isConnected || ctx.state !== state) { clearInterval(el._scrTick); return; }
      tick();
    }, 1000);
  },
});

