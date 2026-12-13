/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: MODULE,
  name: "Système",
  icon: "gauge",
  color: "blue",
  // Demandes proposées par le panneau de l’assistant sur ses pages.
  assist: {
    suggestions: [
      "Qu’est-ce qui occupe la mémoire en ce moment ?",
      "Quels processus je peux arrêter sans risque ?",
    ],
  },
  description: "Ce qui occupe la mémoire et le processeur, et de quoi y remédier.",
  pages: [
    { id: "processes", title: "Processus", icon: "cpu", render: renderProcesses },
    { id: "overview", title: "Processus", icon: "cpu", hidden: true, render: redirect },
  ],
});

