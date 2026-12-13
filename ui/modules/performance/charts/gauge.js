/* --- Jauge de puissance ------------------------------------------------

  Graduations sur un demi-cercle, une aiguille pour la puissance consommée,
  deux repères : la limite accordée (trait plein) et la puissance normale
  (pointillé). Entre les deux, ce que la limite retire. Le chiffre est sous
  la jauge, jamais traversé par l'aiguille.
*/
const GAUGE = { cx: 150, cy: 132, ticks: 43 };
const springEase = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
const smoothEase = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

class PowerGauge {
  constructor(svg) {
    this.svg = svg;
    this.max = null;
    this.shown = { power: 0, limit: 0, normal: 0 };
    this.has = { limit: false, normal: false };
    this.anims = {};
  }

  angle(value) {
    return ((-90 + (180 * Math.min(Math.max(value, 0), this.max)) / this.max) * Math.PI) / 180;
  }

  point(angle, radius) {
    return [GAUGE.cx + radius * Math.sin(angle), GAUGE.cy - radius * Math.cos(angle)];
  }

  build() {
    const { cx, cy, ticks } = GAUGE;
    let html = "";
    for (let i = 0; i < ticks; i += 1) {
      const value = (this.max * i) / (ticks - 1);
      const a = this.angle(value);
      const [x1, y1] = this.point(a, 92);
      const [x2, y2] = this.point(a, i % 10 === 0 ? 110 : 106);
      html += `<line class="perf-pg-tick" data-v="${value}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" />`;
    }
    html += `<path class="perf-pg-band" />
      <line class="perf-pg-normal" /><line class="perf-pg-limit" />
      <text class="perf-pg-label limit"><tspan class="v"></tspan><tspan class="sub" dy="14">accordés</tspan></text>
      <text class="perf-pg-label normal"><tspan class="v"></tspan><tspan class="sub" dy="14">normale</tspan></text>
      <line class="perf-pg-needle" x1="${cx}" y1="${cy}" /><circle class="perf-pg-hub" cx="${cx}" cy="${cy}" r="4.5" />
      <text class="perf-pg-end" x="${cx - 101}" y="${cy + 20}" text-anchor="middle">0</text>
      <text class="perf-pg-end" x="${cx + 101}" y="${cy + 20}" text-anchor="middle">${watts(this.max)}</text>`;
    this.svg.innerHTML = html;
    this.ticks = [...this.svg.querySelectorAll(".perf-pg-tick")];
  }

  /* Étiquette d'un repère : son angle est borné pour qu'elle reste dans la jauge. */
  label(node, value) {
    const a = Math.max(-0.84, Math.min(0.84, this.angle(value)));
    const [x, y] = this.point(a, 126);
    node.setAttribute("text-anchor", Math.abs(a) < 0.2 ? "middle" : a < 0 ? "end" : "start");
    node.querySelectorAll("tspan").forEach((tspan) => tspan.setAttribute("x", x.toFixed(1)));
    node.querySelector(".v").setAttribute("y", (y - 4).toFixed(1));
    return a;
  }

  marker(node, value) {
    const a = this.angle(value);
    const [x1, y1] = this.point(a, 86);
    const [x2, y2] = this.point(a, 116);
    node.setAttribute("x1", x1.toFixed(1));
    node.setAttribute("y1", y1.toFixed(1));
    node.setAttribute("x2", x2.toFixed(1));
    node.setAttribute("y2", y2.toFixed(1));
  }

  draw() {
    const svg = this.svg;
    const { shown, has } = this;
    const [nx, ny] = this.point(this.angle(shown.power), 80);
    const needle = svg.querySelector(".perf-pg-needle");
    needle.setAttribute("x2", nx.toFixed(1));
    needle.setAttribute("y2", ny.toFixed(1));
    const limitLine = svg.querySelector(".perf-pg-limit");
    const limitLabel = svg.querySelector(".perf-pg-label.limit");
    const normalLine = svg.querySelector(".perf-pg-normal");
    const normalLabel = svg.querySelector(".perf-pg-label.normal");
    limitLine.style.opacity = has.limit ? 1 : 0;
    limitLabel.style.opacity = has.limit ? 1 : 0;
    this.marker(limitLine, shown.limit);
    this.marker(normalLine, shown.normal);
    const limitAngle = this.label(limitLabel, shown.limit);
    const normalAngle = this.label(normalLabel, shown.normal);
    limitLabel.querySelector(".v").textContent = watts(shown.limit);
    normalLabel.querySelector(".v").textContent = watts(shown.normal);
    // Repères trop proches : la limite seule, son étiquette suffit.
    const together = has.limit && Math.abs(normalAngle - limitAngle) < 0.45;
    normalLine.style.opacity = has.normal && !(has.limit && Math.abs(shown.normal - shown.limit) < this.max * 0.04) ? 1 : 0;
    normalLabel.style.opacity = has.normal && !together ? 1 : 0;
    // Ce que la limite retire : un pointillé de la limite accordée à la normale.
    const band = svg.querySelector(".perf-pg-band");
    if (has.limit && has.normal && shown.normal - shown.limit > this.max * 0.01) {
      const [bx0, by0] = this.point(this.angle(shown.limit), 86);
      const [bx1, by1] = this.point(this.angle(shown.normal), 86);
      band.setAttribute("d", `M${bx0.toFixed(1)} ${by0.toFixed(1)}A86 86 0 0 1 ${bx1.toFixed(1)} ${by1.toFixed(1)}`);
    } else {
      band.setAttribute("d", "");
    }
    for (const tick of this.ticks) {
      const value = Number(tick.dataset.v);
      tick.classList.toggle("on", value <= shown.power + 0.01 && shown.power > 0);
      tick.classList.toggle("locked", has.limit && value > shown.limit + 0.01);
    }
  }

  to(key, value, duration, ease) {
    if (Math.abs(this.shown[key] - value) < 0.01) return;
    cancelAnimationFrame(this.anims[key]);
    if (motion.still()) {
      this.shown[key] = value;
      this.draw();
      return;
    }
    const from = this.shown[key];
    const t0 = performance.now();
    const step = (now) => {
      if (!this.svg.isConnected) return;
      const t = Math.min(1, (now - t0) / duration);
      this.shown[key] = from + (value - from) * ease(t);
      this.draw();
      if (t < 1) this.anims[key] = requestAnimationFrame(step);
    };
    this.anims[key] = requestAnimationFrame(step);
  }

  set({ power, limit, normal, max }) {
    if (max !== this.max) {
      const first = this.max == null;
      this.max = max;
      this.build();
      if (first) {
        this.shown.limit = limit ?? max;
        this.shown.normal = normal ?? max;
      }
    }
    this.has = { limit: limit != null, normal: normal != null };
    this.draw();
    // Ressort pour l'aiguille, glissement doux pour les repères.
    this.to("power", power ?? 0, 900, springEase);
    this.to("limit", limit ?? max, 1400, smoothEase);
    this.to("normal", normal ?? max, 1400, smoothEase);
  }
}

