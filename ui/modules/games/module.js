/* --- Déclaration -------------------------------------------------------- */

/* Cachée tant qu'aucun jeu à invocations n'est installé ni suivi. */
const pullsPage = { id: "pulls", title: "Invocations", icon: "sparkles", hidden: true, render: renderPulls };

T.module({
  id: MODULE,
  name: "Jeux",
  icon: "gamepad",
  color: "teal",
  description: "Tous les jeux du PC, leur lancement et le temps passé dans chacun.",
  pages: [
    { id: "library", title: "Bibliothèque", icon: "gamepad", render: renderLibrary },
    pullsPage,
    { id: "settings", title: "Réglages", icon: "sliders", render: renderSettings },
  ],
});

async function showPullsPage() {
  const games = await T.request(MODULE, "pulls.games").catch(() => []);
  if (pullsPage.hidden !== !games.length) {
    pullsPage.hidden = !games.length;
    T.emit("nav");
  }
}

// Seule la fenêtre principale a une barre latérale. Le module peut être éteint.
if (document.getElementById("nav") && T.modules.has(MODULE)) {
  showPullsPage();
  T.on("games.changed", showPullsPage);
}
