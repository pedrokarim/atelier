/* --- Déclaration du module ---------------------------------------------- */

T.module({
  id: MODULE,
  name: "Twitch",
  icon: "music",
  color: "purple",
  description: "Le song request du chat Twitch, joué dans OBS, avec les commandes !sr, !song et !queue.",
  pages: [
    { id: "live", title: "Connexion", icon: "music", render: renderLive },
  ],
});
