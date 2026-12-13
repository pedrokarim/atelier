/* --- Courbes qui défilent ----------------------------------------------

  Une courbe en direct : un point par seconde. Le dernier se trace au bord
  droit pendant la seconde, puis tout glisse d'un cran. Le tracé n'est refait
  qu'à l'arrivée d'un point ou quand l'échelle change ; entre les deux, seul
  le groupe glisse (une transformation par image). L'échelle s'ajuste en
  douceur ; la visée et l'infobulle suivent la valeur sous la souris.

  `series` : [{ value: (point) => nombre | null, label }], la première est
  la mesure (trait plein et aplat, ou barres avec `bars`), les suivantes des
  plafonds dans la même unité (pointillés).
*/
const WINDOW = 120;
let chartCount = 0;

const field = (name) => (point) => point[name] ?? null;

class LiveChart {
  constructor(host, options) {
    this.host = host;
    this.o = { axis: true, window: WINDOW, bars: false, smooth: false, format: (value) => integer.format(value), ...options };
    this.points = [];
    this.lastAt = null;
    this.pushedAt = -Infinity;
    this.target = 1;
    this.maxNow = null;
    this.geom = null;
    this.stale = true;
    this.hover = null;
    this.tipKey = "";
    this.drawn = null;
    this.size = { w: 0, h: 0 };
    const id = `perf-lc-${++chartCount}`;
    const { axis, bars, series } = this.o;
    host.innerHTML = `<svg class="perf-lc" role="img" aria-label="${T.escape(this.o.label || "")}">
      <defs>
        <clipPath id="${id}-clip"><rect /></clipPath>
        ${bars ? "" : `<linearGradient id="${id}-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity="0.24" /><stop offset="1" stop-color="currentColor" stop-opacity="0" /></linearGradient>`}
      </defs>
      ${axis ? `<line class="perf-lc-grid g1" /><line class="perf-lc-grid g2" />
        <text class="perf-lc-tick t1" text-anchor="end"></text><text class="perf-lc-tick t2" text-anchor="end"></text>
        <text class="perf-lc-tick x0">il y a ${T.duration(this.o.window)}</text><text class="perf-lc-tick x1" text-anchor="end">maintenant</text>
        <line class="perf-lc-base" />` : ""}
      <g clip-path="url(#${id}-clip)"><g class="perf-lc-move">
        ${bars ? "" : `<path class="perf-lc-area" fill="url(#${id}-fill)" />${series.slice(1).map(() => '<path class="perf-lc-limit" />').join("")}<path class="perf-lc-line" />`}
      </g></g>
      ${bars ? "" : '<circle class="perf-lc-head" r="3.5" visibility="hidden" />'}
      <line class="perf-lc-cross" visibility="hidden" /><circle class="perf-lc-dot" r="4" visibility="hidden" />
    </svg>`;
    this.svg = host.firstElementChild;
    this.move = this.svg.querySelector(".perf-lc-move");
    this.resize = new ResizeObserver(() => {
      this.size = { w: host.clientWidth, h: host.clientHeight };
      this.geom = null;
      this.stale = true;
    });
    this.resize.observe(host);
    this.svg.addEventListener("pointermove", (event) => {
      const box = this.svg.getBoundingClientRect();
      this.hover = { x: event.clientX - box.left, cx: event.clientX, cy: event.clientY };
    });
    this.svg.addEventListener("pointerleave", () => {
      this.hover = null;
      this.tipKey = "";
      this.svg.querySelector(".perf-lc-cross").setAttribute("visibility", "hidden");
      this.svg.querySelector(".perf-lc-dot").setAttribute("visibility", "hidden");
      T.hideTooltip();
    });
  }

  dispose() {
    this.resize.disconnect();
  }

  /* Nouveau relevé : l'historique entier, du plus ancien au plus récent. */
  set(points) {
    const last = points.length ? points[points.length - 1].at : null;
    if (last !== this.lastAt) {
      const fresh = this.lastAt != null && last > this.lastAt && !motion.still();
      this.pushedAt = fresh ? performance.now() : -Infinity;
      this.lastAt = last;
    }
    this.points = points;
    this.stale = true;
    const values = [];
    for (const serie of this.o.series) {
      for (const point of points) {
        const value = serie.value(point);
        if (value != null) values.push(value);
      }
    }
    const peak = values.length ? Math.max(...values) : 0;
    this.target = this.o.max || (this.o.scale ? this.o.scale(peak) : niceMax(Math.max(this.o.floor || 1, peak)));
    if (this.maxNow == null) this.maxNow = this.target;
  }

  /* Repères fixes : marges, axe, zone de découpe. */
  layout() {
    const { w, h } = this.size;
    const { axis, bars } = this.o;
    const svg = this.svg;
    let padL = 0;
    if (axis) {
      const tick = this.o.tick || this.o.format;
      svg.querySelector(".t1").textContent = tick(this.target / 2);
      svg.querySelector(".t2").textContent = tick(this.target);
      const widest = Math.max(svg.querySelector(".t1").getComputedTextLength(), svg.querySelector(".t2").getComputedTextLength());
      padL = Math.max(28, Math.ceil(widest) + 8);
    }
    const padT = axis ? 8 : 6;
    const padB = axis ? 20 : (bars ? 0 : 6);
    const padR = bars ? 0 : 6;
    const pw = Math.max(1, w - padL - padR);
    const ph = Math.max(1, h - padT - padB);
    const geom = { padL, padT, padB, padR, pw, ph, right: padL + pw, base: padT + ph, dx: pw / this.o.window, tickTarget: this.target };
    const clip = svg.querySelector("clipPath rect");
    clip.setAttribute("x", padL);
    clip.setAttribute("y", 0);
    clip.setAttribute("width", pw + padR);
    clip.setAttribute("height", h);
    if (axis) {
      const set = (selector, attributes) => {
        const node = svg.querySelector(selector);
        for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
      };
      set(".perf-lc-base", { x1: padL, x2: w, y1: geom.base + 0.5, y2: geom.base + 0.5 });
      set(".g1", { x1: padL, x2: w, y1: geom.base - ph / 2, y2: geom.base - ph / 2 });
      set(".g2", { x1: padL, x2: w, y1: padT, y2: padT });
      set(".t1", { x: padL - 8, y: geom.base - ph / 2 + 3.5 });
      set(".t2", { x: padL - 8, y: padT + 3.5 });
      set(".x0", { x: padL, y: h - 3 });
      set(".x1", { x: w, y: h - 3 });
    }
    this.geom = geom;
  }

  /* Abscisse d'un instant, le groupe étant à sa place de départ (cran 0). */
  baseX(at) {
    return this.geom.right + this.geom.dx * ((at - this.lastAt) / 1000 + 1);
  }

  y(value) {
    const { base, ph } = this.geom;
    return base - (Math.min(Math.max(value, 0), this.maxNow) / this.maxNow) * ph;
  }

  /* Tracé d'une série, en morceaux séparés par les mesures absentes. */
  paths(serie) {
    const runs = [];
    let run = [];
    for (const point of this.points) {
      const value = serie.value(point);
      if (value == null) {
        if (run.length) runs.push(run);
        run = [];
      } else {
        run.push([this.baseX(point.at), this.y(value)]);
      }
    }
    if (run.length) runs.push(run);
    const f = (n) => n.toFixed(1);
    let line = "";
    let area = "";
    const floor = this.o.axis ? this.geom.base : this.size.h;
    for (const pts of runs) {
      let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const p1 = pts[i];
        const p2 = pts[i + 1];
        if (this.o.smooth) {
          // Courbe lissée : Catmull-Rom converti en Bézier.
          const p0 = pts[i - 1] || p1;
          const p3 = pts[i + 2] || p2;
          d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
        } else {
          d += `L${f(p2[0])} ${f(p2[1])}`;
        }
      }
      line += d;
      area += `${d}L${f(pts[pts.length - 1][0])} ${f(floor)}L${f(pts[0][0])} ${f(floor)}Z`;
    }
    return { line, area };
  }

  rebuild() {
    const svg = this.svg;
    const [main, ...limits] = this.o.series;
    if (this.o.bars) {
      const { dx, base, ph } = this.geom;
      const width = Math.max(1.5, dx * 0.55);
      while (this.move.childElementCount < this.points.length) {
        this.move.insertAdjacentHTML("beforeend", '<rect class="perf-lc-bar" rx="1" />');
      }
      while (this.move.childElementCount > this.points.length) this.move.lastElementChild.remove();
      this.points.forEach((point, index) => {
        const rect = this.move.children[index];
        const value = main.value(point);
        const height = value == null ? 3 : Math.max(1.5, (Math.min(value, this.maxNow) / this.maxNow) * ph);
        rect.setAttribute("x", (this.baseX(point.at) - dx / 2 - width / 2).toFixed(1));
        rect.setAttribute("width", width.toFixed(1));
        rect.setAttribute("y", (base - height).toFixed(1));
        rect.setAttribute("height", height.toFixed(1));
        rect.dataset.height = height;
        rect.classList.toggle("lost", value == null);
      });
    } else {
      const mainPaths = this.paths(main);
      svg.querySelector(".perf-lc-line").setAttribute("d", mainPaths.line);
      svg.querySelector(".perf-lc-area").setAttribute("d", mainPaths.area);
      svg.querySelectorAll(".perf-lc-limit").forEach((node, index) => node.setAttribute("d", this.paths(limits[index]).line));
    }
  }

  /* Une image : glissement, tête de la courbe, visée. */
  frame(now) {
    const { w, h } = this.size;
    if (w < 40 || h < 20) return;
    // Sans mesure, l'axe se pose quand même : la courbe vide reste lisible.
    if (!this.points.length) {
      if (!this.geom) this.layout();
      return;
    }
    const still = motion.still();
    const frac = still ? 1 : Math.min(1, Math.max(0, (now - this.pushedAt) / 1000));
    let scaling = false;
    if (this.maxNow !== this.target) {
      const next = still ? this.target : this.maxNow + (this.target - this.maxNow) * 0.18;
      this.maxNow = Math.abs(next - this.target) < this.target * 0.004 ? this.target : next;
      scaling = true;
    }
    if (!this.geom || (this.o.axis && this.geom.tickTarget !== this.target)) {
      this.layout();
      this.stale = true;
    }
    if (!this.stale && !scaling && frac === this.drawn && !this.hover) return;
    if (this.stale || scaling) {
      this.rebuild();
      this.stale = false;
    }
    const { dx, right, padL, padT, base } = this.geom;
    this.move.setAttribute("transform", `translate(${(-frac * dx).toFixed(2)} 0)`);
    this.drawn = frac;

    const main = this.o.series[0];
    const n = this.points.length;
    if (this.o.bars) {
      // La dernière barre pousse pendant le premier tiers de la seconde.
      const rect = this.move.children[n - 1];
      if (rect) {
        const grow = 1 - Math.pow(1 - Math.min(1, frac * 3), 3);
        const height = Number(rect.dataset.height) * grow;
        rect.setAttribute("y", (base - height).toFixed(1));
        rect.setAttribute("height", height.toFixed(1));
      }
    } else {
      // La tête suit la valeur au bord droit, entre l'avant-dernier et le dernier point.
      const head = this.svg.querySelector(".perf-lc-head");
      const b = this.points[n - 1];
      const a = this.points[n - 2];
      const xb = this.baseX(b.at) - frac * dx;
      const vb = main.value(b);
      let spot = null;
      if (xb <= right + 0.5) {
        if (vb != null) spot = [xb, vb];
      } else if (a) {
        const xa = this.baseX(a.at) - frac * dx;
        const va = main.value(a);
        if (va != null && vb != null && xb > xa) spot = [right, va + (vb - va) * ((right - xa) / (xb - xa))];
      }
      head.setAttribute("visibility", spot ? "visible" : "hidden");
      if (spot) {
        head.setAttribute("cx", spot[0].toFixed(1));
        head.setAttribute("cy", this.y(spot[1]).toFixed(1));
      }
    }

    const cross = this.svg.querySelector(".perf-lc-cross");
    const dot = this.svg.querySelector(".perf-lc-dot");
    if (!this.hover || this.hover.x < padL) {
      cross.setAttribute("visibility", "hidden");
      dot.setAttribute("visibility", "hidden");
      if (this.tipKey) {
        this.tipKey = "";
        T.hideTooltip();
      }
      return;
    }
    // Le point le plus proche de la souris, à sa place du moment.
    let index = 0;
    let best = Infinity;
    const offset = this.o.bars ? dx / 2 : 0;
    this.points.forEach((point, i) => {
      const distance = Math.abs(this.baseX(point.at) - offset - frac * dx - this.hover.x);
      if (distance < best) {
        best = distance;
        index = i;
      }
    });
    const point = this.points[index];
    const px = Math.min(right, this.baseX(point.at) - offset - frac * dx);
    const value = main.value(point);
    cross.setAttribute("x1", px.toFixed(1));
    cross.setAttribute("x2", px.toFixed(1));
    cross.setAttribute("y1", padT);
    cross.setAttribute("y2", base);
    cross.setAttribute("visibility", "visible");
    dot.setAttribute("visibility", value == null || this.o.bars ? "hidden" : "visible");
    if (value != null && !this.o.bars) {
      dot.setAttribute("cx", px.toFixed(1));
      dot.setAttribute("cy", this.y(value).toFixed(1));
    }
    const key = `${point.at}|${this.hover.cx}|${this.hover.cy}`;
    if (key === this.tipKey) return;
    this.tipKey = key;
    const missing = this.o.bars ? "perdu" : "aucune mesure";
    const rows = this.o.series.map((serie) => {
      const v = serie.value(point);
      return `<div class="tooltip-row"><span class="grow">${T.escape(serie.label)}</span><b>${v == null ? missing : T.escape(this.o.format(v))}</b></div>`;
    }).join("");
    T.showTooltip(`<div class="tooltip-title">${T.escape(T.capitalize(agoLabel(point.at, this.lastAt)))}</div>${rows}`, this.hover.cx, this.hover.cy);
  }
}

