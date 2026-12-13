/* --- Projets ----------------------------------------------------------- */

/* Inactif depuis plus d'un mois. */
const IDLE_MS = 30 * 86400000;

function relativePath(project) {
  const root = project.root.replace(/\\$/, "");
  return project.path.toLowerCase().startsWith(`${root.toLowerCase()}\\`)
    ? project.path.slice(root.length + 1)
    : project.path;
}

const isIdle = (project) => Boolean(project.active) && Date.now() - project.active > IDLE_MS;

function projectRow(project) {
  const name = T.escape(project.name);
  const relative = relativePath(project);
  const arts = project.artifacts.map((artifact) => `<span class="st-art" title="${T.escape(artifact.path)}">${code(artifact.kind)}${bytes(artifact.bytes)}</span>`).join("");
  const when = project.active ? `<span class="st-when">${isIdle(project) ? "<b>inactif</b>, " : ""}modifié ${ago(project.active)}</span>` : "";
  return `
    <div class="st-row" data-path="${T.escape(project.path)}">
      ${checkbox(`aria-label="Sélectionner ${name}"`)}
      <div class="st-min">
        <div class="st-row-name" title="${name}">${name}</div>
        ${relative === project.name ? "" : `<span class="st-path" title="${T.escape(project.path)}">${T.escape(relative)}</span>`}
        <div class="st-arts">${arts}${when}</div>
      </div>
      <div class="st-row-size">${bytes(project.bytes)}</div>
      <button class="btn-icon" type="button" data-menu aria-label="Autres actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>`;
}

function confirmClean(request, chosen, done) {
  const paths = chosen.flatMap((project) => project.artifacts.map((artifact) => artifact.path));
  const total = chosen.reduce((sum, project) => sum + project.bytes, 0);
  const shown = paths.slice(0, 6);
  const many = paths.length > 1;
  const more = paths.length - shown.length;

  T.dialog({
    title: `Supprimer ${many ? `${paths.length}${NB}dossiers` : "ce dossier"} de build${NB}?`,
    build(body) {
      body.innerHTML = `
        <p style="margin:0 0 12px;color:var(--text-2)">${bytes(total)} seront libérés. ${many ? "Ils se recréent" : "Il se recrée"} à la prochaine installation ou compilation (${code("npm install")}, ${code("cargo build")}), qui sera plus longue que d’habitude.</p>
        ${shown.map((path) => `<span class="st-path" title="${T.escape(path)}">${T.escape(path)}</span>`).join("")}
        ${more ? `<div class="field-hint" style="margin-top:4px">et ${more}${NB}autre${more > 1 ? "s" : ""}</div>` : ""}`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Supprimer",
        danger: true,
        icon: "trash",
        run: async (close) => {
          close();
          try {
            const result = await request("projects.clean", { paths });
            T.toast(`${bytes(result.freed)} libérés.`, "success");
            if (result.errors.length) {
              T.toast(sentence(result.errors[0]) + (result.errors.length > 1 ? ` (${result.errors.length}${NB}dossiers concernés)` : ""), "error");
            }
          } catch (error) {
            T.toast(sentence(error.message), "error");
          }
          done();
        },
      },
    ],
  });
}

function addRoot(request, roots, done) {
  T.dialog({
    title: "Ajouter un dossier de projets",
    build(body) {
      body.innerHTML = `
        <div class="field" style="margin:0">
          <label class="field-label" for="root-path">Dossier</label>
          <input class="input" id="root-path" placeholder="D:\\dev" spellcheck="false" autocomplete="off" />
          <div class="field-hint">Collez son chemin depuis l’Explorateur. La recherche descend jusqu’à 8${NB}niveaux.</div>
        </div>`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Ajouter",
        primary: true,
        run: async (close) => {
          const input = document.querySelector("#root-path");
          const value = input.value.trim().replace(/^"|"$/g, "");
          if (!value) {
            input.classList.add("invalid");
            return;
          }
          if (roots.some((root) => samePath(root.replace(/\\$/, ""), value.replace(/\\$/, "")))) {
            input.classList.add("invalid");
            T.toast("Ce dossier est déjà dans la liste.", "info");
            return;
          }
          try {
            await done([...roots, value]);
            close();
          } catch {
            input.classList.add("invalid");
          }
        },
      },
    ],
  });
}

function createProjects(el, ctx, page) {
  let data = null;
  let shown = null;
  let buildKey = "";
  let rootsKey = null;
  let excludedKey = null;
  const selected = new Set();

  el.innerHTML = `
    <section class="card">
      <div class="card-head">
        <div class="card-title">Dossiers de build</div>
        <div class="spacer"></div>
        <div class="card-sub" data-meta></div>
        <button class="btn btn-primary st-head-btn" id="scan-projects" type="button">${T.icon("refresh", 15)}<span>Analyser</span></button>
      </div>
      <div class="st-build"></div>
    </section>
    <div class="st-pair">
      <section class="card">
        <div class="card-head">
          <div class="card-title">Dossiers de projets</div>
          <div class="spacer"></div>
          <button class="btn st-head-btn" id="add-root" type="button">${T.icon("plus", 15)}Ajouter un dossier</button>
        </div>
        <div class="st-roots"></div>
      </section>
      <section class="card" data-card="excluded" hidden>
        <div class="card-head"><div class="card-title">Projets ignorés</div><div class="spacer"></div><div class="card-sub">Jamais analysés</div></div>
        <div class="st-excluded"></div>
      </section>
    </div>`;

  const build = el.querySelector(".st-build");
  const meta = el.querySelector("[data-meta]");
  const scanButton = el.querySelector("#scan-projects");
  const rootsHost = el.querySelector(".st-roots");
  const excludedHost = el.querySelector(".st-excluded");
  const projects = () => shown || [];

  async function load() {
    data = await ctx.request("projects");
    page.demo(data.demo);
  }

  /* Le tableau et la barre de parts, posés d'un coup. */
  function writeTable(list, enter) {
    shown = list;
    build.innerHTML = `
      <div class="st-share" role="img" aria-label="Part de chaque projet">${list.map((project) => `<i data-path="${T.escape(project.path)}"></i>`).join("")}</div>
      <div class="st-tools">
        <button class="btn btn-ghost" id="idle" type="button"></button>
        <span class="st-grow"></span>
        <button class="btn btn-danger" id="clean" type="button">${T.icon("trash", 15)}<span data-clean>Supprimer</span></button>
      </div>
      <div class="st-table">
        <div class="st-row head">${checkbox('id="all" aria-label="Tout sélectionner"')}<span>Projet</span><span class="st-right">Taille</span><span></span></div>
        ${list.map(projectRow).join("")}
      </div>`;
    M.trail(build.querySelector(".st-table"), ".st-row:not(.head)");
    const segments = [...build.querySelectorAll(".st-share i")];
    if (enter) {
      requestAnimationFrame(() => requestAnimationFrame(() => segments.forEach((segment, i) => {
        segment.style.transitionDelay = `${i * 60}ms`;
        segment.style.flexGrow = list[i].bytes;
      })));
      M.stagger(build.querySelectorAll(".st-row:not(.head)"), { step: 35 });
    } else {
      segments.forEach((segment, i) => {
        segment.style.transition = "none";
        segment.style.flexGrow = list[i].bytes;
        requestAnimationFrame(() => { segment.style.transition = ""; });
      });
    }
  }

  /* La sélection change sans redessiner : les coches se tracent, les cases de la barre s'allument. */
  function updateSelection() {
    const list = projects();
    for (const path of [...selected]) if (!list.some((project) => project.path === path)) selected.delete(path);
    const all = build.querySelector("#all");
    if (!all) return;
    const chosen = list.filter((project) => selected.has(project.path));
    const idle = list.filter(isIdle);
    for (const row of build.querySelectorAll(".st-row[data-path]")) {
      const on = selected.has(row.dataset.path);
      row.classList.toggle("selected", on);
      row.querySelector("input").checked = on;
    }
    build.querySelectorAll(".st-share i").forEach((segment) => segment.classList.toggle("on", selected.has(segment.dataset.path)));
    all.checked = list.length > 0 && chosen.length === list.length;
    all.indeterminate = chosen.length > 0 && chosen.length < list.length;
    const idleButton = build.querySelector("#idle");
    idleButton.textContent = `Sélectionner les inactifs (${idle.length})`;
    idleButton.hidden = !idle.length;
    build.querySelector("#clean").disabled = !chosen.length;
    M.tween(build.querySelector("[data-clean]"), chosen.reduce((sum, project) => sum + project.bytes, 0), {
      format: (value) => (value < 1 ? "Supprimer" : `Supprimer ${bytes(value)}`),
      duration: 500,
    });
  }

  function drawMeta(list) {
    if (!list || !list.length) {
      meta.textContent = "";
      return;
    }
    if (!meta.querySelector("[data-total]")) meta.innerHTML = '<span data-count></span>, <span data-total></span>';
    meta.querySelector("[data-count]").textContent = countOf(list.length, "projet", "projets");
    M.tween(meta.querySelector("[data-total]"), list.reduce((sum, project) => sum + project.bytes, 0), { format: bytes, duration: 700 });
  }

  /* Les projets partis (supprimés, ignorés) s'effacent ; leurs cases se referment. */
  async function removeRows(paths) {
    await Promise.all(paths.map((path, i) => {
      const segment = build.querySelector(`.st-share i[data-path="${CSS.escape(path)}"]`);
      if (segment) {
        segment.style.transitionDelay = `${i * 80}ms`;
        segment.style.flexGrow = 0.0001;
        segment.style.opacity = 0;
        setTimeout(() => segment.remove(), M.still() ? 0 : 900 + i * 80);
      }
      selected.delete(path);
      return collapse(build.querySelector(`.st-row[data-path="${CSS.escape(path)}"]`), i * 80);
    }));
  }

  async function drawBuild() {
    const { job, projects: list } = data;
    scanButton.disabled = job.running || !data.roots.length;
    scanButton.querySelector("span").textContent = job.running ? "Analyse en cours" : "Analyser";

    let state = "list";
    if (job.running) state = "running";
    else if (!list) state = "none";
    else if (!list.length) state = "empty";

    if (state !== "list") {
      drawMeta(null);
      if (buildKey === state) return;
      buildKey = state;
      shown = null;
      if (state === "running") build.innerHTML = progressHtml("Analyse en cours", job);
      else {
        build.innerHTML = state === "none"
          ? emptyHtml("package", `Aucune analyse pour l’instant. «${NB}Analyser${NB}» cherche les dossiers de build sous les dossiers de projets.`)
          : emptyHtml("check", "Aucun dossier de build à supprimer.");
        M.stagger(build.children);
      }
      return;
    }

    const before = buildKey === "list" ? projects() : null;
    buildKey = "list";
    drawMeta(list);
    const same = (a, b) => a.length === b.length && a.every((project, i) => project.path === b[i].path && project.bytes === b[i].bytes);
    if (!before || list.some((project) => !before.some((old) => old.path === project.path))) {
      writeTable(list, true);
    } else {
      const gone = before.filter((old) => !list.some((project) => project.path === old.path)).map((old) => old.path);
      if (gone.length) {
        shown = before.filter((old) => !gone.includes(old.path));
        updateSelection();
        await removeRows(gone);
      }
      if (!same(projects(), list)) writeTable(list, false);
      shown = list;
    }
    updateSelection();
  }

  function rootRow(path) {
    return `
      <div class="st-root" data-root="${T.escape(path)}">
        ${T.icon("folder", 16)}
        <span class="st-path" title="${T.escape(path)}">${T.escape(path)}</span>
        <button class="btn-icon" type="button" data-remove aria-label="Retirer ce dossier" title="Retirer ce dossier">${T.icon("x", 15)}</button>
      </div>`;
  }

  function excludedRow(path) {
    return `
      <div class="st-root" data-path="${T.escape(path)}">
        ${T.icon("eyeOff", 16)}
        <span class="st-path" title="${T.escape(path)}">${T.escape(path)}</span>
        <button class="btn" type="button" data-restore>Proposer de nouveau</button>
      </div>`;
  }

  /* Une liste de chemins : une ligne ajoutée s'ouvre, une ligne retirée se referme. */
  async function syncList(hostNode, paths, previous, row, attribute, empty) {
    if (previous && paths.length && previous.length) {
      const removed = previous.filter((path) => !paths.includes(path));
      const added = paths.filter((path) => !previous.includes(path));
      await Promise.all(removed.map((path) => collapse(hostNode.querySelector(`[${attribute}="${CSS.escape(path)}"]`))));
      for (const path of added) {
        hostNode.insertAdjacentHTML("beforeend", row(path));
        grow(hostNode.lastElementChild);
      }
      return;
    }
    hostNode.innerHTML = paths.length ? paths.map(row).join("") : empty;
    if (previous) M.stagger(hostNode.children);
  }

  async function drawRoots() {
    const previous = rootsKey;
    rootsKey = [...data.roots];
    if (previous && previous.join("|") === rootsKey.join("|")) return;
    await syncList(rootsHost, rootsKey, previous, rootRow, "data-root",
      emptyHtml("folder", "Aucun dossier. Ajoutez celui où vous rangez vos projets."));
  }

  async function drawExcluded() {
    const previous = excludedKey;
    excludedKey = [...data.excluded];
    if (previous && previous.join("|") === excludedKey.join("|")) return;
    const card = el.querySelector('[data-card="excluded"]');
    if (excludedKey.length) {
      card.hidden = false;
      el.querySelector(".st-pair").classList.remove("single");
    }
    await syncList(excludedHost, excludedKey, previous, excludedRow, "data-path", "");
    if (!excludedKey.length) {
      card.hidden = true;
      el.querySelector(".st-pair").classList.add("single");
    }
  }

  async function draw() {
    await Promise.all([drawBuild(), drawRoots(), drawExcluded()]);
  }

  async function refresh() {
    await load();
    await draw();
  }

  function toggle(path, on) {
    if (on) selected.add(path);
    else selected.delete(path);
    updateSelection();
  }

  function projectMenu(anchor, project) {
    T.popover(anchor, [
      { label: "Ouvrir le dossier", icon: "folder", action: () => reveal(ctx.request, project.path) },
      "separator",
      {
        label: "Ne plus proposer ce projet",
        icon: "eyeOff",
        action: safely(async () => {
          try {
            await saving(page.root, () => ctx.request("projects.exclude", { path: project.path, excluded: true }));
            T.toast(`${project.name} n’est plus proposé.`, "success");
          } catch {
            return;
          }
          await refresh();
        }),
      },
    ]);
  }

  build.addEventListener("change", (event) => {
    if (event.target.id === "all") {
      selected.clear();
      if (event.target.checked) projects().forEach((project) => selected.add(project.path));
      updateSelection();
      return;
    }
    const row = event.target.closest(".st-row[data-path]");
    if (row) toggle(row.dataset.path, event.target.checked);
  });
  build.addEventListener("click", (event) => {
    if (event.target.closest("#idle")) {
      projects().filter(isIdle).forEach((project) => selected.add(project.path));
      updateSelection();
      return;
    }
    if (event.target.closest("#clean")) {
      const chosen = projects().filter((project) => selected.has(project.path));
      if (chosen.length) confirmClean(ctx.request, chosen, safely(refresh));
      return;
    }
    const segment = event.target.closest(".st-share i");
    if (segment) {
      toggle(segment.dataset.path, !selected.has(segment.dataset.path));
      return;
    }
    const row = event.target.closest(".st-row[data-path]");
    if (!row) return;
    const menu = event.target.closest("[data-menu]");
    if (menu) {
      const project = projects().find((candidate) => candidate.path === row.dataset.path);
      if (project) projectMenu(menu, project);
      return;
    }
    // Toute la ligne coche sa case.
    if (!event.target.closest(".st-check")) toggle(row.dataset.path, !selected.has(row.dataset.path));
  });
  // La ligne survolée ressort dans la barre de parts.
  const focusProject = (path) => {
    const share = build.querySelector(".st-share");
    if (!share) return;
    share.classList.toggle("focus", Boolean(path));
    share.querySelectorAll("i").forEach((segment) => segment.classList.toggle("hl", segment.dataset.path === path));
  };
  build.addEventListener("pointerover", (event) => focusProject(event.target.closest("[data-path]")?.dataset.path));
  build.addEventListener("pointerleave", () => focusProject(null));
  T.tip(build, (event) => {
    const segment = event.target.closest(".st-share i");
    const list = projects();
    const project = segment && list.find((candidate) => candidate.path === segment.dataset.path);
    if (!project) return "";
    const total = list.reduce((sum, candidate) => sum + candidate.bytes, 0);
    return `<div class="tooltip-title">${T.escape(project.name)}</div><div class="tooltip-row"><b>${bytes(project.bytes)}</b><span>${percent((project.bytes / Math.max(1, total)) * 100)}</span></div>`;
  });

  scanButton.addEventListener("click", safely(async () => {
    scanButton.disabled = true;
    try {
      await ctx.request("projects.scan");
    } catch (error) {
      T.toast(sentence(error.message), "error");
    }
    await refresh();
  }));
  el.querySelector("#add-root").addEventListener("click", () => addRoot(ctx.request, data.roots, async (roots) => {
    await saving(page.root, () => ctx.request("projects.roots", { roots }));
    await refresh();
  }));
  rootsHost.addEventListener("click", safely(async (event) => {
    const button = event.target.closest("[data-remove]");
    if (!button) return;
    const path = button.closest(".st-root").dataset.root;
    try {
      await saving(page.root, () => ctx.request("projects.roots", { roots: data.roots.filter((root) => root !== path) }));
    } catch {
      return;
    }
    await refresh();
  }));
  excludedHost.addEventListener("click", safely(async (event) => {
    const button = event.target.closest("[data-restore]");
    if (!button) return;
    try {
      await saving(page.root, () => ctx.request("projects.exclude", { path: button.closest(".st-root").dataset.path, excluded: false }));
      T.toast("Ce projet reviendra à la prochaine analyse.", "success");
    } catch {
      return;
    }
    await refresh();
  }));

  return {
    async mount() {
      await refresh();
    },
    show() {
      M.stagger(el.children, { step: 45 });
    },
    async refresh() {},
    progress(event) {
      const node = build.querySelector("[data-progress]");
      if (node) node.textContent = progressText(event);
    },
    async changed() {
      await refresh();
    },
  };
}

