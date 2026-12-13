/* --- Gabarits ----------------------------------------------------------- */

function legacyHtml(legacy) {
  const facts = [];
  if (legacy.running) facts.push(["power", `En cours d’exécution${legacy.running > 1 ? ` (${legacy.running}${NB}processus)` : ""}${NB}: il détient le raccourci.`]);
  if (legacy.installed) facts.push(["folder", `Installé dans <span class="sp-path">${T.escape(legacy.installed)}</span>`]);
  if (legacy.autostart) facts.push(["clock", "Lancé à chaque ouverture de session."]);
  if (legacy.shortcut) facts.push(["file", "Présent dans le menu Démarrer."]);

  return `
    <div class="card-head"><h2 class="card-title" style="margin:0">L’ancien programme tts-hotkey est encore là</h2></div>
    <p class="sp-legacy-text">Atelier fait désormais la même chose. Tant que l’ancien programme tourne, Windows lui réserve le raccourci et refuse de le donner à Atelier.</p>
    <ul class="sp-facts">${facts.map(([icon, text]) => `<li>${T.icon(icon, 15)}<span>${text}</span></li>`).join("")}</ul>
    <div class="sp-legacy-note">Ses réglages ont été repris. Ils restent, avec son journal, dans <span class="sp-path">%APPDATA%\\just-tools</span>.</div>
    <div class="sp-legacy-actions"><button class="btn btn-danger" id="removeLegacy" type="button">${T.icon("trash", 15)}Retirer tts-hotkey</button></div>`;
}

const hasLegacy = (legacy) => Boolean(legacy && (legacy.running || legacy.installed || legacy.autostart || legacy.shortcut));

function hotkeyBlockHtml(id, title) {
  return `
    <div class="sp-hk" data-hk="${id}">
      <div class="sp-hk-title">${title}</div>
      <button class="sp-capture" type="button" aria-label="${id === "read" ? "Changer le raccourci de lecture" : "Changer le raccourci de traduction"}"></button>
      <div class="sp-hk-state" aria-live="polite"></div>
      <div class="sp-hk-error"></div>
      <div class="sp-hk-hint"></div>
    </div>`;
}

/* Une ligne de réglage : le texte à gauche, la commande à droite. */
function row(title, desc, control, { tag = "div", attrs = "" } = {}) {
  return `
    <${tag} class="sp-row"${attrs}>
      <span class="sp-set-text"><span class="sp-set-title">${title}</span>${desc ? `<span class="sp-set-desc">${desc}</span>` : ""}</span>
      <span class="sp-set-control">${control}</span>
    </${tag}>`;
}

function toggleRow(id, title, desc, checked) {
  return `
    <label class="sp-row toggle">
      <input type="checkbox" id="${id}" ${checked ? "checked" : ""} />
      <span class="track"><span class="thumb"></span></span>
      <span class="sp-set-text"><span class="sp-set-title">${title}</span>${desc ? `<span class="sp-set-desc">${desc}</span>` : ""}</span>
    </label>`;
}

function inputRow(id, title, desc, value, { placeholder = "", mode = "", short = false, type = "text" } = {}) {
  return row(`<label for="${id}">${title}</label>`, desc,
    `<input class="input${short ? " short" : ""}" id="${id}" type="${type}" spellcheck="false" autocomplete="off" ${mode ? `inputmode="${mode}"` : ""} placeholder="${T.escape(placeholder)}" value="${T.escape(value ?? "")}" />`);
}

/* Débit sur une échelle logarithmique (0,1 à 10, 1 au milieu), hauteur et volume linéaires. */
const SLIDERS = {
  rate: {
    title: "Débit", desc: "De 0,1 à 10 fois la vitesse normale.",
    toValue: (t) => Math.round(0.1 * 100 ** t * 10) / 10, toPosition: (v) => Math.log(v / 0.1) / Math.log(100),
    format: (v) => `${oneDecimal.format(v)}${NB}×`, fallback: 1, min: 0.1,
  },
  pitch: {
    title: "Hauteur", desc: "De 0 à 2.",
    toValue: (t) => Math.round(t * 20) / 10, toPosition: (v) => v / 2,
    format: (v) => oneDecimal.format(v), fallback: 1, min: 0,
  },
  volume: {
    title: "Volume", desc: "De 0 à 100 %. L’onde du lecteur grandit avec lui.",
    toValue: (t) => Math.round(t * 100) / 100, toPosition: (v) => v,
    format: (v) => `${integer.format(v * 100)}${NB}%`, fallback: 1, min: 0,
  },
};

function sliderRow(id) {
  const slider = SLIDERS[id];
  return row(slider.title, slider.desc.replace(" %", `${NB}%`), `
    <span class="sp-slider">
      <input class="sp-range" type="range" id="${id}" min="0" max="1000" step="1" aria-label="${slider.title}" />
      <span class="sp-slider-value" id="${id}Value"></span>
      <button class="sp-reset" type="button" data-reset="${id}" title="Revenir à la valeur du système" aria-label="${slider.title}${NB}: revenir à la valeur du système">${T.icon("refresh", 14)}</button>
    </span>`);
}

function settingsHtml(config, state) {
  const target = config.translate_target || "fr";
  return `
    <div class="sp-columns" id="spSettings">
      <div class="sp-col">
        <section class="sp-section">
          <div class="sp-section-head"><h2>Voix</h2><p>Transmis à la page de synthèse vocale. Un réglage laissé à «${NB}Système${NB}» garde la valeur de la voix du système.</p></div>
          <div class="sp-list">
            ${toggleRow("autoplay", "Démarrer la lecture dès l’ouverture", "Sans cela, il faut appuyer sur Lecture dans la page.", config.autoplay)}
            ${toggleRow("readerMode", `Interface «${NB}lecteur${NB}» épurée`, "Masque le reste de l’outil pendant l’écoute.", config.reader_mode)}
            ${sliderRow("rate")}
            ${sliderRow("pitch")}
            ${sliderRow("volume")}
            ${inputRow("voice", "Voix", `Nom exact ou partiel${NB}: «${NB}Denise${NB}», «${NB}Natural${NB}»…`, config.voice, { placeholder: "Voix par défaut" })}
            ${inputRow("lang", "Langue", "Laissée vide, la langue de la voix.", config.lang, { placeholder: "fr-FR" })}
          </div>
        </section>
        <section class="sp-section">
          <div class="sp-section-head"><h2>Traduction</h2><p>Le texte est envoyé à MyMemory (api.mymemory.translated.net), un service gratuit et sans compte, limité à environ 5${NB}000${NB}caractères par jour.</p></div>
          <div class="sp-list">
            ${row('<label for="translateTarget">Traduire vers</label>', `Un code de langue${NB}: fr, en, es, de, ja… La voix suit cette langue.`,
              `<input class="input short" id="translateTarget" spellcheck="false" autocomplete="off" placeholder="fr" value="${T.escape(target)}" /><span class="sp-lang-name" id="langName"></span>`)}
          </div>
        </section>
        <section class="sp-section">
          <div class="sp-section-head"><h2>Traitement du texte</h2></div>
          <div class="sp-list">
            ${inputRow("maxChars", "Longueur maximale", `En caractères, jusqu’à ${integer.format(state.maxCharsLimit)}. Au-delà, le texte est tronqué${NB}: la ligne de commande de Windows est limitée à 32${NB}767${NB}caractères.`, String(config.max_chars), { mode: "numeric", short: true })}
            ${toggleRow("collapse", "Aplatir les espaces et les retours à la ligne", "Utile après une copie depuis un PDF ou une reconnaissance de texte.", config.collapse_whitespace)}
            ${toggleRow("dehyphenate", "Recoller les mots coupés en fin de ligne", `«${NB}exem-⏎ple${NB}» devient «${NB}exemple${NB}».`, config.dehyphenate)}
          </div>
        </section>
        <section class="sp-section">
          <div class="sp-section-head"><h2>Diagnostic</h2><p>L’adresse qui serait ouverte pour le contenu actuel du presse-papiers, avec ces réglages, sans rien lancer.</p></div>
          <div class="sp-list">
            <div class="sp-row stacked">
              <div class="sp-buttons">
                <button class="btn" id="showPreview" type="button">${T.icon("eye", 15)}Afficher l’adresse</button>
                <button class="btn" id="openData" type="button">${T.icon("folder", 15)}Ouvrir le dossier du module</button>
              </div>
              <div class="sp-preview" id="preview"></div>
            </div>
          </div>
        </section>
      </div>
      <div class="sp-col">
        <section class="sp-section">
          <div class="sp-section-head"><h2>Ouverture</h2><p>Comment la page de synthèse vocale s’ouvre dans Edge.</p></div>
          <div class="sp-list">
            <div class="sp-row stacked">
              <span class="sp-set-text"><label class="sp-set-title" for="baseUrl">Adresse du site</label><span class="sp-set-desc">La racine du site, ou l’adresse complète de l’outil.</span></span>
              <input class="input" id="baseUrl" type="url" spellcheck="false" autocomplete="off" value="${T.escape(config.base_url)}" />
            </div>
            ${LAUNCH_MODES.map((mode) => `
              <label class="sp-row">
                <input class="sp-sr" type="radio" name="launchMode" value="${mode.value}" ${config.launch_mode === mode.value ? "checked" : ""} />
                <span class="sp-radio"></span>
                <span class="sp-set-text"><span class="sp-set-title">${mode.title}</span><span class="sp-set-desc">${mode.desc}</span></span>
              </label>`).join("")}
            <div class="sp-row stacked">
              <span class="sp-set-text"><label class="sp-set-title" for="appId">Identifiant de la PWA</label><span class="sp-set-desc">Requis par le mode «${NB}PWA installée${NB}». Edge l’affiche aussi dans edge://apps.</span></span>
              <div class="sp-with-button">
                <input class="input" id="appId" spellcheck="false" autocomplete="off" placeholder="Aucune" value="${T.escape(config.app_id || "")}" />
                <button class="btn" id="chooseApp" type="button">${T.icon("search", 15)}Choisir…</button>
              </div>
            </div>
            ${inputRow("profile", "Profil Edge", "Le dossier du profil qui ouvre la page.", config.profile_directory, { placeholder: "Default" })}
            <div class="sp-row stacked">
              <span class="sp-set-text"><label class="sp-set-title" for="edgePath">Chemin du navigateur</label><span class="sp-set-desc">Vide, Atelier cherche Edge à son emplacement habituel.</span></span>
              <div class="sp-with-button">
                <input class="input sp-input-path" id="edgePath" spellcheck="false" autocomplete="off" placeholder="Détection automatique" value="${T.escape(config.edge_path || "")}" title="${T.escape(config.edge_path || state.edge || "")}" />
                <button class="btn" id="browse" type="button">${T.icon("folder", 15)}Parcourir</button>
              </div>
              <div class="sp-detected${state.edge ? "" : " missing"}">${state.edge
                ? `<span>Détecté${NB}:</span><span class="sp-path" title="${T.escape(state.edge)}">${T.escape(state.edge)}</span>`
                : "Edge n’a pas été trouvé à son emplacement habituel."}</div>
            </div>
          </div>
        </section>
        <section class="sp-section">
          <div class="sp-section-head"><h2>Déblocage de la lecture automatique</h2><p>Chromium refuse de parler tant que la page n’a reçu aucune interaction. Après l’ouverture, Atelier met la fenêtre au premier plan et envoie une frappe F24, que le navigateur compte comme un geste de l’utilisateur.</p></div>
          <div class="sp-list">
            ${toggleRow("focusWindow", "Mettre la fenêtre au premier plan", "Nécessaire pour que la frappe atteigne la page.", config.focus_window)}
            ${toggleRow("activationKey", "Envoyer la frappe d’activation (F24)", `F24 n’existe sur aucun clavier courant${NB}: aucun effet de bord dans la page.`, config.send_activation_key)}
            ${toggleRow("beep", "Bip à chaque déclenchement", "Confirme que le raccourci a bien été reçu.", config.beep)}
            ${inputRow("delay", "Délai avant activation", "En millisecondes, le temps que la fenêtre s’ouvre.", String(config.activation_delay_ms), { mode: "numeric", short: true })}
            ${inputRow("titleMatch", "Titre de la fenêtre", "Un fragment du titre de la page de l’outil.", config.window_title_match)}
          </div>
        </section>
      </div>
    </div>`;
}

