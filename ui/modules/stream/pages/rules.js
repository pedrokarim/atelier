/* --- Page Règles -------------------------------------------------------------
   Comment une demande entre dans la file et en sort, ce que le chat peut
   demander, les limites par viewer, les commandes (nom, droits, activée ou
   non) et les listes noires. Tout s'enregistre dès que ça change
   (T.autosave) ; la moitié Rust valide et rend les règles complètes. */

const RANK_CHOICES = [
  ["viewer", "Tout le monde"],
  ["subscriber", "Abonnés"],
  ["vip", "VIP"],
  ["moderator", "Modérateurs"],
  ["broadcaster", "Diffuseur seul"],
];

/* Les commandes, dans l'ordre de la page. `word` : le mot qui suit la
   commande de demande (!sr on, !sr off…). */
const COMMAND_ROWS = [
  ["songRequest", "Demander un titre", "Un lien YouTube, un lien Spotify ou des mots à chercher."],
  ["wrongSong", "Retirer sa demande", "Retire la dernière demande du viewer, ou la n-ième avec un nombre."],
  ["song", "Titre en cours", "Le titre qui joue et qui l’a demandé."],
  ["queue", "Prochains titres", "Les trois prochains titres et la longueur de la file."],
  ["position", "Place dans la file", "Où en sont les demandes du viewer."],
  ["open", "Ouvrir les demandes", "", true],
  ["close", "Fermer les demandes", "La musique continue, les demandes sont refusées.", true],
  ["clear", "Vider la file", "", true],
  ["remove", "Retirer les demandes d’un viewer", "Avec le nom du viewer après la commande.", true],
  ["skip", "Passer au suivant", ""],
  ["promote", "Placer en tête", "Avec la position d’une demande, ou le nom d’un viewer."],
  ["pause", "Mettre en pause", ""],
  ["play", "Reprendre la lecture", ""],
  ["volume", "Régler le volume", "Avec un nombre de 0 à 100."],
  ["songBan", "Bannir le titre en cours", "Le titre est passé et ne pourra plus être demandé."],
  ["srBan", "Priver un viewer de demandes", "Avec le nom du viewer."],
  ["srUnban", "Rendre les demandes à un viewer", "Avec le nom du viewer."],
  ["keep", "Garder le titre en cours", "Ajoute le titre qui joue à la playlist active."],
];

const PENDING_ROWS = [
  ["viewer", "Viewers"],
  ["subscriber", "Abonnés"],
  ["vip", "VIP"],
  ["moderator", "Modérateurs"],
];

function ruleRow(title, desc, control, extra = "") {
  return `
    <div class="set-row${extra}">
      <span class="set-text"><span class="set-title">${title}</span>${desc ? `<span class="set-desc">${desc}</span>` : ""}</span>
      <span class="set-control">${control}</span>
    </div>`;
}

function ruleToggle(field, title, desc, checked) {
  return `
    <label class="set-row toggle">
      <span class="set-text"><span class="set-title">${title}</span>${desc ? `<span class="set-desc">${desc}</span>` : ""}</span>
      <span class="set-control"><input type="checkbox" data-field="${field}" ${checked ? "checked" : ""}><span class="track"><span class="thumb"></span></span></span>
    </label>`;
}

function ruleChoice(field, value, choices, label) {
  return `<span class="segmented" role="group" aria-label="${T.escape(label)}">${choices.map(([id, text]) =>
    `<button type="button" data-choice="${field}" data-value="${id}" aria-pressed="${value === id}">${text}</button>`).join("")}</span>`;
}

/* Un nombre, vide = sans limite quand `blank` le permet. */
function ruleNumber(field, value, suffix, { blank = "", min = 0, max = 100000, step = 1, label = "" } = {}) {
  return `<span class="input-group"><input class="input" type="number" data-field="${field}" data-blank="${blank ? "null" : ""}" min="${min}" max="${max}" step="${step}" value="${value ?? ""}" placeholder="${T.escape(blank)}" aria-label="${T.escape(label)}"><span class="input-suffix">${suffix}</span></span>`;
}

function rankSelect(key, value) {
  return `<select class="input tw-rank" data-command-rank="${key}" aria-label="Qui peut s’en servir">${RANK_CHOICES.map(([id, text]) =>
    `<option value="${id}" ${value === id ? "selected" : ""}>${text}</option>`).join("")}</select>`;
}

function commandRows(rules) {
  const request = (rules.commands.songRequest || {}).name || "!sr";
  return COMMAND_ROWS.map(([key, title, desc, word]) => {
    const command = rules.commands[key] || { name: "", minRank: "viewer", enabled: false };
    const name = `
      <span class="tw-command-name">${word ? `<span class="tw-prefix">${T.escape(request)}</span>` : ""}
        <input class="input" type="text" data-command-name="${key}" value="${T.escape(command.name)}" aria-label="Nom de la commande ${T.escape(title)}" spellcheck="false" maxlength="24">
      </span>`;
    const enabled = `<label class="toggle tw-open" title="Activée"><input type="checkbox" data-command-enabled="${key}" ${command.enabled ? "checked" : ""} aria-label="Commande activée"><span class="track"><span class="thumb"></span></span></label>`;
    return ruleRow(title, desc, `${name}${rankSelect(key, command.minRank)}${enabled}`, " tw-command");
  }).join("");
}

/* Une liste noire : une ligne par entrée, retirée d'un clic. */
function blockRows(kind, items, label, empty) {
  if (!items.length) return `<div class="set-row"><span class="set-desc">${empty}</span></div>`;
  return items.map((item, index) => {
    const text = kind === "viewers" ? item.login : item;
    return `
      <div class="set-row tw-block">
        <span class="set-text"><span class="set-title">${T.escape(text)}</span></span>
        <span class="set-control"><button class="btn btn-small btn-ghost" type="button" data-unblock="${kind}" data-index="${index}" aria-label="Retirer ${T.escape(text)} de la liste ${T.escape(label)}">Retirer</button></span>
      </div>`;
  }).join("");
}

function rulesHtml(rules) {
  const blocklist = rules.blocklist;
  const minutes = rules.maxDurationS == null ? "" : Math.round((rules.maxDurationS / 60) * 10) / 10;
  return `
    <section class="set-section">
      <div class="set-head"><h2>Les demandes</h2><p>Où une demande entre dans la file, et ce qu’elle devient une fois jouée.</p></div>
      <div class="set-list">
        ${ruleRow("Place d’une nouvelle demande", "En tête, elle passe devant les autres et garde son rang parmi celles déjà en tête.", ruleChoice("insertAt", rules.insertAt, [["back", "En fin de file"], ["front", "En tête"]], "Place d’une nouvelle demande"))}
        ${ruleRow("Une fois jouée", "Remise en fin de file, une demande revient tant qu’on ne la retire pas.", ruleChoice("afterPlay", rules.afterPlay, [["remove", "Retirée"], ["requeue", "Remise en fin de file"]], "Une demande jouée"))}
        ${ruleToggle("persistRequests", "Garder les demandes dans la playlist", "Chaque demande jouée jusqu’au bout rejoint la playlist active, et revient quand la file est vide.", rules.persistRequests)}
        ${ruleRow("Doublons", "Un titre déjà dans la file, en cours, ou joué récemment. La playlist ne compte pas.", ruleChoice("duplicates", rules.duplicates, [["refuse", "Refusés"], ["allow", "Acceptés"]], "Doublons"))}
        ${rules.duplicates === "refuse" ? ruleRow("Joué récemment", "0 pour ne regarder que la file et le titre en cours.", ruleNumber("duplicateWindowMin", rules.duplicateWindowMin, "min", { max: 1440, label: "Fenêtre des doublons" })) : ""}
        ${ruleToggle("announceNowPlaying", "Annoncer chaque titre dans le chat", "Atelier écrit le titre et qui l’a demandé quand il commence.", rules.announceNowPlaying)}
      </div>
    </section>

    <section class="set-section">
      <div class="set-head"><h2>Ce que le chat peut demander</h2><p>Une demande refusée reçoit son motif dans le chat.</p></div>
      <div class="set-list">
        ${ruleToggle("acceptSearch", "Recherche par mots", "!sr suivi d’un titre et d’un artiste, cherché sur YouTube Music.", rules.acceptSearch)}
        ${ruleToggle("acceptSpotify", "Liens Spotify", "Atelier lit le titre chez Spotify et joue sa version YouTube.", rules.acceptSpotify)}
        ${ruleRow("Durée maximale", "Vide pour ne pas limiter. Un titre plus long est refusé, ou passé si sa vraie durée dépasse.", ruleNumber("maxDurationMin", minutes, "min", { blank: "sans limite", max: 600, step: 0.5, label: "Durée maximale" }))}
        ${ruleRow("Durée minimale", "", ruleNumber("minDurationS", rules.minDurationS, "s", { max: 3600, label: "Durée minimale" }))}
        ${ruleRow("Longueur de la file", "Au-delà, les demandes sont refusées jusqu’à ce qu’une place se libère.", ruleNumber("maxQueueLen", rules.maxQueueLen, "titres", { blank: "sans limite", min: 1, max: 1000, label: "Longueur maximale de la file" }))}
        ${ruleRow("Délai entre deux demandes", "Par viewer. 0 pour aucun délai.", ruleNumber("cooldownS", rules.cooldownS, "s", { max: 3600, label: "Délai entre deux demandes" }))}
      </div>
    </section>

    <section class="set-section">
      <div class="set-head"><h2>Demandes en attente par viewer</h2><p>Combien de titres un viewer peut avoir dans la file à la fois, selon son rang. Vide pour ne pas limiter. Vous n’avez aucune limite.</p></div>
      <div class="set-list">
        ${PENDING_ROWS.map(([rank, title]) => ruleRow(title, "", ruleNumber(`maxPending.${rank}`, rules.maxPending[rank], "titres", { blank: "sans limite", max: 100, label: `Demandes en attente, ${title}` }))).join("")}
      </div>
    </section>

    <section class="set-section">
      <div class="set-head"><h2>Commandes</h2><p>Le nom à taper dans le chat, qui peut s’en servir, et si elle répond. Ouvrir, fermer, vider et retirer suivent la commande de demande.</p></div>
      <div class="set-list" data-autosave="off" data-commands>${commandRows(rules)}</div>
    </section>

    <section class="set-section" data-autosave="off">
      <div class="set-head"><h2>Listes noires</h2><p>Un titre ou un viewer de ces listes est refusé, avec son motif dans le chat. Les vidéos et les chaînes s’ajoutent depuis l’historique ou par !songban.</p></div>
      <h3 class="set-sub">Mots dans le titre</h3>
      <form class="tw-add tw-block-add" data-block-add="words"><input class="input" name="text" type="text" placeholder="Un mot ou une expression" aria-label="Mot à bannir" maxlength="60"><button class="btn" type="submit">${T.icon("plus", 15)}Ajouter</button></form>
      <div class="set-list tw-blocks">${blockRows("words", blocklist.words, "des mots", "Aucun mot. La casse et les accents ne comptent pas.")}</div>
      <h3 class="set-sub">Viewers privés de demandes</h3>
      <form class="tw-add tw-block-add" data-block-add="viewers"><input class="input" name="text" type="text" placeholder="Nom du viewer sur Twitch" aria-label="Viewer à priver de demandes" maxlength="40" spellcheck="false"><button class="btn" type="submit">${T.icon("plus", 15)}Ajouter</button></form>
      <div class="set-list tw-blocks">${blockRows("viewers", blocklist.viewers, "des viewers", "Aucun viewer.")}</div>
      <h3 class="set-sub">Vidéos</h3>
      <div class="set-list tw-blocks">${blockRows("videoIds", blocklist.videoIds, "des vidéos", "Aucune vidéo.")}</div>
      <h3 class="set-sub">Chaînes YouTube</h3>
      <div class="set-list tw-blocks">${blockRows("channelIds", blocklist.channelIds, "des chaînes", "Aucune chaîne.")}</div>
    </section>`;
}

/* Les règles d'après le formulaire, sur la base des dernières reçues. */
function readRules(form, base) {
  const rules = structuredClone(base);
  form.querySelectorAll("[data-field]").forEach((input) => {
    const path = input.dataset.field;
    let value;
    if (input.type === "checkbox") value = input.checked;
    else if (input.value.trim() === "") {
      if (input.dataset.blank !== "null") throw T.invalidInput("Un nombre est attendu.");
      value = null;
    } else value = Number(input.value);
    if (path === "maxDurationMin") {
      rules.maxDurationS = value == null ? null : Math.round(value * 60);
      return;
    }
    const [head, tail] = path.split(".");
    if (tail) rules[head][tail] = value;
    else rules[head] = value;
  });
  form.querySelectorAll("[aria-pressed='true'][data-choice]").forEach((button) => { rules[button.dataset.choice] = button.dataset.value; });
  return rules;
}

async function renderRules(root, ctx) {
  let rules = await ctx.request("rules");
  root.innerHTML = pageHead("Règles", "Ce que le chat peut demander, et comment la file s’en arrange.", T.saveState());
  const form = document.createElement("div");
  form.className = "tw-page tw-rules";
  root.append(form);

  const draw = () => { form.innerHTML = rulesHtml(rules); };
  const send = async (next) => {
    rules = await ctx.request("rules.set", { rules: next });
    return rules;
  };
  draw();

  const saver = T.autosave(root, async () => {
    const before = rules.duplicates;
    await send(readRules(form, rules));
    // La ligne « Joué récemment » suit le choix des doublons.
    if (rules.duplicates !== before) draw();
  });

  // Les commandes, les listes noires : enregistrées à part, sur leurs propres gestes.
  const status = () => root.querySelector(".save-state");
  const apply = async (change) => {
    T.saveMark(status(), "busy");
    try {
      const next = structuredClone(rules);
      change(next);
      await send(next);
      T.saveMark(status(), "ok");
      return true;
    } catch (error) {
      T.saveMark(status(), "error", "Non enregistré", T.sentence(error.message));
      streamFail(error);
      return false;
    }
  };

  form.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-choice]");
    if (choice) {
      choice.parentElement.querySelectorAll("[data-choice]").forEach((button) => button.setAttribute("aria-pressed", String(button === choice)));
      return saver.flush();
    }
    const unblock = event.target.closest("[data-unblock]");
    if (unblock) {
      const kind = unblock.dataset.unblock;
      const index = Number(unblock.dataset.index);
      apply((next) => next.blocklist[kind].splice(index, 1)).then((ok) => ok && draw());
    }
  });

  form.addEventListener("change", (event) => {
    const target = event.target;
    const key = target.dataset.commandName || target.dataset.commandRank || target.dataset.commandEnabled;
    if (!key) return;
    apply((next) => {
      const command = next.commands[key];
      if (target.dataset.commandName) command.name = target.value.trim();
      else if (target.dataset.commandRank) command.minRank = target.value;
      else command.enabled = target.checked;
    }).then((ok) => { if (!ok) draw(); });
  });

  form.addEventListener("submit", (event) => {
    const add = event.target.closest("[data-block-add]");
    if (!add) return;
    event.preventDefault();
    const text = add.elements.text.value.trim().replace(/^@/, "");
    if (!text) return add.elements.text.focus();
    const kind = add.dataset.blockAdd;
    apply((next) => {
      if (kind === "viewers") next.blocklist.viewers.push({ userId: null, login: text.toLowerCase() });
      else next.blocklist.words.push(text);
    }).then((ok) => {
      if (!ok) return;
      draw();
      form.querySelector(`[data-block-add="${kind}"] input`).focus();
    });
  });
}
