/* --- Budgets ------------------------------------------------------------- */

/*
  Fenêtre d'un budget : création (sans `existing`) ou modification
  complète depuis la page Applications et la fiche.
*/
function editBudget(ctx, key, existing, done, taken = new Set()) {
  const minutes = existing ? existing.minutes : 60;
  const metric = existing ? existing.metric : "active";
  const action = existing ? existing.action : "notify";
  const keys = Object.keys(catalog.apps)
    .filter((candidate) => candidate === key || (!catalog.apps[candidate].hidden && !taken.has(candidate)))
    .sort((a, b) => appName(a).localeCompare(appName(b), "fr"));
  if (!keys.length) {
    T.toast("Toutes les applications ont déjà un budget.", "info");
    return;
  }
  const choice = (name, value, title, desc, checked) => `
    <label class="choice"><input type="radio" name="${name}" value="${value}" ${checked ? "checked" : ""} /><span class="choice-dot"></span>
      <span><span class="choice-title">${title}</span><span class="choice-desc">${desc}</span></span></label>`;

  T.dialog({
    title: existing ? "Modifier le budget" : "Nouveau budget",
    subtitle: "Une durée quotidienne, remise à zéro chaque nuit à minuit.",
    build(body) {
      body.innerHTML = `
        <div class="field">
          <label class="field-label" for="budgetApp">Application</label>
          <select class="input" id="budgetApp" ${key ? "disabled" : ""}>
            ${keys.map((candidate) => `<option value="${T.escape(candidate)}" ${candidate === key ? "selected" : ""}>${T.escape(appName(candidate))}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <span class="field-label">Durée par jour</span>
          <div class="input-group">
            <input class="input" id="budgetHours" inputmode="numeric" aria-label="Heures" value="${Math.floor(minutes / 60)}" /><span class="input-suffix">h</span>
            <input class="input" id="budgetMinutes" inputmode="numeric" aria-label="Minutes" value="${minutes % 60}" /><span class="input-suffix">min</span>
          </div>
        </div>
        <div class="field">
          <span class="field-label">Ce qui est compté</span>
          <div class="choices">
            ${choice("metric", "active", "Le temps au premier plan", "Quand l’application est devant vous et que vous êtes là.", metric === "active")}
            ${choice("metric", "open", "Le temps où elle est lancée", "Même réduite ou en arrière-plan. Plus strict.", metric === "open")}
          </div>
        </div>
        <div class="field" style="margin-bottom:0">
          <span class="field-label">Quand le budget est épuisé</span>
          <div class="choices">
            ${choice("action", "notify", "Prévenir", "Une notification à l’approche puis à l’épuisement, et des rappels ensuite.", action === "notify")}
            ${choice("action", "close", "Fermer l’application", "Après un compte à rebours. Une rallonge reste possible depuis la notification.", action === "close")}
          </div>
        </div>`;
    },
    actions: [
      ...(existing ? [{
        label: "Supprimer",
        danger: true,
        run: async (close) => {
          await ctx.request("budget.delete", { key });
          close();
          T.toast("Budget supprimé.", "success");
          done();
        },
      }, { spacer: true }] : []),
      { label: "Annuler", ghost: true },
      {
        label: existing ? "Enregistrer" : "Ajouter le budget",
        primary: true,
        run: async (close) => {
          const hoursField = document.getElementById("budgetHours");
          const minutesField = document.getElementById("budgetMinutes");
          const hoursText = hoursField.value.trim();
          const minutesText = minutesField.value.trim();
          const total = (parseInt(hoursText, 10) || 0) * 60 + (parseInt(minutesText, 10) || 0);
          const wrong = !/^\d*$/.test(hoursText) || !/^\d*$/.test(minutesText) || total <= 0;
          hoursField.classList.toggle("invalid", wrong);
          minutesField.classList.toggle("invalid", wrong);
          if (wrong) {
            T.toast("Indiquez une durée d’au moins une minute.", "error");
            hoursField.focus();
            return;
          }
          const budget = {
            app: key || document.getElementById("budgetApp").value,
            minutes: Math.min(1440, total),
            metric: document.querySelector('input[name="metric"]:checked').value,
            action: document.querySelector('input[name="action"]:checked').value,
            enabled: existing ? existing.enabled : true,
          };
          try {
            await ctx.request("budget.save", { budget });
            close();
            T.toast(`Budget enregistré${NB}: ${T.duration(budget.minutes * 60)} par jour pour ${appName(budget.app)}.`, "success");
            done(budget.app);
          } catch (error) {
            T.toast(T.sentence(error.message || error), "error");
          }
        },
      },
    ],
  });
}

async function renderBudgets(root, ctx) {
  root.classList.add("scr-page");
  let settings = await ctx.request("settings");
  const lede = () => `Une durée par jour et par application, remise à zéro à minuit. Atelier prévient ${settings.warn_minutes}${NB}min avant la fin${NB}; selon le budget, il rappelle ensuite à l’ordre ou ferme l’application après ${settings.close_grace_seconds}${NB}s de compte à rebours.`;

  root.innerHTML = pageHead("Budgets", lede(),
    `${T.saveState()}<button class="btn btn-primary" id="add" type="button">${T.icon("plus", 15)}Nouveau budget</button>`) +
    '<div class="scr-budget-grid" id="grid"></div>';

  const $ = (selector) => root.querySelector(selector);
  const grid = $("#grid");
  const saver = saveIndicator($(".save-state"));
  const cards = new Map();
  let statuses = [];

  // Anneau du budget, et anneau intérieur du dépassement (un deuxième tour = le budget encore une fois).
  const R = 60;
  const C = 2 * Math.PI * R;
  const R2 = 49;
  const C2 = 2 * Math.PI * R2;
  const METRIC = { active: ["Au premier plan", "au premier plan", "Quand l’application est devant vous et que vous êtes là."], open: ["Lancée", "lancée", "Même réduite ou en arrière-plan. Plus strict."] };
  const ACTION = { notify: ["Prévenir", "Une notification à l’approche puis à la fin, et des rappels ensuite."], close: ["Fermer l’application", "Après un compte à rebours. Une rallonge reste possible depuis la notification."] };
  const STATE = { ok: ["check", "Dans le budget"], soon: ["alert", "Bientôt atteint"], over: ["ban", "Dépassé"], paused: ["pause", "En pause"] };

  function cardHtml(status) {
    const key = T.escape(status.app);
    const segmented = (field, options, current) => `<div class="segmented" data-field="${field}" role="group">${Object.entries(options).map(([value, [label]]) => `<button type="button" data-value="${value}" aria-pressed="${value === current}">${label}</button>`).join("")}</div>`;
    return `<section class="card scr-budget" data-key="${key}">
      <div class="scr-b-head">
        ${appIcon(status.app)}
        <span class="scr-b-titles">${nameSpan(status.app, "scr-b-name")}<span class="scr-b-sub"></span></span>
        <label class="toggle scr-switch"><input type="checkbox" data-field="enabled" aria-label="Budget actif" ${status.enabled ? "checked" : ""} /><span class="track"><span class="thumb"></span></span></label>
      </div>
      <div class="scr-b-body">
        <div class="scr-ring-box">
          <svg class="scr-ring" viewBox="0 0 140 140" aria-hidden="true"><g transform="rotate(-90 70 70)">
            <circle class="base" cx="70" cy="70" r="${R}" />
            <circle class="fill" cx="70" cy="70" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C}" />
            <circle class="lap-base" cx="70" cy="70" r="${R2}" />
            <circle class="lap" cx="70" cy="70" r="${R2}" stroke-dasharray="${C2}" stroke-dashoffset="${C2}" />
          </g><line class="notch" x1="70" y1="5" x2="70" y2="15" /></svg>
          <div class="scr-ring-center"><span class="scr-ring-value"></span><span class="scr-ring-label"></span></div>
        </div>
        <div class="scr-b-info">
          <span class="scr-b-state"></span>
          <div class="scr-b-used"><span class="scr-b-big"></span><span class="scr-b-of"></span></div>
          <div class="scr-b-line"></div>
          <div class="scr-b-actions"><button class="btn" type="button" data-edit aria-expanded="false">${T.icon("chevronRight", 15)}Modifier</button></div>
        </div>
      </div>
      <div class="scr-b-edit"><div><div class="scr-b-edit-inner">
        <div class="scr-edit-row">
          <div class="scr-edit-text"><div class="scr-edit-title">Durée par jour</div><div class="scr-edit-hint" data-hint="duration">Remise à zéro chaque nuit à minuit.</div></div>
          <div class="scr-stepper">
            <button class="btn-icon" type="button" data-step="-15" title="15 minutes de moins">${T.icon("minus", 16)}</button>
            <input class="input" inputmode="numeric" data-field="hours" aria-label="Heures" /><span class="scr-unit">h</span>
            <input class="input" inputmode="numeric" data-field="mins" aria-label="Minutes" /><span class="scr-unit">min</span>
            <button class="btn-icon" type="button" data-step="15" title="15 minutes de plus">${T.icon("plus", 16)}</button>
          </div>
        </div>
        <div class="scr-edit-row">
          <div class="scr-edit-text"><div class="scr-edit-title">Ce qui est compté</div><div class="scr-edit-hint" data-hint="metric"></div></div>
          ${segmented("metric", METRIC, status.metric)}
        </div>
        <div class="scr-edit-row">
          <div class="scr-edit-text"><div class="scr-edit-title">Quand le budget est épuisé</div><div class="scr-edit-hint" data-hint="action"></div></div>
          ${segmented("action", ACTION, status.action)}
        </div>
        <div class="scr-edit-foot"><button class="btn btn-ghost btn-danger" type="button" data-delete>${T.icon("trash", 15)}Supprimer le budget</button></div>
      </div></div></div>
    </section>`;
  }

  /* Met une carte à jour : anneau, chiffres, état. `first` : entrée, le deuxième tour attend le premier. */
  function update(card, status, first = false) {
    const used = status.used;
    const limit = Math.max(1, status.limit);
    const state = status.enabled ? status.state : "paused";
    card.classList.remove("ok", "soon", "over", "paused");
    card.classList.add(state);
    const sub = `${T.duration(status.minutes * 60)} par jour, ${METRIC[status.metric][1]}, ${ACTION[status.action][0].toLowerCase()}`;
    const subNode = card.querySelector(".scr-b-sub");
    subNode.textContent = sub;
    subNode.title = sub;
    const [stateIcon, stateText] = STATE[state];
    card.querySelector(".scr-b-state").innerHTML = `${T.icon(stateIcon, 14)}${stateText}`;
    rollTo(card.querySelector(".scr-b-big"), hm(used));
    const of = card.querySelector(".scr-b-of");
    of.textContent = `sur ${T.duration(limit)}`;
    of.title = of.textContent;
    const line = `${status.metric === "open" ? "Lancée" : "Au premier plan"} aujourd’hui${status.extension ? `, dont ${status.extension}${NB}min de rallonge` : ""}`;
    card.querySelector(".scr-b-line").textContent = line;
    card.querySelector(".scr-b-line").title = line;

    const over = used >= limit;
    const reached = over && used - limit < 60;
    rollTo(card.querySelector(".scr-ring-value"), state === "paused" ? "–" : reached ? hm(0) : over ? `+${hm(used - limit)}` : hm(limit - used));
    card.querySelector(".scr-ring-label").textContent = state === "paused" ? "en pause" : reached ? "atteint" : over ? "de trop" : "restantes";

    const fill = card.querySelector(".fill");
    const lap = card.querySelector(".lap");
    const apply = () => {
      fill.style.strokeDashoffset = C * (1 - Math.min(1, used / limit));
      lap.style.transitionDelay = first ? "1000ms" : "0ms";
      lap.style.strokeDashoffset = C2 * (1 - Math.min(1, Math.max(0, (used - limit) / limit)));
    };
    if (first && !M.still()) M.onEnter(card, () => requestAnimationFrame(apply));
    else apply();
    // L'encoche : le moment où Atelier prévient, quelques minutes avant la fin.
    const warn = settings.warn_minutes * 60;
    const notch = card.querySelector(".notch");
    notch.style.display = warn > 0 && warn < limit ? "" : "none";
    notch.style.transform = `rotate(${((limit - warn) / limit) * 360}deg)`;

    const editing = card.contains(document.activeElement) && document.activeElement.matches(".input");
    if (!editing && !card._typing) {
      card.querySelector('[data-field="hours"]').value = Math.floor(status.minutes / 60);
      card.querySelector('[data-field="mins"]').value = status.minutes % 60;
    }
    card.querySelector('[data-hint="metric"]').textContent = METRIC[status.metric][2];
    card.querySelector('[data-hint="action"]').textContent = ACTION[status.action][1];
    card.querySelectorAll(".segmented").forEach((group) => {
      const current = status[group.dataset.field];
      group.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.value === current)));
    });
    const toggle = card.querySelector('[data-field="enabled"]');
    toggle.checked = status.enabled;
    toggle.closest("label").title = status.enabled ? "Mettre en pause" : "Reprendre";
  }

  function showEmpty() {
    cards.clear();
    grid.innerHTML = `<section class="card scr-empty-card"><div class="empty">
      <svg class="scr-empty-ring" viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" /></svg>
      <div class="scr-empty-title">Aucun budget</div>
      <div class="scr-empty-text">Fixez par exemple 1${NB}h${NB}30 de jeu par jour${NB}: Atelier vous prévient à l’approche, puis ferme le jeu si vous le souhaitez.</div>
      <button class="btn btn-primary" type="button" id="addEmpty" style="margin-top:12px">${T.icon("plus", 15)}Nouveau budget</button>
    </div></section>`;
    $("#addEmpty").addEventListener("click", addBudget);
  }

  function apply(list, entering = null) {
    statuses = list;
    if (!list.length) {
      const hadCards = cards.size > 0;
      showEmpty();
      // Dernier budget supprimé : la carte vide entre au lieu d'apparaître d'un coup.
      if (hadCards) M.stagger(grid.querySelectorAll(".scr-empty-card .empty > *"), { step: 40 });
      return;
    }
    if (!cards.size) grid.innerHTML = "";
    const wanted = new Set(list.map((status) => status.app));
    for (const [key, card] of cards) {
      if (!wanted.has(key)) { card.remove(); cards.delete(key); }
    }
    const fresh = [];
    for (const status of list) {
      let card = cards.get(status.app);
      if (!card) {
        grid.insertAdjacentHTML("beforeend", cardHtml(status));
        card = grid.lastElementChild;
        cards.set(status.app, card);
        fresh.push(card);
        update(card, status, true);
      } else {
        update(card, status);
      }
      grid.appendChild(card);
    }
    M.stagger(entering ? fresh.filter((card) => card.dataset.key === entering) : fresh, { step: 60 });
  }

  async function draw(entering = null) {
    const result = await ctx.request("budgets");
    await ensureCatalog(ctx.request, result.catalogVersion);
    nameGroups(result.budgets);
    apply(result.budgets, entering);
  }

  /* Enregistre un budget modifié dans sa carte. */
  async function save(key, patch) {
    const status = statuses.find((candidate) => candidate.app === key);
    if (!status) return;
    const budget = { app: key, minutes: status.minutes, metric: status.metric, action: status.action, enabled: status.enabled, rules: status.rules, name: status.name, ...patch };
    Object.assign(status, patch);
    const card = cards.get(key);
    if (card) update(card, status);
    saver.saving();
    try {
      const list = await ctx.request("budget.save", { budget });
      apply(list);
      saver.saved();
    } catch (error) {
      saver.error(T.sentence(error.message || error));
      T.toast(T.sentence(error.message || error), "error");
    }
  }

  function addBudget() {
    editBudget(ctx, null, null, (key) => {
      draw(key).then(() => cards.get(key)?.scrollIntoView({ block: "nearest", behavior: M.still() ? "auto" : "smooth" }));
      saver.saved();
    }, new Set(statuses.map((status) => status.app)));
  }

  async function remove(card, key) {
    const ok = await T.confirm("Supprimer ce budget ?", `Le budget de ${appName(key)} disparaît. Le temps déjà compté reste dans l’historique.`, "Supprimer");
    if (!ok) return;
    saver.saving();
    try {
      const list = await ctx.request("budget.delete", { key });
      await M.leave(card, "shrink");
      // Les cartes suivantes glissent pour reprendre la place.
      const others = [...grid.querySelectorAll(".scr-budget")].filter((other) => other !== card);
      M.reorder(others, () => { card.remove(); cards.delete(key); });
      apply(list);
      saver.saved();
      T.toast(`Budget de ${appName(key)} supprimé.`, "success");
    } catch (error) {
      saver.error(T.sentence(error.message || error));
    }
  }

  grid.addEventListener("click", (event) => {
    const card = event.target.closest(".scr-budget");
    if (!card) return;
    const key = card.dataset.key;
    const editButton = event.target.closest("[data-edit]");
    if (editButton) {
      const editing = card.classList.toggle("editing");
      editButton.setAttribute("aria-expanded", String(editing));
      return;
    }
    const step = event.target.closest("[data-step]");
    if (step) {
      const status = statuses.find((candidate) => candidate.app === key);
      const minutes = Math.max(15, Math.min(1440, status.minutes + Number(step.dataset.step)));
      clearDurationError(card);
      if (minutes !== status.minutes) save(key, { minutes });
      return;
    }
    const choice = event.target.closest(".segmented button");
    if (choice) {
      const field = choice.closest(".segmented").dataset.field;
      const status = statuses.find((candidate) => candidate.app === key);
      if (status[field] !== choice.dataset.value) save(key, { [field]: choice.dataset.value });
      return;
    }
    if (event.target.closest("[data-delete]")) remove(card, key);
  });
  grid.addEventListener("change", (event) => {
    if (event.target.dataset.field !== "enabled") return;
    save(event.target.closest(".scr-budget").dataset.key, { enabled: event.target.checked });
  });
  // Durée tapée au clavier : enregistrée après une pause de frappe.
  grid.addEventListener("input", (event) => {
    const field = event.target.dataset.field;
    if (field !== "hours" && field !== "mins") return;
    const card = event.target.closest(".scr-budget");
    clearTimeout(card._typing);
    card._typing = setTimeout(() => {
      card._typing = 0;
      const hoursText = card.querySelector('[data-field="hours"]').value.trim();
      const minutesText = card.querySelector('[data-field="mins"]').value.trim();
      const total = (Number(hoursText) || 0) * 60 + (Number(minutesText) || 0);
      const wrong = !/^\d*$/.test(hoursText) || !/^\d*$/.test(minutesText) || total <= 0;
      card.querySelectorAll(".scr-stepper .input").forEach((input) => input.classList.toggle("invalid", wrong));
      const hint = card.querySelector('[data-hint="duration"]');
      hint.classList.toggle("bad", wrong);
      hint.textContent = wrong ? "Indiquez une durée d’au moins une minute." : "Remise à zéro chaque nuit à minuit.";
      if (wrong) {
        saver.error(`À corriger${NB}: durée du budget ${appName(card.dataset.key)}`);
        return;
      }
      save(card.dataset.key, { minutes: Math.min(1440, total) });
    }, 700);
  });
  function clearDurationError(card) {
    card.querySelectorAll(".scr-stepper .input").forEach((input) => input.classList.remove("invalid"));
    const hint = card.querySelector('[data-hint="duration"]');
    hint.classList.remove("bad");
    hint.textContent = "Remise à zéro chaque nuit à minuit.";
  }

  $("#add").addEventListener("click", addBudget);
  saver.saved(false);
  await draw();
  ctx.every(10, () => draw().catch(() => {}));
  ctx.every(60, async () => {
    settings = await ctx.request("settings").catch(() => settings);
    root.querySelector(".page-lede").innerHTML = lede();
  });
}

