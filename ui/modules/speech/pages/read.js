/* --- Page : Lecture (et ses réglages) ----------------------------------- */

async function renderRead(root, ctx) {
  const state = await ctx.request("state");
  let config = state.config;
  const sliders = { rate: config.rate ?? null, pitch: config.pitch ?? null, volume: config.volume ?? null };

  root.innerHTML = pageHead(
    "Synthèse vocale",
    "Un raccourci fait lire le presse-papiers par la synthèse vocale de Just Tools, un autre le traduit d’abord. La lecture démarre toute seule.",
    `${T.saveState()}
     <button class="btn" id="translateClipboard" type="button">${T.icon("languages", 15)}Traduire et lire</button>
     <button class="btn btn-primary" id="speakClipboard" type="button">${T.icon("clipboard", 15)}Lire le presse-papiers</button>`,
  ) + `
    <div class="sp-page">
      <div class="stack" id="spTopStack">
        ${hasLegacy(state.legacy) ? `<section class="card" id="legacy">${legacyHtml(state.legacy)}</section>` : ""}
        <div class="sp-top">
          <section class="card" id="readerCard" data-autosave="off">
            <div class="card-head"><h2 class="card-title" style="margin:0">Lire un texte</h2><span class="sp-meta" id="count"></span></div>
            <textarea class="input sp-text" id="text" spellcheck="true" placeholder="Saisissez ou collez le texte à lire" aria-label="Texte à lire"></textarea>
            <div class="sp-controls">
              <button class="sp-play" id="speakText" type="button" aria-label="Lire ce texte" title="Lire ce texte">${PLAY_ICON}</button>
              <div class="sp-wave" id="wave" aria-hidden="true"></div>
              <button class="btn" id="translateText" type="button">${T.icon("languages", 15)}Traduire et lire</button>
            </div>
            <div class="sp-last"><b>Dernière lecture</b><span id="last"></span></div>
          </section>

          <section class="card" id="shortcutsCard">
            <div class="card-head"><h2 class="card-title" style="margin:0">Raccourcis</h2><span class="sp-meta">Actifs dans toutes les applications</span></div>
            ${hotkeyBlockHtml("read", "Lire")}
            ${hotkeyBlockHtml("translate", `Traduire en <span id="langTitle"></span>, puis lire`)}
            <p class="sp-hk-foot">Copiez un texte n’importe où, puis appuyez sur un raccourci${NB}: la fenêtre de la synthèse vocale le reçoit et le lit. Pour en changer, cliquez dessus et composez la combinaison, avec au moins Ctrl, Alt, Shift ou Win.</p>
          </section>
        </div>
      </div>
      ${settingsHtml(config, state)}
    </div>`;

  const $ = (id) => root.querySelector(`#${id}`);

  /* --- Lecteur ------------------------------------------------------------ */

  const text = $("text");
  const wave = waveform($("wave"));
  ctx.onCleanup(() => wave.destroy());

  function updateCount() {
    const length = [...text.value].length;
    const limit = /^\d+$/.test($("maxChars").value.trim()) ? Number($("maxChars").value.trim()) : config.max_chars;
    const over = limit > 0 && length > limit;
    const node = $("count");
    node.textContent = length ? `${characters(length)}${over ? `, tronqué à ${integer.format(limit)}` : ""}` : "Vide";
    node.classList.toggle("over", over);
    node.title = node.textContent;
  }
  text.addEventListener("input", () => { text.classList.remove("invalid"); updateCount(); });
  updateCount();

  function renderLast(fresh) {
    const node = $("last");
    const line = lastRead(state.last);
    node.innerHTML = line.html;
    node.title = line.text;
    node.className = line.error ? "error" : "";
    if (fresh && !motion.still()) {
      void node.offsetWidth;
      node.classList.add("fresh");
    }
  }
  renderLast(false);

  /* L'onde suit la dernière lecture, avec les réglages qui l'ont lancée. */
  function followReading(readConfig = config) {
    wave.start(speakingUntil(state.last, readConfig), readConfig.volume);
  }
  followReading();

  /* --- Raccourcis --------------------------------------------------------- */

  const hotkeys = {
    read: hotkeyControl(root.querySelector('[data-hk="read"]'), { spec: config.hotkey, status: state.hotkey }, ctx, () => saver.flush()),
    translate: hotkeyControl(root.querySelector('[data-hk="translate"]'), { spec: config.translate_hotkey, status: state.translateHotkey }, ctx, () => saver.flush()),
  };

  function renderLanguage() {
    const code = $("translateTarget").value.trim() || "fr";
    const name = languageName(code);
    $("langName").textContent = name === code ? "" : name;
    $("langName").title = name;
    $("langTitle").textContent = name;
  }
  renderLanguage();

  /* --- Curseurs ----------------------------------------------------------- */

  function renderSlider(id) {
    const slider = SLIDERS[id];
    const value = sliders[id];
    const input = $(id);
    const position = slider.toPosition(value ?? slider.fallback);
    input.value = String(Math.round(Math.min(1, Math.max(0, position)) * 1000));
    // « Système » : le pouce reste au milieu, la piste n'est pas remplie.
    input.style.setProperty("--p", value == null ? "0%" : `${Math.min(1, Math.max(0, position)) * 100}%`);
    input.classList.toggle("unset", value == null);
    const label = value == null ? "Système" : slider.format(value);
    input.setAttribute("aria-valuetext", label);
    const output = $(`${id}Value`);
    output.textContent = label;
    output.classList.toggle("unset", value == null);
    root.querySelector(`[data-reset="${id}"]`).disabled = value == null;
  }

  Object.keys(SLIDERS).forEach((id) => {
    renderSlider(id);
    $(id).addEventListener("input", () => {
      const slider = SLIDERS[id];
      sliders[id] = Math.max(slider.min, slider.toValue(Number($(id).value) / 1000));
      renderSlider(id);
    });
  });
  root.querySelectorAll("[data-reset]").forEach((button) => button.addEventListener("click", () => {
    sliders[button.dataset.reset] = null;
    renderSlider(button.dataset.reset);
    saver.flush();
  }));

  /* --- Lecture des champs ------------------------------------------------- */

  const value = (id) => $(id).value.trim();
  const optional = (id) => (value(id) === "" ? null : value(id));

  function mark(id, invalid) {
    $(id).classList.toggle("invalid", invalid);
  }

  function whole(id, label, errors) {
    const invalid = !/^\d+$/.test(value(id));
    mark(id, invalid);
    if (invalid) errors.push(`${label} doit être un nombre entier.`);
    return invalid ? 0 : Number(value(id));
  }

  // `report` : prévenir par un toast (lecture, aperçu) ; l'enregistrement
  // automatique, lui, dit l'erreur dans l'en-tête, sans toast à chaque frappe.
  let lastErrors = "";
  function collect(report = true) {
    const errors = [];
    const mode = root.querySelector('input[name="launchMode"]:checked');

    mark("baseUrl", value("baseUrl") === "");
    if (value("baseUrl") === "") errors.push("L’adresse du site ne peut pas être vide.");

    const pwaWithoutId = mode && mode.value === "pwa" && optional("appId") === null;
    mark("appId", pwaWithoutId);
    if (pwaWithoutId) errors.push(`Le mode «${NB}PWA installée${NB}» demande l’identifiant de l’application.`);

    mark("translateTarget", value("translateTarget") === "");
    if (value("translateTarget") === "") errors.push("La langue de traduction ne peut pas être vide.");

    if (hotkeys.read.value && hotkeys.read.value === hotkeys.translate.value) {
      errors.push("La lecture et la traduction ne peuvent pas partager le même raccourci.");
    }

    const next = {
      base_url: value("baseUrl"),
      hotkey: hotkeys.read.value,
      translate_hotkey: hotkeys.translate.value,
      translate_target: value("translateTarget"),
      launch_mode: mode ? mode.value : "app",
      edge_path: optional("edgePath"),
      app_id: optional("appId"),
      profile_directory: optional("profile"),
      autoplay: $("autoplay").checked,
      reader_mode: $("readerMode").checked,
      rate: sliders.rate,
      pitch: sliders.pitch,
      volume: sliders.volume,
      voice: optional("voice"),
      lang: optional("lang"),
      max_chars: whole("maxChars", "La longueur maximale", errors),
      collapse_whitespace: $("collapse").checked,
      dehyphenate: $("dehyphenate").checked,
      focus_window: $("focusWindow").checked,
      send_activation_key: $("activationKey").checked,
      activation_delay_ms: whole("delay", "Le délai avant activation", errors),
      window_title_match: value("titleMatch"),
      beep: $("beep").checked,
    };

    lastErrors = errors.join(" ");
    if (errors.length) {
      if (report) T.toast(errors.join("\n"), "error");
      return null;
    }
    return next;
  }

  /* --- Enregistrement automatique ----------------------------------------- */

  const saver = T.autosave(root, async () => {
    const next = collect(false);
    if (!next) throw T.invalidInput(lastErrors);
    const saved = await ctx.request("settings.save", { config: next });
    config = saved.config;
    state.hotkey = saved.hotkey;
    state.translateHotkey = saved.translateHotkey;
    hotkeys.read.update(saved.config.hotkey, saved.hotkey);
    hotkeys.translate.update(saved.config.translate_hotkey, saved.translateHotkey);
    // Une longueur au-delà du plafond revient ramenée au plafond.
    if (String(saved.config.max_chars) !== value("maxChars") && /^\d+$/.test(value("maxChars"))) {
      $("maxChars").value = String(saved.config.max_chars);
      T.toast(`La longueur maximale est ramenée à ${characters(saved.config.max_chars)}.`, "info");
      updateCount();
    }
    if (saved.warning) T.toast(`Raccourci refusé${NB}: ${saved.warning}`, "error");
  });

  $("translateTarget").addEventListener("input", renderLanguage);
  $("maxChars").addEventListener("input", updateCount);
  $("edgePath").addEventListener("change", () => { $("edgePath").title = value("edgePath") || state.edge || ""; });
  root.querySelector("#spSettings").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.matches(".input")) event.target.blur();
  });

  /* --- Lectures ----------------------------------------------------------- */

  // Toute lecture lancée d'ici prend les réglages affichés, même pas encore
  // enregistrés : c'est aussi l'essai des réglages.
  async function speakText(translate) {
    if (!text.value.trim()) {
      T.toast("Le texte est vide.", "error");
      text.classList.remove("invalid");
      void text.offsetWidth;
      text.classList.add("invalid");
      text.focus();
      return;
    }
    const next = collect();
    if (!next) return;
    readingConfig = next;
    try {
      await ctx.request("speak", { text: text.value, translate, config: next });
    } catch (error) {
      T.toast(error.message, "error");
    }
  }

  function speakClipboard(translate) {
    const next = collect();
    if (!next) return;
    readingConfig = next;
    readClipboard(ctx.request, { config: next, translate });
  }

  // Les réglages de la lecture lancée depuis la page ; un raccourci, lui,
  // prend les réglages enregistrés.
  let readingConfig = null;

  $("speakText").addEventListener("click", () => speakText(false));
  $("translateText").addEventListener("click", () => speakText(true));
  $("speakClipboard").addEventListener("click", () => speakClipboard(false));
  $("translateClipboard").addEventListener("click", () => speakClipboard(true));

  ctx.on("speech.read", (last) => {
    state.last = last;
    renderLast(true);
    const fromPage = last.source !== "hotkey" && readingConfig;
    followReading(fromPage ? readingConfig : config);
    readingConfig = null;
    if (last.source === "hotkey") {
      (last.action === "translate-then-read" ? hotkeys.translate : hotkeys.read).press();
    }
  });

  /* --- Ancien programme --------------------------------------------------- */

  function bindLegacy() {
    const remove = $("removeLegacy");
    if (!remove) return;
    remove.addEventListener("click", async () => {
      const ok = await T.confirm(
        `Retirer tts-hotkey${NB}?`,
        "Le programme est arrêté, puis son installation, son raccourci du menu Démarrer et son démarrage automatique sont supprimés. Ses réglages et son journal restent en place.",
        "Retirer",
      );
      if (!ok) return;
      remove.disabled = true;
      try {
        const result = await ctx.request("legacy.remove");
        state.legacy = result.legacy;
        state.hotkey = result.hotkey;
        T.toast(result.hotkey.active
          ? `tts-hotkey est retiré. Le raccourci ${spacedKeys(result.hotkey.active)} appartient désormais à Atelier.`
          : "tts-hotkey est retiré.", "success");
      } catch (error) {
        T.toast(error.message, "error");
        const fresh = await ctx.request("state").catch(() => null);
        if (fresh) {
          state.legacy = fresh.legacy;
          state.hotkey = fresh.hotkey;
        }
      }
      hotkeys.read.update(state.hotkey.active || config.hotkey, state.hotkey, { pop: true });
      const card = $("legacy");
      if (!card) return;
      if (hasLegacy(state.legacy)) {
        card.innerHTML = legacyHtml(state.legacy);
        bindLegacy();
        return;
      }
      // La carte s'efface, puis ce qui la suivait remonte à sa place.
      await motion.leave(card, "rise");
      motion.reorder([root.querySelector(".sp-top"), $("spSettings")], () => card.remove());
    });
  }
  bindLegacy();

  /* --- Diagnostic, PWA, navigateur ---------------------------------------- */

  $("showPreview").addEventListener("click", async () => {
    const next = collect();
    if (!next) return;
    try {
      const preview = await ctx.request("preview", { config: next });
      $("preview").innerHTML = `
        <div class="sp-url">${T.escape(preview.url)}</div>
        <div class="sp-url-meta">${characters(preview.chars)} lus${T.sep}${characters(preview.length)} d’adresse</div>`;
      motion.stagger($("preview").children, { step: 60 });
    } catch (error) {
      T.toast(error.message, "error");
    }
  });

  $("browse").addEventListener("click", async () => {
    try {
      const path = await ctx.request("browse");
      if (path) {
        $("edgePath").value = path;
        $("edgePath").title = path;
        saver.flush();
      }
    } catch (error) {
      T.toast(error.message, "error");
    }
  });

  $("chooseApp").addEventListener("click", async () => {
    const apps = await ctx.request("apps").catch(() => []);
    if (!apps.length) {
      T.toast(`Aucune application installée dans Edge. Ouvrez le site dans Edge, puis menu «${NB}…${NB}», Applications, «${NB}Installer ce site en tant qu’application${NB}».`, "error");
      return;
    }
    const isJustTools = (app) => Number(/just[ -]tools/i.test(`${app.name} ${app.url || ""}`));
    const ranked = [...apps].sort((a, b) => isJustTools(b) - isJustTools(a) || a.name.localeCompare(b.name, "fr"));
    T.dialog({
      title: "Applications installées dans Edge",
      subtitle: "Celle de Just Tools est proposée en premier.",
      build(body, close) {
        body.innerHTML = `<div class="sp-apps">${ranked.map((app, index) => `
          <button class="sp-app" type="button" data-index="${index}">
            <span class="sp-app-text">
              <span class="sp-app-name" title="${T.escape(app.name)}">${T.escape(app.name)}</span>
              <span class="sp-app-id" title="${T.escape(app.id)}">${T.escape(app.id)}</span>
            </span>
            <span class="sp-app-profile">${T.escape(app.profile)}</span>
          </button>`).join("")}</div>`;
        motion.stagger(body.querySelectorAll(".sp-app"), { step: 40 });
        body.querySelectorAll(".sp-app").forEach((node) => node.addEventListener("click", () => {
          const app = ranked[Number(node.dataset.index)];
          $("appId").value = app.id;
          $("profile").value = app.profile;
          mark("appId", false);
          close();
          saver.flush();
        }));
      },
      actions: [{ label: "Annuler", ghost: true }],
    });
  });

  $("openData").addEventListener("click", () => ctx.request("open.data").catch((error) => T.toast(error.message, "error")));

  // Les voix de cette machine, proposées en saisissant le nom.
  if (window.speechSynthesis) {
    const list = document.createElement("datalist");
    list.id = "spVoices";
    root.querySelector(".sp-page").appendChild(list);
    $("voice").setAttribute("list", "spVoices");
    const fill = () => {
      const names = [...new Set(speechSynthesis.getVoices().map((voice) => voice.name))];
      list.innerHTML = names.map((name) => `<option value="${T.escape(name)}"></option>`).join("");
    };
    fill();
    speechSynthesis.addEventListener("voiceschanged", fill);
    ctx.onCleanup(() => speechSynthesis.removeEventListener("voiceschanged", fill));
  }

  // L'ancienne page Réglages mène ici, à la section des réglages.
  if (ctx.params.section === "settings") {
    requestAnimationFrame(() => $("spSettings").scrollIntoView({ block: "start" }));
  } else {
    motion.stagger(root.querySelectorAll(".sp-top > .card, .sp-section"), { step: 45 });
  }
}

