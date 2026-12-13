T.widget({
  id: "screen-time.budgets",
  module: MODULE,
  title: "Budgets du jour",
  description: "Où en est chaque budget : temps utilisé et temps restant.",
  icon: "target",
  sizes: ["m", "l", "s"],
  refresh: 10,
  async render(el, ctx) {
    const result = await ctx.request("budgets");
    await ensureCatalog(ctx.request, result.catalogVersion);
    nameGroups(result.budgets);
    const state = ctx.state;
    const rank = { over: 0, soon: 1, ok: 2 };
    const budgets = result.budgets
      .filter((budget) => budget.enabled)
      .sort((a, b) => rank[a.state] - rank[b.state] || b.used / b.limit - a.used / a.limit);

    if (!budgets.length) {
      state.mode = "empty";
      el.innerHTML = `<div class="empty" style="padding:8px 0">${T.icon("target", 24)}Aucun budget actif<button class="btn" type="button" style="margin-top:4px" id="create">Créer un budget</button></div>`;
      el.querySelector("#create").addEventListener("click", () => ctx.open("screen-time/budgets"));
      return;
    }

    const columns = ctx.size === "m" ? 2 : 1;
    if (state.mode !== "list") {
      state.mode = "list";
      el.innerHTML = `<div class="scr-wbudgets" style="--scr-cols:${columns}"></div>`;
      state.list = el.firstElementChild;
      state.rows = new Map();
    }
    // Autant d'anneaux que la place en accueille (40 px, 12 d'écart) ; le dernier cède sa place à « et N autres ».
    const rows = Math.max(1, Math.floor((bodyHeight(el, ctx.size) + 12) / 52));
    const capacity = rows * columns;
    const shown = budgets.length > capacity ? budgets.slice(0, capacity - 1) : budgets;
    const rest = budgets.length - shown.length;
    const C = 2 * Math.PI * 16;

    const wanted = new Set(shown.map((budget) => budget.app));
    const before = [...state.list.querySelectorAll(".scr-wb")];
    const entering = [];
    M.reorder(before.filter((row) => wanted.has(row.dataset.key)), () => {
      for (const row of before) if (!wanted.has(row.dataset.key)) { row.remove(); state.rows.delete(row.dataset.key); }
      for (const budget of shown) {
        let row = state.rows.get(budget.app);
        if (!row) {
          state.list.insertAdjacentHTML("beforeend", `<div class="scr-wb" data-key="${T.escape(budget.app)}">
            <svg class="scr-wb-ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="bg" cx="20" cy="20" r="16" /><circle class="fg" cx="20" cy="20" r="16" stroke-dasharray="${C}" stroke-dashoffset="${C}" /></svg>
            <div class="scr-wb-text">${nameSpan(budget.app, "scr-wb-name")}<div class="scr-wb-sub"></div></div>
          </div>`);
          row = state.list.lastElementChild;
          state.rows.set(budget.app, row);
          entering.push(row);
        }
        state.list.appendChild(row);
      }
    });
    let more = state.list.querySelector(".scr-wb-more");
    if (rest > 0) {
      if (!more) {
        more = document.createElement("div");
        more.className = "scr-wb-more";
      }
      more.textContent = `et ${rest}${NB}autre${rest > 1 ? "s" : ""}`;
      state.list.appendChild(more);
    } else if (more) more.remove();

    for (const budget of shown) {
      const row = state.rows.get(budget.app);
      row.classList.remove("ok", "soon", "over");
      row.classList.add(budget.state);
      const sub = budget.state === "over"
        ? `dépassé de ${T.duration(budget.used - budget.limit)}`
        : budget.state === "soon"
          ? `reste ${T.duration(budget.limit - budget.used)}`
          : `${T.duration(budget.used)} sur ${T.duration(budget.limit)}`;
      const subNode = row.querySelector(".scr-wb-sub");
      subNode.textContent = sub;
      subNode.title = `${T.duration(budget.used)} sur ${T.duration(budget.limit)}, ${{ ok: "dans le budget", soon: "bientôt atteint", over: "dépassé" }[budget.state]}`;
      row.querySelector(".fg").dataset.ratio = Math.min(1, budget.used / Math.max(1, budget.limit));
    }
    // Les anneaux se remplissent l'un après l'autre à la première entrée.
    const fill = (stagger) => [...state.rows.values()].forEach((row, index) => {
      const ring = row.querySelector(".fg");
      const go = () => { ring.style.strokeDashoffset = C * (1 - Number(ring.dataset.ratio)); };
      if (stagger && !M.still()) setTimeout(go, index * 120); else go();
    });
    if (state.ready) {
      fill(false);
      M.stagger(entering, { step: 40 });
    } else {
      state.ready = true;
      M.onEnter(el, () => requestAnimationFrame(() => fill(true)));
    }
  },
});
