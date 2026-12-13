T.widget({
  id: "performance.brakes",
  module: MODULE,
  title: "Ce qui freine",
  description: "Ce qui ralentit l’ordinateur en ce moment : carte bridée, chaleur, ping, écran mal réglé.",
  icon: "activity",
  sizes: ["m", "l"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    if (!data.snapshot) return waiting(el, ctx);
    if (!data.brakes.length) {
      const fresh = ctx.state.key !== "calm";
      const state = mount(el, ctx, "calm", `<div class="perf-empty">${T.icon("check", 24)}<p>Rien ne freine pour l’instant.</p></div>`);
      if (fresh) drawCheck(state.root);
      return;
    }
    const state = mount(el, ctx, "list", '<div class="perf-w-fit"></div>', (s) => {
      s.root.addEventListener("click", (event) => {
        if (event.target.closest(".perf-w-brake")) ctx.open("performance/live");
      });
    });
    const keys = brakeKeys(data.brakes);
    const large = ctx.size === "l";
    const signature = data.brakes.map((brake, index) => `${keys[index]}|${brake.tone}|${brakeInfo(brake).title}`).join("\n");
    if (state.signature === signature) return;
    state.signature = signature;
    // Les lignes qui restent glissent, les nouvelles apparaissent.
    motion.swap(state.root, () => T.fitRows(state.root, data.brakes.map((brake, index) => ({ brake, key: keys[index] })), ({ brake, key }) => {
      const info = brakeInfo(brake);
      return `<div class="perf-w-brake" data-key="${T.escape(key)}" title="${T.escape(`${info.title}. ${info.detail}`)}">
        <span class="${toneName(brake.tone)}">${T.icon(toneIcon(brake.tone), 16)}</span>
        <span class="text">${T.escape(large ? info.title : info.short)}${large ? `<span class="detail">${T.escape(info.detail)}</span>` : ""}</span>
      </div>`;
    }, { gap: large ? 16 : 12 }));
  },
});

