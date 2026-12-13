/* --- Déclaration -------------------------------------------------------- */

T.module({
  id: MODULE,
  name: "Jeux",
  icon: "gamepad",
  color: "teal",
  description: "Tous les jeux du PC, leur lancement et le temps passé dans chacun.",
  pages: [
    { id: "library", title: "Bibliothèque", icon: "gamepad", render: renderLibrary },
    { id: "settings", title: "Réglages", icon: "sliders", render: renderSettings },
  ],
});
