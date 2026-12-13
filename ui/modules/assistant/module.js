/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: "assistant",
  name: "Assistant",
  icon: "message",
  color: "violet",
  description: "Piloter Atelier en langage courant, par Claude ou Codex.",
  pages: [
    { id: "chat", title: "Conversation", icon: "message", render: renderChat },
    { id: "settings", title: "Réglages", icon: "sliders", render: renderSettings },
  ],
});

if (T.boot.kind === "shell" && T.modules.has("assistant")) mountPanel();
