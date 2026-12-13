T.widget({
  id: "performance.cpu",
  module: MODULE,
  title: "Processeur",
  description: "Occupation et fréquence réelle du processeur, avec sa courbe.",
  icon: "cpu",
  sizes: ["s", "m"],
  refresh: 1,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const cpu = data.snapshot && data.snapshot.cpu;
    if (!cpu) return waiting(el, ctx);
    const state = mount(el, ctx, "cpu", `<div class="perf-w">
      <div class="perf-w-big"><span class="perf-num"></span><small>%</small></div>
      <div class="perf-w-sub"></div>
      <div class="perf-w-spark"></div>
    </div>`, (s) => {
      bleed(el, s.root);
      // Courbe qui défile : 40 secondes dans un petit widget, une minute dans un large.
      s.charts = [new LiveChart(s.root.querySelector(".perf-w-spark"), {
        label: "Occupation du processeur",
        series: [{ value: field("cpuUsage"), label: "Occupation" }],
        format: percent,
        max: 100,
        axis: false,
        smooth: true,
        window: ctx.size === "s" ? 40 : 60,
      })];
      s.stop = chartLoop(s);
    });
    const root = state.root;
    rollTo(root.querySelector(".perf-num"), integer.format(cpu.usage));
    const speed = (cpu.baseMhz * cpu.performance) / 100;
    const sub = speed ? `${gigahertz(speed)}, ${percent(cpu.performance)} de la base` : "";
    const subNode = root.querySelector(".perf-w-sub");
    subNode.textContent = sub;
    subNode.title = sub;
    setTone(subNode, cpu.performance < 70 && cpu.usage >= 50 ? "warn" : "");
    state.charts[0].set(data.history);
  },
});

/*
  Impulsions du ping : une barre par seconde, la plus récente à droite. À
  chaque mesure, la nouvelle barre pousse et la rangée glisse d'un cran
  vers la gauche. Une réponse perdue est une barre basse, couleur d'alerte.
*/
class Pulses {
  constructor(host) {
    host.innerHTML = '<span class="perf-ping-line" aria-hidden="true" hidden></span><div class="perf-pulse-row"></div>';
    this.host = host;
    this.row = host.lastElementChild;
    this.line = host.firstElementChild;
    this.lastAt = null;
    // Le widget change de taille : la rangée se recoupe tout de suite.
    this.resize = new ResizeObserver(() => { if (this.points) this.set(this.points, this.average, true); });
    this.resize.observe(host);
  }

  set(points, average, quiet = false) {
    this.points = points;
    this.average = average;
    const capacity = Math.max(1, Math.floor((this.host.clientWidth + 4) / 8));
    const list = points.slice(-capacity);
    // Échelle tirée du ping moyen : un pic isolé touche le haut sans écraser les autres barres.
    const max = niceMax(Math.max(20, (average || 0) * 2.5));
    const bars = new Map([...this.row.children].map((bar) => [Number(bar.dataset.at), bar]));
    const keep = new Set(list.map((point) => point.at));
    bars.forEach((bar, at) => { if (!keep.has(at)) bar.remove(); });
    let added = 0;
    const animate = !quiet && this.lastAt != null && !motion.still();
    list.forEach((point, index) => {
      let bar = bars.get(point.at);
      if (!bar) {
        bar = document.createElement("i");
        bar.dataset.at = point.at;
        if (animate && point.at > this.lastAt) {
          added += 1;
          bar.animate([{ transform: "scaleY(0)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(0.34, 1.5, 0.64, 1)" });
        }
      }
      if (this.row.children[index] !== bar) this.row.insertBefore(bar, this.row.children[index] || null);
      bar.className = `perf-pulse${point.ping == null ? " lost" : ""}`;
      bar.style.height = point.ping == null ? "" : `${Math.min(100, (point.ping / max) * 100)}%`;
      bar.title = point.ping == null ? "Réponse perdue" : millis(point.ping);
    });
    if (added) this.row.animate([{ transform: `translateX(${8 * Math.min(added, 2)}px)` }, { transform: "none" }], { duration: 600, easing: "linear" });
    this.lastAt = list.length ? list[list.length - 1].at : this.lastAt;
    // Trait pointillé : le ping moyen.
    this.line.hidden = average == null;
    if (average != null) this.line.style.bottom = `${Math.min(100, (average / max) * 100)}%`;
  }
}

