T.widget({
  id: "system.memory",
  module: MODULE,
  title: "Mémoire",
  description: "La part de mémoire occupée, et ce qui l’occupe : applications, noyau, disponible.",
  icon: "memory",
  sizes: ["m", "s"],
  refresh: 4,
  async render(el, ctx) {
    const data = await ctx.request("overview");
    const { memory, breakdown, alerts } = data;
    const total = Math.max(1, memory.total);
    const ratio = Math.min(1, breakdown.used / total);
    const state = ctx.state;

    if (!state.ticks) {
      const parts = ctx.size === "s" ? "" : `<div class="sys-gauge-parts">${["apps", "kernel", "free"].map((id) => `
        <div class="sys-gauge-part" data-part="${id}"><i></i><span>${{ apps: "Applications", kernel: "Noyau", free: "Disponible" }[id]}</span><b></b></div>`).join("")}</div>`;
      el.innerHTML = `<div class="sys-gauge-wrap">
        <div class="sys-gauge" role="img">${gaugeSvg()}
          <div class="sys-gauge-center"><div class="sys-gauge-value" data-value="0"></div><div class="w-sub"></div></div>
        </div>${parts}</div>`;
      state.ticks = [...el.querySelectorAll(".gt")];
      state.lit = -1;
      el.querySelector(".sys-gauge").addEventListener("click", () => ctx.open("system/processes"));
    }

    // Les graduations s'allument une à une, dans le sens de l'aiguille.
    const pressure = alerts.find((alert) => alert.kind === "pressure");
    el.querySelector(".sys-gauge").style.setProperty("--gauge-on", pressure ? (pressure.tone === "critical" ? "var(--critical)" : "var(--warning)") : "var(--mod)");
    const lit = Math.round(ratio * (GAUGE_TICKS - 1));
    const from = state.lit;
    state.ticks.forEach((tick, index) => {
      const on = index <= lit;
      if (tick.classList.contains("on") === on) return;
      const delay = M.still() ? 0 : Math.abs(index - (from < 0 ? 0 : from)) * 12;
      setTimeout(() => tick.classList.toggle("on", index <= state.lit), delay);
    });
    state.lit = lit;
    el.querySelector(".needle").style.transform = `rotate(${-90 + ratio * 180}deg)`;
    setValue(el.querySelector(".sys-gauge-value"), breakdown.used, bytesHtml, 900);
    const share = `${percent(ratio * 100)} de ${bytes(memory.total)}`;
    el.querySelector(".sys-gauge-center .w-sub").textContent = share;
    el.querySelector(".sys-gauge").setAttribute("aria-label", `Mémoire occupée${NB}: ${bytes(breakdown.used)}, ${share}`);

    if (ctx.size !== "s") {
      const values = { apps: breakdown.apps, kernel: breakdown.kernel, free: breakdown.available };
      const swatches = { apps: PART_COLORS.apps, kernel: kernelColor(alerts), free: PART_COLORS.free };
      for (const [id, value] of Object.entries(values)) {
        const row = el.querySelector(`.sys-gauge-part[data-part="${id}"]`);
        const swatch = row.querySelector("i");
        swatch.style.background = swatches[id];
        swatch.style.boxShadow = id === "free" ? "inset 0 0 0 1px var(--border-strong)" : "";
        const tone = partTone(id, alerts);
        const valueNode = row.querySelector("b");
        valueNode.className = tone ? toneText(tone) : "";
        setValue(valueNode, value, bytes, 900);
        row.title = PART_TIPS[id];
      }
    }
  },
});

/*
  Arrêt en deux temps dans un widget, trop petit pour une boîte de dialogue :
  le premier clic arme le bouton, le second, dans les 4 secondes, arrête.
*/
const armed = new Map();
const outcomes = new Map();

