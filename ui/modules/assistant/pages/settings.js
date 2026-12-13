/* --- Page : les réglages ----------------------------------------------- */

async function renderSettings(root, ctx) {
  let state = await ctx.request("state");
  applyMascot(state);
  let detected = null;
  root.innerHTML = T.pageHead("Réglages de l’assistant",
    "Le service qui répond, ce qu’il peut faire sans demander, et ce qui quitte l’ordinateur.", T.saveState()) + `
    <div class="settings">
      <section class="set-section">
        <div class="set-list">
          <label class="set-row toggle">
            <span class="set-text">
              <span class="set-title">Activer l’assistant</span>
              <span class="set-desc">Il envoie au service choisi vos messages et ce qu’il lit pour répondre${NB}: noms d’applications, durées, processus, tailles de dossiers. Désactivé, rien ne quitte l’ordinateur.</span>
            </span>
            <input type="checkbox" id="enabled" ${state.enabled ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
          </label>
        </div>
      </section>

      <section class="set-section">
        <div class="set-head"><h2>Service</h2><p>Qui répond à vos demandes.</p></div>
        <div class="as-providers" role="radiogroup" aria-label="Service">${PROVIDERS.map((provider) => `
          <label class="pick as-provider">
            <input type="radio" name="provider" value="${provider.id}" ${state.provider === provider.id ? "checked" : ""} />
            <span class="as-provider-top"><span class="as-logo-tile">${T.brand(provider.brand, 22)}</span><span class="pick-radio"></span></span>
            <span class="as-provider-title">${T.escape(provider.title)}</span>
            <span class="as-provider-desc">${T.escape(provider.desc)}</span>
            <span class="as-provider-state" data-state="${provider.id}"></span>
          </label>`).join("")}
        </div>
        <div class="set-list as-options"></div>
      </section>

      <section class="set-section" data-autosave="off">
        <div class="set-head"><h2>Mascotte</h2><p>Elle vous accueille dans la conversation et montre quand l’assistant travaille.</p></div>
        <div class="set-list">
          <div class="set-row as-mascot-row">
            ${mascotHtml(40, "idle", "La mascotte choisie")}
            <span class="set-text"><span class="set-title">Matière</span><span class="set-desc">Pour toutes les formes.</span></span>
            <span class="set-control"><span class="segmented" role="group" aria-label="Matière de la mascotte">${[["fur", "Peluche"], ["plastic", "Plastique"]].map(([id, label]) =>
              `<button type="button" data-material="${id}" aria-pressed="${mascot.material === id}">${label}</button>`).join("")}</span></span>
          </div>
        </div>
        <div class="as-mascots" role="radiogroup" aria-label="Forme de la mascotte">${MASCOTS.map(([id, label]) => `
          <label class="pick as-mascot" title="${label}">
            <input type="radio" name="botShape" value="${id}" ${mascot.shape === id ? "checked" : ""} />
            <atelier-bot size="40" state="idle" shape="${id}" material="${mascot.material}" label="${label}"></atelier-bot>
            <span class="as-mascot-name">${label}</span>
          </label>`).join("")}
        </div>
      </section>

      <section class="set-section">
        <div class="set-head"><h2>Ce qu’il peut faire</h2></div>
        <div class="set-list">
          <label class="set-row toggle">
            <span class="set-text"><span class="set-title">Lecture seule</span><span class="set-desc">Il lit et explique, sans rien modifier ni arrêter.</span></span>
            <input type="checkbox" id="readOnly" ${state.readOnly ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
          </label>
          <label class="set-row toggle">
            <span class="set-text"><span class="set-title">Masquer le dossier de l’utilisateur</span><span class="set-desc">Les chemins envoyés commencent par %USERPROFILE% au lieu de votre nom de session.</span></span>
            <input type="checkbox" id="hidePaths" ${state.hidePaths ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
          </label>
        </div>
      </section>

      <section class="set-section">
        <div class="set-head"><h2>Sans demander à chaque fois</h2><p>Ces actions se font sans confirmation. Arrêter un processus demande toujours.</p></div>
        <div class="set-list">${state.tools.filter((tool) => tool.level === "change").map((tool) => `
          <label class="set-row toggle">
            <span class="set-text"><span class="set-title">${T.escape(tool.label)}</span></span>
            <input type="checkbox" data-allow="${tool.name}" ${state.alwaysAllow.includes(tool.name) ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
          </label>`).join("")}
        </div>
      </section>
    </div>`;

  const form = root.querySelector(".settings");
  const options = form.querySelector(".as-options");
  const chosen = () => form.querySelector('input[name="provider"]:checked')?.value || state.provider;
  let effort = state.effort;

  function drawStates() {
    form.querySelectorAll("[data-state]").forEach((node) => {
      const service = serviceState(providerOf(node.dataset.state), state, detected);
      node.className = `as-provider-state ${service.kind}`;
      node.innerHTML = `${T.icon(service.icon, 14)}<span>${T.escape(service.text)}</span>`;
    });
  }

  const row = (title, desc, control, id) => `
    <div class="set-row">
      <span class="set-text"><label class="set-title" ${id ? `for="${id}"` : ""}>${title}</label>${desc ? `<span class="set-desc">${desc}</span>` : ""}</span>
      <span class="set-control">${control}</span>
    </div>`;
  const keyField = (id, has, placeholder) =>
    `<input class="input" id="${id}" type="password" autocomplete="off" placeholder="${has ? KEY_SAVED : placeholder}" />`;

  // Les options suivent le service choisi.
  function drawOptions(animate) {
    const provider = chosen();
    const cliPlaceholder = provider === "codex-cli"
      ? (detected?.codexModel ? `${detected.codexModel}, celui de Codex` : "Celui de Codex")
      : "Celui de Claude Code";
    const rows = {
      "claude-cli": [row("Modèle", "Laisser vide pour garder celui de Claude Code.", `<input class="input" id="cliModel" value="${T.escape(state.cliModel)}" placeholder="${T.escape(cliPlaceholder)}" />`, "cliModel")],
      "codex-cli": [row("Modèle", "Laisser vide pour garder celui de Codex.", `<input class="input" id="cliModel" value="${T.escape(state.cliModel)}" placeholder="${T.escape(cliPlaceholder)}" />`, "cliModel")],
      "claude-api": [
        row("Clé d’API", "À créer sur console.anthropic.com. Chiffrée par Windows pour votre session, jamais écrite en clair.", keyField("claudeKey", state.hasClaudeKey, "sk-ant-…"), "claudeKey"),
        row("Modèle", "", `<select class="input" id="claudeModel">${CLAUDE_MODELS.map((model) => `<option value="${model.id}" ${state.claudeModel === model.id ? "selected" : ""}>${T.escape(model.label)}</option>`).join("")}</select>`, "claudeModel"),
        row("Effort", "Plus l’effort est grand, plus la réponse est longue à venir.", `<div class="segmented" id="effort" role="group" aria-label="Effort">${[["low", "Rapide"], ["medium", "Normal"], ["high", "Approfondi"]].map(([id, label]) => `<button type="button" data-effort="${id}" aria-pressed="${effort === id}">${label}</button>`).join("")}</div>`),
      ],
      "openai-api": [
        row("Clé d’API", "Chiffrée par Windows pour votre session, jamais écrite en clair.", keyField("openaiKey", state.hasOpenaiKey, "sk-…"), "openaiKey"),
        row("Modèle", "", `<input class="input" id="openaiModel" value="${T.escape(state.openaiModel)}" placeholder="${T.escape(detected?.codexModel ? `${detected.codexModel}, celui de Codex` : "Nom du modèle")}" />`, "openaiModel"),
      ],
    }[provider];
    options.innerHTML = rows.join("");
    options.querySelectorAll("[data-effort]").forEach((button) => button.addEventListener("click", () => {
      effort = button.dataset.effort;
      options.querySelectorAll("[data-effort]").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
      saver.flush();
    }));
    if (animate) M.stagger(options.children, { y: 4, step: 30 });
  }

  form.querySelectorAll('input[name="provider"]').forEach((radio) => radio.addEventListener("change", () => drawOptions(true)));

  const saver = T.autosave(root, async () => {
    const field = (id) => form.querySelector(`#${id}`);
    const payload = {
      enabled: field("enabled").checked,
      provider: chosen(),
      effort,
      readOnly: field("readOnly").checked,
      hidePaths: field("hidePaths").checked,
      alwaysAllow: [...form.querySelectorAll("[data-allow]:checked")].map((box) => box.dataset.allow),
    };
    // Seuls les champs du service choisi sont à l'écran ; une clé vide laisse la clé enregistrée.
    for (const id of ["cliModel", "claudeModel", "openaiModel"]) if (field(id)) payload[id] = field(id).value;
    for (const id of ["claudeKey", "openaiKey"]) if (field(id)?.value.trim()) payload[id] = field(id).value;
    state = await ctx.request("settings.save", payload);
    // La clé est enregistrée, chiffrée : le champ se vide et le dit.
    for (const id of ["claudeKey", "openaiKey"]) {
      const input = field(id);
      if (input?.value.trim()) { input.value = ""; input.placeholder = KEY_SAVED; }
    }
    drawStates();
  });

  /* Mascotte : enregistrée seule, même pendant une réponse. */
  async function saveLook(payload) {
    const status = root.querySelector(".save-state");
    status.dataset.kind = "";
    status.innerHTML = "<span>Enregistrement…</span>";
    try {
      state = await ctx.request("settings.save", payload);
      applyMascot(state);
      status.dataset.kind = "ok";
      status.innerHTML = `${T.icon("check", 14)}<span>Enregistré</span>`;
    } catch (error) {
      status.dataset.kind = "error";
      status.innerHTML = `${T.icon("alert", 14)}<span>Non enregistré</span>`;
      T.toast(T.sentence(error.message), "error");
    }
  }
  const shapes = form.querySelector(".as-mascots");
  shapes.addEventListener("change", (event) => {
    if (event.target.name === "botShape") saveLook({ botShape: event.target.value });
  });
  // Au survol, la forme se met au travail : on la voit bouger avant de la choisir.
  shapes.addEventListener("pointerover", (event) => {
    const card = event.target.closest(".as-mascot");
    shapes.querySelectorAll("atelier-bot").forEach((bot) => bot.setAttribute("state", bot.closest(".as-mascot") === card ? "working" : "idle"));
  });
  shapes.addEventListener("pointerleave", () => shapes.querySelectorAll("atelier-bot").forEach((bot) => bot.setAttribute("state", "idle")));
  form.querySelectorAll("[data-material]").forEach((button) => button.addEventListener("click", async () => {
    if (button.getAttribute("aria-pressed") === "true") return;
    form.querySelectorAll("[data-material]").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    shapes.querySelectorAll("atelier-bot").forEach((bot) => bot.setAttribute("material", button.dataset.material));
    await saveLook({ botMaterial: button.dataset.material });
  }));

  drawStates();
  drawOptions(false);
  M.stagger(form.querySelectorAll(".set-section"), { step: 45, duration: 460 });
  detected = await detect(ctx, true);
  if (!root.isConnected) return;
  drawStates();
  // Le modèle de Codex, trouvé entre-temps, complète l'exemple du champ.
  const cli = options.querySelector("#cliModel");
  const openai = options.querySelector("#openaiModel");
  if (detected.codexModel && chosen() === "codex-cli" && cli) cli.placeholder = `${detected.codexModel}, celui de Codex`;
  if (detected.codexModel && openai) openai.placeholder = `${detected.codexModel}, celui de Codex`;
}

