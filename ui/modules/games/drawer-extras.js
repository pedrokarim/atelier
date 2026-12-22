/* --- Fiche d'un jeu : budget quotidien, raccourci, invocations ---------- */

/* Le budget d'un jeu est un budget de groupe du module Temps d'écran : il
   compte le jeu, et son launcher si le réglage le dit. Il apparaît aussi
   dans Temps d'écran › Budgets, sous le nom du jeu. */
const BUDGET_STEPS = [0, 30, 60, 90, 120, 180, 240];
const budgetKey = (entry) => `game:${entry.id}`;

function budgetRules(entry, settings) {
  return [...(entry.trackGame || []), ...(settings.countLauncher ? entry.trackLauncher || [] : [])];
}

function budgetRowHtml() {
  return `<label class="gm-line" data-autosave="off">
      <span class="gm-line-text">Budget quotidien<small>Partagé avec Temps d’écran › Budgets</small></span>
      <select class="input gm-budget" id="gmBudget" aria-label="Budget quotidien" disabled><option>…</option></select>
    </label>`;
}

function hotkeyRowHtml() {
  return `<div class="gm-line gm-line-hk" data-autosave="off">
      <span class="gm-line-text">Raccourci clavier<small>Lance ce jeu de n’importe où</small></span>
      ${T.hotkeyFieldHtml("game", "", "Changer le raccourci de ce jeu")}
    </div>`;
}

/* Vide tant que le jeu n'a pas d'historique d'invocations à montrer. */
const pullsRowHtml = () => '<div id="gmPulls" data-autosave="off"></div>';

async function fillPullsRow(host, entry, ctx) {
  const games = await ctx.request("pulls.games").catch(() => []);
  const game = games.find((candidate) => candidate.entry === entry.id);
  if (!game || !host.isConnected) return;
  host.innerHTML = `<div class="gm-line">
      <span class="gm-line-text">Invocations<small>${game.total ? `${game.total.toLocaleString("fr-FR")} dans l’historique` : "Historique pas encore récupéré"}</small></span>
      <button class="btn btn-small" type="button">${T.icon("sparkles", 14)}Ouvrir l’historique</button>
    </div>`;
  host.querySelector("button").addEventListener("click", () => ctx.navigate("pulls", { game: game.id }));
}

/* Remplit et branche les lignes de la fiche ouverte. `save(entry)`
   enregistre la fiche et rend celle que la moitié Rust a gardée. */
function bindDrawerExtras(drawer, entry, { ctx, settings, save }) {
  fillPullsRow(drawer.querySelector("#gmPulls"), entry, ctx);
  const select = drawer.querySelector("#gmBudget");
  let current = null;

  T.request("screen-time", "budgets").then((result) => {
    current = result.budgets.find((budget) => budget.app === budgetKey(entry)) || null;
    const minutes = current ? current.minutes : 0;
    const steps = BUDGET_STEPS.includes(minutes) ? BUDGET_STEPS : [...BUDGET_STEPS, minutes].sort((a, b) => a - b);
    select.innerHTML = steps.map((step) => `<option value="${step}" ${step === minutes ? "selected" : ""}>${step ? T.duration(step * 60) : "Aucun"}</option>`).join("");
    select.disabled = false;
  }).catch(() => {
    select.innerHTML = "<option>Temps d’écran désactivé</option>";
  });

  select.addEventListener("change", async () => {
    const minutes = Number(select.value);
    try {
      if (!minutes) {
        await T.request("screen-time", "budget.delete", { key: budgetKey(entry) });
        current = null;
        T.toast(`Le budget de ${entry.name} est retiré.`, "success");
        return;
      }
      const budget = {
        app: budgetKey(entry), minutes, metric: current?.metric || "active", action: current?.action || "notify",
        enabled: true, rules: budgetRules(entry, settings), name: entry.name,
      };
      await T.request("screen-time", "budget.save", { budget });
      current = budget;
      T.toast(`Budget de ${entry.name}${NB}: ${T.duration(minutes * 60)} par jour.`, "success");
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  const block = drawer.querySelector('[data-hk="game"]');
  ctx.request("shortcuts").catch(() => ({ games: {} })).then((shortcuts) => {
    const field = T.hotkeyField(block, { spec: entry.hotkey || "", status: shortcuts.games?.[entry.id] || {} }, {
      suspend: () => ctx.request("hotkey.suspend"),
      resume: () => ctx.request("hotkey.resume"),
    }, async (spec) => {
      try {
        const saved = await save({ ...entry, hotkey: spec || null });
        entry.hotkey = saved.hotkey;
        const fresh = await ctx.request("shortcuts");
        field.update(saved.hotkey || "", fresh.games?.[entry.id] || {}, { pop: true });
      } catch (error) {
        field.update(entry.hotkey || "", { error: error.message || String(error) });
      }
    });
  });
}

/* Les processus d'une fiche ont changé : son budget suit. */
async function syncBudget(entry, settings) {
  try {
    const result = await T.request("screen-time", "budgets");
    const budget = result.budgets.find((item) => item.app === budgetKey(entry));
    if (!budget) return;
    await T.request("screen-time", "budget.save", {
      budget: { app: budget.app, minutes: budget.minutes, metric: budget.metric, action: budget.action, enabled: budget.enabled, rules: budgetRules(entry, settings), name: entry.name },
    });
  } catch {
    // Temps d'écran désactivé : pas de budget à suivre.
  }
}
