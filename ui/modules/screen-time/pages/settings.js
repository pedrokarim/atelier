/* --- Réglages du suivi --------------------------------------------------- */

async function renderSettings(root, ctx) {
  root.classList.add("scr-page");
  const [settings, live] = await Promise.all([ctx.request("settings"), ctx.request("live")]);

  // Bornes et pas de chaque durée : les mêmes que la moitié Rust (Settings::clamp).
  const NUMBERS = {
    idle: { key: "idle_minutes", unit: "min", step: 1, min: 1, max: 120 },
    warn: { key: "warn_minutes", unit: "min", step: 1, min: 0, max: 120 },
    extension: { key: "extension_minutes", unit: "min", step: 5, min: 1, max: 240 },
    grace: { key: "close_grace_seconds", unit: "s", step: 10, min: 10, max: 600 },
    reminder: { key: "reminder_minutes", unit: "min", step: 5, min: 5, max: 240 },
  };

  const numberRow = (id, title, hint) => `
    <div class="scr-set-row">
      <span class="scr-set-text"><label class="scr-set-title" for="${id}">${title}</label><span class="scr-set-desc" data-default="${T.escape(hint)}">${hint}</span></span>
      <span class="scr-stepper">
        <button class="btn-icon" type="button" data-step="-1" data-for="${id}" title="Moins">${T.icon("minus", 16)}</button>
        <input class="input" id="${id}" inputmode="numeric" value="${settings[NUMBERS[id].key]}" />
        <span class="scr-unit">${NUMBERS[id].unit}</span>
        <button class="btn-icon" type="button" data-step="1" data-for="${id}" title="Plus">${T.icon("plus", 16)}</button>
      </span>
    </div>`;

  root.innerHTML = pageHead("Réglages du suivi", "Comment Atelier décide qu’une application est utilisée, et comment se comportent les budgets.", T.saveState()) + `
    <div class="scr-settings">
      <section class="scr-section">
        <div class="scr-section-head"><h2>Suivi</h2><p>Quand une application compte comme utilisée.</p></div>
        <div class="scr-set-list">
          <label class="scr-set-row toggle" data-autosave="off">
            <span class="scr-set-text"><span class="scr-set-title">Suspendre le suivi</span><span class="scr-set-desc" id="pausedDesc"></span></span>
            <input type="checkbox" id="paused" ${live.paused ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
          </label>
          <label class="scr-set-row toggle">
            <span class="scr-set-text"><span class="scr-set-title">Le plein écran compte comme une utilisation</span><span class="scr-set-desc">Une manette ou un film ne produisent aucune saisie aux yeux de Windows. Sans cette option, une partie à la manette passerait pour une absence.</span></span>
            <input type="checkbox" id="fullscreen" ${settings.fullscreen_counts_as_active ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
          </label>
          ${numberRow("idle", "Absence au bout de", "Sans clavier ni souris pendant ce temps, l’application au premier plan cesse d’être comptée.")}
        </div>
      </section>

      <section class="scr-section">
        <div class="scr-section-head"><h2>Budgets</h2><p>Ce qui se passe quand un budget arrive à sa fin.</p></div>
        <div class="scr-set-list">
          ${numberRow("warn", "Prévenir avant la fin", "0 pour ne pas prévenir.")}
          ${numberRow("extension", "Rallonge accordée", "Proposée par le bouton de la notification.")}
          ${numberRow("grace", "Compte à rebours avant fermeture", "De 10 à 600 secondes.")}
          ${numberRow("reminder", "Rappel en cas de dépassement", `Budgets «${NB}Prévenir${NB}» uniquement.`)}
        </div>
      </section>

      <aside class="scr-aside" aria-label="Aperçu">
        <div class="scr-section-head"><h2>Ce que vit un budget</h2><p>Exemple${NB}: 1${NB}h${NB}30 par jour, avec ces réglages.</p></div>
        <div class="card scr-preview">
          <div class="segmented" id="mode" role="group" aria-label="Quand le budget est épuisé" data-autosave="off">
            <button type="button" data-value="notify" aria-pressed="true">Prévenir</button>
            <button type="button" data-value="close" aria-pressed="false">Fermer l’application</button>
          </div>
          <div class="scr-pv-track">
            <span class="scr-pv-over" id="pvOver"></span>
            <span class="scr-pv-fill" id="pvFill"></span>
            <span class="scr-pv-overfill" id="pvOverfill"></span>
            <span id="pvTicks"></span>
            <span class="scr-pv-dot" id="pvDot"></span>
          </div>
          <div class="scr-pv-axis"><span id="pvStart"></span><span id="pvEnd"></span></div>
          <div class="scr-events" id="pvEvents"></div>
        </div>
      </aside>

      <section class="scr-section">
        <div class="scr-section-head"><h2>Données</h2><p>Un fichier JSON par journée, lisible et exportable. Rien ne quitte cet ordinateur.</p></div>
        <div class="scr-set-list">
          <div class="scr-set-row">
            <span class="scr-set-text"><span class="scr-set-title">Dossier du module</span><span class="scr-set-desc">L’historique, les budgets et les réglages du suivi.</span></span>
            <button class="btn" id="openData" type="button">${T.icon("folder", 15)}Ouvrir le dossier</button>
          </div>
        </div>
      </section>
    </div>`;

  const $ = (selector) => root.querySelector(selector);

  function drawPaused() {
    $("#pausedDesc").innerHTML = $("#paused").checked
      ? "<b>Le suivi est en pause.</b> Il reprend tout seul au prochain lancement d’Atelier."
      : "Plus rien n’est compté tant que l’interrupteur est actif. Reprend tout seul au prochain lancement d’Atelier.";
  }
  drawPaused();
  $("#paused").addEventListener("change", async (event) => {
    drawPaused();
    try {
      await ctx.request("pause", { paused: event.target.checked });
    } catch (error) {
      event.target.checked = !event.target.checked;
      drawPaused();
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  /* Valeur d'un champ : nombre entier dans ses bornes, sinon le message à afficher. */
  function check(id) {
    const spec = NUMBERS[id];
    const text = $(`#${id}`).value.trim();
    if (!/^\d+$/.test(text)) return { error: "chaque durée doit être un nombre entier" };
    const value = Number(text);
    if (value < spec.min || value > spec.max) {
      return { error: id === "grace" ? `le compte à rebours va de 10 à 600${NB}s` : `entre ${spec.min} et ${spec.max}${NB}${spec.unit}` };
    }
    return { value };
  }

  function setError(id, message) {
    const input = $(`#${id}`);
    const desc = input.closest(".scr-set-row").querySelector(".scr-set-desc");
    input.classList.toggle("invalid", Boolean(message));
    desc.classList.toggle("bad", Boolean(message));
    desc.textContent = message ? `${T.capitalize(message)}.` : desc.dataset.default;
  }

  async function save() {
    const results = Object.fromEntries(Object.keys(NUMBERS).map((id) => [id, check(id)]));
    let firstError = null;
    for (const [id, result] of Object.entries(results)) {
      setError(id, result.error || "");
      if (result.error && !firstError) firstError = result.error;
    }
    if (firstError) throw T.invalidInput(firstError);
    const next = { ...settings, fullscreen_counts_as_active: $("#fullscreen").checked };
    for (const [id, result] of Object.entries(results)) next[NUMBERS[id].key] = result.value;
    const saved = await ctx.request("settings.save", { settings: next });
    Object.assign(settings, saved || next);
    drawPreview();
  }
  const saver = T.autosave(root, save);

  // − et + : la valeur glisse dans le sens du pas, puis s'enregistre.
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-step]");
    if (!button) return;
    const id = button.dataset.for;
    const spec = NUMBERS[id];
    const input = $(`#${id}`);
    const direction = Number(button.dataset.step);
    const current = Number.parseInt(input.value, 10);
    const base = Number.isFinite(current) ? current : settings[spec.key];
    const next = Math.max(spec.min, Math.min(spec.max, base + direction * spec.step));
    if (next === current && !input.classList.contains("invalid")) return;
    input.value = next;
    if (!M.still()) input.animate([{ transform: `translateY(${direction * -6}px)`, opacity: 0.3 }, { transform: "none", opacity: 1 }], { duration: 260, easing: M.token("--ease-out") });
    saver.flush();
  });

  $("#openData").addEventListener("click", () => ctx.request("open.data").catch((error) => T.toast(T.sentence(error.message || error), "error")));

  /* --- Aperçu : ce que vit un budget de 1 h 30 ------------------------------- */
  const LIMIT = 90;
  const START = 60;
  const END = 150;
  let mode = "notify";
  let progress = 0;
  let started = performance.now();
  const at = (minute) => ((minute - START) / (END - START)) * 100;
  const clock = (minute) => `${Math.floor(minute / 60)}${NB}h${NB}${String(Math.round(minute) % 60).padStart(2, "0")}`;
  $("#pvStart").textContent = clock(START);
  $("#pvEnd").textContent = clock(END);

  function events() {
    const warn = settings.warn_minutes;
    const extra = `${settings.extension_minutes}${NB}min`;
    const list = [{ minute: LIMIT - warn, time: warn ? clock(LIMIT - warn) : "–", text: warn ? `Notification${NB}: plus que ${warn}${NB}min` : "Pas de notification avant la fin", off: !warn }];
    if (mode === "notify") {
      list.push({ minute: LIMIT, time: clock(LIMIT), text: `Budget épuisé${NB}: notification, avec une rallonge de ${extra}` });
      const reminder = settings.reminder_minutes;
      list.push({ minute: LIMIT + reminder, time: clock(LIMIT + reminder), text: `Rappel, puis toutes les ${reminder}${NB}min` });
    } else {
      const grace = settings.close_grace_seconds;
      list.push({ minute: LIMIT, time: clock(LIMIT), text: `Budget épuisé${NB}: compte à rebours de ${grace}${NB}s, rallonge de ${extra} possible` });
      list.push({ minute: LIMIT + grace / 60, time: clock(LIMIT + grace / 60), text: "L’application se ferme" });
    }
    return list;
  }
  // Les repères sur la piste : la notification, la limite, puis les rappels ou la fermeture.
  function ticks() {
    const list = settings.warn_minutes ? [LIMIT - settings.warn_minutes] : [];
    list.push(LIMIT);
    if (mode === "notify") for (let minute = LIMIT + settings.reminder_minutes; minute <= END; minute += settings.reminder_minutes) list.push(minute);
    else list.push(LIMIT + settings.close_grace_seconds / 60);
    return list.filter((minute) => minute >= START && minute <= END);
  }
  const stopAt = () => (mode === "close" ? Math.min(END, LIMIT + settings.close_grace_seconds / 60) : END);

  function drawPreview() {
    const box = $("#pvEvents");
    const list = events();
    if (box.children.length !== list.length) {
      box.innerHTML = list.map(() => '<div class="scr-ev"><span class="scr-ev-dot"></span><span class="scr-ev-time"></span><span class="scr-ev-text"></span></div>').join("");
    }
    list.forEach((entry, index) => {
      const row = box.children[index];
      row.dataset.minute = entry.minute;
      row.classList.toggle("off", Boolean(entry.off));
      const time = row.querySelector(".scr-ev-time");
      if (entry.time === "–") { time._roll = null; time.classList.remove("rolling"); time.textContent = "–"; }
      else rollTo(time, entry.time);
      row.querySelector(".scr-ev-text").textContent = entry.text;
    });
    // Les repères glissent à leur nouvelle place plutôt que d'être recréés.
    const holder = $("#pvTicks");
    const wanted = ticks();
    while (holder.children.length > wanted.length) holder.lastElementChild.remove();
    while (holder.children.length < wanted.length) holder.insertAdjacentHTML("beforeend", `<span class="scr-pv-tick" style="left:${at(LIMIT)}%"></span>`);
    requestAnimationFrame(() => [...holder.children].forEach((tick, index) => {
      tick.dataset.minute = wanted[index];
      tick.style.left = `${at(wanted[index])}%`;
    }));
    $("#pvOver").style.left = `${at(LIMIT)}%`;
    paint();
  }

  function paint() {
    const minute = START + (stopAt() - START) * progress;
    const x = at(minute);
    // Jusqu'à la limite, la couleur du module ; au-delà, celle du dépassement.
    const limitX = at(LIMIT);
    $("#pvFill").style.width = `${Math.min(x, limitX)}%`;
    $("#pvOverfill").style.left = `${limitX}%`;
    $("#pvOverfill").style.width = `${Math.max(0, x - limitX)}%`;
    $("#pvDot").style.left = `${x}%`;
    $("#pvDot").classList.toggle("over", minute > LIMIT);
    root.querySelectorAll(".scr-pv-tick").forEach((tick) => tick.classList.toggle("passed", Number(tick.dataset.minute) <= minute + 0.01));
    root.querySelectorAll(".scr-ev").forEach((row) => row.classList.toggle("lit", !row.classList.contains("off") && Number(row.dataset.minute) <= minute + 0.01));
  }

  $("#mode").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.dataset.value === mode) return;
    mode = button.dataset.value;
    $("#mode").querySelectorAll("button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    progress = 0;
    started = performance.now();
    drawPreview();
  });
  drawPreview();

  /* La tête de lecture traverse la piste en six secondes, s'arrête, puis recommence. */
  if (M.still()) {
    progress = 1;
    paint();
  } else {
    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    ctx.onCleanup(M.loop((now) => {
      const t = (now - started) / 6000;
      if (t > 1.35) { started = now; progress = 0; }
      else progress = easeInOut(Math.min(1, t));
      paint();
    }));
  }
}

