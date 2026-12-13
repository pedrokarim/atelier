/* Une ligne de chiffres, faite pour rester au premier plan par-dessus un jeu
   en fenêtre sans bordure. Pas de courbe ici : rien qui tourne à chaque image
   au-dessus du jeu, seuls les chiffres roulent. */
T.widget({
  id: "performance.overlay",
  module: MODULE,
  title: "En jeu",
  description: "Carte graphique, processeur et ping sur une ligne, à garder par-dessus un jeu en fenêtre sans bordure.",
  icon: "gauge",
  sizes: ["w"],
  refresh: 1,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el, ctx);
    const state = mount(el, ctx, "overlay", `<div class="perf-ov">
      <div class="perf-ov-stats">
        <div><div class="perf-ov-label">Carte</div><div class="perf-ov-value" data-stat="temp"><span class="perf-num"></span><small>°C</small></div></div>
        <div><div class="perf-ov-label" title="Consommée sur autorisée">Puissance</div><div class="perf-ov-value" data-stat="power"><span class="perf-num"></span><small></small></div></div>
        <div><div class="perf-ov-label">Fréquence</div><div class="perf-ov-value" data-stat="clock"><span class="perf-num"></span><small>MHz</small></div></div>
        <div><div class="perf-ov-label">Processeur</div><div class="perf-ov-value" data-stat="cpu"><span class="perf-num"></span><small>%</small></div></div>
        <div><div class="perf-ov-label">Ping</div><div class="perf-ov-value" data-stat="ping"><span class="perf-num"></span><small>ms</small></div></div>
      </div>
      <div class="perf-w-line"></div>
    </div>`);
    const root = state.root;
    const { nvidia, cpu, ping } = snapshot;
    const capped = nvidia && nvidia.limit && nvidia.defaultLimit && nvidia.limit < nvidia.defaultLimit / 2;
    const stat = (key, value, tone = "", unitText) => {
      const node = root.querySelector(`[data-stat="${key}"]`);
      rollTo(node.querySelector(".perf-num"), value);
      const unitNode = node.querySelector("small");
      if (unitText != null) unitNode.textContent = unitText;
      unitNode.hidden = value == null;
      setTone(node, tone);
    };
    stat("temp", nvidia && nvidia.temperature != null ? integer.format(nvidia.temperature) : null, levelTone(nvidia ? nvidia.temperature || 0 : 0, 83, 90));
    stat("power", nvidia && nvidia.power != null ? integer.format(nvidia.power) : null, capped ? "bad" : "", nvidia && nvidia.limit != null ? `/${NB}${integer.format(nvidia.limit)}${NB}W` : "W");
    stat("clock", nvidia && nvidia.clock != null ? integer.format(nvidia.clock) : null);
    stat("cpu", cpu ? integer.format(cpu.usage) : null);
    stat("ping", ping && ping.last != null ? integer.format(ping.last) : null, ping && ping.loss >= 0.05 ? "bad" : "");
    brakeLine(root.querySelector(".perf-w-line"), data.brakes);
  },
});
