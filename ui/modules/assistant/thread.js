/* --- Conversation : les éléments du fil ------------------------------- */

/* Étapes, réponses, erreurs et demandes d'accord du fil (conversation.js).
   `view` porte ce dont ils ont besoin de la conversation : son état (lu à
   chaque appel, il change), la saisie, l'envoi et le défilement. */
function threadNodes(view) {
  const { ctx, input, send, foldChoice, shownAnswers, moving, nearBottom, toBottom } = view;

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
    const finished = group.reads && group.rows.every((entry) => entry.status === "done") && (!last || !view.state().busy);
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
        // La copie est écrite une fois, dans shell/settings/parts.js ; le module ne tourne que dans la fenêtre principale.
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
      const last = [...view.state().entries].reverse().find((candidate) => candidate.kind === "user");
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
      // « Réflexion… », une erreur qu'on relance : le bloc se replie au lieu de sauter.
      M.collapse(node);
    }
  }

  // Les blocs du fil : messages, étapes regroupées, demande de confirmation.
  // Lectures et actions forment des groupes séparés : seules les lectures se replient.
  function groups() {
    const state = view.state();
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

  return { groups, createNode, removeNode, updateSteps };
}
