/* --- Accueil : la grille de widgets ------------------------------------- */

let layout = { board: [], desktop: [] };
let editing = false;

function pageHead(title, lede, actions = "") {
  return `
    <div class="page-head">
      <div class="titles">
        <h1 class="page-title">${A.escape(title)}</h1>
        ${lede ? `<p class="page-lede">${lede}</p>` : ""}
      </div>
      <div class="page-actions">${actions}</div>
    </div>`;
}

async function saveBoard() {
  try {
    await A.request("core", "layout.board", { board: layout.board });
  } catch (error) {
    A.toast(`Disposition non enregistrée : ${error.message}`, "error");
  }
}

function widgetFrame(instance) {
  const frame = document.createElement("article");
  frame.className = `widget size-${instance.size}`;
  frame.dataset.instance = instance.id;
  frame.innerHTML = `
    <header class="widget-head">
      <span class="widget-title"></span>
      <button class="btn-icon widget-menu" type="button" aria-label="Options du widget" aria-expanded="false">${A.icon("more", 16)}</button>
    </header>
    <div class="widget-body"></div>`;
  return frame;
}

async function renderHome(page) {
  const today = A.capitalize(A.dateLabel(A.isoDate(new Date())));
  page.innerHTML = pageHead("Accueil", today, `
    <button class="btn" id="arrange" type="button">${A.icon("move", 15)}<span>Organiser</span></button>
    <button class="btn btn-primary" id="addWidget" type="button">${A.icon("plus", 15)}Ajouter un widget</button>`) +
    '<div class="board" id="board"></div>';

  $("addWidget").addEventListener("click", openCatalog);
  $("arrange").addEventListener("click", () => {
    editing = !editing;
    applyEditing();
  });

  // Quitter l'accueil arrête les rafraîchissements des widgets.
  cleanups.push(() => {
    for (const mount of mounts.values()) mount.destroy();
    mounts.clear();
  });

  try {
    layout = await A.request("core", "layout");
  } catch (error) {
    A.toast(`Disposition illisible : ${error.message}`, "error");
  }

  buildBoard();
}

const mounts = new Map();

function applyEditing() {
  const board = $("board");
  const arrange = $("arrange");
  if (!board || !arrange) return;
  board.classList.toggle("editing", editing);
  arrange.querySelector("span").textContent = editing ? "Terminer" : "Organiser";
  arrange.classList.toggle("btn-primary", editing);
  board.querySelectorAll(".widget").forEach((frame) => { frame.draggable = editing; });
}

function buildBoard() {
  const board = $("board");
  if (!board) return;
  for (const mount of mounts.values()) mount.destroy();
  mounts.clear();
  board.innerHTML = "";

  if (!layout.board.length) {
    board.outerHTML = `
      <div class="board-empty" id="board">
        ${A.icon("grid", 34)}
        <div class="board-empty-title">Aucun widget sur l’accueil</div>
        <div>Les widgets résument d’un coup d’œil ce que font vos modules.</div>
        <button class="btn btn-primary" type="button" id="emptyAdd">${A.icon("plus", 15)}Ajouter un widget</button>
      </div>`;
    $("emptyAdd").addEventListener("click", openCatalog);
    A.motion.stagger($("board").children, { step: 50 });
    return;
  }

  if (board.classList.contains("board-empty")) {
    board.className = "board";
  }

  for (const instance of layout.board) {
    if (A.dormantModules.has(instance.widget.split(".")[0])) continue;
    const frame = widgetFrame(instance);
    board.appendChild(frame);
    mounts.set(instance.id, A.mountWidget(frame, instance));
    wireFrame(frame, instance);
  }
  applyEditing();
}

/* Un widget ajouté : seul son cadre se pose, les autres gardent leur état. */
function addFrame(instance) {
  const board = $("board");
  if (!board || board.classList.contains("board-empty")) {
    buildBoard();
    A.motion.stagger($("board")?.children || [], { step: 50 });
    return;
  }
  const frame = widgetFrame(instance);
  board.appendChild(frame);
  mounts.set(instance.id, A.mountWidget(frame, instance));
  wireFrame(frame, instance);
  applyEditing();
  frame.scrollIntoView({ block: "nearest", behavior: A.motion.still() ? "auto" : "smooth" });
  A.motion.enter(frame, "shrink", 360);
}

function wireFrame(frame, instance) {
  const menu = frame.querySelector(".widget-menu");
  menu.addEventListener("click", (event) => {
    event.stopPropagation();
    const definition = A.widgets.get(instance.widget);
    const module = definition && A.modules.get(definition.module);
    const firstPage = module && module.pages.find((page) => !page.hidden);
    const items = [];
    if (definition && definition.sizes.length > 1) {
      items.push({ label: "Taille", heading: true });
      items.push({
        sizes: definition.sizes,
        current: instance.size,
        choose: (size) => {
          instance.size = size;
          // Le widget change de case, ses voisins glissent jusqu'à leur nouvelle place.
          A.motion.reorder([...$("board").children], () => {
            frame.className = `widget size-${size}`;
            frame.draggable = editing;
          });
          mounts.get(instance.id).destroy();
          mounts.set(instance.id, A.mountWidget(frame, { ...instance, size }));
          A.motion.enter(frame.querySelector(".widget-body"), "fade");
          saveBoard();
        },
      });
      items.push("separator");
    }
    if (definition) {
      items.push({
        label: "Épingler sur le bureau",
        icon: "pin",
        action: async () => {
          try {
            await A.request("core", "widget.pin", { instance });
            A.toast(`« ${definition.title} » est épinglé sur le bureau. Faites-le glisser par son titre.`, "success");
          } catch (error) {
            A.toast(`Épinglage impossible : ${error.message}`, "error");
          }
        },
      });
    }
    if (firstPage) {
      items.push({
        label: `Ouvrir ${module.name}`,
        icon: "external",
        action: () => navigate(`${module.id}/${firstPage.id}`),
      });
    }
    items.push("separator");
    items.push({
      label: "Retirer de l’accueil",
      icon: "trash",
      danger: true,
      action: async () => {
        mounts.get(instance.id)?.destroy();
        mounts.delete(instance.id);
        layout.board = layout.board.filter((candidate) => candidate.id !== instance.id);
        saveBoard();
        // Le widget rétrécit en s'effaçant, puis les autres comblent sa place.
        await A.motion.leave(frame, "shrink", A.motion.token("--dur-base"));
        const board = $("board");
        if (!layout.board.length || !board) {
          frame.remove();
          buildBoard();
          return;
        }
        A.motion.reorder([...board.children].filter((node) => node !== frame), () => frame.remove());
      },
    });
    A.popover(menu, items);
  });

  /* Réorganisation par glisser-déposer : les nœuds sont déplacés, pas
     remontés, pour que les widgets gardent leur état. */
  frame.addEventListener("dragstart", (event) => {
    if (!editing) return event.preventDefault();
    frame.classList.add("dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", instance.id);
  });
  frame.addEventListener("dragend", () => {
    frame.classList.remove("dragging");
    document.querySelectorAll(".drop-target").forEach((node) => node.classList.remove("drop-target"));
  });
  frame.addEventListener("dragover", (event) => {
    if (!editing) return;
    event.preventDefault();
    frame.classList.add("drop-target");
  });
  frame.addEventListener("dragleave", () => frame.classList.remove("drop-target"));
  frame.addEventListener("drop", (event) => {
    event.preventDefault();
    frame.classList.remove("drop-target");
    const sourceId = event.dataTransfer.getData("text/plain");
    if (!sourceId || sourceId === instance.id) return;

    const from = layout.board.findIndex((candidate) => candidate.id === sourceId);
    const to = layout.board.findIndex((candidate) => candidate.id === instance.id);
    if (from < 0 || to < 0) return;
    const [moved] = layout.board.splice(from, 1);
    layout.board.splice(to, 0, moved);

    const board = $("board");
    A.motion.reorder([...board.children], () => {
      for (const item of layout.board) {
        board.appendChild(board.querySelector(`[data-instance="${item.id}"]`));
      }
    });
    saveBoard();
  });
}

function newId() {
  return `w${Date.now().toString(16)}${Math.floor(Math.random() * 4096).toString(16)}`;
}

function openCatalog() {
  A.dialog({
    title: "Ajouter un widget",
    subtitle: "Chaque module propose ses widgets. Ils se posent sur l’accueil, et peuvent ensuite s’épingler sur le bureau.",
    wide: true,
    build(body, close) {
      const groups = new Map();
      for (const widget of A.widgets.values()) {
        if (!groups.has(widget.module)) groups.set(widget.module, []);
        groups.get(widget.module).push(widget);
      }
      if (!groups.size) {
        body.innerHTML = `<div class="empty">${A.icon("grid", 28)}Aucun module ne propose de widget.</div>`;
        return;
      }
      for (const [moduleId, list] of groups) {
        const module = A.modules.get(moduleId);
        const group = document.createElement("div");
        group.className = "catalog-group";
        group.innerHTML = `<div class="catalog-group-title">${A.escape(module ? module.name : moduleId)}</div>`;
        for (const widget of list) {
          const item = document.createElement("div");
          item.className = "catalog-item";
          item.innerHTML = `
            <div class="module-icon">${A.icon(widget.icon || (module && module.icon) || "grid", 16)}</div>
            <div class="catalog-text">
              <div class="catalog-title">${A.escape(widget.title)}</div>
              <div class="catalog-desc">${A.escape(widget.description || "")}</div>
              <div class="catalog-sizes">${widget.sizes.map((size) => `<span title="${A.sizeName(size)}">${A.sizeLabel(size)}</span>`).join("")}</div>
            </div>
            <button class="btn" type="button">${A.icon("plus", 15)}Ajouter</button>`;
          item.querySelector("button").addEventListener("click", () => {
            const instance = { id: newId(), widget: widget.id, size: widget.sizes[0], settings: {} };
            layout.board.push(instance);
            saveBoard();
            close();
            if (currentRoute === "home") addFrame(instance);
            else navigate("home");
            A.toast(`« ${widget.title} » ajouté à l’accueil.`, "success");
          });
          group.appendChild(item);
        }
        body.appendChild(group);
      }
    },
    actions: [{ label: "Fermer", ghost: true }],
  });
}
