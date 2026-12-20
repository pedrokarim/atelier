/* --- Page Habillages ---------------------------------------------------------
   L'allure des deux cartes d'OBS : un thème du catalogue, quelques réglages,
   puis le CSS de l'utilisateur, avec la demande à copier pour une IA.
   Tout s'enregistre dès que ça change (T.autosave) ; la moitié Rust diffuse
   l'habillage aux pages d'OBS, aperçus compris, qui suivent sans recharger.
   Les réglages réutilisent les lignes de la page Règles (ruleRow,
   ruleToggle, ruleChoice, ruleNumber). */

const ALIGN_CHOICES = [["left", "À gauche"], ["right", "À droite"]];

/* Un thème du catalogue : la carte du titre en cours, petite, sur une scène. */
function themeCard(theme, overlay, current) {
  const src = withQuery(overlay.nowPlayingUrl, `demo=still&css=0&scale=0.56&preset=${encodeURIComponent(theme.id)}`);
  const used = theme.id === current;
  return `
    <article class="tw-theme${used ? " is-used" : ""}">
      <div class="tw-theme-scene"><iframe src="${T.escape(src)}" title="Aperçu du thème ${T.escape(theme.name)}" loading="lazy" tabindex="-1"></iframe></div>
      <div class="tw-theme-text">
        <h3>${T.escape(theme.name)}</h3>
        <p>${T.escape(theme.description)}</p>
      </div>
      <button class="btn btn-small${used ? "" : " btn-primary"}" type="button" data-use-theme="${T.escape(theme.id)}" ${used ? "disabled" : ""}>${used ? `${T.icon("check", 15)}Utilisé` : "Utiliser"}</button>
    </article>`;
}

function catalogueHtml(data, overlay) {
  return `
    <section class="set-section">
      <div class="set-head"><h2>Thèmes</h2><p>Un thème habille les deux cartes. Ceux qui changent de police la chargent chez Google Fonts, depuis OBS.</p></div>
      <div class="tw-themes">${data.themes.map((theme) => themeCard(theme, overlay, data.skins.theme)).join("")}</div>
    </section>`;
}

function colorControl(accent) {
  return `
    <span class="tw-color">
      <input type="color" data-field="accent" value="${T.escape(accent || "#bf94ff")}" data-unset="${accent ? "" : "true"}" aria-label="Couleur d’accent">
      <span class="set-desc">${accent ? T.escape(accent) : "Celle du thème"}</span>
      ${accent ? `<button class="btn btn-small btn-ghost" type="button" data-reset="accent">Celle du thème</button>` : ""}
    </span>`;
}

function percent(field, value, label) {
  return ruleNumber(field, Math.round(value * 100), "%", { min: 50, max: 300, step: 5, label });
}

function settingsHtml(data) {
  const { skins } = data;
  const theme = data.themes.find((item) => item.id === skins.theme) || data.themes[0];
  const np = skins.nowPlaying;
  const queue = skins.queue;
  return `
    <section class="set-section">
      <div class="set-head"><h2>Réglages</h2><p>Laissés vides, la couleur, l’arrondi et la police suivent le thème. L’adresse d’une source peut encore les changer pour elle seule, avec <code>?theme=light</code>, <code>?align=right</code> ou <code>?count=5</code>.</p></div>
      <div class="set-list">
        ${theme.variants ? ruleRow("Variante", "", ruleChoice("variant", skins.variant, [["dark", "Sombre"], ["light", "Claire"]], "Variante du thème")) : ""}
        ${ruleRow("Couleur d’accent", "Le pseudo de qui a demandé, les numéros et les détails du thème.", colorControl(skins.accent))}
        ${ruleRow("Arrondi des coins", "", ruleNumber("radius", skins.radius, "px", { blank: "auto", max: 60, label: "Arrondi des coins" }))}
        ${ruleRow("Police", "Une police installée sur ce PC, écrite comme dans Word.", `<input class="input tw-font" type="text" data-field="font" value="${T.escape(skins.font || "")}" placeholder="Celle du thème" maxlength="60" spellcheck="false" aria-label="Police">`)}
      </div>
      <h3 class="set-sub">Titre en cours</h3>
      <div class="set-list">
        ${ruleRow("Place", "", ruleChoice("nowPlaying.align", np.align, ALIGN_CHOICES, "Place du titre en cours"))}
        ${ruleRow("Taille", "", percent("nowPlaying.scale", np.scale, "Taille du titre en cours"))}
        ${ruleToggle("nowPlaying.cover", "Pochette", "", np.cover)}
        ${ruleToggle("nowPlaying.requester", "Qui l’a demandé", "", np.requester)}
        ${ruleToggle("nowPlaying.progress", "Barre de progression", "", np.progress)}
        ${ruleToggle("nowPlaying.playlist", "Pendant la playlist", "Sinon, la carte n’apparaît que pour les demandes.", np.playlist)}
      </div>
      <h3 class="set-sub">À suivre</h3>
      <div class="set-list">
        ${ruleRow("Place", "", ruleChoice("queue.align", queue.align, ALIGN_CHOICES, "Place de la liste à suivre"))}
        ${ruleRow("Taille", "", percent("queue.scale", queue.scale, "Taille de la liste à suivre"))}
        ${ruleRow("Titres montrés", "", ruleNumber("queue.count", queue.count, "titres", { min: 1, max: 10, label: "Titres montrés" }))}
        ${ruleToggle("queue.playlist", "Le prochain de la playlist", "Quand personne n’a rien demandé.", queue.playlist)}
      </div>
    </section>`;
}

function cssHtml(skins) {
  return `
    <section class="set-section">
      <div class="set-head"><h2>Votre CSS</h2><p>Posé par-dessus le thème, dans les deux cartes. Décrivez ce que vous voulez, copiez la demande dans ChatGPT, Claude ou une autre IA, puis collez ici le CSS qu’elle rend${NB}: OBS change aussitôt.</p></div>
      <label class="tw-field">
        <span class="set-title">Ce que vous voulez</span>
        <textarea class="input" data-field="wish" rows="3" maxlength="2000" placeholder="Par exemple${NB}: une carte rose pâle aux coins très ronds, la pochette qui tourne, le pseudo en gras.">${T.escape(skins.wish)}</textarea>
      </label>
      <div class="tw-skin-actions">
        <button class="btn btn-primary" type="button" data-action="prompt">${T.icon("clipboard", 15)}Copier la demande pour une IA</button>
        <span class="set-desc">Elle décrit les deux cartes, les règles à suivre, le thème choisi et votre CSS actuel.</span>
      </div>
      <label class="tw-field">
        <span class="set-title">CSS</span>
        <textarea class="input tw-css" data-field="css" rows="14" spellcheck="false" autocomplete="off" placeholder="/* Collez ici le CSS rendu par l’IA, ou sa réponse entière : Atelier garde le bloc de code. */">${T.escape(skins.css)}</textarea>
      </label>
      <div class="tw-skin-actions">
        <span class="set-desc" data-css-size></span>
        <button class="btn btn-ghost" type="button" data-action="clear-css" ${skins.css ? "" : "disabled"}>Effacer le CSS</button>
      </div>
    </section>`;
}

/* L'habillage d'après le formulaire, sur la base du dernier reçu. */
function readSkins(form, base) {
  const skins = structuredClone(base);
  form.querySelectorAll("[data-field]").forEach((input) => {
    const [head, tail] = input.dataset.field.split(".");
    let value;
    if (input.type === "checkbox") value = input.checked;
    else if (input.type === "color") value = input.dataset.unset === "true" ? null : input.value;
    else if (input.type === "number") {
      if (input.value.trim() === "") {
        if (input.dataset.blank !== "null") throw T.invalidInput("Un nombre est attendu.");
        value = null;
      } else value = Number(input.value) / (tail === "scale" ? 100 : 1);
    } else value = head === "font" ? input.value.trim() || null : input.value;
    if (tail) skins[head][tail] = value;
    else skins[head] = value;
  });
  form.querySelectorAll("[aria-pressed='true'][data-choice]").forEach((button) => {
    const [head, tail] = button.dataset.choice.split(".");
    if (tail) skins[head][tail] = button.dataset.value;
    else skins[head] = button.dataset.value;
  });
  return skins;
}

async function renderSkins(root, ctx) {
  let [data, live] = await Promise.all([ctx.request("skins"), ctx.request("live")]);
  root.innerHTML = pageHead("Habillages", "L’allure des deux cartes que le direct montre dans OBS. OBS suit chaque changement dès qu’il est enregistré.", T.saveState());
  const form = document.createElement("div");
  form.className = "tw-page tw-skins";
  root.append(form);
  form.innerHTML = `<div data-part="stage"></div><div data-part="themes"></div><div data-part="settings"></div><div data-part="css"></div>`;
  const part = (name) => form.querySelector(`[data-part="${name}"]`);
  const css = () => form.querySelector("textarea[data-field='css']");
  const showSize = () => {
    const size = new Blob([css().value]).size;
    form.querySelector("[data-css-size]").textContent = size ? `${(size / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}${NB}Kio sur 64` : "Aucun CSS";
    form.querySelector("[data-action='clear-css']").disabled = !size;
  };
  part("stage").innerHTML = obsPreview(live.overlay);
  const drawThemes = () => { part("themes").innerHTML = catalogueHtml(data, live.overlay); };
  const drawSettings = () => { part("settings").innerHTML = settingsHtml(data); };
  drawThemes();
  drawSettings();
  part("css").innerHTML = cssHtml(data.skins);
  showSize();

  const send = async (skins) => {
    const before = data.skins;
    data = await ctx.request("skins.set", { skins });
    if (data.skins.theme !== before.theme) drawThemes();
    // La ligne Variante dépend du thème, la couleur affiche sa valeur.
    if (data.skins.theme !== before.theme || data.skins.accent !== before.accent) drawSettings();
  };
  const saver = T.autosave(root, () => send(readSkins(form, data.skins)));

  form.addEventListener("click", async (event) => {
    const choice = event.target.closest("[data-choice]");
    if (choice) {
      choice.parentElement.querySelectorAll("[data-choice]").forEach((button) => button.setAttribute("aria-pressed", String(button === choice)));
      return saver.flush();
    }
    const use = event.target.closest("[data-use-theme]");
    if (use) {
      data.skins = { ...readSkins(form, data.skins), theme: use.dataset.useTheme };
      drawSettings();
      return saver.flush().then(() => drawThemes());
    }
    if (event.target.closest("[data-reset='accent']")) {
      form.querySelector("input[data-field='accent']").dataset.unset = "true";
      return saver.flush();
    }
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "prompt") {
      await saver.flush();
      await T.copyText(skinPrompt(data));
      return T.toast(data.skins.wish.trim()
        ? `Demande copiée${NB}: collez-la dans votre IA`
        : "Demande copiée. Écrivez ce que vous voulez à sa place, en haut du texte collé");
    }
    if (action === "clear-css") {
      if (!(await T.confirm(`Effacer votre CSS${NB}?`, "Les cartes reprennent l’allure du thème. Le texte effacé ne se récupère pas.", "Effacer"))) return;
      css().value = "";
      showSize();
      return saver.flush();
    }
  });

  form.addEventListener("input", (event) => {
    if (event.target.matches("input[type='color']")) event.target.dataset.unset = "";
    if (event.target === css()) showSize();
  });

  // La réponse entière de l'IA, collée : seul son bloc de code reste.
  form.addEventListener("paste", (event) => {
    if (event.target !== css()) return;
    const text = event.clipboardData.getData("text");
    if (!text.includes("```")) return;
    event.preventDefault();
    const area = css();
    area.setRangeText(cssFromReply(text), area.selectionStart, area.selectionEnd, "end");
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });

  ctx.on("stream.live", (next) => {
    const moved = next.overlay.nowPlayingUrl !== live.overlay.nowPlayingUrl;
    live = next;
    if (moved) {
      part("stage").innerHTML = obsPreview(live.overlay);
      drawThemes();
    }
  });
}
