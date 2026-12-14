/* --- Vue d'ensemble : disques, ce qui se vide, disques virtuels -------- */

function spotRow(spot) {
  const info = spotInfo(spot.id);
  const id = T.escape(spot.id);
  const done = spot.bytes <= 0;
  const located = spot.paths.length > 0;
  return `
    <div class="st-spot${done ? " done" : ""}" data-id="${id}">
      <div class="st-min">
        <div class="st-spot-head">${logoOf(info) ? `<span class="st-logo">${logoOf(info)}</span>` : ""}<div class="st-spot-title${located ? " has-paths" : ""}"${located ? ' tabindex="0"' : ""}>${T.escape(info.title)}</div></div>
        <div class="st-spot-detail">${T.escape(info.detail)}</div>
      </div>
      <div class="st-spot-bar" aria-hidden="true"><i></i></div>
      <div class="st-spot-size">${done ? "vide" : ""}</div>
      <div class="st-spot-action">${done ? "" : `<button class="btn" type="button" data-clear="${id}">Vider</button>`}</div>
    </div>`;
}

function imageRow(item, index) {
  const info = imageInfo(item);
  const title = T.escape(info.title);
  const sparse = item.apparent > item.bytes * 1.5;
  return `
    <div class="st-img" data-index="${index}">
      ${logoOf(info, 20) ? `<span class="st-logo">${logoOf(info, 20)}</span>` : T.icon(info.icon, 18)}
      <div class="st-min">
        <div class="st-img-title" title="${title}">${title}</div>
        ${info.detail ? `<div class="st-img-detail">${info.detail}</div>` : ""}
        <span class="st-path" title="${T.escape(item.path)}">${T.escape(item.path)}</span>
      </div>
      <div class="st-img-size">${bytes(item.bytes)}${sparse ? `<div class="st-img-note">${bytes(item.apparent)} annoncés</div>` : ""}</div>
      <button class="btn-icon" type="button" data-reveal aria-label="Ouvrir l’emplacement" title="Ouvrir l’emplacement">${T.icon("folder", 16)}</button>
    </div>`;
}

function createSpace(el, ctx, page) {
  let data = null;
  let volumesKey = "";
  let spotsKey = "";
  let imagesKey = "";
  let spotScale = 1;

  el.innerHTML = `
    <section class="card">
      <div class="card-head"><div class="card-title">Disques</div><div class="spacer"></div><div class="card-sub" data-meta="volumes"></div></div>
      <div class="st-vols"></div>
      <div class="st-legend"></div>
    </section>
    <section class="card">
      <div class="card-head">
        <div class="card-title">À vider sans perte</div>
        <div class="spacer"></div>
        <div class="card-sub" data-meta="spots"></div>
        <button class="btn st-head-btn" id="measure" type="button">${T.icon("refresh", 15)}Mesurer de nouveau</button>
      </div>
      <div class="st-spots"></div>
    </section>
    <section class="card">
      <div class="card-head"><div class="card-title">Disques virtuels et fichiers du système</div><div class="spacer"></div><div class="card-sub">Chacun se gère à sa façon</div></div>
      <div class="st-images"></div>
    </section>`;

  const vols = el.querySelector(".st-vols");
  const legend = el.querySelector(".st-legend");
  const spotsHost = el.querySelector(".st-spots");
  const imagesHost = el.querySelector(".st-images");
  const measure = el.querySelector("#measure");
  const spotsMeta = el.querySelector('[data-meta="spots"]');

  async function load() {
    data = await ctx.request("overview");
    page.demo(data.demo);
  }

  const reclaimable = () => (data.spots ? data.spots.reduce((total, spot) => total + spot.bytes, 0) : null);

  /* Disques : le gabarit une fois, puis les barres glissent et les chiffres défilent. */
  function drawVolumes() {
    const { volumes } = data;
    const key = volumes.map((volume) => volume.root).join("|");
    const first = key !== volumesKey;
    if (first) {
      volumesKey = key;
      vols.innerHTML = volumes.length
        ? volumes.map((volume) => {
          const name = T.escape(volumeName(volume));
          return `
            <div class="st-vol" data-root="${T.escape(volume.root)}">
              <div class="st-vol-top">
                <span class="st-vol-name">${T.icon("hardDrive", 16)}<span title="${name}">${name}</span></span>
                <span class="st-vol-free"><b data-free></b> libres sur <span data-total></span></span>
              </div>
              ${barHtml(volume)}
            </div>`;
        }).join("")
        : emptyHtml("hardDrive", "Aucun disque.");
    }
    el.querySelector('[data-meta="volumes"]').textContent = volumes.length ? countOf(volumes.length, "disque", "disques") : "";
    const reclaim = reclaimable();
    legend.innerHTML = volumes.length ? legendHtml(volumes.some((volume) => partsOf(volume, reclaim).reclaim > 0)) : "";

    // Toujours les dernières valeurs : la première pose peut attendre l'écran.
    const apply = (fromZero) => data.volumes.forEach((volume, index) => {
      const row = vols.querySelector(`.st-vol[data-root="${CSS.escape(volume.root)}"]`);
      if (!row) return;
      const free = row.querySelector(".st-vol-free");
      free.className = `st-vol-free${volumeTone(volume) ? ` ${volumeTone(volume)}` : ""}`;
      row.querySelector("[data-total]").textContent = bytes(volume.total);
      M.tween(row.querySelector("[data-free]"), volume.free, { format: bytes, duration: 1000, from: fromZero ? 0 : undefined });
      setBar(row.querySelector(".st-bar"), volume, partsOf(volume, reclaimable()), fromZero ? index * 120 : 0);
    });
    // Première pose : les barres partent de zéro quand la carte entre à l'écran.
    if (first) M.onEnter(vols, () => requestAnimationFrame(() => requestAnimationFrame(() => apply(true))));
    else if (vols.querySelector("[data-free]")?.dataset.value !== undefined) apply(false);
  }

  /* Ce qui se vide : reconstruit si la liste change, sinon les valeurs bougent. */
  function drawSpots() {
    const { spots, job } = data;
    measure.disabled = job.running;
    if (job.running || !spots) {
      spotsMeta.textContent = "Mesure en cours";
      if (spotsKey !== "progress") {
        // La liste cède la place à la barre de progression en fondu.
        const replacing = spotsKey !== "";
        spotsKey = "progress";
        spotsHost.innerHTML = progressHtml("Mesure en cours", job);
        if (replacing) M.enter(spotsHost.firstElementChild, "fade");
      }
      return;
    }
    const total = reclaimable();
    if (!spots.some((spot) => spot.bytes > 0)) {
      spotsMeta.textContent = "";
      if (spotsKey !== "empty") {
        spotsKey = "empty";
        spotsHost.innerHTML = emptyHtml("check", "Rien à vider sur cet ordinateur.");
        M.stagger(spotsHost.children);
      }
      return;
    }
    const key = GROUPS.map((group) => spots.filter((spot) => spot.group === group.id).map((spot) => spot.id).sort().join(",")).join("|");
    if (key !== spotsKey) {
      spotsKey = key;
      spotScale = Math.max(1, ...spots.map((spot) => spot.bytes));
      spotsMeta.innerHTML = '<span data-total></span> récupérables';
      spotsHost.innerHTML = GROUPS.map((group) => {
        const rows = spots.filter((spot) => spot.group === group.id).sort((a, b) => b.bytes - a.bytes);
        return rows.length ? `<div class="st-group" data-group="${group.id}"><div class="st-group-title">${T.escape(group.title)}</div><div class="st-group-list">${rows.map(spotRow).join("")}</div></div>` : "";
      }).join("");
      // Entrée : les barres poussent l'une après l'autre, les tailles comptent depuis zéro.
      [...spotsHost.querySelectorAll(".st-spot")].forEach((row, index) => {
        const spot = spots.find((candidate) => candidate.id === row.dataset.id);
        const bar = row.querySelector(".st-spot-bar i");
        const delay = 120 + index * 55;
        bar.style.transitionDelay = `${delay}ms`;
        requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = `${(spot.bytes / spotScale) * 100}%`; }));
        if (spot.bytes > 0) M.tween(row.querySelector(".st-spot-size"), spot.bytes, { format: bytes, duration: 900, from: 0 });
      });
      M.tween(spotsMeta.querySelector("[data-total]"), total, { format: bytes, duration: 1100, from: 0 });
      return;
    }

    // Même liste : la ligne vidée rend sa place, puis glisse à son nouveau rang.
    M.tween(spotsMeta.querySelector("[data-total]"), total, { format: bytes, duration: 900 });
    for (const row of spotsHost.querySelectorAll(".st-spot")) {
      const spot = spots.find((candidate) => candidate.id === row.dataset.id);
      const done = spot.bytes <= 0;
      const bar = row.querySelector(".st-spot-bar i");
      bar.style.transitionDelay = "0ms";
      bar.style.width = `${(spot.bytes / spotScale) * 100}%`;
      const size = row.querySelector(".st-spot-size");
      M.tween(size, spot.bytes, { format: (value) => (value < 1 && done ? "vide" : bytes(value)), duration: 900 });
      row.classList.toggle("done", done);
      const action = row.querySelector(".st-spot-action");
      const button = action.querySelector("[data-clear]");
      // Vidé : le bouton rétrécit et s'efface avant de partir.
      if (done && button) M.leave(button, "shrink").then(() => { if (row.classList.contains("done")) action.innerHTML = ""; });
      else if (done) action.innerHTML = "";
      else if (button) Object.assign(button, { disabled: false, textContent: "Vider" });
      else action.innerHTML = `<button class="btn" type="button" data-clear="${T.escape(spot.id)}">Vider</button>`;
    }
    setTimeout(() => {
      for (const list of spotsHost.querySelectorAll(".st-group-list")) {
        const rows = [...list.children];
        const size = (row) => spots.find((spot) => spot.id === row.dataset.id)?.bytes || 0;
        const sorted = [...rows].sort((a, b) => size(b) - size(a));
        if (sorted.some((row, index) => row !== rows[index])) M.reorder(rows, () => sorted.forEach((row) => list.append(row)));
      }
    }, M.still() ? 0 : 950);
  }

  function drawImages() {
    const { images } = data;
    const key = images.map((item) => `${item.path}:${item.bytes}`).join("|");
    if (key === imagesKey) return;
    imagesKey = key;
    imagesHost.innerHTML = images.length
      ? images.map(imageRow).join("")
      : emptyHtml("check", "Aucun disque virtuel sur cet ordinateur.");
  }

  function draw() {
    drawVolumes();
    drawSpots();
    drawImages();
  }

  async function clear(id) {
    const spot = data.spots.find((candidate) => candidate.id === id);
    if (!spot) return;
    const info = spotInfo(spot.id);
    const body = spot.id === "recycle-bin"
      ? `${countOf(spot.files, "élément", "éléments")} de la corbeille, ${bytes(spot.bytes)}, seront supprimés définitivement, sur tous les disques.`
      : `${bytes(spot.bytes)} seront libérés.\n\n${info.detail}`;
    const confirmed = await T.confirm(`Vider «${NB}${info.title}${NB}»${NB}?`, body, "Vider");
    if (!confirmed) return;
    const button = spotsHost.querySelector(`[data-clear="${CSS.escape(id)}"]`);
    if (button) Object.assign(button, { disabled: true, textContent: "Vidage…" });
    try {
      const result = await ctx.request("spots.clear", { id });
      T.toast(`${bytes(result.freed)} libérés.`, "success");
      if (result.left > 0 && result.leftFiles > 0) {
        T.toast(`${bytes(result.left)} restent en place${NB}: des fichiers sont ouverts par un programme.`, "info");
      }
    } catch (error) {
      T.toast(sentence(error.message), "error");
    }
    await load();
    draw();
  }

  measure.addEventListener("click", safely(async () => {
    measure.disabled = true;
    try {
      await ctx.request("spots.scan");
    } catch (error) {
      T.toast(sentence(error.message), "error");
    }
    await load();
    draw();
  }));
  spotsHost.addEventListener("click", (event) => {
    const button = event.target.closest("[data-clear]");
    if (button) safely(clear)(button.dataset.clear);
  });
  imagesHost.addEventListener("click", (event) => {
    const button = event.target.closest("[data-reveal]");
    if (!button) return;
    const item = data.images[Number(button.closest(".st-img").dataset.index)];
    if (item) reveal(ctx.request, item.path);
  });
  // Emplacements dans l'infobulle, au survol du nom.
  T.tip(spotsHost, (event) => {
    const title = event.target.closest(".st-spot-title.has-paths");
    const spot = title && data.spots?.find((candidate) => candidate.id === title.closest(".st-spot").dataset.id);
    if (!spot) return "";
    return `<div class="tooltip-title">Emplacement${spot.paths.length > 1 ? "s" : ""}</div>${spot.paths.map((path) => `<div class="tooltip-row">${T.escape(path)}</div>`).join("")}`;
  });
  T.tip(vols, (event) => {
    const part = event.target.closest(".st-part");
    const volume = part && data.volumes.find((candidate) => candidate.root === part.closest(".st-vol").dataset.root);
    return volume ? partTip(volume, partsOf(volume, reclaimable()), part.dataset.part) : "";
  });
  bindPartHighlight(vols, legend);

  return {
    async mount() {
      await load();
      if (!data.spots && !data.job.running) {
        await ctx.request("spots.scan");
        await load();
      }
      draw();
    },
    show() {
      M.stagger(el.children, { step: 45 });
    },
    async refresh() {
      await load();
      draw();
    },
    progress(event) {
      const node = spotsHost.querySelector("[data-progress]");
      if (node) node.textContent = progressText(event);
    },
    async changed() {
      await load();
      draw();
    },
  };
}

