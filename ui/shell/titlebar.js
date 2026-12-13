/* --- Barre de titre ------------------------------------------------------ */

// Un clic simple ne fait rien ; le déplacement commence quand le pointeur a
// bougé de quelques pixels, ce qui laisse passer le double clic.
let pressed = null;
document.addEventListener("pointerdown", (event) => {
  const edge = event.target.closest("[data-edge]");
  if (edge && event.button === 0) {
    event.preventDefault();
    A.request("core", "window.edge", { edge: edge.dataset.edge }).catch(() => {});
    return;
  }
  if (event.button !== 0 || !event.target.closest("[data-drag]") || event.target.closest("button")) return;
  pressed = { x: event.screenX, y: event.screenY };
});
document.addEventListener("pointermove", (event) => {
  if (!pressed || !(event.buttons & 1)) { pressed = null; return; }
  if (Math.abs(event.screenX - pressed.x) + Math.abs(event.screenY - pressed.y) < 4) return;
  pressed = null;
  A.request("core", "window.drag").then(syncWindow, () => {});
});
document.addEventListener("pointerup", () => { pressed = null; });
document.addEventListener("dblclick", (event) => {
  if (!event.target.closest("[data-drag]") || event.target.closest("button")) return;
  A.request("core", "window.maximize").then(syncWindow, () => {});
});
document.addEventListener("contextmenu", (event) => {
  if (!event.target.closest("[data-drag]") || event.target.closest("button")) return;
  event.preventDefault();
  A.request("core", "window.menu").then(syncWindow, () => {});
});

function syncWindow(state) {
  if (!state) return;
  const maximized = Boolean(state.maximized);
  document.documentElement.toggleAttribute("data-maximized", maximized);
  const button = $("winMaximize");
  button.innerHTML = maximized ? "&#xE923;" : "&#xE922;";
  button.title = maximized ? "Restaurer" : "Agrandir";
  button.setAttribute("aria-label", button.title);
}
const askWindow = () => A.request("core", "window.state").then(syncWindow, () => {});
let resizeTimer = 0;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(askWindow, 80);
});

$("sidebarToggle").addEventListener("click", () => setCompact(!compact()));
$("winMinimize").addEventListener("click", () => A.request("core", "window.minimize").catch(() => {}));
$("winMaximize").addEventListener("click", () => A.request("core", "window.maximize").then(syncWindow, () => {}));
$("winClose").addEventListener("click", () => A.request("core", "window.close").catch(() => {}));
