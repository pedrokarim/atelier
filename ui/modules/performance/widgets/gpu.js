T.widget({
  id: "performance.gpu",
  module: MODULE,
  title: "Carte graphique",
  description: "La température de la carte NVIDIA, et sa puissance comparée à celle que le pilote lui accorde.",
  icon: "monitor",
  sizes: ["m", "s", "l"],
  refresh: 1,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el, ctx);
    const nvidia = snapshot.nvidia;
    if (!nvidia) return emptyWidget(el, ctx, "power", snapshot.nvidiaResting ? "La carte dort" : "Pas de carte NVIDIA");
    const { power, limit, defaultLimit, temperature, clock } = nvidia;
    const capped = limit && defaultLimit && limit < defaultLimit / 2;
    const tempTone = levelTone(temperature || 0, 83, 90);

    if (ctx.size === "s") {
      const state = mount(el, ctx, "s", `<div class="perf-w">
        <div class="perf-w-big"><span class="perf-num"></span><small>°C</small></div>
        <div class="perf-w-sub"></div>
        <div class="perf-m-track" title="Puissance consommée sur la limite accordée"><i></i></div>
        <div class="perf-w-line"></div>
      </div>`);
      const root = state.root;
      rollTo(root.querySelector(".perf-num"), temperature != null ? integer.format(temperature) : null);
      root.querySelector(".perf-w-big small").hidden = temperature == null;
      setTone(root.querySelector(".perf-w-big"), tempTone);
      const sub = `${power != null ? watts(power) : ""}${limit != null ? ` sur ${watts(limit)}` : ""}`;
      const subNode = root.querySelector(".perf-w-sub");
      subNode.textContent = sub;
      subNode.title = sub;
      setTone(subNode, capped ? "bad" : "");
      root.querySelector(".perf-m-track > i").style.width = `${limit && power != null ? Math.min(100, (power / limit) * 100) : 0}%`;
      brakeLine(root.querySelector(".perf-w-line"), data.brakes.filter((brake) => GPU_BRAKES.includes(brake.kind)));
      return;
    }

    const large = ctx.size === "l";
    const state = mount(el, ctx, ctx.size, `<div class="perf-w">
      <div class="perf-w-stats">
        <div class="perf-w-stat"><div class="perf-w-label">Température</div><div class="perf-w-value" data-stat="temp"><span class="perf-num"></span><small>°C</small></div></div>
        <div class="perf-w-stat"><div class="perf-w-label" title="Consommée sur autorisée">Puissance</div><div class="perf-w-value" data-stat="power"><span class="perf-num"></span><small></small></div></div>
        <div class="perf-w-stat"><div class="perf-w-label">Fréquence</div><div class="perf-w-value" data-stat="clock"><span class="perf-num"></span><small>MHz</small></div></div>
      </div>
      <div class="${large ? "perf-w-chart" : "perf-w-spark"}"></div>
      ${large ? '<div class="perf-w-line"></div>' : ""}
    </div>`, (s) => {
      if (!large) bleed(el, s.root);
      s.charts = [new LiveChart(s.root.querySelector(large ? ".perf-w-chart" : ".perf-w-spark"), {
        label: "Puissance de la carte graphique",
        series: [{ value: field("gpuPower"), label: "Consommée" }, { value: field("gpuLimit"), label: "Autorisée" }],
        format: watts,
        axis: large,
        window: large ? WINDOW : 60,
      })];
      s.stop = chartLoop(s);
    });
    const root = state.root;
    const stat = (key, value, tone = "", unitText) => {
      const node = root.querySelector(`[data-stat="${key}"]`);
      rollTo(node.querySelector(".perf-num"), value);
      const unitNode = node.querySelector("small");
      if (unitText != null) unitNode.textContent = unitText;
      unitNode.hidden = value == null;
      setTone(node, tone);
    };
    stat("temp", temperature != null ? integer.format(temperature) : null, tempTone);
    stat("power", power != null ? integer.format(power) : null, capped ? "bad" : "", limit != null ? `/${NB}${integer.format(limit)}${NB}W` : "W");
    root.querySelector('[data-stat="power"]').title = limit != null ? `sur ${watts(limit)} autorisés` : "";
    stat("clock", clock != null ? integer.format(clock) : null);
    state.charts[0].set(data.history);
    if (large) brakeLine(root.querySelector(".perf-w-line"), data.brakes);
  },
});

