/* --- La page ----------------------------------------------------------- */

const CREATORS = { space: createSpace, folders: createFolders, projects: createProjects };

async function renderStorage(root, ctx) {
  let current = VIEWS[ctx.params.view] ? ctx.params.view : "space";
  const controllers = {};
  const mounting = {};

  root.innerHTML = pageHead("Espace disque", VIEWS[current].lede,
    `${T.saveState()}<div class="segmented" id="st-views" role="group" aria-label="Vue">${Object.entries(VIEWS).map(([id, view]) => `<button type="button" data-view="${id}" aria-pressed="${id === current}">${T.escape(view.label)}</button>`).join("")}</div>`) + `
    <div class="stack">
      <div data-demo hidden></div>
      <div data-wait hidden>${T.loading("Mesure en cours…", "searching", 48)}</div>
      ${Object.keys(VIEWS).map((id) => `<div class="st-view stack" data-view="${id}" hidden></div>`).join("")}
    </div>`;

  const lede = root.querySelector(".page-lede");
  const page = {
    root,
    demo(on) {
      const node = root.querySelector("[data-demo]");
      if (!on || !node.hidden) return;
      node.hidden = false;
      node.innerHTML = `<section class="card"><div class="st-note">${T.icon("info", 16)}<span>Mode démonstration${NB}: les mesures sont fictives, et rien n’est supprimé du disque.</span></div></section>`;
    },
  };

  /* Chaque vue se prépare à sa première visite, cachée tant que ses données manquent. */
  function ensure(id) {
    if (!mounting[id]) {
      const host = root.querySelector(`.st-view[data-view="${id}"]`);
      const controller = CREATORS[id](host, ctx, page);
      mounting[id] = controller.mount().then(() => {
        controllers[id] = controller;
        return controller;
      }).catch((error) => {
        delete mounting[id];
        throw error;
      });
    }
    return mounting[id];
  }

  async function show(id, first = false) {
    current = id;
    root.querySelectorAll("#st-views button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === id)));
    root.querySelectorAll(".st-view").forEach((view) => { view.hidden = true; });
    lede.innerHTML = VIEWS[id].lede;
    if (!first) M.stagger([lede], { y: 4, duration: 260 });
    const wait = root.querySelector("[data-wait]");
    wait.hidden = Boolean(controllers[id]);
    if (!wait.hidden) wait.innerHTML = T.loading("Mesure en cours…", "searching", 48);
    let controller;
    try {
      controller = await ensure(id);
    } catch (error) {
      if (current === id) wait.innerHTML = emptyHtml("alert", T.escape(sentence(error.message || error)));
      return;
    }
    if (current !== id) return;
    wait.hidden = true;
    root.querySelector(`.st-view[data-view="${id}"]`).hidden = false;
    controller.show();
  }

  root.querySelector("#st-views").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-view]");
    if (button && button.dataset.view !== current) safely(show)(button.dataset.view);
  });

  ctx.on("storage.progress", (event) => controllers[JOB_VIEWS[event.job]]?.progress(event));
  ctx.on("storage.changed", safely(async (event) => {
    const controller = controllers[JOB_VIEWS[event.job]];
    if (controller && !interacting()) await controller.changed(event);
  }));
  ctx.every(30, safely(async () => {
    if (current === "space" && controllers.space && !interacting()) await controllers.space.refresh();
  }));

  await show(current, true);
}

/* Les anciennes pages mènent à leur vue. */
function redirect(view) {
  return (root, ctx) => {
    ctx.navigate("overview", { ...ctx.params, view });
  };
}

