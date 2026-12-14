/* --- Page : la conversation ------------------------------------------- */

async function renderChat(root, ctx) {
  root.innerHTML = `
    <div class="as-page">
      <div class="as-top">
        <span class="as-top-title"></span>
        <button class="btn btn-ghost" type="button" data-clear hidden>${T.icon("plus", 16)}Nouvelle conversation</button>
        <button class="title-button" type="button" data-open-settings title="Réglages de l’assistant" aria-label="Réglages de l’assistant">${T.icon("sliders", 18)}</button>
      </div>
      <div class="as-chat"></div>
    </div>`;

  const title = root.querySelector(".as-top-title");
  const clearButton = root.querySelector("[data-clear]");
  const chat = conversation(root.querySelector(".as-chat"), ctx, {
    context: () => (T.previousRoute ? `the user came from Atelier's page « ${T.previousRoute} »` : ""),
    onSettings: () => ctx.navigate("settings"),
    onState: (state) => {
      // Le titre de la conversation : sa première demande.
      const first = state.entries.find((entry) => entry.kind === "user");
      const show = state.enabled && Boolean(first);
      if (clearButton.hidden && show) M.enter(clearButton, "fade");
      clearButton.hidden = !show;
      clearButton.disabled = state.busy;
      title.textContent = show ? first.text.split("\n")[0] : "";
      title.title = title.textContent;
      title.classList.toggle("shown", show);
    },
  });
  root.querySelector("[data-open-settings]").addEventListener("click", () => ctx.navigate("settings"));
  clearButton.addEventListener("click", async () => {
    if (!await T.confirm(`Nouvelle conversation${NB}?`, "La conversation en cours est effacée de cet ordinateur. Les actions déjà faites restent faites.", "Nouvelle conversation", false)) return;
    try {
      await chat.clear();
      chat.focus();
    } catch (error) {
      T.toast(T.sentence(error.message), "error");
    }
  });
  ctx.onCleanup(() => chat.closeMenu());
  // L'en-tête et la zone de saisie s'alignent sur le fil, barre de défilement comprise.
  const page = root.querySelector(".as-page");
  const thread = root.querySelector(".as-scroll");
  const bar = new ResizeObserver(() => page.style.setProperty("--as-bar", `${thread.offsetWidth - thread.clientWidth}px`));
  bar.observe(thread);
  ctx.onCleanup(() => bar.disconnect());
  await chat.ready;
  chat.focus();
}

