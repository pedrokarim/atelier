/* --- Processus : sections de la page ------------------------------------ */

/* Chaque section reçoit `view` de renderProcesses (processes.js) : les
   relevés (processes, overview) et firstDraw se lisent sur view à chaque
   appel, ils changent à chaque relevé. */

/* Mémoire : la barre par catégorie, la légende et les alertes. */
function memorySection(view) {
  const { $, jumpTo } = view;

  /* --- Mémoire ------------------------------------------------------- */

  function focusPart(id) {
    const bar = $("#memBar");
    bar.classList.toggle("focus", Boolean(id));
    bar.querySelectorAll("i").forEach((segment) => {
      const part = segment.dataset.part;
      const lit = id && (part === id || (id === "apps" && (part.startsWith("app:") || part === "apps-rest")));
      segment.classList.toggle("hl", Boolean(lit));
    });
  }

  let parts = [];
  function drawMemory() {
    const { memory, breakdown } = view.processes;
    const alerts = view.overview.alerts;
    const total = Math.max(1, memory.total);
    parts = barParts(breakdown, memory, alerts, view.processes.groups);
    const bar = $("#memBar");
    // Les cases qui disparaissent se referment ; les nouvelles se glissent avant le reste.
    bar.querySelectorAll("i").forEach((segment) => {
      if (segment.dataset.part === "gone" || parts.some((part) => part.id === segment.dataset.part)) return;
      segment.dataset.part = "gone";
      segment.style.width = "0px";
      segment.style.opacity = "0";
      setTimeout(() => segment.remove(), M.still() ? 0 : 900);
    });
    const used = parts.filter((part) => part.id !== "free");
    const scale = Math.min(1, total / Math.max(1, sum(used, (part) => part.value)));
    const fresh = [];
    parts.forEach((part, index) => {
      let segment = [...bar.children].find((node) => node.dataset.part === part.id);
      if (!segment) {
        segment = document.createElement("i");
        segment.dataset.part = part.id;
        if (part.key) segment.className = "app";
        const next = [...bar.children].find((node) => ["apps-rest", "kernel", "other", "free"].includes(node.dataset.part)) || null;
        bar.insertBefore(segment, part.key ? next : null);
        fresh.push([segment, index]);
      }
      if (part.color) segment.style.backgroundColor = part.color;
    });
    // Une case neuve part de zéro : la largeur est posée après une première mise en page.
    if (fresh.length) void bar.offsetWidth;
    parts.forEach((part, index) => {
      if (part.id === "free") return;
      const segment = [...bar.children].find((node) => node.dataset.part === part.id);
      segment.style.transitionDelay = view.firstDraw ? `${index * 70}ms` : "0ms";
      segment.style.width = `${(part.value * scale / total) * 100}%`;
    });

    setValue($("#memUsed"), breakdown.used, bytesHtml, 900);
    $("#memShare").textContent = `utilisés, soit ${percent(breakdown.used / total * 100)}`;
    $("#memTotal").textContent = `${bytes(memory.total)} au total`;

    const legend = { apps: breakdown.apps, kernel: breakdown.kernel, other: breakdown.other, free: breakdown.available };
    const swatches = { ...PART_COLORS, kernel: kernelColor(alerts) };
    for (const [id, value] of Object.entries(legend)) {
      const cell = $(`#memLegend [data-part="${id}"]`);
      const swatch = cell.querySelector("i");
      swatch.style.background = swatches[id];
      swatch.style.boxShadow = id === "free" ? "inset 0 0 0 1px var(--border-strong)" : "";
      const tone = partTone(id, alerts);
      const valueNode = cell.querySelector(".sys-key-value");
      valueNode.className = `sys-key-value${tone ? ` ${toneText(tone)}` : ""}`;
      setValue(valueNode, value, bytesHtml, 900);
    }
    drawAlerts();

    $("#commit").innerHTML = bytesHtml(memory.commit);
    $("#commitSub").textContent = `sur ${bytes(memory.commitLimit)} possibles, fichier d’échange compris`;
    setValue($("#handles"), memory.handles, count, 1100);
    $("#handles").title = `${integer.format(memory.handles)} handles`;
    setValue($("#procCount"), memory.processes, (value) => integer.format(Math.round(value)), 900);
    $("#threads").textContent = `${integer.format(memory.threads)}${NB}fils d’exécution`;
  }

  function drawAlerts() {
    const box = $("#alerts");
    const alerts = view.overview.alerts;
    box.querySelectorAll(".sys-alert").forEach((row) => {
      if (row.dataset.leaving || alerts.some((alert) => alert.kind === row.dataset.kind)) return;
      row.dataset.leaving = "1";
      collapse(row);
    });
    for (const alert of alerts) {
      const info = alertInfo(alert, view.processes.memory);
      const html = `<span class="${toneText(alert.tone)}">${T.icon(toneIcon(alert.tone), 16)}</span>
        <div style="min-width:0"><div class="sys-alert-title ${toneText(alert.tone)}">${esc(info.title)}</div><div class="sys-alert-detail">${esc(info.detail)}</div></div>`;
      let row = [...box.children].find((node) => node.dataset.kind === alert.kind && !node.dataset.leaving);
      if (!row) {
        box.insertAdjacentHTML("beforeend", `<div class="sys-alert" data-kind="${alert.kind}">${html}</div>`);
        row = box.lastElementChild;
        if (!view.firstDraw) grow(row);
      } else if (row.dataset.html !== html) {
        row.innerHTML = html;
      }
      row.dataset.html = html;
    }
  }

  // Survol de la barre et de la légende : la case ressort, la bulle suit la souris.
  T.tip($("#memBar"), (event) => {
    const segment = event.target.closest("i");
    const part = segment && parts.find((candidate) => candidate.id === segment.dataset.part);
    if (!part) {
      focusPart(null);
      return "";
    }
    focusPart(part.id);
    const total = Math.max(1, view.processes.memory.total);
    const note = part.key ? "Un clic la retrouve dans la liste." : PART_TIPS[part.id] || PART_TIPS.apps;
    return `<div class="tooltip-title">${esc(part.label)}</div>
      <div class="tooltip-row"><span class="grow">${bytes(part.value)}</span><b>${percent(part.value / total * 100)}</b></div>
      <div class="tooltip-row" style="white-space:normal">${esc(note)}</div>`;
  });
  $("#memBar").addEventListener("mouseleave", () => focusPart(null));
  $("#memBar").addEventListener("click", (event) => {
    const segment = event.target.closest("i.app");
    if (segment) jumpTo(segment.dataset.part.slice(4));
  });
  T.tip($("#memLegend"), (event) => {
    const cell = event.target.closest("[data-part]");
    if (!cell) return "";
    return `<div class="tooltip-title">${esc(cell.querySelector(".sys-key span").textContent)}</div>
      <div class="tooltip-row" style="white-space:normal">${esc(PART_TIPS[cell.dataset.part])}</div>`;
  });
  $("#memLegend").addEventListener("mouseover", (event) => focusPart(event.target.closest("[data-part]")?.dataset.part ?? null));
  $("#memLegend").addEventListener("mouseleave", () => focusPart(null));

  return { drawMemory };
}

/* À traiter : les processus qui posent problème, et leur menu. */
function suspectsSection(view) {
  const { $, ctx, jumpTo, refreshNow } = view;

  /* --- À traiter ----------------------------------------------------- */

  function suspectMenu(anchor, suspect) {
    const items = [];
    if (suspect.protected) items.push({ label: "Processus de Windows ou d’Atelier", heading: true });
    if (!suspect.protected && suspect.windowed && suspect.targets.length === 1) {
      items.push({ label: "Demander la fermeture", icon: "x", action: async () => { await closeWindows(ctx.request, suspect, suspect.targets); refreshNow(); } });
    }
    if (suspect.path) items.push({ label: "Ouvrir l’emplacement", icon: "folder", action: () => reveal(ctx.request, suspect) });
    items.push({ label: "Voir dans les processus", icon: "apps", action: () => jumpTo(suspect.key) });
    items.push("separator");
    items.push({ label: "Ne plus signaler cette application", icon: "eyeOff", action: async () => { await setIgnored(ctx.request, suspect, true); refreshNow(); } });
    T.popover(anchor, items);
  }

  function drawSuspects() {
    const box = $("#suspects");
    const list = view.overview.suspects;
    $("#suspectsMeta").textContent = list.length
      ? `${list.length}${NB}élément${list.length > 1 ? "s" : ""}`
      : `Vérifié toutes les 10${NB}secondes`;

    const live = () => [...box.querySelectorAll(".sys-suspect")].filter((row) => !row.dataset.leaving);
    for (const row of live()) {
      if (list.some((suspect) => suspect.id === row.dataset.id)) continue;
      row.dataset.leaving = "1";
      collapse(row).then(() => { if (!view.overview.suspects.length) showEmpty(); });
    }
    if (!list.length) {
      if (!box.querySelector("[data-leaving]")) showEmpty();
      return;
    }
    box.querySelector(".empty")?.remove();
    let previous = null;
    for (const suspect of list) {
      const inner = suspectInner(suspect);
      let row = live().find((node) => node.dataset.id === suspect.id);
      if (!row) {
        const html = `<div class="sys-suspect" data-id="${esc(suspect.id)}">${inner}</div>`;
        if (previous) previous.insertAdjacentHTML("afterend", html);
        else box.insertAdjacentHTML("afterbegin", html);
        row = previous ? previous.nextElementSibling : box.firstElementChild;
        if (view.firstDraw) M.stagger([row], { step: 60 });
        else grow(row);
      } else if (row.dataset.html !== inner) {
        row.innerHTML = inner;
      }
      row.dataset.html = inner;
      previous = row;
    }
  }

  function showEmpty() {
    const box = $("#suspects");
    if (box.querySelector(".empty") || view.overview.suspects.length) return;
    box.innerHTML = `<div class="empty">${T.icon("check", 24)}<span>Rien d’anormal pour l’instant.</span></div>`;
    M.enter(box.firstElementChild, "rise");
  }

  $("#suspects").addEventListener("click", (event) => {
    const row = event.target.closest(".sys-suspect");
    if (!row || row.dataset.leaving) return;
    const suspect = view.overview.suspects.find((candidate) => candidate.id === row.dataset.id);
    if (!suspect) return;
    if (event.target.closest("[data-stop]")) {
      confirmStop(ctx.request, suspect, {
        targets: suspect.targets,
        windowed: suspect.windowed && suspect.targets.length === 1 ? suspect.targets : [],
      }, refreshNow);
    }
    const menu = event.target.closest("[data-menu]");
    if (menu) suspectMenu(menu, suspect);
  });

  return { drawSuspects };
}

/* Applications ignorées : la liste, et le retour d'une application. */
function ignoredSection(view) {
  const { $, ctx, refreshNow } = view;

  /* --- Applications ignorées ---------------------------------------- */

  function drawIgnored() {
    const section = $("#ignoredSection");
    const box = $("#ignored");
    const keys = view.overview.ignored;
    if (!keys.length) {
      // Plus aucune : toute la section s'efface, puis se ferme.
      if (section.hidden || section.dataset.leaving) return;
      section.dataset.leaving = "1";
      M.leave(section, "rise").then(() => {
        if (view.overview.ignored.length) return;
        section.hidden = true;
        box.innerHTML = "";
        reopen(section);
      });
      return;
    }
    if (section.dataset.leaving) reopen(section);
    const live = () => [...box.children].filter((row) => !row.dataset.leaving);
    for (const row of live()) {
      if (keys.includes(row.dataset.key)) continue;
      row.dataset.leaving = "1";
      collapse(row);
    }
    let previous = null;
    for (const key of keys) {
      let row = live().find((node) => node.dataset.key === key);
      if (!row) {
        const html = ignoredRowHtml(key);
        if (previous) previous.insertAdjacentHTML("afterend", html);
        else box.insertAdjacentHTML("afterbegin", html);
        row = previous ? previous.nextElementSibling : box.firstElementChild;
        const opening = section.hidden;
        section.hidden = false;
        if (!view.firstDraw) grow(opening ? section : row);
      }
      previous = row;
    }
  }

  /* Rend une section effacée par M.leave() de nouveau visible et cliquable. */
  function reopen(section) {
    delete section.dataset.leaving;
    section.inert = false;
    section.getAnimations().forEach((animation) => animation.cancel());
  }

  $("#ignored").addEventListener("click", async (event) => {
    const row = event.target.closest("[data-unignore]")?.closest(".sys-ignored-row");
    if (!row || row.dataset.leaving) return;
    const key = row.dataset.key;
    await setIgnored(ctx.request, { key, name: key.split("\\").pop() }, false);
    refreshNow();
  });

  return { drawIgnored };
}
