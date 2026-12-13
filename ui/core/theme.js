/* Palette et jeu d'icônes, choisis dans Réglages › Apparence ; l'hôte les
   pousse à toutes les fenêtres ouvertes. */
function setAppearance({ palette, icons, compactSidebar } = {}) {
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
