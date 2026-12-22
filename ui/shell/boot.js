/* --- Démarrage ----------------------------------------------------------- */

document.addEventListener("keydown", (event) => {
  if (event.ctrlKey && !event.altKey && /^[1-9]$/.test(event.key)) {
    const buttons = [...document.querySelectorAll(".nav-item")];
    const target = buttons[Number(event.key) - 1];
    if (target) {
      event.preventDefault();
      target.click();
    }
  }
});

// L'assistant propose ces demandes sur les pages de l'application.
A.assist("home", {
  suggestions: [
    "Propose-moi une disposition de widgets pour l’accueil",
    "Mets le temps d’écran en premier sur l’accueil",
    "Quels widgets me manquent pour surveiller les performances ?",
  ],
  context: () => "This is the home board, a grid of widgets. To change it, read board_layout, then call arrange_board.",
});

// Les widgets connus de l'assistant : ceux des modules activés.
A.request("core", "widgets.catalog", {
  widgets: [...A.widgets.values()].map((widget) => ({
    id: widget.id, module: widget.module, title: widget.title, description: widget.description || "", sizes: widget.sizes,
  })),
}).catch(() => {});

// L'assistant a refait l'accueil : on le redessine s'il est affiché.
A.on("board.changed", async () => {
  try { layout = await A.request("core", "layout"); } catch { return; }
  if (currentRoute === "home") navigate("home");
});

// Un module a montré ou caché une de ses pages (`hidden`).
A.on("nav", () => {
  renderNav();
  if (currentRoute) markCurrent(parseRoute(currentRoute).path);
});

// Tout premier lancement : l'écran d'accueil occupe seul la fenêtre.
if (boot.onboarding) document.documentElement.dataset.onboarding = "";

$("brandVersion").textContent = `Version ${boot.version}`;
updateToggle();
renderNav();
A.motion.trail($("sideScroll"), ".nav-item");
mountSidebarStatus();
askWindow();
updateEdges();
navigate(boot.onboarding ? "welcome" : boot.page || "home");
