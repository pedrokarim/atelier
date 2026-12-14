/* --- Processus : le tableau de tous les processus ----------------------- */

/* Tous les processus : le tableau, son tri, sa recherche, ses menus. */
function tableSection(view) {
  const { $, ctx, root, groupOf, groupsHost, hideTrail, refreshNow } = view;
  let sort = "memory";
  let query = "";
  const expanded = new Set();
  const rows = new Map();

  /* --- Tous les processus ------------------------------------------- */

  const option = () => SORTS.find((candidate) => candidate.id === sort);
  const visibleGroups = () => view.processes.groups
    .filter((group) => !query || [displayName(group), group.name, group.path || ""].some((text) => text.toLowerCase().includes(query)))
    .sort((a, b) => sort === "name"
      ? displayName(a).localeCompare(displayName(b), "fr")
      : option().value(b) - option().value(a));

  function fillKids(row, group) {
    const inner = row.querySelector(".sys-kids > div");
    inner.innerHTML = group.processes.map(childRowHtml).join("");
    inner.dataset.pids = group.processes.map((entry) => entry.pid).join(",");
  }

  function updateKids(row, group) {
    const inner = row.querySelector(".sys-kids > div");
    if (inner.dataset.pids !== group.processes.map((entry) => entry.pid).join(",")) {
      fillKids(row, group);
      return;
    }
    for (const child of inner.children) {
      const entry = group.processes.find((candidate) => String(candidate.pid) === child.dataset.pid);
      if (!entry) continue;
      child.querySelector('[data-col="memory"]').textContent = CELL.memory(entry.privateBytes);
      child.querySelector('[data-col="cpu"]').textContent = CELL.cpu(entry.cpu);
      const handles = child.querySelector('[data-col="handles"]');
      handles.textContent = CELL.handles(entry.handles);
      handles.classList.toggle("alert", entry.handles >= HANDLES_ALERT);
      handles.title = integer.format(entry.handles);
    }
  }

  function setOpen(row, group, open) {
    const head = row.querySelector(".sys-prow");
    if (open) {
      expanded.add(group.key);
      fillKids(row, group);
      row.classList.add("open");
      M.stagger(row.querySelectorAll(".sys-prow.child"), { step: 18, y: 4, duration: 260 });
    } else {
      expanded.delete(group.key);
      row.classList.remove("open");
      // Les lignes ne quittent le document qu'une fois la hauteur refermée.
      setTimeout(() => {
        if (!expanded.has(group.key)) row.querySelector(".sys-kids > div").innerHTML = "";
      }, M.still() ? 0 : 320);
    }
    head.setAttribute("aria-expanded", String(open));
  }

  function updateRow(row, group, metric, max) {
    const head = row.querySelector(".sys-prow");
    const multi = group.count > 1;
    if (multi !== head.classList.contains("multi")) {
      // Une application passe à un seul processus, ou en gagne : la ligne change de nature.
      head.classList.toggle("multi", multi);
      head.querySelector(".sys-chev").innerHTML = multi ? T.icon("chevronRight", 14) : "";
      if (multi) {
        head.setAttribute("role", "button");
        head.setAttribute("tabindex", "0");
        head.setAttribute("aria-expanded", "false");
      } else {
        ["role", "tabindex", "aria-expanded"].forEach((name) => head.removeAttribute(name));
        if (expanded.has(group.key)) setOpen(row, group, false);
      }
    }
    row.querySelector("[data-flag]").textContent = view.overview.ignored.includes(group.key) ? "ignorée" : "";
    row.querySelector('[data-col="count"]').textContent = group.count;
    for (const column of ["memory", "cpu", "handles"]) {
      const cell = row.querySelector(`.sys-prow:not(.child) [data-col="${column}"]`);
      cell.classList.toggle("on", column === sort);
      const value = SORTS.find((candidate) => candidate.id === column).value(group);
      setValue(cell, value, CELL[column], view.firstDraw ? 900 : 600);
    }
    const handles = row.querySelector('.sys-prow:not(.child) [data-col="handles"]');
    handles.classList.toggle("alert", group.handles >= HANDLES_ALERT);
    handles.title = integer.format(group.handles);
    const fill = row.querySelector(".sys-pbar i");
    fill.style.width = `${(SORTS.find((candidate) => candidate.id === metric).value(group) / max) * 100}%`;
    if (multi && expanded.has(group.key)) updateKids(row, group);
  }

  /* `filtering` : la recherche change. Les lignes écartées s'effacent sur
     place, les autres remontent, celles qui reviennent arrivent en fondu. */
  function drawTable({ animate = true, filtering = false } = {}) {
    const list = visibleGroups();
    const metric = sort === "name" ? "memory" : sort;
    const max = Math.max(1e-9, ...list.map((group) => SORTS.find((candidate) => candidate.id === metric).value(group)));
    root.querySelectorAll(".sys-prow.head [data-sort]").forEach((button) => button.classList.toggle("on", button.dataset.sort === sort));

    // Les applications disparues se referment.
    for (const [key, row] of rows) {
      if (groupOf(key)) continue;
      rows.delete(key);
      expanded.delete(key);
      row.dataset.leaving = "1";
      if (row.hidden || M.still()) row.remove();
      else collapse(row);
    }
    const before = [...rows.values()].filter((row) => !row.hidden);
    const fresh = [];
    for (const group of view.processes.groups) {
      if (rows.has(group.key)) continue;
      groupsHost.insertAdjacentHTML("beforeend", groupRowHtml(group));
      const row = groupsHost.lastElementChild;
      rows.set(group.key, row);
      fresh.push(row);
      if (view.firstDraw) row.querySelectorAll("[data-col]").forEach((cell) => { cell.dataset.value = "0"; });
    }
    if (fresh.length) void groupsHost.offsetWidth;

    const shown = new Set(list.map((group) => group.key));
    const back = filtering ? [...rows].filter(([key, row]) => row.hidden && shown.has(key) && !fresh.includes(row)).map(([, row]) => row) : [];
    const hide = () => { for (const [key, row] of rows) row.hidden = !shown.has(key); };
    if (filtering) {
      M.ghost(before.filter((row) => !shown.has(row.dataset.key)));
      // La liste garde sa hauteur le temps du glissement, puis se resserre :
      // une page qui raccourcit d'un coup ferait remonter le défilement, et
      // les lignes glisseraient sur l'en-tête.
      const release = M.holdHeight(groupsHost);
      M.reorder(before.filter((row) => shown.has(row.dataset.key)), hide);
      release();
    } else hide();
    list.forEach((group) => updateRow(rows.get(group.key), group, metric, max));

    const order = list.map((group) => rows.get(group.key));
    const current = [...groupsHost.children].filter((row) => !row.hidden && !row.dataset.leaving);
    const same = current.length === order.length && current.every((row, index) => row === order[index]);
    if (!same) {
      // Chaque ligne se place juste après la précédente : une ligne qui se
      // referme reste à peu près où elle était.
      const apply = () => order.forEach((row, index) => {
        if (index === 0) groupsHost.prepend(row);
        else order[index - 1].after(row);
      });
      const moving = before.filter((row) => !row.hidden);
      if (animate) M.reorder(moving, apply);
      else apply();
    }
    if (!view.firstDraw) [...fresh, ...back].filter((row) => !row.hidden).forEach((row) => M.enter(row, "fade"));

    const noMatch = $("#noMatch");
    if (filtering && noMatch.hidden && !list.length) M.enter(noMatch, "rise");
    noMatch.hidden = list.length > 0;
  }

  function toggleGroup(key) {
    const row = rows.get(key);
    const group = groupOf(key);
    if (!row || !group || group.count < 2) return;
    setOpen(row, group, !expanded.has(key));
  }

  /* « Voir dans les processus » : la ligne vient au centre, s'ouvre et s'éclaire. */
  function jumpTo(key) {
    if (query) {
      $("#search").value = "";
      query = "";
      drawTable({ animate: false });
    }
    const row = rows.get(key);
    const group = groupOf(key);
    if (!row || !group) return;
    if (group.count > 1 && !expanded.has(key)) setOpen(row, group, true);
    const head = row.querySelector(".sys-prow");
    hideTrail();
    head.scrollIntoView({ block: "center", behavior: M.still() ? "auto" : "smooth" });
    setTimeout(() => flash(head), M.still() ? 0 : 250);
  }

  function setSort(id) {
    sort = id;
    root.querySelectorAll("#sort button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.sort === id)));
    drawTable();
  }

  function groupMenu(anchor, group) {
    const stoppable = group.processes.filter((entry) => !entry.protected);
    const windowed = stoppable.filter((entry) => entry.windowed).map((entry) => ({ pid: entry.pid, started: entry.started }));
    const targets = stoppable.map((entry) => ({ pid: entry.pid, started: entry.started }));
    const ignored = view.overview.ignored.includes(group.key);
    const items = [];
    if (group.protected) items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    if (windowed.length) {
      items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, group, windowed); refreshNow(); } });
    }
    if (targets.length) {
      items.push({
        label: targets.length > 1 ? `Arrêter les ${targets.length}${NB}processus` : "Arrêter",
        icon: "power",
        danger: true,
        action: () => confirmStop(ctx.request, group, { targets, windowed }, refreshNow),
      });
    }
    if (group.path) items.push({ label: "Ouvrir l’emplacement", icon: "folder", action: () => reveal(ctx.request, group) });
    items.push("separator");
    items.push(ignored
      ? { label: "Signaler de nouveau cette application", icon: "eye", action: async () => { await setIgnored(ctx.request, group, false); refreshNow(); } }
      : { label: "Ne plus signaler cette application", icon: "eyeOff", action: async () => { await setIgnored(ctx.request, group, true); refreshNow(); } });
    T.popover(anchor, items);
  }

  function processMenu(anchor, group, entry) {
    const target = { pid: entry.pid, started: entry.started };
    const items = [{ label: `PID ${entry.pid}`, heading: true }];
    if (entry.protected) {
      items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    } else {
      if (entry.windowed) {
        items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, group, [target]); refreshNow(); } });
      }
      items.push({
        label: "Arrêter ce processus",
        icon: "power",
        danger: true,
        action: () => confirmStop(ctx.request, group, { targets: [target], windowed: entry.windowed ? [target] : [] }, refreshNow),
      });
    }
    T.popover(anchor, items);
  }

  $("#table").addEventListener("click", (event) => {
    const headButton = event.target.closest(".sys-prow.head [data-sort]");
    if (headButton) {
      setSort(headButton.dataset.sort);
      return;
    }
    if (event.target.closest("#clearSearch")) {
      $("#search").value = "";
      query = "";
      drawTable();
      $("#search").focus();
      return;
    }
    const row = event.target.closest(".sys-grp");
    if (!row) return;
    const group = groupOf(row.dataset.key);
    if (!group) return;
    const groupButton = event.target.closest("[data-group-menu]");
    if (groupButton) {
      groupMenu(groupButton, group);
      return;
    }
    const processButton = event.target.closest("[data-process-menu]");
    if (processButton) {
      const entry = group.processes.find((candidate) => String(candidate.pid) === processButton.closest(".sys-prow").dataset.pid);
      if (entry) processMenu(processButton, group, entry);
      return;
    }
    if (event.target.closest(".sys-prow.multi")) toggleGroup(group.key);
  });
  $("#table").addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches(".sys-prow.multi")) {
      event.preventDefault();
      toggleGroup(event.target.closest(".sys-grp").dataset.key);
    }
  });
  $("#sort").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-sort]");
    if (button) setSort(button.dataset.sort);
  });
  $("#search").addEventListener("input", (event) => {
    query = event.target.value.trim().toLowerCase();
    drawTable({ animate: false, filtering: true });
  });
  $("#search").addEventListener("keydown", (event) => {
    if (event.key === "Escape" && event.target.value) {
      event.stopPropagation();
      event.target.value = "";
      query = "";
      drawTable({ animate: false, filtering: true });
    }
  });

  return { drawTable, jumpTo };
}
