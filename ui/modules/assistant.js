/*
  Module « Assistant » : la conversation et ses réglages.

  La moitié Rust (src/modules/assistant) tient la conversation et diffuse
  « assistant.update » à chaque changement : la page ne fait que la dessiner.
  Une action qui modifie quelque chose attend ici une confirmation.

  Maquettes validées : atelier-dev/prototypes/conversation.html et
  assistant-reglages.html (version A, les cartes de fournisseur).
*/

const T = Atelier;
const NB = T.NBSP;
const M = T.motion;

const PROVIDERS = [
  { id: "claude-cli", short: "Claude Code", brand: "claude", title: "Claude Code", desc: "Le compte déjà connecté dans Claude Code. Aucune clé à saisir.", cli: "claude" },
  { id: "codex-cli", short: "Codex", brand: "openai", title: "Codex", desc: "Le compte déjà connecté dans Codex. Codex garde le droit de lire le disque, sans rien y écrire.", cli: "codex" },
  { id: "claude-api", short: "API d’Anthropic", brand: "anthropic", title: "API d’Anthropic", desc: "Avec une clé d’API, facturée à l’usage.", key: "hasClaudeKey" },
  { id: "openai-api", short: "API d’OpenAI", brand: "openai", title: "API d’OpenAI", desc: "Avec une clé d’API, facturée à l’usage.", key: "hasOpenaiKey" },
];

const CLAUDE_MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", short: "Opus 5.5" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", short: "Sonnet 5.5", sub: "Plus rapide" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5, le plus économique", short: "Haiku 5.5", sub: "Le plus économique" },
];

/* Claude Code accepte ces alias pour --model ; vide = son propre réglage. */
const CLAUDE_CLI_MODELS = [
  { id: "", short: "Par défaut", sub: "Celui de Claude Code" },
  { id: "opus", short: "Opus" },
  { id: "sonnet", short: "Sonnet", sub: "Plus rapide" },
  { id: "haiku", short: "Haiku", sub: "Le plus économique" },
];

const SUGGESTIONS = [
  { brand: "discord", text: `Combien de temps j’ai passé sur Discord cette semaine${NB}?` },
  { brand: "steam", text: `Mets un budget de 2${NB}h par jour sur Steam` },
  { icon: "memory", text: `Qu’est-ce qui occupe la mémoire en ce moment${NB}?` },
  { icon: "hardDrive", text: `Quels caches je peux vider, et combien ça libère${NB}?` },
];

const KEY_SAVED = "Clé enregistrée, chiffrée sur ce PC";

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

/* --- Ce que fait l'assistant, lisible ----------------------------------- */

const appOf = (key) => T.escape(T.appName({ key, name: String(key || "").split("\\").pop() }));

function budgetLength(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours ? `${hours}${NB}h` : ""}${hours && rest ? " " : ""}${rest ? `${rest}${NB}min` : ""}`;
}

/* Les arguments d'une étape, sur une ligne (HTML échappé). */
function describe(entry) {
  const args = entry.arguments || {};
  switch (entry.tool) {
    case "set_budget":
      return `${appOf(args.app)}, ${budgetLength(args.minutes)} par jour`;
    case "delete_budget":
    case "extend_budget":
      return appOf(args.app);
    case "pause_tracking":
      return args.paused ? "suivi suspendu" : "suivi repris";
    case "stop_processes":
      return `${T.escape(args.app_name || "")}, ${(args.targets || []).length}${NB}processus`;
    case "find_app":
    case "list_processes":
      return args.query ? `«${NB}${T.escape(args.query)}${NB}»` : "";
    case "screen_time_day":
      return args.date ? T.escape(args.date) : "aujourd’hui";
    case "screen_time_range":
      return `${args.days}${NB}jours`;
    case "open_page":
      return T.escape(args.page || "");
    case "arrange_board":
      return `${(args.board || []).length}${NB}widgets`;
    default:
      return "";
  }
}

/* Ce que la carte de confirmation détaille : [terme, valeur HTML]. */
function facts(entry) {
  const args = entry.arguments || {};
  const sizes = { s: "S", m: "M", l: "L", w: "XL" };
  switch (entry.tool) {
    case "set_budget":
      return [
        ["Application", appOf(args.app)],
        ["Limite", `${budgetLength(args.minutes)} par jour`],
        ["Temps compté", args.metric === "open" ? "tant qu’elle est lancée" : "au premier plan"],
        ["À l’épuisement", args.action === "close" ? "fermer l’application" : "prévenir"],
      ];
    case "delete_budget":
    case "extend_budget":
      return [["Application", appOf(args.app)]];
    case "pause_tracking":
      return [["Suivi du temps d’écran", args.paused ? "suspendu jusqu’à sa reprise" : "repris"]];
    case "stop_processes": {
      const pids = (args.targets || []).map((target) => target.pid);
      return [
        ["Application", T.escape(args.app_name || "")],
        ["Processus", `${pids.length} (PID ${pids.slice(0, 8).join(", ")}${pids.length > 8 ? "…" : ""})`],
      ];
    }
    case "arrange_board":
      return [["Widgets", (args.board || []).map((item) => {
        const widget = T.widgets.get(item.widget);
        return `${T.escape(widget ? widget.title : item.widget)}${NB}(${sizes[item.size] || T.escape(item.size)})`;
      }).join(", ")]];
    default:
      return [];
  }
}

/* --- Texte des réponses -------------------------------------------------
   Le modèle écrit parfois du Markdown malgré la consigne : on en rend le
   gras, le code, les listes et les paragraphes ; le reste reste du texte. */

function inline(text) {
  return String(text).split(/(`[^`\n]+`)/).map((part) => (part.length > 2 && part.startsWith("`") && part.endsWith("`")
    ? `<code>${T.escape(part.slice(1, -1))}</code>`
    : T.escape(part).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>"))).join("");
}

function answerHtml(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const blocks = [];
  let paragraph = [];
  let list = null;
  const flushParagraph = () => {
    if (paragraph.length) blocks.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (/^\s*```/.test(line)) {
      flushParagraph();
      flushList();
      const code = [];
      for (index += 1; index < lines.length && !/^\s*```/.test(lines[index]); index++) code.push(lines[index]);
      blocks.push(`<pre class="as-code"><code>${T.escape(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || ordered) {
      flushParagraph();
      const tag = bullet ? "ul" : "ol";
      if (list?.tag !== tag) {
        flushList();
        list = { tag, items: [] };
      }
      list.items.push((bullet || ordered)[1]);
      continue;
    }
    flushList();
    paragraph.push(line.replace(/^#{1,4}\s+/, ""));
  }
  flushParagraph();
  flushList();
  return blocks.join("");
}

const CHECK_BOX = '<span class="as-box" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.5-5"/></svg></span>';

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
    if (open === !menu.hidden) return;
    modelButton.setAttribute("aria-expanded", String(open));
    if (!open) {
      menu.hidden = true;
      return;
    }
    menu.innerHTML = menuHtml();
    menu.hidden = false;
    placeMenu();
    M.enter(menu, menu.classList.contains("below") ? "drop" : "rise");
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
    setMenu(menu.hidden);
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
    ideasText = text;
    ideas.querySelectorAll(".as-idea").forEach((node) => node.remove());
    ideas.insertAdjacentHTML("beforeend", list.map((idea) =>
      `<button class="as-idea" type="button" data-idea="${T.escape(idea.text)}">${idea.brand ? T.brand(idea.brand, 16) : T.icon(idea.icon, 16)}<span>${T.escape(idea.text)}</span></button>`).join(""));
  }

  /* --- Le fil --- */

  // Les blocs du fil : messages, étapes regroupées, demande de confirmation.
  // Lectures et actions forment des groupes séparés : seules les lectures se replient.
  function groups() {
    const out = [];
    let steps = null;
    for (const entry of state.entries) {
      const asking = entry.kind === "tool" && entry.status === "waiting" && state.waiting === entry.id;
      if (entry.kind === "tool" && !asking) {
        const reads = entry.level === "read";
        if (!steps || steps.reads !== reads) {
          steps = { key: `s${entry.id}`, type: "steps", reads, rows: [] };
          out.push(steps);
        }
        steps.rows.push(entry);
        continue;
      }
      steps = null;
      out.push({ key: `${asking ? "c" : "e"}${entry.id}`, type: asking ? "confirm" : entry.kind, entry });
    }
    const active = state.entries.some((entry) => entry.status === "running" || entry.status === "waiting");
    if (state.busy && !active) out.push({ key: "busy", type: "busy" });
    return out;
  }

  function seconds(ms) {
    return `${(ms / 1000).toFixed(1).replace(".", ",")}${NB}s`;
  }

  function stepRow(entry) {
    const row = document.createElement("div");
    row.dataset.key = String(entry.id);
    row.innerHTML = `<span class="as-dot">${T.icon("check", 15, 'class="as-ok"')}${T.icon("alert", 15, 'class="as-fail"')}${T.icon("x", 15, 'class="as-no"')}</span>
      <span class="as-task-text"></span><span class="as-took"></span>`;
    updateStep(row, entry);
    return row;
  }

  function updateStep(row, entry) {
    const detail = describe(entry);
    const status = entry.status || "running";
    const signature = `${status}|${entry.took ?? ""}|${entry.detail ?? ""}`;
    if (row.dataset.sig === signature) return false;
    const was = row.dataset.status;
    row.dataset.sig = signature;
    row.dataset.status = status;
    row.className = `as-task ${{ running: "run", waiting: "run", done: "ok", failed: "fail", refused: "no" }[status] || ""}`;
    const label = T.escape(entry.text);
    const text = row.querySelector(".as-task-text");
    text.innerHTML = `<span class="as-task-label" title="${label}">${label}</span>${detail ? `<span class="as-task-detail" title="${detail.replace(/"/g, "&quot;")}">${detail}</span>` : ""}`;
    const took = row.querySelector(".as-took");
    took.textContent = status === "failed" ? "échec" : status === "refused" ? "refusée" : status === "waiting" ? "en attente" : entry.took != null && status === "done" ? seconds(entry.took) : "";
    if (entry.detail) took.title = entry.detail;
    else took.removeAttribute("title");
    // L'étape vient de finir : sa marque remplace le point qui bat.
    if (was === "running" && status !== "running" && moving()) M.enter(row.querySelector(".as-dot"), "shrink", M.token("--dur-base"));
    return true;
  }

  function createSteps(group) {
    const node = document.createElement("div");
    node.className = "as-steps";
    node.dataset.open = "true";
    node.innerHTML = `<button class="as-steps-head" type="button" aria-expanded="true">${T.icon("check", 15, 'class="as-ok"')}<span class="as-steps-sum"></span>${T.icon("chevronRight", 14, 'class="as-chevron"')}</button><div class="as-steps-body"><div></div></div>`;
    node.querySelector(".as-steps-head").addEventListener("click", () => {
      const open = node.dataset.open !== "true";
      foldChoice.set(node.dataset.key, open);
      node.dataset.open = String(open);
      node.querySelector(".as-steps-head").setAttribute("aria-expanded", String(open));
    });
    return node;
  }

  function updateSteps(node, group, last) {
    const body = node.querySelector(".as-steps-body > div");
    const rows = new Map([...body.children].map((row) => [row.dataset.key, row]));
    for (const entry of group.rows) {
      const row = rows.get(String(entry.id));
      if (row) {
        updateStep(row, entry);
      } else {
        const fresh = stepRow(entry);
        body.append(fresh);
        if (moving()) M.stagger([fresh], { y: 6 });
      }
    }
    // Les lectures finies se replient en une ligne : « 3 lectures en 2,4 s ».
    const finished = group.reads && group.rows.every((entry) => entry.status === "done") && (!last || !state.busy);
    if (finished && !node.classList.contains("foldable")) {
      const total = group.rows.reduce((sum, entry) => sum + (entry.took || 0), 0);
      const count = group.rows.length;
      node.querySelector(".as-steps-sum").textContent = `${count}${NB}lecture${count > 1 ? "s" : ""}${total ? ` en ${seconds(total)}` : ""}`;
      node.classList.add("foldable");
      const open = foldChoice.get(node.dataset.key) ?? false;
      node.dataset.open = String(open);
      node.querySelector(".as-steps-head").setAttribute("aria-expanded", String(open));
    }
  }

  function createAnswer(entry) {
    const node = document.createElement("div");
    node.className = "as-answer";
    node.innerHTML = `<div class="as-answer-body">${answerHtml(entry.text)}</div>`;
    const actions = () => {
      const bar = document.createElement("div");
      bar.className = "as-answer-actions";
      bar.innerHTML = `<button class="as-ghost-sm" type="button">${T.icon("clipboard", 15)}<span>Copier</span></button>`;
      const copy = bar.firstElementChild;
      copy.addEventListener("click", async () => {
        // La copie est écrite une fois, dans shell.html (Réglages) ; le module ne tourne que dans la fenêtre principale.
        await T.copyText(entry.text);
        copy.classList.add("done");
        copy.innerHTML = `${T.icon("check", 15)}<span>Copié</span>`;
        setTimeout(() => {
          copy.classList.remove("done");
          copy.innerHTML = `${T.icon("clipboard", 15)}<span>Copier</span>`;
        }, 1600);
      });
      node.append(bar);
      return bar;
    };
    if (shownAnswers.has(entry.id) || !moving()) {
      shownAnswers.add(entry.id);
      actions();
      return node;
    }
    shownAnswers.add(entry.id);
    writeOut(node.firstElementChild, () => { const bar = actions(); if (moving()) M.enter(bar, "fade"); });
    return node;
  }

  /* La réponse s'écrit mot après mot, chaque mot en fondu. Le texte arrive
     entier du service : l'écriture dure 1,6 s au plus, quelle que soit sa longueur. */
  function writeOut(body, done) {
    const words = [];
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const texts = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node);
    for (const node of texts) {
      if (!node.textContent.trim()) continue;
      const fragment = document.createDocumentFragment();
      for (const part of node.textContent.match(/\S+\s*|\s+/g) || []) {
        const span = document.createElement("span");
        span.className = "as-word";
        span.textContent = part;
        fragment.append(span);
        words.push(span);
      }
      node.replaceWith(fragment);
    }
    const blocks = [...body.querySelectorAll("p, ul, ol, li, pre")];
    blocks.forEach((block) => block.classList.add("as-hold"));
    const step = Math.max(12, Math.min(40, 1600 / Math.max(1, words.length)));
    const perTick = Math.max(1, Math.ceil(words.length / (1600 / step)));
    let index = 0;
    const tick = () => {
      if (!body.isConnected) return;
      const follow = nearBottom();
      for (let count = 0; count < perTick && index < words.length; count++, index++) {
        const word = words[index];
        word.classList.add("in");
        for (let parent = word.parentElement; parent && parent !== body; parent = parent.parentElement) parent.classList.remove("as-hold");
      }
      if (follow) toBottom();
      if (index < words.length && !M.still()) {
        setTimeout(tick, step);
        return;
      }
      words.forEach((word) => word.classList.add("in"));
      blocks.forEach((block) => block.classList.remove("as-hold"));
      done();
    };
    // Le bloc entre dans le fil juste après sa création : on écrit à l'image suivante.
    requestAnimationFrame(tick);
  }

  function createError(entry) {
    const node = document.createElement("div");
    node.className = "as-error";
    node.innerHTML = `${T.icon("alert", 16)}<span class="as-error-text">${T.escape(entry.text)}</span><button class="as-ghost-sm" type="button" data-retry>${T.icon("refresh", 15)}<span>Réessayer</span></button>`;
    node.querySelector("[data-retry]").addEventListener("click", () => {
      const last = [...state.entries].reverse().find((candidate) => candidate.kind === "user");
      if (last) send(last.text);
    });
    return node;
  }

  function createConfirm(entry) {
    const destructive = entry.level === "destructive";
    const node = document.createElement("div");
    node.className = "as-unfold";
    const list = facts(entry);
    node.innerHTML = `<div><div class="as-confirm${destructive ? " danger" : ""}" data-entry="${entry.id}">
      <div class="as-confirm-title">${T.icon(destructive ? "alert" : "info", 18)}<span>${T.escape(entry.text)}${NB}?</span></div>
      ${list.length ? `<dl class="as-facts">${list.map(([term, value]) => `<dt>${T.escape(term)}</dt><dd>${value}</dd>`).join("")}</dl>` : ""}
      ${destructive ? `<p class="as-confirm-note">Le travail non enregistré dans ces processus sera perdu.</p>` : ""}
      <div class="as-confirm-actions">
        ${destructive ? "" : `<label class="as-check"><input type="checkbox" data-always />${CHECK_BOX}<span>Ne plus demander pour cette action</span></label>`}
        <span class="as-spacer"></span>
        <button class="btn" type="button" data-decide="no">Refuser</button>
        <button class="btn ${destructive ? "btn-danger" : "btn-primary"}" type="button" data-decide="yes">${destructive ? "Arrêter" : "Confirmer"}</button>
      </div>
    </div></div>`;
    const card = node.querySelector(".as-confirm");
    card.querySelectorAll("[data-decide]").forEach((button) => button.addEventListener("click", async () => {
      const always = Boolean(card.querySelector("[data-always]")?.checked);
      card.querySelectorAll("button, input").forEach((other) => { other.disabled = true; });
      try {
        await ctx.request("confirm", { entry: entry.id, approve: button.dataset.decide === "yes", always });
      } catch (error) {
        card.querySelectorAll("button, input").forEach((other) => { other.disabled = false; });
        T.toast(T.sentence(error.message), "error");
      }
    }));
    // La carte se déplie sous la réponse.
    if (moving()) requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add("open")));
    else node.classList.add("open");
    return node;
  }

  function createNode(group) {
    let node;
    if (group.type === "steps") node = createSteps(group);
    else if (group.type === "user") {
      node = document.createElement("div");
      node.className = "as-user";
      node.innerHTML = `<div class="as-bubble">${T.escape(group.entry.text)}</div>`;
    } else if (group.type === "assistant") node = createAnswer(group.entry);
    else if (group.type === "error") node = createError(group.entry);
    else if (group.type === "stopped") {
      node = document.createElement("div");
      node.className = "as-stopped";
      node.textContent = group.entry.text || "Réponse arrêtée.";
    } else if (group.type === "confirm") node = createConfirm(group.entry);
    else {
      node = document.createElement("div");
      node.className = "as-thinking";
      node.innerHTML = `<span class="as-dot live"></span><span class="as-thinking-text">Réflexion…</span>`;
    }
    node.dataset.key = group.key;
    return node;
  }

  function removeNode(node) {
    node.classList.add("as-leaving");
    if (!moving()) {
      node.remove();
      return;
    }
    if (node.classList.contains("as-unfold")) {
      node.classList.remove("open");
      setTimeout(() => node.remove(), 400);
    } else {
      node.remove();
    }
  }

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

/* --- Le panneau latéral -----------------------------------------------------

   Un bouton en bas à droite de chaque page ouvre la conversation dans un
   panneau, à droite de la fenêtre, sans quitter la page. Le message part avec
   la page ouverte ; les demandes proposées viennent de cette page (`assist`
   d'un module, ou `Atelier.assist(route, …)` pour les pages de
   l'application). Ctrl+K l'ouvre ou le ferme, Échap le ferme. */

function routeLabel(route) {
  const path = String(route || "home").split("?")[0];
  if (path === "home") return "Accueil";
  if (path === "settings") return "Réglages";
  const [moduleId, pageId] = path.split("/");
  const module = T.modules.get(moduleId);
  const page = module && module.pages.find((candidate) => candidate.id === pageId);
  return module ? `${module.name}${page ? ` › ${page.title}` : ""}` : path;
}

function mountPanel() {
  let route = "home";
  const fab = document.createElement("button");
  fab.className = "as-fab";
  fab.type = "button";
  fab.title = "Assistant (Ctrl+K)";
  fab.setAttribute("aria-label", "Assistant (Ctrl+K)");
  fab.setAttribute("aria-expanded", "false");
  fab.innerHTML = mascotHtml(30, "idle");

  const panel = document.createElement("section");
  panel.className = "as-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Assistant");
  panel.innerHTML = `
    <header class="as-panel-head">
      <div class="as-panel-title"><b>Assistant</b><span class="as-panel-where"></span></div>
      <button class="title-button" type="button" data-expand title="Ouvrir la conversation en grand" aria-label="Ouvrir la conversation en grand">${T.icon("external", 18)}</button>
      <button class="title-button" type="button" data-close title="Fermer (Échap)" aria-label="Fermer">${T.icon("x", 18)}</button>
    </header>
    <div class="as-panel-body"></div>`;
  document.body.append(fab, panel);
  const body = panel.querySelector(".as-panel-body");
  const where = panel.querySelector(".as-panel-where");

  const ctx = {
    request: (method, args) => T.request("assistant", method, args),
    on: T.on,
    every: (seconds, fn) => setInterval(fn, seconds * 1000),
  };
  const hint = () => T.assistFor(route);
  const chat = conversation(body, ctx, {
    compact: true,
    suggestions: () => hint()?.suggestions,
    // Les idées d'une page portent l'icône de son module.
    ideaIcon: () => T.modules.get(route.split("/")[0])?.icon || (route === "home" ? "home" : "sparkles"),
    context: () => {
      const extra = hint()?.context?.();
      return `the user is on Atelier's page « ${route} » (${routeLabel(route)})${extra ? `. ${extra}` : ""}`;
    },
    onSettings: () => { close(); T.navigate("assistant/settings"); },
    onState: (state) => {
      fab.querySelector("atelier-bot").setAttribute("state", !state.enabled ? "sleeping" : state.busy ? "working" : "idle");
      // Une confirmation attend, panneau fermé : une pastille le dit.
      fab.toggleAttribute("data-waiting", Boolean(state.waiting));
    },
  });

  let closing = 0;
  function open() {
    if (!panel.hidden && panel.classList.contains("shown")) return;
    clearTimeout(closing);
    panel.hidden = false;
    fab.hidden = true;
    fab.setAttribute("aria-expanded", "true");
    chat.redraw();
    requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add("shown")));
    chat.entrance();
    setTimeout(() => chat.focus(), 60);
  }
  function close() {
    if (panel.hidden) return;
    chat.closeMenu();
    fab.setAttribute("aria-expanded", "false");
    panel.classList.remove("shown");
    const done = () => {
      if (panel.classList.contains("shown")) return;
      panel.hidden = true;
      fab.hidden = route.startsWith("assistant/");
    };
    if (M.still()) done();
    else closing = setTimeout(done, 240);
  }
  const toggle = () => (panel.hidden || !panel.classList.contains("shown") ? open() : close());

  fab.addEventListener("click", open);
  panel.querySelector("[data-close]").addEventListener("click", () => { close(); setTimeout(() => fab.focus(), 260); });
  panel.querySelector("[data-expand]").addEventListener("click", () => { close(); T.navigate("assistant/chat"); });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.stopPropagation();
      close();
      setTimeout(() => fab.focus(), 260);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
      if (route.startsWith("assistant/")) return;
      event.preventDefault();
      toggle();
    }
  });

  // Sur les pages de l'assistant, la conversation est déjà à l'écran.
  T.on("route", (next) => {
    route = String(next || "home").split("?")[0];
    where.textContent = routeLabel(route);
    where.title = where.textContent;
    const own = route.startsWith("assistant/");
    if (own) close();
    fab.hidden = own || !panel.hidden;
    if (!panel.hidden) chat.redraw();
  });
}

/* --- Styles ------------------------------------------------------------- */

const style = document.createElement("style");
style.textContent = `
/* --- Page « Conversation » : une colonne de 760 au plus, centrée --------
   La page ne défile pas : l'en-tête reste en haut, la zone de saisie en bas,
   et seul le fil défile entre les deux. La colonne est tenue par des marges
   (--as-gutter) : la barre de défilement du fil reste au bord de la page. */
.page:has(> div > .as-page) { max-width: none; height: 100%; display: flex; flex-direction: column; padding: 0; }
.page > div:has(> .as-page) { flex: 1; min-height: 0; display: flex; flex-direction: column; min-width: 0; }
.as-page { --as-gutter: max(var(--page-x), calc((100% - 760px) / 2)); flex: 1; min-height: 0; display: flex; flex-direction: column; min-width: 0; }
.as-page > .as-chat { flex: 1; min-height: 0; }

/* En-tête : le titre de la conversation, « Nouvelle conversation », les réglages. */
.as-top { flex: none; display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 72px; padding: 24px calc(var(--as-gutter) + var(--as-bar, 0px)) 12px var(--as-gutter); }
.as-top-title { flex: 1; min-width: 0; font-size: 14px; line-height: 20px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0; transition: opacity var(--dur-base) ease; }
.as-top-title.shown { opacity: 1; }
/* L'icône des réglages tombe sur le bord de la colonne. */
.as-top .title-button { margin-right: -8px; --audit-bleed: 1; }

/* --- La conversation (page et panneau) ---------------------------------- */
.as-conv { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.as-scroll { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.as-thread { display: flex; flex-direction: column; gap: 24px; min-width: 0; padding: 12px 0 32px; }
.as-conv.is-empty .as-thread, .as-conv:not(.is-empty) .as-hello, .as-conv:not(.is-empty) .as-ideas { display: none; }

/* Vide, sur la page : tout au milieu, un peu au-dessus du centre. */
.as-conv:not(.compact).is-empty { justify-content: center; padding-bottom: 10vh; }
.as-conv:not(.compact).is-empty .as-scroll { flex: none; }

.as-hello, .as-off { display: flex; flex-direction: column; align-items: center; text-align: center; }
.as-hello atelier-bot, .as-off atelier-bot { display: block; margin-bottom: 16px; }
.as-hello h2, .as-off h2 { margin: 0; font-family: var(--font-display); font-size: 28px; line-height: 36px; font-weight: 600; letter-spacing: -0.025em; }
.as-hello p, .as-off p { margin: 8px 0 0; max-width: 50ch; color: var(--text-2); }

/* La zone de saisie, collée en bas tant que le fil défile. */
.as-dock { position: relative; flex: none; padding: 12px calc(var(--as-gutter, 0px) + var(--as-bar, 0px)) 24px var(--as-gutter, 0px); }
.as-conv.is-empty .as-dock { padding-top: 32px; padding-bottom: 0; }
/* Sur la page, le fil défile seul ; il s'efface en bas, au ras de la zone de saisie. */
.as-conv:not(.compact) .as-scroll { min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 0 var(--as-gutter, 0px); -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent); mask-image: linear-gradient(to bottom, #000 calc(100% - 24px), transparent); }
.as-conv:not(.compact).is-empty .as-scroll { overflow: visible; -webkit-mask-image: none; mask-image: none; }
.as-conv:not(.compact) .as-off { padding: 0 var(--as-gutter, 0px); }
.as-dock-note { margin: 8px 0 0; color: var(--text-2); font-size: 12px; line-height: 16px; text-align: center; }
.as-conv.is-empty .as-dock-note, .as-conv.compact .as-dock-note { display: none; }

.as-composer { position: relative; display: flex; flex-direction: column; min-width: 0; border-radius: 24px; background: var(--surface); box-shadow: var(--shadow-lg), var(--highlight); cursor: text; transition: box-shadow var(--dur-fast) ease; }
.as-composer:focus-within { box-shadow: 0 0 0 1px var(--border-strong), var(--shadow-lg), var(--highlight); }
.as-composer textarea { display: block; width: 100%; min-height: 48px; max-height: 240px; padding: 16px 20px 8px; border: 0; outline: 0; resize: none; background: transparent; color: var(--text); font: inherit; font-size: 15px; line-height: 24px; overflow-y: auto; user-select: text; }
.as-conv:not(.compact).is-empty .as-composer textarea { min-height: 80px; }
.as-composer textarea::placeholder { color: var(--muted); }
.as-composer-bar { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 4px 12px 12px; }
.as-spacer { flex: 1; align-self: stretch; }

/* Service et modèle : le logo officiel du service, son nom, le modèle. */
.as-model { display: inline-flex; align-items: center; gap: 8px; min-width: 0; height: 32px; padding: 0 8px; border: 0; border-radius: 10px; background: transparent; color: var(--text-2); font: inherit; font-size: 12.5px; cursor: pointer; transition: background var(--dur-instant) ease, color var(--dur-instant) ease; }
.as-model:hover, .as-model[aria-expanded="true"] { background: var(--surface-2); color: var(--text); }
.as-model-name { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-model-sub { color: var(--text-2); }
.as-model .as-chevron { color: var(--text-2); transform: rotate(90deg); transition: transform var(--dur-move) var(--ease-out); }
.as-model[aria-expanded="true"] .as-chevron { transform: rotate(-90deg); }

/* Envoyer devient Arrêter : la flèche part vers le haut, le carré arrive, un anneau tourne autour. */
.as-send { position: relative; flex: none; display: grid; place-items: center; width: 36px; height: 36px; border: 0; border-radius: 50%; background: var(--ink); color: var(--on-ink); cursor: pointer; transition: background var(--dur-base) ease, color var(--dur-base) ease, transform 110ms ease; }
.as-send > span { grid-area: 1 / 1; display: grid; place-items: center; }
.as-send:disabled { background: var(--surface-3); color: var(--text-2); cursor: default; }
.as-send:active:not(:disabled) { transform: scale(0.92); }
.as-send .as-arrow { transition: transform 280ms var(--ease-out), opacity var(--dur-base) ease; }
.as-send .as-square { width: 11px; height: 11px; border-radius: 3px; background: currentColor; opacity: 0; transform: scale(0.2) rotate(-45deg); transition: transform 320ms var(--ease-out), opacity var(--dur-base) ease; }
.as-send.stop .as-arrow { transform: translateY(-16px); opacity: 0; }
.as-send.stop .as-square { opacity: 1; transform: none; }
.as-ring { position: absolute; inset: -5px; width: 46px; height: 46px; opacity: 0; transition: opacity 220ms ease; pointer-events: none; }
.as-ring circle { fill: none; stroke: var(--ink); stroke-width: 1.5; stroke-linecap: round; stroke-dasharray: 36 96; }
.as-send.stop .as-ring { opacity: 1; animation: as-spin 1.2s linear infinite; }
@keyframes as-spin { to { transform: rotate(360deg); } }
.as-send:focus-visible, .as-model:focus-visible, .as-idea:focus-visible, .as-ghost-sm:focus-visible, .as-steps-head:focus-visible { outline: none; box-shadow: var(--ring); }

/* Idées de l'état vide : un seul fond glisse de l'une à l'autre. */
.as-ideas { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 16px; }
.as-ideas .trail { border-radius: 14px; background: var(--surface); box-shadow: var(--shadow-sm), var(--highlight); }
.as-idea { position: relative; z-index: 1; display: flex; align-items: center; gap: 12px; min-width: 0; min-height: 52px; padding: 8px 16px; border: 0; border-radius: 14px; background: transparent; box-shadow: inset 0 0 0 1px var(--border-strong); color: var(--text-2); font: inherit; line-height: 18px; text-align: left; cursor: pointer; transition: color var(--dur-instant) ease, box-shadow var(--dur-instant) ease; }
.as-idea:hover { color: var(--text); box-shadow: inset 0 0 0 1px transparent; }
.as-idea svg { flex: none; color: var(--text-2); }
.as-idea span { min-width: 0; overflow-wrap: anywhere; }

/* Messages : la bulle de l'utilisateur, la réponse en texte courant. */
.as-user { display: flex; justify-content: flex-end; min-width: 0; }
.as-bubble { max-width: 80%; min-width: 0; padding: 8px 16px; border-radius: 20px 20px 8px 20px; background: var(--surface); box-shadow: var(--shadow-sm), var(--highlight); font-size: 15px; line-height: 24px; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.as-answer { min-width: 0; font-size: 15px; line-height: 26px; overflow-wrap: anywhere; }
.as-answer-body { min-width: 0; user-select: text; }
.as-answer-body > * { margin: 0; }
.as-answer-body > * + * { margin-top: 12px; }
.as-answer-body ul, .as-answer-body ol { padding-left: 24px; }
.as-answer strong { font-weight: 600; }
.as-answer code { padding: 1px 6px; border-radius: 6px; background: var(--surface-2); font-family: var(--mono); font-size: 13px; overflow-wrap: anywhere; }
/* Un bloc de code défile dans son cadre, sans pousser la colonne. */
.as-answer .as-code { max-width: 100%; padding: 12px 16px; border-radius: var(--radius); background: var(--surface); box-shadow: var(--shadow-sm), var(--highlight); overflow-x: auto; overflow-y: hidden; font-family: var(--mono); font-size: 13px; line-height: 20px; white-space: pre; }
.as-answer .as-code code { padding: 0; background: none; overflow-wrap: normal; }
.as-hold, .as-word:not(.in) { display: none; }
.as-word.in { animation: as-word-in 360ms ease-out both; }
@keyframes as-word-in { from { opacity: 0; } }
.as-answer-actions { display: flex; gap: 4px; margin: 8px 0 0 -8px; --audit-bleed: 1; }
.as-ghost-sm { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border: 0; border-radius: 8px; background: transparent; color: var(--text-2); font: inherit; font-size: 12.5px; cursor: pointer; transition: background var(--dur-instant) ease, color var(--dur-instant) ease; }
.as-ghost-sm:hover { background: var(--surface-2); color: var(--text); }
.as-ghost-sm.done { color: var(--good-text); }
.as-stopped { color: var(--text-2); font-size: 12.5px; line-height: 18px; }

/* « Réflexion… » avant la première étape. */
.as-thinking { display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px; margin: 0 -12px; color: var(--text-2); --audit-bleed: 1; }

/* Ce que fait l'assistant : une ligne par lecture, celle en cours bat. */
.as-steps { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; margin: -8px -12px; --audit-bleed: 1; }
.as-steps-head { display: none; align-items: center; gap: 8px; height: 32px; padding: 0 8px 0 12px; border: 0; border-radius: 10px; background: transparent; color: var(--text-2); font: inherit; font-size: 13px; cursor: pointer; transition: background var(--dur-instant) ease, color var(--dur-instant) ease; }
.as-steps-head:hover { background: var(--surface-2); color: var(--text); }
.as-steps-head .as-ok { color: var(--good-text); }
.as-steps-head .as-chevron { transition: transform 220ms var(--ease-out); }
.as-steps.foldable .as-steps-head { display: inline-flex; animation: fade 260ms ease both; }
.as-steps.foldable[data-open="true"] .as-chevron { transform: rotate(90deg); }
.as-steps-body { align-self: stretch; display: grid; grid-template-rows: 1fr; min-width: 0; transition: grid-template-rows 320ms var(--ease-out), opacity 220ms ease; }
/* Replié, le détail est aussi invisible : ni focus ni lecture d'écran. */
.as-steps-body { visibility: visible; }
.as-steps.foldable[data-open="false"] .as-steps-body { grid-template-rows: 0fr; opacity: 0; visibility: hidden; transition: grid-template-rows 320ms var(--ease-out), opacity 220ms ease, visibility 0s linear 320ms; }
.as-steps-body > div { min-height: 0; min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 2px; }

.as-task { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 36px; padding: 0 12px; border-radius: var(--radius); color: var(--text-2); transition: color var(--dur-base) ease, background var(--dur-base) ease; }
.as-task.run { color: var(--text); background: var(--surface-2); }
.as-task.fail { color: var(--critical-text); }
.as-task-text { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.as-task-label { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-task-detail { flex: 0 10 auto; min-width: 0; color: var(--text-2); font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-took { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-2); font-size: 12px; }
.as-task.fail .as-took { color: var(--critical-text); }
.as-dot { position: relative; width: 20px; height: 20px; display: grid; place-items: center; }
.as-dot::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; opacity: 0.5; }
.as-dot.live::before, .as-task.run .as-dot::before { opacity: 1; background: var(--accent); }
.as-dot.live::after, .as-task.run .as-dot::after { content: ""; position: absolute; inset: 3px; border-radius: 50%; border: 1.5px solid var(--accent); animation: as-ping 1.2s var(--ease-out) infinite; }
@keyframes as-ping { from { transform: scale(0.6); opacity: 1; } to { transform: scale(1.5); opacity: 0; } }
.as-task.ok .as-dot::before, .as-task.fail .as-dot::before, .as-task.no .as-dot::before { display: none; }
.as-dot svg { display: none; grid-area: 1 / 1; }
.as-task.ok .as-ok { display: block; color: var(--good-text); }
.as-task.fail .as-fail { display: block; color: var(--critical-text); }
.as-task.no .as-no { display: block; color: var(--text-2); }

/* Demande de confirmation : la carte se déplie sous la réponse. */
.as-unfold { display: grid; grid-template-rows: 0fr; min-width: 0; opacity: 0; transition: grid-template-rows 420ms var(--ease-out), opacity 260ms ease; }
.as-unfold.open { grid-template-rows: 1fr; opacity: 1; }
/* Marge cachée autour de la carte, pour que son ombre ne soit pas rognée pendant le dépli. */
.as-unfold > div { min-height: 0; min-width: 0; overflow: hidden; padding: 24px 32px 32px; margin: -24px -32px -32px; --audit-bleed: 1; }
.as-confirm { padding: 24px; border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-md), var(--highlight); }
.as-confirm-title { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 15px; line-height: 20px; font-weight: 600; }
.as-confirm-title span { min-width: 0; overflow-wrap: anywhere; }
.as-confirm-title svg { color: var(--text-2); }
.as-confirm.danger .as-confirm-title svg { color: var(--critical-text); }
.as-facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); column-gap: 24px; row-gap: 8px; margin: 16px 0 0; }
.as-facts dt { color: var(--text-2); }
.as-facts dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.as-confirm-note { margin: 12px 0 0; color: var(--text-2); font-size: 12.5px; line-height: 18px; }
.as-confirm-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 24px; }
.as-check { position: relative; display: inline-flex; align-items: center; gap: 8px; min-width: 0; color: var(--text-2); font-size: 12.5px; cursor: pointer; }
.as-check input { position: absolute; opacity: 0; pointer-events: none; }
.as-box { flex: none; display: grid; place-items: center; width: 18px; height: 18px; border-radius: 6px; box-shadow: inset 0 0 0 1.5px var(--border-strong); transition: background var(--dur-fast) ease, box-shadow var(--dur-fast) ease; }
.as-box svg { width: 12px; height: 12px; fill: none; stroke: var(--on-ink); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; opacity: 0; transition: opacity 120ms ease; }
.as-check input:checked + .as-box { background: var(--ink); box-shadow: none; }
.as-check input:checked + .as-box svg { opacity: 1; }
.as-check input:focus-visible + .as-box { box-shadow: var(--ring); }

.as-error { display: flex; align-items: flex-start; gap: 12px; min-width: 0; padding: 12px 16px; border-radius: 14px; background: color-mix(in srgb, var(--critical) 9%, var(--bg)); color: var(--critical-text); overflow-wrap: anywhere; }
.as-error > svg { margin-top: 2px; }
.as-error-text { flex: 1; min-width: 0; user-select: text; }
.as-error .as-ghost-sm { flex: none; margin: -4px -8px -4px 0; color: var(--critical-text); --audit-bleed: 1; }

/* Assistant désactivé. */
.as-off { display: none; }
.as-conv.is-off .as-off { display: flex; }
.as-conv.is-off .as-scroll, .as-conv.is-off .as-dock { display: none; }
.as-conv.is-off:not(.compact) { justify-content: center; padding-bottom: 10vh; }
.as-off .btn { margin-top: 24px; }

/* Menu du service et du modèle, au-dessus du bouton. */
.as-menu { position: absolute; left: 8px; bottom: calc(100% + 8px); z-index: 10; width: 340px; max-width: calc(100% - 16px); max-height: 460px; overflow-y: auto; overflow-x: hidden; padding: 6px; border-radius: 16px; background: var(--surface); box-shadow: var(--shadow-lg); cursor: default; }
.as-menu.below { top: calc(100% + 8px); bottom: auto; }
.as-dock:has(.as-menu:not([hidden])) { z-index: 4; }
.as-menu-label { padding: 8px 12px 4px; color: var(--text-2); font-size: 12px; line-height: 16px; }
.as-menu-item { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr) 16px; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 6px 12px; border: 0; border-radius: 10px; background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: background var(--dur-instant) ease; }
.as-menu-item:hover:not([aria-disabled="true"]), .as-menu-item:focus-visible { outline: none; background: var(--surface-2); }
.as-menu-item.plain { grid-template-columns: 20px minmax(0, 1fr) auto; min-height: 40px; }
.as-menu-item.toggle { border-bottom: 0; }
.as-menu-item > svg:first-child { color: var(--text-2); }
.as-menu-text { display: flex; flex-direction: column; min-width: 0; }
.as-menu-text b { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-menu-text small { color: var(--text-2); font-size: 12px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-menu-item[aria-disabled="true"] { cursor: default; }
.as-menu-item[aria-disabled="true"] b, .as-menu-item[aria-disabled="true"] .brand-logo { opacity: 0.45; }
.as-menu .as-mark { opacity: 0; transition: opacity 120ms ease; }
.as-menu-item[aria-checked="true"] .as-mark { opacity: 1; }
.as-menu-sep { height: 1px; margin: 6px 12px; background: var(--border); }

/* --- Réglages de l'assistant : quatre cartes de service, deux par ligne -- */
.as-providers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.as-provider { padding: 20px; }
.as-provider-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.as-logo-tile { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border); color: var(--text); }
.as-provider-title { margin-top: 16px; font-size: 15px; line-height: 20px; font-weight: 600; }
.as-provider-desc { margin-top: 4px; color: var(--text-2); font-size: 12.5px; line-height: 18px; }
.as-provider-state { display: inline-flex; align-items: center; gap: 6px; min-width: 0; margin-top: auto; padding-top: 16px; color: var(--text-2); font-size: 12.5px; line-height: 16px; }
.as-provider-state span { min-width: 0; overflow-wrap: anywhere; }
.as-provider-state.ok { color: var(--good-text); }
.as-provider-state.warn { color: var(--warning-text); }
.as-options { margin-top: 12px; }
/* Mascotte : une carte par forme, la mascotte vivante au milieu. Le canevas
   déborde de l'avatar (place des sauts) : la carte ne le rogne pas. */
/* Le canevas de l'avatar monte de 0,35 fois sa taille : 16 au-dessus, rien n'est rogné par la liste. */
.as-mascot-row { padding-top: 16px; padding-bottom: 16px; }
.as-mascots { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 112px), 1fr)); gap: 12px; margin-top: 12px; }
.as-mascot { align-items: center; gap: 12px; padding: 24px 8px 12px; }
.as-mascot-name { max-width: 100%; min-width: 0; font-size: 12.5px; line-height: 16px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-options .set-control .input { width: 260px; max-width: 100%; }

/* --- Le panneau latéral, à droite de la fenêtre ------------------------- */
/* Sous les dialogues (30) et les menus (40). */
.as-fab { position: fixed; right: 24px; bottom: 24px; z-index: 20; display: grid; place-items: center; width: 52px; height: 52px; border: 0; border-radius: 50%; background: var(--surface); box-shadow: var(--shadow-lg), var(--highlight); cursor: pointer; transition: transform var(--dur-base) var(--ease-out); }
.as-fab:active { transform: scale(0.94); }
.as-fab:focus-visible { outline: none; box-shadow: var(--shadow-lg), var(--ring); }
.as-fab[data-waiting]::after { content: ""; position: absolute; top: 4px; right: 4px; width: 10px; height: 10px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--surface); }
body:has(.as-fab:not([hidden])) .page { padding-bottom: 96px; }
/* Les toasts montent au-dessus du bouton, ou passent à gauche du panneau ouvert. */
body:has(.as-fab:not([hidden])) { --toast-bottom: 92px; }
body:has(.as-panel.shown) { --toast-right: calc(420px + 2 * var(--gutter, 8px) + 16px); --toast-bottom: 24px; }

.as-panel { position: fixed; top: calc(var(--bar-height, 56px) + var(--gutter, 8px)); right: var(--gutter, 8px); bottom: var(--gutter, 8px); z-index: 25; display: flex; flex-direction: column; width: min(420px, calc(100vw - 2 * var(--gutter, 8px))); border-radius: var(--radius-lg); background: var(--panel); box-shadow: var(--shadow-lg), var(--highlight); overflow: hidden; opacity: 0; transform: translateX(24px); transition: opacity var(--dur-base) ease, transform 320ms var(--ease-out); }
.as-panel.shown { opacity: 1; transform: none; }
.as-panel-head { position: relative; flex: none; display: flex; align-items: center; gap: 4px; height: 52px; padding: 0 8px 0 20px; }
.as-panel-head::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 0; height: 1px; background: var(--border); }
.as-panel-title { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
.as-panel-title b { flex: none; font-size: 14px; font-weight: 600; }
.as-panel-where { min-width: 0; color: var(--text-2); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-panel-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.as-panel .as-conv { flex: 1; min-height: 0; }
.as-conv.compact .as-scroll { min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 16px 20px; }
.as-conv.compact.is-empty .as-scroll { justify-content: flex-end; }
.as-conv.compact .as-thread { gap: 16px; padding: 0; }
.as-conv.compact .as-dock { position: static; padding: 0 12px 12px; background: none; }
.as-conv.compact .as-hello { align-items: flex-start; text-align: left; }
.as-conv.compact .as-hello atelier-bot { margin-bottom: 12px; }
.as-conv.compact .as-hello h2, .as-conv.compact .as-off h2 { font-size: 20px; line-height: 28px; }
.as-conv.compact .as-ideas { grid-template-columns: minmax(0, 1fr); }
.as-conv.compact .as-idea { min-height: 44px; }
.as-conv.compact .as-composer { border-radius: 20px; box-shadow: var(--shadow-md), var(--highlight); }
.as-conv.compact .as-composer textarea { min-height: 48px; max-height: 160px; padding: 12px 16px 4px; font-size: 14px; line-height: 22px; }
.as-conv.compact .as-bubble, .as-conv.compact .as-answer { font-size: 14px; line-height: 22px; }
.as-conv.compact .as-bubble { max-width: 88%; }
.as-conv.compact .as-facts { grid-template-columns: minmax(0, 1fr); row-gap: 0; }
.as-conv.compact .as-facts dd + dt { margin-top: 8px; }
.as-conv.compact .as-confirm { padding: 20px; }
.as-conv.compact .as-check { flex-basis: 100%; margin-bottom: 4px; }
.as-conv.compact .as-unfold > div { padding: 16px 16px 24px; margin: -16px -16px -24px; }
.as-conv.compact.is-off { justify-content: center; padding: 24px; }
.as-conv.compact .as-menu { width: auto; right: 8px; }

/* Fenêtre basse : l'avatar s'efface pour que tout tienne sans défiler. */
@media (max-height: 640px) {
  .as-conv:not(.compact) .as-hello atelier-bot { display: none; }
  .as-conv:not(.compact).is-empty { padding-bottom: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .as-unfold, .as-steps-body, .as-panel, .as-send .as-arrow, .as-send .as-square { transition: none; }
}
`;
document.head.appendChild(style);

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
