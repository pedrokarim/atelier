/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: MODULE,
  name: "Stockage",
  icon: "hardDrive",
  color: "amber",
  // Demandes proposées par le panneau de l’assistant sur ses pages.
  assist: {
    suggestions: [
      "Quels caches je peux vider, et combien ça libère ?",
      "Qu’est-ce qui remplit le disque ?",
    ],
  },
  description: "Ce qui remplit le disque, et ce qui peut partir sans rien perdre.",
  pages: [
    { id: "overview", title: "Espace disque", icon: "hardDrive", render: renderStorage },
    { id: "projects", title: "Espace disque", icon: "package", hidden: true, render: redirect("projects") },
    { id: "explore", title: "Espace disque", icon: "folder", hidden: true, render: redirect("folders") },
    { id: "folders", title: "Espace disque", icon: "folder", hidden: true, render: redirect("folders") },
  ],
});

