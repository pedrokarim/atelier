/* --- La mascotte --------------------------------------------------------
   Une forme et une matière de bot-avatars (<atelier-bot>), choisies dans les
   réglages de l'assistant et enregistrées avec eux. Chaque avatar de
   l'assistant porte data-mascot : un changement les redessine tous, sur
   place, dans la conversation, le panneau et son bouton. */
const MASCOTS = [
  ["clover", "Trèfle"], ["flower", "Fleur"], ["triangle", "Triangle"], ["square", "Carré"],
  ["blob", "Pâte"], ["ghost", "Fantôme"], ["circle", "Rond"], ["drop", "Goutte"],
  ["star", "Étoile"], ["droid", "Droïde"], ["mech", "Robot"], ["alien", "Extraterrestre"],
  ["hexagon", "Hexagone"], ["cat", "Chat"], ["cloud", "Nuage"], ["pill", "Gélule"],
  ["pebble", "Galet"], ["puddle", "Flaque"],
];
const mascot = { shape: "clover", material: "fur" };

function mascotHtml(size, state, label = "") {
  return `<atelier-bot data-mascot size="${size}" state="${state}" shape="${mascot.shape}" material="${mascot.material}"${label ? ` label="${T.escape(label)}"` : ""}></atelier-bot>`;
}

function applyMascot(state) {
  if (!state?.botShape) return;
  if (state.botShape === mascot.shape && state.botMaterial === mascot.material) return;
  mascot.shape = state.botShape;
  mascot.material = state.botMaterial || "fur";
  document.querySelectorAll("atelier-bot[data-mascot]").forEach((bot) => {
    bot.setAttribute("shape", mascot.shape);
    bot.setAttribute("material", mascot.material);
  });
}

function providerOf(id) {
  return PROVIDERS.find((provider) => provider.id === id) || PROVIDERS[0];
}

/* Le modèle en usage, en clair. */
function modelLabel(state) {
  if (state.provider === "claude-api") {
    const known = CLAUDE_MODELS.find((candidate) => candidate.id === state.claudeModel);
    return known ? known.short : state.claudeModel;
  }
  if (state.provider === "openai-api") return state.openaiModel;
  const alias = CLAUDE_CLI_MODELS.find((candidate) => candidate.id && candidate.id === state.cliModel);
  return alias ? alias.short : state.cliModel;
}

