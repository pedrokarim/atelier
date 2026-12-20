/* --- Déclaration du module ---------------------------------------------- */

T.module({
  id: MODULE,
  name: "Twitch",
  icon: "music",
  color: "purple",
  description: "Le song request du chat Twitch, joué dans OBS : file d’attente, playlists, historique et règles.",
  pages: [
    { id: "now", title: "En direct", icon: "music", render: renderNow },
    { id: "playlists", title: "Playlists", icon: "layers", render: renderPlaylists },
    { id: "history", title: "Historique", icon: "clock", render: renderHistory },
    { id: "rules", title: "Règles", icon: "sliders", render: renderRules },
    { id: "skins", title: "Habillages", icon: "palette", render: renderSkins },
    { id: "live", title: "Connexion", icon: "link", render: renderLive },
  ],
});
