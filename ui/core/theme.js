/* Palette et jeu d'icônes, choisis dans Réglages › Apparence ; l'hôte les
   pousse à toutes les fenêtres ouvertes. */
function setAppearance({ palette, icons, compactSidebar } = {}) {
  // Une palette ou des icônes qui changent passent en fondu (transition de vue).
  const root = document.documentElement;
  const visible = (palette && palette !== root.dataset.palette) || (icons && icons !== activeIconSet());
  if (visible && root.dataset.palette) {
    transition(() => applyAppearance({ palette, icons, compactSidebar }), ["appearance"]);
    return;
  }
  applyAppearance({ palette, icons, compactSidebar });
}

function applyAppearance({ palette, icons, compactSidebar }) {
  if (palette) document.documentElement.dataset.palette = palette;
  if (icons) setIcons(icons);
  if (typeof compactSidebar === "boolean") document.documentElement.dataset.sidebar = compactSidebar ? "compact" : "full";
  emit("appearance", { palette: document.documentElement.dataset.palette, icons: activeIconSet() });
}

function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  // Une orbe arrêtée (animations réduites) se repeint dans le nouveau thème.
  document.querySelectorAll("atelier-orb").forEach((element) => element.setup());
  emit("theme", dark);
}
