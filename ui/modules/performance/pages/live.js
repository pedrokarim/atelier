/* --- Page : en direct -------------------------------------------------- */

const GPU_HTML = {
  nvidia: () => `
    <div class="perf-gpu-top">
      <div class="perf-power">
        <svg class="perf-gauge" viewBox="0 0 300 160" role="img" aria-label="Puissance consommée, limite accordée et puissance normale"></svg>
        <div class="perf-power-read">
          <div class="perf-big"><span class="perf-num" data-value="power"></span><small>W</small></div>
          <div class="perf-power-sub"></div>
        </div>
      </div>
      <div class="perf-metrics">
        ${metricHtml("limit", "Limite accordée", "W")}
        ${metricHtml("clock", "Fréquence", "MHz")}
        ${metricHtml("temp", "Température", "°C", { marks: [75.7, 85.7], trackTitle: `Seuils${NB}: 83${NB}°C, puis 90${NB}°C` })}
        ${metricHtml("vram", "Mémoire vidéo", "Go")}
      </div>
    </div>
    <p class="perf-hold"></p>
    <div class="perf-charts-wrap"><div class="perf-charts three">
      ${chartHtml("power", "Puissance", { legend: legendHtml("Consommée", "Autorisée") })}
      ${chartHtml("clock", "Fréquence")}
      ${chartHtml("temp", "Température")}
    </div></div>`,
  discrete: () => `
    <div class="perf-metrics">
      ${metricHtml("load", "Charge", "%")}
      ${metricHtml("vram", "Mémoire vidéo", "Go")}
    </div>
    <div class="perf-charts-wrap"><div class="perf-charts">${chartHtml("load", "Charge")}</div></div>`,
  resting: () => emptyHtml("power", `La carte NVIDIA dort${NB}: aucun programme ne s’en sert. La lancer pour la mesurer viderait la batterie.`, "sleep"),
  none: () => emptyHtml("monitor", "Aucune carte graphique dédiée sur cet ordinateur.", "sleep"),
};

function updateGpu(view, snapshot, history) {
  const card = view.part("gpu");
  const nvidia = snapshot.nvidia;
  const discrete = (snapshot.adapters || []).find((adapter) => !adapter.integrated);
  const mode = nvidia ? "nvidia" : snapshot.nvidiaResting ? "resting" : discrete ? "discrete" : "none";
  const sub = card.querySelector(".card-sub");
  const name = nvidia ? nvidia.name : discrete ? discrete.name : "";
  sub.textContent = chipName(name);
  const logo = card.querySelector(".perf-logo");
  if (logo.dataset.name !== name) {
    logo.dataset.name = name;
    logo.innerHTML = T.vendor(name, 18);
  }
  logo.hidden = !name;
  sub.title = nvidia ? `${nvidia.name}, pilote ${nvidia.driver}` : name;

  const body = setMode(view, card, mode, GPU_HTML[mode](), (scope) => {
    if (mode === "nvidia") {
      view.gauge = new PowerGauge(scope.querySelector(".perf-gauge"));
      view.gpuCharts = {
        power: addChart(view, scope, "power", { label: "Puissance de la carte graphique", series: [{ value: field("gpuPower"), label: "Consommée" }, { value: field("gpuLimit"), label: "Autorisée" }], format: (value) => `${decimal1.format(value)}${NB}W`, tick: (value) => integer.format(value) }),
        clock: addChart(view, scope, "clock", { label: "Fréquence de la carte graphique", series: [{ value: field("gpuClock"), label: "Fréquence" }], format: megahertz, tick: (value) => integer.format(value) }),
        temp: addChart(view, scope, "temp", { label: "Température de la carte graphique", series: [{ value: field("gpuTemp"), label: "Température" }], format: celsius, max: 100 }),
      };
    } else if (mode === "discrete") {
      view.gpuCharts = { load: addChart(view, scope, "load", { label: "Charge de la carte graphique", series: [{ value: field("gpuLoad"), label: "Charge" }], format: percent, max: 100 }) };
    }
  });

  if (mode === "discrete") {
    const vram = byteParts(discrete.memoryUsed);
    setMetric(body, "load", { value: integer.format(discrete.load), track: discrete.load, tone: levelTone(discrete.load, 75, 90) });
    setMetric(body, "vram", { value: vram.text, unit: vram.unit, track: discrete.dedicated ? (discrete.memoryUsed / discrete.dedicated) * 100 : 0, sub: discrete.dedicated ? `sur ${bytes(discrete.dedicated)}` : "" });
    body.querySelector('[data-head="load"]').textContent = percent(discrete.load);
    view.gpuCharts.load.set(history);
  }
  if (mode !== "nvidia") return;

  const { power, limit, defaultLimit: normal, temperature, clock, maxClock } = nvidia;
  const gaugeMax = nvidia.maxLimit || niceMax(Math.max(normal || 0, limit || 0, power || 0, 1) * 1.05);
  view.gauge.set({ power, limit, normal, max: gaugeMax });
  rollTo(body.querySelector('[data-value="power"]'), power != null ? decimal1.format(power) : null);
  body.querySelector(".perf-big small").hidden = power == null;
  body.querySelector(".perf-power-sub").textContent = limit && power != null
    ? `${percent((power / limit) * 100)} de la limite accordée`
    : "limite inconnue";

  const share = limit && normal ? limit / normal : 1;
  setMetric(body, "limit", { value: limit != null ? integer.format(limit) : null, track: normal ? share * 100 : 100, sub: normal != null ? `normale${NB}: ${watts(normal)}` : "", tone: share < 0.5 ? "bad" : "" });
  setMetric(body, "clock", { value: clock != null ? integer.format(clock) : null, track: maxClock ? (clock / maxClock) * 100 : 0, sub: maxClock ? `jusqu’à ${megahertz(maxClock)}` : "" });
  setMetric(body, "temp", { value: temperature != null ? integer.format(temperature) : null, track: temperature != null ? ((temperature - 30) / 70) * 100 : 0, sub: nvidia.load != null ? `charge${NB}: ${percent(nvidia.load)}` : "", tone: levelTone(temperature || 0, 83, 90) });
  const vram = nvidia.memoryUsed != null ? byteParts(nvidia.memoryUsed) : null;
  setMetric(body, "vram", { value: vram ? vram.text : null, unit: vram ? vram.unit : "", track: nvidia.memoryTotal ? (nvidia.memoryUsed / nvidia.memoryTotal) * 100 : 0, sub: nvidia.memoryTotal ? `sur ${bytes(nvidia.memoryTotal)}` : "" });

  const reasons = reasonList(nvidia.reasons);
  const busy = reasons.filter((reason) => reason !== "au repos");
  const [tone, iconName, text] = busy.length
    ? ["is-warn", "alert", `Ce qui la retient${NB}: ${busy.join(", ")}.`]
    : reasons.length
      ? ["is-ok", "check", `Au repos${NB}: aucun jeu ne la sollicite.`]
      : ["is-ok", "check", `Rien ne la retient${NB}: elle monte aussi haut que le jeu le demande.`];
  const hold = body.querySelector(".perf-hold");
  if (hold.dataset.text !== text) {
    hold.dataset.text = text;
    hold.innerHTML = `<span class="${tone}">${T.icon(iconName, 16)}</span><span>${T.escape(text)}</span>`;
  }

  body.querySelector('[data-head="power"]').textContent = power != null ? watts(power) : "";
  body.querySelector('[data-head="clock"]').textContent = clock != null ? megahertz(clock) : "";
  body.querySelector('[data-head="temp"]').textContent = temperature != null ? celsius(temperature) : "";
  view.gpuCharts.clock.o.max = maxClock ? niceMax(maxClock) : undefined;
  Object.values(view.gpuCharts).forEach((chart) => chart.set(history));
}

const CPU_HTML = () => `
  <div class="perf-split">
    <div class="perf-metrics one">
      ${metricHtml("usage", "Occupation", "%")}
      ${metricHtml("speed", "Fréquence réelle", "GHz", { track: false })}
    </div>
    <div class="perf-charts-wrap"><div class="perf-charts two">
      ${chartHtml("usage", "Occupation")}
      ${chartHtml("perf", "Fréquence, en % de la fréquence de base")}
    </div></div>
  </div>`;

function updateCpu(view, snapshot, history) {
  const card = view.part("cpu");
  const cpu = snapshot.cpu;
  card.querySelector(".card-sub").textContent = cpu && cpu.baseMhz ? `Fréquence de base ${gigahertz(cpu.baseMhz)}` : "";
  if (!cpu) {
    setMode(view, card, "wait", '<div class="skeleton" style="height:120px"></div>');
    return;
  }
  const body = setMode(view, card, "ready", CPU_HTML(), (scope) => {
    view.cpuCharts = [
      addChart(view, scope, "usage", { label: "Occupation du processeur", series: [{ value: field("cpuUsage"), label: "Occupation" }], format: percent, max: 100 }),
      addChart(view, scope, "perf", { label: "Fréquence du processeur", series: [{ value: field("cpuPerformance"), label: "Fréquence" }], format: percent, floor: 100 }),
    ];
  });
  const speed = (cpu.baseMhz * cpu.performance) / 100;
  setMetric(body, "usage", { value: integer.format(cpu.usage), track: cpu.usage });
  setMetric(body, "speed", {
    value: speed ? decimal1.format(speed / 1000) : null,
    sub: cpu.baseMhz ? `${percent(cpu.performance)} de sa fréquence de base` : "",
    tone: cpu.performance < 70 && cpu.usage >= 50 ? "warn" : "",
  });
  body.querySelector('[data-head="usage"]').textContent = percent(cpu.usage);
  body.querySelector('[data-head="perf"]').textContent = percent(cpu.performance);
  view.cpuCharts.forEach((chart) => chart.set(history));
}

const NET_HTML = {
  ping: () => `
    <div class="perf-split">
      <div class="perf-metrics">
        ${metricHtml("ping", "Ping", "ms", { track: false })}
        ${metricHtml("loss", "Pertes", "%", { track: false })}
        ${metricHtml("jitter", "Variation", "ms", { track: false })}
        ${metricHtml("received", "Reçu", "", { track: false })}
      </div>
      <div class="perf-charts-wrap"><div class="perf-charts two">
        ${chartHtml("ping", "Ping, une impulsion par seconde")}
        ${chartHtml("received", "Débit reçu")}
      </div></div>
    </div>`,
  none: () => `
    <div class="perf-split">
      <div class="perf-metrics">
        ${metricHtml("ping", "Ping", "ms", { track: false })}
        ${metricHtml("received", "Reçu", "", { track: false })}
      </div>
      <div class="perf-charts-wrap"><div class="perf-charts">${chartHtml("received", "Débit reçu")}</div></div>
    </div>`,
};

function updateNetwork(view, snapshot, history) {
  const card = view.part("net");
  const ping = snapshot.ping;
  const traffic = snapshot.network;
  const target = ping ? (ping.gateway ? `la box (${ping.target})` : ping.target) : "";
  const sub = card.querySelector(".card-sub");
  sub.textContent = ping ? `ping vers ${target}` : "";
  sub.title = sub.textContent;
  const mode = ping ? "ping" : "none";
  const body = setMode(view, card, mode, NET_HTML[mode](), (scope) => {
    view.netCharts = [addChart(view, scope, "received", {
      label: "Débit reçu",
      series: [{ value: field("received"), label: "Reçu" }],
      format: rate,
      tick: rateTick,
      scale: (peak) => {
        const unit = peak >= 1024 ** 2 ? 1024 ** 2 : 1024;
        return niceMax(Math.max(1, peak / unit), [1, 2, 5, 10]) * unit;
      },
    })];
    if (mode === "ping") {
      view.netCharts.push(addChart(view, scope, "ping", { label: "Ping", series: [{ value: field("ping"), label: "Ping" }], format: millis, floor: 20, bars: true }));
    }
  });

  if (ping) {
    setMetric(body, "ping", { value: ping.last != null ? pingNumber(ping.last) : null, sub: ping.average != null ? `moyenne${NB}: ${millis(ping.average)}` : "aucune réponse" });
    setMetric(body, "loss", { value: integer.format(ping.loss * 100), sub: `sur ${ping.samples}${NB}essai${ping.samples > 1 ? "s" : ""}`, tone: ping.loss >= 0.05 ? "bad" : ping.loss > 0 ? "warn" : "" });
    setMetric(body, "jitter", { value: ping.jitter != null ? decimal1.format(ping.jitter) : null, sub: "d’une seconde à l’autre" });
    const last = history.length ? history[history.length - 1].ping : ping.last;
    body.querySelector('[data-head="ping"]').textContent = last == null ? "perdu" : millis(last);
  } else {
    setMetric(body, "ping", { value: null, sub: "aucune adresse à viser" });
  }
  const received = traffic ? byteParts(traffic.received) : null;
  setMetric(body, "received", { value: received ? received.text : null, unit: received ? `${received.unit}/s` : "", sub: traffic ? `envoyé${NB}: ${rate(traffic.sent)}` : "" });
  body.querySelector('[data-head="received"]').textContent = traffic ? rate(traffic.received) : "";
  view.netCharts.forEach((chart) => chart.set(history));
}

function updateDisks(view, snapshot, history) {
  const card = view.part("disks");
  const disks = snapshot.disks || [];
  card.hidden = !disks.length;
  const box = card.querySelector(".perf-disk-rows");
  const names = disks.map((disk) => disk.name).join("|");
  if (box.dataset.names !== names) {
    view.charts = view.charts.filter((chart) => {
      if (!box.contains(chart.host)) return true;
      chart.dispose();
      return false;
    });
    box.dataset.names = names;
    box.innerHTML = `<div class="perf-disk-row head"><span>Disque</span><span title="Activité, deux dernières minutes">Activité, deux dernières minutes</span><span class="n">Occupé</span><span class="n">Lecture</span><span class="n">Écriture</span></div>
      ${disks.map((disk, index) => `<div class="perf-disk-row" data-disk="${index}">
        <span class="name" title="Disque ${T.escape(disk.name)}">Disque ${T.escape(disk.name)}</span>
        <div class="perf-strip" data-chart="disk-${index}"></div>
        <span class="busy"></span><span class="n r"></span><span class="n w"></span>
      </div>`).join("")}`;
    view.diskCharts = disks.map((disk, index) => addChart(view, box, `disk-${index}`, {
      label: `Activité du disque ${disk.name}`,
      series: [{
        label: "Occupé",
        // Un relevé ancien n'a que le disque le plus occupé : il ne vaut que s'il n'y en a qu'un.
        value: (point) => (point.disks ? point.disks[disk.name] ?? null : disks.length === 1 ? point.disk ?? null : null),
      }],
      format: percent,
      max: 100,
      bars: true,
      axis: false,
    }));
  }
  disks.forEach((disk, index) => {
    const row = box.querySelector(`[data-disk="${index}"]`);
    const busy = row.querySelector(".busy");
    rollTo(busy, percent(disk.active));
    setTone(busy, levelTone(disk.active, 60, 90));
    const read = row.querySelector(".r");
    const write = row.querySelector(".w");
    read.textContent = rate(disk.read);
    read.title = `Lecture${NB}: ${rate(disk.read)}`;
    write.textContent = rate(disk.write);
    write.title = `Écriture${NB}: ${rate(disk.write)}`;
    view.diskCharts[index].set(history);
  });
}

function brakeHtml(key) {
  return `<div class="perf-brake" data-key="${T.escape(key)}"><span class="perf-b-icon"></span><div style="min-width:0"><div class="perf-b-title"></div><div class="perf-b-detail"></div></div></div>`;
}

function updateBrakes(view, brakes) {
  const card = view.part("brakes");
  const box = card.querySelector(".perf-brakes");
  const empty = card.querySelector(".perf-empty");
  const count = card.querySelector(".card-sub");
  if (brakes.length) rollTo(count, `${brakes.length}${NB}point${brakes.length > 1 ? "s" : ""}`);
  else if (count.textContent !== "Vérifié chaque seconde") {
    count._roll = null;
    count.removeAttribute("role");
    count.removeAttribute("aria-label");
    count.textContent = "Vérifié chaque seconde";
  }

  const keys = brakeKeys(brakes);
  const signature = keys.join("|");
  const fill = () => brakes.forEach((brake, index) => {
    const row = [...box.children].find((node) => node.dataset.key === keys[index]);
    if (!row) return;
    const info = brakeInfo(brake);
    const icon = row.querySelector(".perf-b-icon");
    const tone = toneName(brake.tone);
    if (icon.dataset.tone !== tone) {
      icon.dataset.tone = tone;
      icon.className = `perf-b-icon ${tone}`;
      icon.innerHTML = T.icon(toneIcon(brake.tone), 18);
    }
    const title = row.querySelector(".perf-b-title");
    const detail = row.querySelector(".perf-b-detail");
    if (title.textContent !== info.title) title.textContent = info.title;
    if (detail.textContent !== info.detail) detail.textContent = info.detail;
  });
  if (signature === box.dataset.signature) {
    fill();
    return;
  }
  if (view.brakesLeaving) return;

  const first = box.dataset.signature == null;
  const old = new Map([...box.children].map((node) => [node.dataset.key, node]));
  const leaving = [...old.keys()].filter((key) => !keys.includes(key));
  // Les cartes du dessous glissent quand la liste change de hauteur.
  const content = view.root.querySelector(".perf-content");
  const below = [...content.children].filter((node) => !node.hidden && node !== card);
  const apply = () => {
    const fresh = [];
    const staying = [...old.values()].filter((node) => !leaving.includes(node.dataset.key));
    motion.reorder(staying.concat(below), () => {
      leaving.forEach((key) => old.get(key).remove());
      keys.forEach((key) => {
        let row = old.get(key);
        if (!row) {
          box.insertAdjacentHTML("beforeend", brakeHtml(key));
          row = box.lastElementChild;
          fresh.push(row);
        }
        box.append(row);
      });
      box.dataset.signature = signature;
      box.hidden = !keys.length;
      const wasHidden = empty.hidden;
      empty.hidden = keys.length > 0;
      if (!keys.length && wasHidden && !first) drawCheck(empty);
      fill();
    });
    if (!first) motion.stagger(fresh, { step: 60 });
  };
  if (leaving.length && !motion.still()) {
    view.brakesLeaving = true;
    leaving.forEach((key) => old.get(key).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }));
    setTimeout(() => {
      view.brakesLeaving = false;
      if (card.isConnected) apply();
    }, 180);
  } else {
    apply();
  }
}

async function renderLive(root, ctx) {
  root.innerHTML = `<div class="perf-page">
    ${pageHead("En direct",
      "Ce qui freine l’ordinateur en ce moment, mesuré chaque seconde. Les courbes couvrent les deux dernières minutes.",
      `<button class="btn" data-go="hardware" type="button">${T.icon("monitor", 16)}Matériel</button>`)}
    <div class="stack perf-wait"><section class="card">${T.loading("Première mesure en cours…", "listening")}</section></div>
    <div class="stack perf-content" hidden>
      ${demoHtml()}
      <section class="card" data-part="brakes">
        <div class="card-head"><div class="card-title">Ce qui freine</div><div class="spacer"></div><div class="card-sub"></div></div>
        <div class="perf-brakes"></div>
        <div class="perf-empty" hidden>${T.icon("check", 28)}<p>Rien ne freine pour l’instant.</p></div>
      </section>
      <section class="card" data-part="gpu">
        <div class="card-head"><div class="card-title">Carte graphique</div><div class="spacer"></div><div class="perf-head-brand"><span class="perf-logo" style="--perf-logo:18px"></span><div class="card-sub"></div></div></div>
        <div class="perf-body"></div>
      </section>
      <section class="card" data-part="cpu">
        <div class="card-head"><div class="card-title">Processeur</div><div class="spacer"></div><div class="card-sub"></div></div>
        <div class="perf-body"></div>
      </section>
      <section class="card" data-part="net">
        <div class="card-head"><div class="card-title">Réseau</div><div class="spacer"></div><div class="card-sub"></div></div>
        <div class="perf-body"></div>
      </section>
      <section class="card" data-part="disks" hidden>
        <div class="card-head"><div class="card-title">Disques</div><div class="spacer"></div><div class="card-sub">Part du temps occupé, lecture et écriture</div></div>
        <div class="perf-disk-rows"></div>
      </section>
    </div>
  </div>`;
  root.querySelector('[data-go="hardware"]').addEventListener("click", () => ctx.navigate("hardware"));
  const view = createView(root, ctx);
  let busy = false;

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const data = await ctx.request("live", { page: true });
      if (!root.isConnected || !data.snapshot) return;
      const { snapshot, history, brakes } = data;
      root.querySelector(".perf-demo").hidden = !data.demo;
      // Les cartes reçoivent leurs valeurs avant d'apparaître : la montée se fait sur le vrai contenu.
      updateBrakes(view, brakes);
      updateGpu(view, snapshot, history);
      updateCpu(view, snapshot, history);
      updateNetwork(view, snapshot, history);
      updateDisks(view, snapshot, history);
      reveal(view);
    } finally {
      busy = false;
    }
  }

  await tick();
  ctx.every(1, () => tick().catch((error) => console.error(error)));
}

