/* --- Détection de Claude Code et de Codex -------------------------------
   `--version` prend quelques secondes : une seule recherche par session,
   partagée par la conversation, le panneau et les réglages. */
let detection = null;

function detect(ctx, fresh = false) {
  if (!detection || fresh) {
    detection = ctx.request("detect").catch((error) => {
      console.error(error);
      detection = null;
      return { claude: null, codex: null, codexModel: null };
    });
  }
  return detection;
}

/* L'état d'un service : prêt ou non, et la phrase qui le dit. */
function serviceState(provider, state, detected) {
  if (provider.cli) {
    if (!detected) return { ready: true, kind: "", icon: "search", text: "Recherche…" };
    const version = detected[provider.cli];
    return version
      ? { ready: true, kind: "ok", icon: "check", text: `Trouvé, version ${version}` }
      : { ready: false, kind: "warn", icon: "alert", text: "Absent de ce PC" };
  }
  return state[provider.key]
    ? { ready: true, kind: "ok", icon: "check", text: "Clé enregistrée" }
    : { ready: false, kind: "", icon: "alert", text: "Aucune clé enregistrée" };
}

