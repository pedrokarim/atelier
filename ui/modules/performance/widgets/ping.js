T.widget({
  id: "performance.ping",
  module: MODULE,
  title: "Ping",
  description: "Le ping vers la box ou vers un serveur choisi, et la part des réponses perdues.",
  icon: "activity",
  sizes: ["s", "m"],
  refresh: 1,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el, ctx);
    const ping = snapshot.ping;
    if (!ping) return emptyWidget(el, ctx, "activity", "Aucune adresse à viser");
    const target = ping.gateway ? "la box" : ping.target;
    const lossTone = ping.loss >= 0.05 ? "bad" : ping.loss > 0 ? "warn" : "";
    const small = ctx.size === "s";

    const state = mount(el, ctx, ctx.size, small
      ? `<div class="perf-w">
          <div class="perf-w-big"><span class="perf-num"></span><small>ms</small></div>
          <div class="perf-w-sub"></div>
          <div class="perf-w-pulses"></div>
        </div>`
      : `<div class="perf-w">
          <div class="perf-w-top">
            <div><div class="perf-w-big"><span class="perf-num"></span><small>ms</small></div></div>
            <div class="perf-w-stats">
              <div class="perf-w-stat"><div class="perf-w-label">Moyenne</div><div class="perf-w-value" data-stat="average"><span class="perf-num"></span><small>ms</small></div></div>
              <div class="perf-w-stat"><div class="perf-w-label">Variation</div><div class="perf-w-value" data-stat="jitter"><span class="perf-num"></span><small>ms</small></div></div>
              <div class="perf-w-stat"><div class="perf-w-label">Pertes</div><div class="perf-w-value" data-stat="loss"><span class="perf-num"></span><small>%</small></div></div>
            </div>
          </div>
          <div class="perf-w-sub"></div>
          <div class="perf-w-pulses"></div>
        </div>`, (s) => {
      s.pulses = new Pulses(s.root.querySelector(".perf-w-pulses"));
    });
    const root = state.root;
    rollTo(root.querySelector(".perf-w-big .perf-num"), ping.last != null ? pingNumber(ping.last) : null);
    root.querySelector(".perf-w-big small").hidden = ping.last == null;
    const subNode = root.querySelector(".perf-w-sub");
    const sub = small ? `vers ${target}, ${integer.format(ping.loss * 100)}${NB}% perdus` : `vers ${target}`;
    if (subNode.textContent !== sub) {
      subNode.textContent = sub;
      subNode.title = `vers ${ping.target}`;
    }
    if (small) setTone(subNode, lossTone);
    else {
      const stat = (key, value, tone = "") => {
        const node = root.querySelector(`[data-stat="${key}"]`);
        rollTo(node.querySelector(".perf-num"), value);
        node.querySelector("small").hidden = value == null;
        setTone(node, tone);
      };
      stat("average", ping.average != null ? pingNumber(ping.average) : null);
      stat("jitter", ping.jitter != null ? pingNumber(ping.jitter) : null);
      stat("loss", integer.format(ping.loss * 100), lossTone);
    }
    state.pulses.set(data.history, ping.average);
  },
});

