/* --- Widget -------------------------------------------------------------- */

T.widget({
  id: "speech.reader",
  module: MODULE,
  title: "Synthèse vocale",
  description: "Un bouton qui lit le presse-papiers, l’onde pendant la lecture, et le raccourci.",
  icon: "speaker",
  sizes: ["s", "m"],
  refresh: 15,
  events: ["speech.read"],
  async render(el, ctx) {
    const state = await ctx.request("state");
    const saved = ctx.state;

    // Gabarit au premier rendu ; ensuite, seulement les valeurs.
    if (!saved.root || !el.contains(saved.root)) {
      el.innerHTML = `
        <div class="sp-w">
          <div class="sp-w-reader">
            <button class="sp-play" type="button" aria-label="Lire le presse-papiers" title="Lire le presse-papiers">${PLAY_ICON}</button>
            <div class="sp-wave" aria-hidden="true"></div>
          </div>
          <div class="sp-w-text">
            <div class="sp-w-keys"></div>
            <div class="w-sub"></div>
          </div>
        </div>`;
      saved.root = el.firstElementChild;
      saved.keys = el.querySelector(".sp-w-keys");
      saved.sub = el.querySelector(".w-sub");
      saved.wave = waveform(el.querySelector(".sp-wave"));
      el.querySelector(".sp-play").addEventListener("click", (event) => {
        event.stopPropagation();
        readClipboard(ctx.request);
      });
    }

    const { hotkey, config } = state;
    const spec = hotkey.active || hotkey.refused || config.hotkey;
    const refused = Boolean(hotkey.refused);
    const last = lastRead(state.last);
    const until = speakingUntil(state.last, config);
    const speaking = until > Date.now();
    const sub = refused ? (hotkey.active ? "Nouveau raccourci refusé" : "Refusé par Windows")
      : speaking ? "Lecture en cours"
      : ctx.size === "s" ? (state.last && !state.last.error ? `Lu à ${last.text.slice(0, 5)}` : "Lit le presse-papiers")
      : last.text;

    saved.keys.textContent = spec ? spacedKeys(spec) : "Aucun raccourci";
    saved.keys.title = spec ? `Raccourci de lecture${NB}: ${spacedKeys(spec)}` : "Aucun raccourci de lecture";
    saved.sub.textContent = sub;
    saved.sub.title = refused ? T.sentence(hotkey.error || sub) : last.text;
    saved.sub.classList.toggle("over", refused || Boolean(state.last && state.last.error && !speaking && ctx.size !== "s"));
    saved.wave.start(until, config.volume);
  },
});
