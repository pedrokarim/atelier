/* --- Dossiers lourds --------------------------------------------------- */

/* Le chemin découpé en étapes, de la racine de l'analyse au dossier vu. */
function crumbs(rootPath, path) {
  const steps = [rootPath];
  if (!path.toLowerCase().startsWith(rootPath.toLowerCase())) return steps;
  const rest = path.slice(rootPath.length).replace(/^\\/, "");
  let current = rootPath.replace(/\\$/, "");
  for (const part of rest.split("\\").filter(Boolean)) {
    current = `${current}\\${part}`;
    steps.push(current);
  }
  return steps;
}

function entryLabel(entry) {
  if (entry.kind !== "rest") return entry.name;
  return entry.count ? countOf(entry.count, "autre élément", "autres éléments") : "Le reste";
}

/* Découpe en cases presque carrées (« squarified »). */
function squarify(items, x, y, w, h) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  let rest = items.map((item) => ({ item, area: (item.value / total) * w * h }));
  const rects = [];
  const worst = (row, side) => {
    const sum = row.reduce((a, n) => a + n.area, 0);
    const max = Math.max(...row.map((n) => n.area));
    const min = Math.min(...row.map((n) => n.area));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    rest = rest.slice(i);
    const area = row.reduce((a, n) => a + n.area, 0);
    if (w >= h) {
      const cw = area / h;
      let cy = y;
      row.forEach((n) => { const nh = n.area / cw; rects.push({ item: n.item, x, y: cy, w: cw, h: nh }); cy += nh; });
      x += cw;
      w -= cw;
    } else {
      const rh = area / w;
      let cx = x;
      row.forEach((n) => { const nw = n.area / rh; rects.push({ item: n.item, x: cx, y, w: nw, h: rh }); cx += nw; });
      y += rh;
      h -= rh;
    }
  }
  return rects;
}

const GAP = 3;
const MIXES = [56, 47, 40, 34, 29, 25, 22];

function askFolder(done) {
  T.dialog({
    title: "Analyser un dossier",
    build(body) {
      body.innerHTML = `
        <div class="field" style="margin:0">
          <label class="field-label" for="explore-path">Dossier</label>
          <input class="input" id="explore-path" placeholder="C:\\Users" spellcheck="false" autocomplete="off" />
          <div class="field-hint">Collez son chemin depuis l’Explorateur.</div>
        </div>`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Analyser",
        primary: true,
        run: async (close) => {
          const input = document.querySelector("#explore-path");
          const value = input.value.trim().replace(/^"|"$/g, "");
          if (!value) {
            input.classList.add("invalid");
            return;
          }
          if (await done(value)) close();
          else input.classList.add("invalid");
        },
      },
    ],
  });
}

function createFolders(el, ctx, page) {
  let data = null;
  let target = null;
  let stack = [];
  let body = "";
  let laidOut = "";
  let busy = false;
  let cancelling = false;
  let targetsKey = "";
  const views = new Map();

  el.innerHTML = `
    <section class="card">
      <div class="card-head st-ex-head">
        <div class="segmented" id="targets" role="group" aria-label="Disque à analyser"></div>
        <button class="btn" id="other" type="button">${T.icon("folder", 15)}Autre dossier</button>
        <span class="spacer"></span>
        <span class="card-sub" data-when></span>
        <button class="btn btn-primary" id="scan-folder" type="button">${T.icon("refresh", 15)}<span>Analyser</span></button>
      </div>
      <div class="st-ex-body"></div>
    </section>`;

  const host = el.querySelector(".st-ex-body");
  const targets = el.querySelector("#targets");
  const scanButton = el.querySelector("#scan-folder");
  const current = () => stack[stack.length - 1];
  const analyzed = () => Boolean(data?.result.root) && samePath(data.result.root, target);

  function remember(view) {
    if (view) views.set(view.path.toLowerCase(), view);
    return view;
  }

  /* Un dossier de l'analyse, ou null s'il n'y est pas. */
  async function folder(path) {
    const known = views.get(String(path).toLowerCase());
    if (known) return known;
    const response = await ctx.request("explore", { path });
    const view = response.result.view;
    return view && samePath(view.path, path) ? remember(view) : null;
  }

  async function load(path = null) {
    data = await ctx.request("explore", path ? { path } : {});
    page.demo(data.demo);
    if (!target) {
      const system = data.volumes.find((volume) => volume.system) || data.volumes[0];
      target = data.result.root || (system ? system.root : "C:\\");
    }
    const view = remember(data.result.view);
    if (!view || !data.result.root) {
      stack = [];
      return;
    }
    // Le chemin depuis la racine : chaque dossier traversé, avec sa taille.
    const steps = crumbs(data.result.root, view.path);
    const found = await Promise.all(steps.map((step) => (samePath(step, view.path) ? view : folder(step).catch(() => null))));
    stack = found.map((entry, index) => entry || { path: steps[index], bytes: 0, files: 0, entries: [] });
  }

  function drawTargets() {
    const key = data.volumes.map((volume) => volume.root).join("|");
    if (key !== targetsKey) {
      targetsKey = key;
      // Seuls les boutons changent : le fond qui glisse (posé par le noyau) reste.
      targets.querySelectorAll("button").forEach((button) => button.remove());
      targets.insertAdjacentHTML("beforeend", data.volumes.map((volume) => `<button type="button" data-root="${T.escape(volume.root)}" title="${T.escape(volumeName(volume))}">${T.escape(volume.root.slice(0, 2))}</button>`).join(""));
    }
    for (const button of targets.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(samePath(button.dataset.root, target)));
    }
  }

  function draw(mode = "enter") {
    const { job, result } = data;
    drawTargets();
    el.querySelector("[data-when]").textContent = !job.running && analyzed() && result.finished ? `analysé ${since(result.finished)}` : "";
    scanButton.disabled = job.running;
    scanButton.querySelector("span").textContent = analyzed() ? "Analyser de nouveau" : "Analyser";

    if (job.running) {
      body = "running";
      host.innerHTML = progressHtml(`Analyse de ${job.subject}`, job, '<button class="btn" id="cancel" type="button">Annuler</button>');
      host.querySelector("#cancel").addEventListener("click", safely(async () => {
        cancelling = true;
        await ctx.request("explore.cancel");
      }));
      return;
    }
    if (!analyzed() || !stack.length) {
      body = "empty";
      host.innerHTML = emptyHtml("hardDrive", result.root && !analyzed()
        ? `${T.escape(target)} n’est pas encore analysé. «${NB}Analyser${NB}» le mesure en une à quelques minutes.`
        : `Choisissez un disque, puis «${NB}Analyser${NB}». Un disque entier se mesure en une à quelques minutes.`);
      M.stagger(host.children);
      return;
    }
    if (body !== "grid") {
      body = "grid";
      host.innerHTML = `
        <div class="st-ex-grid">
          <div class="st-ex-main">
            <div class="st-ex-sum"><span class="st-ex-big" data-total></span><span class="st-ex-files"></span></div>
            <div class="st-map"></div>
          </div>
          <div class="st-tree"><span class="st-rail" aria-hidden="true"></span><div class="st-leaves"></div></div>
        </div>`;
      bindGrid();
      laidOut = "";
    }
    drawFolder(mode);
  }

  /* Le total, l'arborescence, puis la carte. */
  function drawFolder(mode, from) {
    const node = current();
    M.tween(host.querySelector("[data-total]"), node.bytes, { format: bytesHtml, duration: 700 });
    const files = host.querySelector(".st-ex-files");
    files.textContent = countOf(node.files, "fichier", "fichiers");
    files.title = node.path;
    drawTree(mode);
    drawMap(mode, from);
  }

  function drawTree(mode) {
    const node = current();
    const depth = stack.length - 1;
    const leaf = (entry, level, role, index) => {
      const top = level === 0 && role !== "child";
      const label = top ? entry.path : role === "child" ? entryLabel(entry) : entry.path.split("\\").filter(Boolean).pop();
      const kind = role === "child" ? entry.kind : "dir";
      const glyph = top && /^[a-z]:\\?$/i.test(entry.path) ? "hardDrive" : kind === "file" ? "file" : kind === "rest" ? "layers" : "folder";
      const full = kind === "rest" ? label : entry.path;
      const size = entry.bytes > 0 ? bytes(entry.bytes) : "vide";
      const active = role !== "current" && kind === "dir";
      return `
        <div class="st-leaf ${role} ${kind}" style="--depth:${Math.min(level, 5)}" data-depth="${level}"${index != null ? ` data-i="${index}"` : ""}
          ${active ? 'role="button" tabindex="0"' : ""} aria-label="${T.escape(label)}, ${size}">
          <span class="st-leaf-name">${T.icon(glyph, 15)}<span title="${T.escape(full)}">${T.escape(label)}</span></span>
          <span class="st-leaf-size">${size}</span>
          <button class="btn-icon" type="button" data-reveal tabindex="-1" title="Ouvrir l’emplacement" aria-label="Ouvrir l’emplacement">${T.icon("folder", 15)}</button>
        </div>`;
    };
    host.querySelector(".st-leaves").innerHTML = stack.map((entry, level) => leaf(entry, level, level === depth ? "current" : "ancestor")).join("")
      + node.entries.map((entry, index) => leaf(entry, depth + 1, "child", index)).join("");
    placeRail(mode === "enter");
    M.stagger(host.querySelectorAll(".st-leaf.child"), { step: 25, y: 4, duration: 300 });
  }

  /* Le repère glisse sur le rail jusqu'au dossier vu. */
  function placeRail(instant) {
    const rail = host.querySelector(".st-rail");
    const leaf = host.querySelector(".st-leaf.current");
    if (!rail || !leaf) return;
    if (instant || M.still()) {
      rail.style.transition = "none";
      requestAnimationFrame(() => { rail.style.transition = ""; });
    }
    rail.style.transform = `translateY(${leaf.offsetTop + 7}px)`;
    rail.style.height = `${Math.max(0, leaf.offsetHeight - 14)}px`;
  }

  /* Un libellé ne se pose que s'il tient en entier dans sa case. */
  function fitLabels(tile) {
    const name = tile.querySelector(".st-tile-name");
    const size = tile.querySelector(".st-tile-size");
    const innerHeight = tile.clientHeight - 16;
    const nameFits = name.scrollWidth <= name.clientWidth + 0.5 && innerHeight >= 17;
    const sizeFits = nameFits && size.scrollWidth <= size.clientWidth + 0.5 && innerHeight >= 34;
    name.classList.toggle("off", !nameFits);
    size.classList.toggle("off", !sizeFits);
  }

  function drawMap(mode, from) {
    const map = host.querySelector(".st-map");
    if (!map) return;
    const W = map.clientWidth;
    const H = map.clientHeight;
    if (!W || !H) return;
    // Le redimensionnement ne redessine que si la taille a vraiment changé.
    if (mode === "resize" && laidOut === `${W}x${H}`) return;
    laidOut = `${W}x${H}`;
    map.classList.remove("focus");
    const list = current().entries.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.bytes > 0);
    if (!list.length) {
      map.innerHTML = emptyHtml("folder", "Ce dossier est vide.");
      M.stagger(map.children);
      return;
    }
    const rects = squarify(list.map((item) => ({ ...item, value: item.entry.bytes })), 0, 0, W + GAP, H + GAP);
    let rank = 0;
    // Une case de moins de 6 px ne se voit pas : l'infobulle et l'arborescence suffisent.
    map.innerHTML = rects.filter(({ w, h }) => w - GAP >= 6 && h - GAP >= 6).map(({ item, x, y, w, h }) => {
      const { entry, index } = item;
      const mix = entry.kind === "dir" ? MIXES[Math.min(rank++, MIXES.length - 1)] : 0;
      const tw = Math.max(0, w - GAP);
      const th = Math.max(0, h - GAP);
      const tiny = tw < 40 || th < 30;
      return `<div class="st-tile ${entry.kind}${tiny ? " tiny" : ""}" data-i="${index}" style="left:${x}px;top:${y}px;width:${tw}px;height:${th}px;--mix:${mix}%;border-radius:${Math.min(10, th / 2, tw / 2)}px"
          ${entry.kind === "dir" ? 'role="button"' : ""} aria-label="${T.escape(entryLabel(entry))}, ${bytes(entry.bytes)}">
        <span class="st-tile-name${tiny ? " off" : ""}">${T.escape(entryLabel(entry))}</span><span class="st-tile-size${tiny ? " off" : ""}">${bytes(entry.bytes)}</span></div>`;
    }).join("");
    const tiles = [...map.querySelectorAll(".st-tile")];
    tiles.filter((tile) => !tile.classList.contains("tiny")).forEach(fitLabels);
    if (M.still() || mode === "resize") return;
    if (mode === "up" && from) {
      // On remonte : la case du dossier quitté rétrécit depuis toute la carte jusqu'à sa place.
      const tile = tiles.find((candidate) => samePath(current().entries[candidate.dataset.i]?.path, from.path));
      if (tile) {
        tile.style.zIndex = 2;
        tile.animate([
          { left: "0px", top: "0px", width: `${W}px`, height: `${H}px` },
          { left: tile.style.left, top: tile.style.top, width: tile.style.width, height: tile.style.height },
        ], { duration: 420, easing: M.token("--ease-out") }).onfinish = () => { tile.style.zIndex = ""; };
      }
      tiles.filter((candidate) => candidate !== tile).forEach((candidate, i) => candidate.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 160 + i * 15, fill: "backwards" }));
      return;
    }
    tiles.forEach((tile, i) => tile.animate(
      [{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }],
      { duration: 380, delay: (mode === "down" ? 0 : 80) + i * 28, easing: M.token("--ease-out"), fill: "backwards" },
    ));
  }

  /* On entre dans un dossier : sa case grandit jusqu'à remplir la carte, puis son contenu apparaît. */
  async function openFolder(index) {
    const entry = current().entries[index];
    if (!entry || entry.kind !== "dir" || busy) return;
    busy = true;
    const map = host.querySelector(".st-map");
    const tile = map.querySelector(`.st-tile[data-i="${index}"]`);
    let zoom = Promise.resolve();
    if (tile && !M.still()) {
      map.classList.remove("focus");
      tile.style.zIndex = 2;
      tile.querySelectorAll("span").forEach((span) => span.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" }));
      map.querySelectorAll(".st-tile").forEach((other) => {
        if (other !== tile) other.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" });
      });
      zoom = tile.animate([
        { left: tile.style.left, top: tile.style.top, width: tile.style.width, height: tile.style.height },
        { left: "0px", top: "0px", width: `${map.clientWidth}px`, height: `${map.clientHeight}px` },
      ], { duration: 340, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" }).finished.catch(() => {});
      M.tween(host.querySelector("[data-total]"), entry.bytes, { format: bytesHtml, duration: 600 });
    }
    try {
      const [view] = await Promise.all([folder(entry.path).catch(() => null), zoom]);
      if (view) {
        stack.push(view);
        drawFolder("down");
      } else {
        T.toast("Ce dossier n’est pas détaillé dans l’analyse.", "info");
        drawFolder("enter");
      }
    } finally {
      busy = false;
    }
  }

  function goUp(depth) {
    const from = stack[depth + 1];
    stack = stack.slice(0, depth + 1);
    drawFolder("up", from);
  }

  function bindGrid() {
    const map = host.querySelector(".st-map");
    const tree = host.querySelector(".st-tree");
    M.trail(tree, ".st-leaf:not(.current)");
    const highlight = (index) => {
      map.classList.toggle("focus", index != null);
      map.querySelectorAll(".st-tile").forEach((tile) => tile.classList.toggle("hl", tile.dataset.i === index));
      tree.querySelectorAll(".st-leaf.child").forEach((leaf) => leaf.classList.toggle("hl", leaf.dataset.i === index));
    };
    map.addEventListener("click", (event) => {
      const tile = event.target.closest(".st-tile.dir");
      if (tile) safely(openFolder)(Number(tile.dataset.i));
    });
    T.tip(map, (event) => {
      const tile = event.target.closest(".st-tile");
      const node = current();
      const entry = tile && node.entries[tile.dataset.i];
      if (!entry) {
        highlight(null);
        return "";
      }
      highlight(tile.dataset.i);
      const share = (entry.bytes / Math.max(1, node.bytes)) * 100;
      const detail = entry.kind === "rest" ? "" : `<div class="tooltip-row">${entry.kind === "file" ? "Fichier" : countOf(entry.count, "fichier", "fichiers")}</div>`;
      return `<div class="tooltip-title">${T.escape(entryLabel(entry))}</div><div class="tooltip-row"><b>${bytes(entry.bytes)}</b><span>${percent(share)}</span></div>${detail}`;
    });
    map.addEventListener("pointerleave", () => highlight(null));
    tree.addEventListener("pointerover", (event) => highlight(event.target.closest(".st-leaf.child")?.dataset.i ?? null));
    tree.addEventListener("pointerleave", () => highlight(null));
    const activate = (leaf) => {
      if (leaf.classList.contains("ancestor")) goUp(Number(leaf.dataset.depth));
      else if (leaf.classList.contains("child") && leaf.classList.contains("dir")) safely(openFolder)(Number(leaf.dataset.i));
    };
    tree.addEventListener("click", (event) => {
      const leaf = event.target.closest(".st-leaf");
      if (!leaf) return;
      if (event.target.closest("[data-reveal]")) {
        const entry = leaf.classList.contains("child") ? current().entries[leaf.dataset.i] : stack[leaf.dataset.depth];
        if (entry && entry.kind !== "rest") reveal(ctx.request, entry.path);
        return;
      }
      activate(leaf);
    });
    tree.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && event.target.matches(".st-leaf")) {
        event.preventDefault();
        activate(event.target);
      }
    });
    // La carte suit la largeur de la fenêtre tant qu'elle est dans la page.
    const observer = new ResizeObserver(() => {
      if (map.isConnected) drawMap("resize");
      else observer.disconnect();
    });
    observer.observe(map);
    ctx.onCleanup(() => observer.disconnect());
  }

  async function scan(path) {
    try {
      await ctx.request("explore.scan", { root: path });
    } catch (error) {
      T.toast(sentence(error.message), "error");
      return false;
    }
    target = path;
    views.clear();
    await load();
    draw();
    return true;
  }

  targets.addEventListener("click", safely(async (event) => {
    const button = event.target.closest("button[data-root]");
    if (!button || samePath(button.dataset.root, target)) return;
    target = button.dataset.root;
    if (analyzed()) await load();
    draw();
  }));
  el.querySelector("#other").addEventListener("click", () => askFolder(scan));
  scanButton.addEventListener("click", () => safely(scan)(target));

  return {
    async mount() {
      await load(ctx.params.path || null);
      draw();
    },
    show() {
      M.stagger(el.children, { step: 45 });
      // La carte et le rail se posent quand leur taille est connue.
      if (body === "grid") requestAnimationFrame(() => { laidOut = ""; placeRail(true); drawMap("enter"); });
    },
    async refresh() {},
    progress(event) {
      const node = host.querySelector("[data-progress]");
      if (node) node.textContent = progressText(event);
    },
    async changed() {
      views.clear();
      target = null;
      await load();
      if (cancelling) {
        cancelling = false;
        T.toast("Analyse annulée.", "info");
      }
      draw();
    },
  };
}

