/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: MODULE,
  name: "Performances",
  icon: "activity",
  color: "green",
  // Demandes proposées par le panneau de l’assistant sur ses pages.
  assist: {
    suggestions: [
      "Qu’est-ce qui ralentit l’ordinateur en ce moment ?",
      "Le processeur est-il très chargé ?",
    ],
  },
  description: "Ce qui freine l’ordinateur pendant un jeu : carte graphique, processeur, réseau, disques, écrans.",
  pages: [
    { id: "live", title: "En direct", icon: "activity", render: renderLive },
    { id: "hardware", title: "Matériel", icon: "monitor", render: renderHardware },
  ],
});

