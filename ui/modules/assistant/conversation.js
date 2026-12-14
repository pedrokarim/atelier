/* --- La conversation, sur sa page ou dans le panneau --------------------

   `conversation(root, ctx, options)` dessine le fil et la zone de saisie,
   et se tient à jour par « assistant.update ». La page « Conversation » et
   le panneau latéral l'appellent tous les deux.

   Sur la page, une colonne centrée : tant que la conversation est vide,
   l'accueil, la zone de saisie et les idées sont au milieu de l'écran ; au
   premier message, la zone de saisie glisse en bas et y reste collée. Dans le
   panneau, elle est toujours en bas.

   Le fil n'est jamais réécrit en entier : chaque bloc garde sa clé
   (data-key), seuls les blocs nouveaux entrent, ceux qui changent sont mis à
   jour sur place. La réponse qui arrive s'écrit mot après mot ; les lectures
   de l'assistant s'affichent pendant qu'il les fait, puis se replient en une
   ligne.

   options :
   - compact : le panneau ;
   - scroller() : l'élément qui défile ;
   - suggestions() : les demandes proposées quand la conversation est vide ;
   - context() : la page où se trouve l'utilisateur, envoyée avec le message ;
   - onSettings() : ouvrir les réglages de l'assistant ;
   - onState(state) : prévenu à chaque changement. */

function conversation(root, ctx, options = {}) {
  const compact = Boolean(options.compact);
  let state = null;
  let drawn = false;
  let detected = null;
  const shownAnswers = new Set();
  const foldChoice = new Map();
  let ideasText = "";

  root.classList.add("as-conv", "is-empty");
  root.classList.toggle("compact", compact);
  const ideasBlock = '<div class="as-ideas"></div>';
  root.innerHTML = `
    <section class="as-off">
      ${mascotHtml(compact ? 48 : 64, "sleeping", "Assistant désactivé")}
      <h2>L’assistant est désactivé</h2>
      <p>Une fois activé, il répond à vos questions sur Atelier et agit à votre place${NB}: budgets, processus, pages, accueil. Pour répondre, il envoie au service choisi les noms d’applications, les durées et les processus dont il a besoin.</p>
      <button class="btn btn-primary" type="button" data-settings>${T.icon("sliders", 16)}Ouvrir ses réglages</button>
    </section>
    <div class="as-scroll">
      <div class="as-hello">
        ${mascotHtml(compact ? 40 : 64, "idle", "L’assistant attend votre question")}
        <h2>Que voulez-vous faire${NB}?</h2>
        <p>Posez une question sur l’ordinateur ou demandez une action. Chaque modification attend votre accord.</p>
      </div>
      ${compact ? ideasBlock : ""}
      <div class="as-thread" aria-live="polite"></div>
    </div>
    <div class="as-dock">
      <div class="as-composer">
        <textarea rows="1" maxlength="4000" placeholder="Demandez quelque chose à Atelier…" aria-label="Votre demande (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)"></textarea>
        <div class="as-composer-bar">
          <button class="as-model" type="button" aria-haspopup="menu" aria-expanded="false" title="Service et modèle"></button>
          <span class="as-spacer"></span>
          <button class="as-send" type="button" aria-label="Envoyer" title="Envoyer (Entrée)" disabled>
            <svg class="as-ring" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21"/></svg>
            <span class="as-arrow">${T.icon("arrowUp", 18)}</span><span class="as-square"></span>
          </button>
        </div>
        <div class="as-menu" role="menu" aria-label="Service et modèle" hidden></div>
      </div>
      ${compact ? "" : ideasBlock}
      <p class="as-dock-note">L’assistant demande votre accord avant chaque modification.</p>
    </div>`;

  const scroll = root.querySelector(".as-scroll");
  const thread = root.querySelector(".as-thread");
  const composer = root.querySelector(".as-composer");
  const input = composer.querySelector("textarea");
  const modelButton = composer.querySelector(".as-model");
  const sendButton = composer.querySelector(".as-send");
  const menu = composer.querySelector(".as-menu");
  const ideas = root.querySelector(".as-ideas");
  const bots = root.querySelectorAll(".as-hello atelier-bot");
  M.trail(ideas, ".as-idea");

  const scroller = () => options.scroller?.() || scroll;
  const nearBottom = () => {
    const box = scroller();
    return box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  };
  const toBottom = () => { const box = scroller(); box.scrollTop = box.scrollHeight; };
  // Dans le panneau fermé, rien ne bouge : il s'ouvrira sur l'état final.
  const moving = () => drawn && !M.still() && root.checkVisibility?.() !== false;

  /* --- Zone de saisie --- */
  function fit() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, compact ? 160 : 240)}px`;
  }

  // Envoyer devient Arrêter tant que l'assistant travaille.
  function updateSend() {
    const busy = Boolean(state?.busy);
    sendButton.classList.toggle("stop", busy);
    sendButton.disabled = !busy && !input.value.trim();
    sendButton.setAttribute("aria-label", busy ? "Arrêter" : "Envoyer");
    sendButton.title = busy ? "Arrêter la réponse" : "Envoyer (Entrée)";
  }

  async function send(text) {
    const message = (text ?? input.value).trim();
    if (!message || !state || state.busy) return;
    try {
      const next = await ctx.request("send", { text: message, context: options.context?.() || "" });
      input.value = "";
      fit();
      state = next;
      draw({ sent: true });
    } catch (error) {
      T.toast(T.sentence(error.message), "error");
    }
  }

  input.addEventListener("input", () => { fit(); updateSend(); });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  });
  // Un clic dans la carte, hors des boutons, place le curseur dans le texte.
  composer.addEventListener("mousedown", (event) => {
    if (event.target === composer || event.target.matches(".as-composer-bar, .as-spacer")) {
      event.preventDefault();
      input.focus();
    }
  });
  sendButton.addEventListener("click", () => {
    if (state?.busy) ctx.request("cancel").catch((error) => T.toast(T.sentence(error.message), "error"));
    else send();
  });
  root.querySelector("[data-settings]").addEventListener("click", () => options.onSettings?.());
  ideas.addEventListener("click", (event) => {
    const idea = event.target.closest("[data-idea]");
    if (idea) send(idea.dataset.idea);
  });

  /* --- Service et modèle : le bouton et son menu --- */
  function drawModel() {
    const provider = providerOf(state.provider);
    const extra = [modelLabel(state), state.readOnly ? "lecture seule" : ""].filter(Boolean).map((text) => T.escape(text)).join(T.sep);
    modelButton.innerHTML = `${T.brand(provider.brand, 16)}<span class="as-model-name">${T.escape(provider.short)}${extra ? `<span class="as-model-sub">${T.sep}${extra}</span>` : ""}</span>${T.icon("chevronRight", 14, 'class="as-chevron"')}`;
  }

  function menuHtml() {
    const busy = state.busy;
    const mark = T.icon("check", 16, 'class="as-mark"');
    const services = PROVIDERS.map((provider) => {
      const service = serviceState(provider, state, detected);
      const current = provider.id === state.provider;
      const disabled = busy || (!current && !service.ready);
      return `<button class="as-menu-item" type="button" role="menuitemradio" data-service="${provider.id}" aria-checked="${current}" ${disabled ? `aria-disabled="true" title="${busy ? "Attendre la fin de la réponse" : "À configurer dans les réglages de l’assistant"}"` : ""}>
        ${T.brand(provider.brand, 18)}<span class="as-menu-text"><b>${T.escape(provider.title)}</b><small>${T.escape(service.text)}</small></span>${mark}</button>`;
    }).join("");
    const models = state.provider === "claude-api" ? CLAUDE_MODELS.map((model) => ({ ...model, field: "claudeModel", current: state.claudeModel === model.id }))
      : state.provider === "claude-cli" ? CLAUDE_CLI_MODELS.map((model) => ({ ...model, field: "cliModel", current: state.cliModel === model.id }))
        : [];
    // Un modèle saisi dans les réglages, hors de la liste, y figure aussi.
    if (state.provider === "claude-cli" && state.cliModel && !models.some((model) => model.current)) {
      models.push({ id: state.cliModel, short: state.cliModel, sub: "Saisi dans les réglages", field: "cliModel", current: true });
    }
    const modelItems = models.map((model) => `<button class="as-menu-item" type="button" role="menuitemradio" data-field="${model.field}" data-model="${T.escape(model.id)}" aria-checked="${model.current}" ${busy ? 'aria-disabled="true"' : ""}>
        <span></span><span class="as-menu-text"><b>${T.escape(model.short)}</b>${model.sub ? `<small>${T.escape(model.sub)}</small>` : ""}</span>${mark}</button>`).join("");
    return `
      <div class="as-menu-label">Service</div>
      ${services}
      ${modelItems ? `<div class="as-menu-sep"></div><div class="as-menu-label">Modèle</div>${modelItems}` : ""}
      <div class="as-menu-sep"></div>
      <label class="as-menu-item plain toggle" role="menuitemcheckbox" aria-checked="${state.readOnly}">
        ${T.icon("eye", 18)}<span class="as-menu-text"><b>Lecture seule</b><small>Il lit et explique, sans rien modifier.</small></span>
        <input type="checkbox" data-readonly ${state.readOnly ? "checked" : ""} ${busy ? "disabled" : ""} /><span class="track"><span class="thumb"></span></span>
      </label>
      <button class="as-menu-item plain" type="button" role="menuitem" data-open-settings>${T.icon("sliders", 18)}<span class="as-menu-text"><b>Réglages de l’assistant</b></span><span></span></button>`;
  }

  function placeMenu() {
    // Au-dessus du bouton, ou dessous quand la place manque (conversation vide).
    const box = composer.getBoundingClientRect();
    const top = root.getBoundingClientRect().top;
    const above = box.top - top - 16;
    const below = innerHeight - box.bottom - 16;
    const wanted = Math.min(menu.scrollHeight, 460);
    const down = above < wanted && below > above;
    menu.classList.toggle("below", down);
    menu.style.maxHeight = `${Math.max(160, Math.min(460, down ? below : above))}px`;
  }

  function setMenu(open) {
    // Un menu qui repart (inert) peut être rouvert avant d'avoir disparu.
    if (open === !menu.hidden && !menu.inert) return;
    modelButton.setAttribute("aria-expanded", String(open));
    const side = () => (menu.classList.contains("below") ? "drop" : "rise");
    // Il repart par où il est venu ; rouvert pendant sa sortie, il reste.
    if (!open) {
      M.hide(menu, side());
      return;
    }
    menu.innerHTML = menuHtml();
    M.show(menu, () => { placeMenu(); return side(); });
    menu.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true });
    if (!detected) {
      detect(ctx).then((found) => {
        detected = found;
        if (!menu.hidden) {
          menu.querySelectorAll("[data-service]").forEach((item) => {
            const service = serviceState(providerOf(item.dataset.service), state, detected);
            item.querySelector("small").textContent = service.text;
            const disabled = state.busy || (item.getAttribute("aria-checked") !== "true" && !service.ready);
            if (disabled) item.setAttribute("aria-disabled", "true");
            else item.removeAttribute("aria-disabled");
          });
        }
      });
    }
  }

  async function saveChoice(payload, item) {
    try {
      state = await ctx.request("settings.save", payload);
      draw();
    } catch (error) {
      T.toast(T.sentence(error.message), "error");
    }
    if (item) setTimeout(() => setMenu(false), 140);
  }

  modelButton.addEventListener("click", (event) => {
    event.stopPropagation();
    setMenu(menu.hidden || menu.inert);
  });
  const outside = (event) => {
    if (!menu.hidden && !menu.contains(event.target) && !modelButton.contains(event.target)) setMenu(false);
  };
  document.addEventListener("mousedown", outside);
  ctx.onCleanup?.(() => document.removeEventListener("mousedown", outside));
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      setMenu(false);
      modelButton.focus();
    }
  });
  menu.addEventListener("click", (event) => {
    const item = event.target.closest("[data-service], [data-model], [data-open-settings]");
    if (!item || item.getAttribute("aria-disabled") === "true") return;
    if (item.dataset.openSettings !== undefined) {
      setMenu(false);
      options.onSettings?.();
      return;
    }
    const group = item.dataset.service ? "[data-service]" : "[data-model]";
    menu.querySelectorAll(group).forEach((other) => other.setAttribute("aria-checked", String(other === item)));
    saveChoice(item.dataset.service ? { provider: item.dataset.service } : { [item.dataset.field]: item.dataset.model }, item);
  });
  menu.addEventListener("change", (event) => {
    if (event.target.matches("[data-readonly]")) saveChoice({ readOnly: event.target.checked });
  });

  /* --- Les idées de la conversation vide --- */
  function drawIdeas() {
    const list = ((options.suggestions && options.suggestions()) || SUGGESTIONS)
      .map((idea) => (typeof idea === "string" ? { icon: options.ideaIcon?.() || "sparkles", text: idea } : idea));
    const text = list.map((idea) => idea.text).join("\n");
    if (text === ideasText) return;
    const replacing = Boolean(ideasText);
    ideasText = text;
    ideas.querySelectorAll(".as-idea").forEach((node) => node.remove());
    ideas.insertAdjacentHTML("beforeend", list.map((idea) =>
      `<button class="as-idea" type="button" data-idea="${T.escape(idea.text)}">${idea.brand ? T.brand(idea.brand, 16) : T.icon(idea.icon, 16)}<span>${T.escape(idea.text)}</span></button>`).join(""));
    // D'autres idées (une autre page derrière le panneau) arrivent l'une après l'autre.
    if (replacing && moving()) M.stagger(ideas.querySelectorAll(".as-idea"), { step: 40 });
  }

  /* --- Le fil --- */

  // Les éléments du fil : thread.js.
  const { groups, createNode, removeNode, updateSteps } = threadNodes({
    ctx, input, send, foldChoice, shownAnswers, moving, nearBottom, toBottom, state: () => state,
  });

  function drawThread({ sent = false } = {}) {
    const follow = sent || nearBottom();
    const wanted = groups();
    const existing = new Map([...thread.children]
      .filter((node) => !node.classList.contains("as-leaving"))
      .map((node) => [node.dataset.key, node]));
    let previous = null;
    let addedConfirm = false;
    wanted.forEach((group, index) => {
      let node = existing.get(group.key);
      existing.delete(group.key);
      const fresh = !node;
      if (fresh) node = createNode(group);
      if (group.type === "steps") updateSteps(node, group, index === wanted.length - 1);
      if (group.type === "error") node.querySelector("[data-retry]").hidden = state.busy || index !== wanted.length - 1;
      let next = previous ? previous.nextElementSibling : thread.firstElementChild;
      while (next && next.classList.contains("as-leaving")) next = next.nextElementSibling;
      if (node !== next) thread.insertBefore(node, next);
      previous = node;
      if (fresh && moving() && group.type !== "confirm") M.stagger([node], { y: group.type === "user" ? 12 : 8 });
      if (fresh && group.type === "confirm") addedConfirm = true;
    });
    existing.forEach(removeNode);
    if (follow) toBottom();
    // La carte de confirmation finit de se déplier avant qu'on la ramène à l'écran.
    if (addedConfirm) setTimeout(toBottom, moving() ? 440 : 0);
  }

  function setEmpty(empty) {
    if (root.classList.contains("is-empty") === empty) return;
    const apply = () => root.classList.toggle("is-empty", empty);
    if (moving()) M.reorder([composer], apply);
    else apply();
    if (empty && moving()) M.stagger([...root.querySelectorAll(".as-hello > *, .as-idea")], { step: 50 });
  }

  function draw(how = {}) {
    if (!state || !root.isConnected) return;
    applyMascot(state);
    options.onState?.(state);
    const off = !state.enabled;
    if (root.classList.contains("is-off") !== off) {
      root.classList.toggle("is-off", off);
      if (off && moving()) M.stagger(root.querySelectorAll(".as-off > *"), { step: 50 });
    }
    if (off) setMenu(false);
    drawModel();
    if (!menu.hidden) {
      menu.innerHTML = menuHtml();
      placeMenu();
    }
    drawIdeas();
    setEmpty(!state.entries.length);
    bots.forEach((bot) => bot.setAttribute("state", state.busy ? "working" : "idle"));
    if (state.entries.length) drawThread(how);
    else thread.replaceChildren();
    updateSend();
    drawn = true;
  }

  ctx.on("assistant.update", (next) => {
    state = next;
    draw();
  });
  // Le compteur de « Réflexion depuis N s ».
  ctx.every(1, () => {
    const line = thread.querySelector(".as-thinking-text");
    if (!line || !state?.startedAt) return;
    const elapsed = Math.round((Date.now() - state.startedAt) / 1000);
    line.textContent = elapsed >= 3 ? `Réflexion depuis ${elapsed}${NB}s` : "Réflexion…";
  });

  const ready = ctx.request("state").then((first) => {
    state = first;
    draw();
    toBottom();
    // Entrée de l'accueil : l'avatar, le titre, la phrase, la zone de saisie, puis les idées.
    if (!compact && !state.entries.length && state.enabled && !M.still()) {
      M.stagger([...root.querySelectorAll(".as-hello > *"), composer, ...root.querySelectorAll(".as-idea")], { step: 60, duration: 520, y: 12 });
    }
    return state;
  });

  return {
    ready,
    focus: () => { if (state?.enabled) input.focus({ preventScroll: true }); },
    /* Nouvelle conversation : le fil s'efface, puis l'accueil revient. */
    clear: async () => {
      const nodes = [...thread.children];
      if (moving() && nodes.length) {
        await Promise.all(nodes.map((node) => node.animate(
          [{ opacity: 1 }, { opacity: 0, transform: "translateY(-6px)" }],
          { duration: 200, easing: M.token("--ease-in"), fill: "forwards" }).finished.catch(() => {})));
      }
      state = await ctx.request("clear");
      draw();
    },
    redraw: () => draw(),
    entrance: () => {
      if (state && !state.entries.length && !M.still()) M.stagger([...root.querySelectorAll(".as-hello > *, .as-idea")], { step: 50, duration: 460 });
    },
    closeMenu: () => setMenu(false),
    get state() { return state; },
  };
}

