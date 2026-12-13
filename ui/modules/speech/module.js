/* --- Déclaration du module ---------------------------------------------- */

T.module({
  id: MODULE,
  name: "Synthèse vocale",
  icon: "speaker",
  color: "pink",
  description: "Des raccourcis globaux qui font lire le presse-papiers par la synthèse vocale de Just Tools, traduit ou non.",
  pages: [
    { id: "read", title: "Lecture", icon: "speaker", render: renderRead },
    // Les réglages ont rejoint la page Lecture : l'ancienne adresse y mène.
    {
      id: "settings", title: "Réglages", icon: "sliders", hidden: true,
      render(root, ctx) {
        setTimeout(() => ctx.navigate("read", { section: "settings" }));
      },
    },
  ],
});

