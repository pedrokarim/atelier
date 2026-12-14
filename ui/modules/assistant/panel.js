/* --- Le panneau latéral -----------------------------------------------------

   Un bouton en bas à droite de chaque page ouvre la conversation dans un
   panneau, à droite de la fenêtre, sans quitter la page. Le message part avec
   la page ouverte ; les demandes proposées viennent de cette page (`assist`
   d'un module, ou `Atelier.assist(route, …)` pour les pages de
   l'application). Ctrl+K l'ouvre ou le ferme, Échap le ferme. */

function routeLabel(route) {
  const path = String(route || "home").split("?")[0];
  if (path === "home") return "Accueil";
  if (path === "settings") return "Réglages";
  const [moduleId, pageId] = path.split("/");
  const module = T.modules.get(moduleId);
  const page = module && module.pages.find((candidate) => candidate.id === pageId);
  return module ? `${module.name}${page ? ` › ${page.title}` : ""}` : path;
}

function mountPanel() {
  let route = "home";
  const fab = document.createElement("button");
  fab.className = "as-fab";
  fab.type = "button";
  fab.title = "Assistant (Ctrl+K)";
  fab.setAttribute("aria-label", "Assistant (Ctrl+K)");
  fab.setAttribute("aria-expanded", "false");
  fab.innerHTML = mascotHtml(30, "idle");

  const panel = document.createElement("section");
  panel.className = "as-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Assistant");
  panel.innerHTML = `
    <header class="as-panel-head">
      <div class="as-panel-title"><b>Assistant</b><span class="as-panel-where"></span></div>
      <button class="title-button" type="button" data-expand title="Ouvrir la conversation en grand" aria-label="Ouvrir la conversation en grand">${T.icon("external", 18)}</button>
      <button class="title-button" type="button" data-close title="Fermer (Échap)" aria-label="Fermer">${T.icon("x", 18)}</button>
    </header>
    <div class="as-panel-body"></div>`;
  document.body.append(fab, panel);
  const body = panel.querySelector(".as-panel-body");
  const where = panel.querySelector(".as-panel-where");

  const ctx = {
    request: (method, args) => T.request("assistant", method, args),
    on: T.on,
    every: (seconds, fn) => setInterval(fn, seconds * 1000),
  };
  const hint = () => T.assistFor(route);
  const chat = conversation(body, ctx, {
    compact: true,
    suggestions: () => hint()?.suggestions,
    // Les idées d'une page portent l'icône de son module.
    ideaIcon: () => T.modules.get(route.split("/")[0])?.icon || (route === "home" ? "home" : "sparkles"),
    context: () => {
      const extra = hint()?.context?.();
      return `the user is on Atelier's page « ${route} » (${routeLabel(route)})${extra ? `. ${extra}` : ""}`;
    },
    onSettings: () => { close(); T.navigate("assistant/settings"); },
    onState: (state) => {
      fab.querySelector("atelier-bot").setAttribute("state", !state.enabled ? "sleeping" : state.busy ? "working" : "idle");
      // Une confirmation attend, panneau fermé : une pastille le dit.
      fab.toggleAttribute("data-waiting", Boolean(state.waiting));
    },
  });

  let closing = 0;
  function open() {
    if (!panel.hidden && panel.classList.contains("shown")) return;
    clearTimeout(closing);
    panel.hidden = false;
    // Le bouton rond rétrécit pendant que le panneau entre.
    M.hide(fab, "shrink");
    fab.setAttribute("aria-expanded", "true");
    chat.redraw();
    requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add("shown")));
    chat.entrance();
    setTimeout(() => chat.focus(), 60);
  }
  function close() {
    if (panel.hidden) return;
    chat.closeMenu();
    fab.setAttribute("aria-expanded", "false");
    panel.classList.remove("shown");
    const done = () => {
      if (panel.classList.contains("shown")) return;
      panel.hidden = true;
      if (route.startsWith("assistant/")) fab.hidden = true;
      else M.show(fab, "shrink");
    };
    if (M.still()) done();
    else closing = setTimeout(done, 240);
  }
  const toggle = () => (panel.hidden || !panel.classList.contains("shown") ? open() : close());

  fab.addEventListener("click", open);
  panel.querySelector("[data-close]").addEventListener("click", () => { close(); setTimeout(() => fab.focus(), 260); });
  panel.querySelector("[data-expand]").addEventListener("click", () => { close(); T.navigate("assistant/chat"); });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.stopPropagation();
      close();
      setTimeout(() => fab.focus(), 260);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
      if (route.startsWith("assistant/")) return;
      event.preventDefault();
      toggle();
    }
  });

  // Sur les pages de l'assistant, la conversation est déjà à l'écran.
  T.on("route", (next) => {
    route = String(next || "home").split("?")[0];
    where.textContent = routeLabel(route);
    where.title = where.textContent;
    const own = route.startsWith("assistant/");
    if (own) close();
    fab.hidden = own || !panel.hidden;
    if (!panel.hidden) chat.redraw();
  });
}

