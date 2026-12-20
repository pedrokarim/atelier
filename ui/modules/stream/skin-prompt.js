/* --- La demande à une IA pour les habillages ------------------------------
   Le texte que la page Habillages copie : tout ce qu'une IA (ChatGPT, Claude
   ou une autre) doit savoir pour écrire le CSS des deux cartes d'OBS. La
   structure décrite ici suit obs/now-playing.html, obs/queue.html et
   obs/obs.css : un changement là-bas se reporte ici. */

const SKIN_STRUCTURE = `<!-- Carte « Titre en cours » : /now-playing, source OBS de 600 × 180 -->
<html data-overlay="now-playing" data-skin="<thème>" data-theme="dark|light" data-align="right">
  <body>
    <div class="card" data-state="playing|paused|loading|idle" data-from="request|playlist"
         data-channel="chat|channel-points|streamer" data-rank="viewer|subscriber|vip|moderator|broadcaster"
         style="--progress: 0.42">
      <img class="cover">                       <!-- pochette carrée -->
      <div class="text">
        <div class="title">Titre</div>
        <div class="sub">Artiste</div>
        <div class="by">Demandé par <b>pseudo</b></div>
        <div class="bar"><span></span></div>   <!-- la largeur du span suit la lecture -->
        <div class="time"><span class="elapsed">1:20</span><span class="duration">3:34</span></div>
      </div>
    </div>
  </body>
</html>

<!-- Carte « À suivre » : /queue, source OBS de 420 × 320 -->
<html data-overlay="queue" data-skin="<thème>" data-theme="dark|light" data-align="right">
  <body>
    <section class="card queue" data-mode="requests|playlist">
      <h1>À suivre</h1>                       <!-- « Ensuite, dans la playlist » en mode playlist -->
      <ol>
        <li data-from="request|playlist" data-channel="chat|channel-points|streamer" data-rank="viewer|…">
          <span class="pos">1</span>
          <img class="thumb">                   <!-- pochette, cachée par défaut -->
          <span class="name">Titre</span>
          <span class="who">par <b>pseudo</b></span>
          <span class="len">3:34</span>         <!-- durée, cachée par défaut -->
        </li>
        <!-- une ligne par titre, 3 par défaut -->
      </ol>
    </section>
  </body>
</html>`;

const SKIN_RULES = `- Rends uniquement du CSS, dans un seul bloc \`\`\`css. Pas de HTML ni de JavaScript : la page n'accepte que du CSS, et le HTML ne change pas.
- Ton CSS est chargé en dernier, après la feuille d'origine et celle du thème : à spécificité égale, il gagne. Pas besoin de !important, sauf contre [hidden].
- Le fond de la page reste transparent : ne mets aucun fond sur html ni sur body. La carte passe par-dessus le direct.
- La carte doit tenir dans sa source OBS (600 × 180 pour le titre en cours, 420 × 320 pour « À suivre »), avec le padding de 24 px de body. Pas de largeur fixe plus grande.
- Les titres longs se coupent déjà avec des points de suspension (white-space: nowrap, text-overflow: ellipsis, min-width: 0) : garde-le.
- [hidden] cache un élément (display: none !important) quand l'information manque ou que l'utilisateur l'a retirée : ne le contredis pas.
- .card.away est l'état de sortie : la carte le prend pendant 360 ms à chaque changement de titre, puis le perd. La transition d'origine porte sur opacity et transform ; tu peux la remplacer (glissement, déroulé avec clip-path, fondu…).
- Dans la carte du titre en cours, --progress va de 0 à 1 et suit la lecture, mis à jour chaque seconde : il sert à dessiner une jauge, un cercle (conic-gradient) ou une couleur qui change.
- data-state="playing" sur .card permet d'animer pendant la lecture seulement (animation-play-state).
- .time (titre en cours), .thumb et .len (« À suivre ») sont cachés par défaut : display: flex ou block pour les montrer.
- Un texte peut s'ajouter par ::before ou ::after (une étiquette « En musique », une note ♪).
- Police : une police Google Fonts se charge par @import en tout début de CSS, puis --font: "Nom". Une police installée sur le PC marche aussi.
- Images : url() vers une adresse https publique, ou une image SVG en data:. Rien du disque.
- Pense à data-align="right" (la carte se range à droite) si tu changes la disposition.
- Les variables de :root (--card, --edge, --text, --text-2, --track, --fill, --accent, --radius, --font, --scale) règlent l'essentiel : change-les d'abord, réécris les règles ensuite.`;

/* Le CSS d'un bloc ```css collé tel que l'IA l'a rendu, sinon le texte entier. */
function cssFromReply(text) {
  const blocks = [...text.matchAll(/```(?:css)?[^\n]*\n([\s\S]*?)```/g)].map((match) => match[1].trim());
  return blocks.length ? blocks.join("\n\n") : text;
}

function settingsSummary(skins, theme) {
  const lines = [
    `Thème : ${theme.name}${theme.variants ? (skins.variant === "light" ? " (variante claire)" : " (variante sombre)") : ""}`,
    `Couleur d'accent : ${skins.accent || "celle du thème"}`,
    `Arrondi : ${skins.radius == null ? "celui du thème" : `${skins.radius} px`}`,
    `Police : ${skins.font || "celle du thème"}`,
    `Titre en cours : alignée ${skins.nowPlaying.align === "right" ? "à droite" : "à gauche"}, taille ${Math.round(skins.nowPlaying.scale * 100)} %, pochette ${skins.nowPlaying.cover ? "montrée" : "cachée"}, demandeur ${skins.nowPlaying.requester ? "montré" : "caché"}, barre ${skins.nowPlaying.progress ? "montrée" : "cachée"}`,
    `À suivre : alignée ${skins.queue.align === "right" ? "à droite" : "à gauche"}, taille ${Math.round(skins.queue.scale * 100)} %, ${skins.queue.count} titres`,
  ];
  return lines.map((line) => `- ${line}`).join("\n");
}

/* La demande complète, d'après la réponse de `skins`. */
function skinPrompt({ skins, themes, baseCss }) {
  const theme = themes.find((item) => item.id === skins.theme) || themes[0];
  const wish = skins.wish.trim() || "(Écris ici ce que tu veux : couleurs, ambiance, disposition, animation…)";
  const parts = [
    `Tu écris le CSS des habillages de stream d'Atelier, une application Windows qui gère le song request d'une chaîne Twitch. Deux cartes s'affichent dans OBS, chacune dans une source navigateur (Chromium) : « Titre en cours » (la pochette, le titre, l'artiste, qui l'a demandé, la progression) et « À suivre » (les prochains titres demandés).`,
    `## Ce que je veux\n\n${wish}`,
    `## Règles\n\n${SKIN_RULES}`,
    `## Structure des deux pages\n\nLe HTML exact ; les attributs data-* changent avec l'état.\n\n\`\`\`html\n${SKIN_STRUCTURE}\n\`\`\``,
    `## Réglages en cours\n\n${settingsSummary(skins, theme)}\n\nCes réglages s'appliquent avant ton CSS : l'accent, l'arrondi et la police choisis dans Atelier sont posés en style sur <html> (--accent, --radius, --font) et passent avant tes valeurs de :root. Pour imposer les tiennes malgré ces réglages, marque-les !important dans :root.`,
    `## Feuille d'origine (obs.css)\n\n\`\`\`css\n${baseCss.trim()}\n\`\`\``,
  ];
  if (theme.css) parts.push(`## Feuille du thème « ${theme.name} », chargée après obs.css\n\n\`\`\`css\n${theme.css.trim()}\n\`\`\``);
  parts.push(skins.css.trim()
    ? `## Mon CSS actuel, à reprendre\n\nGarde ce qui va avec ma demande, change le reste, et rends le CSS complet.\n\n\`\`\`css\n${skins.css.trim()}\n\`\`\``
    : `## Mon CSS actuel\n\nAucun pour l'instant.`);
  parts.push(`Rends le CSS complet dans un seul bloc \`\`\`css, puis deux ou trois lignes pour dire ce que tu as changé.`);
  return parts.join("\n\n");
}
