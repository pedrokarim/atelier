T.widget({
  id: "system.clutter",
  module: MODULE,
  title: "Processus à traiter",
  description: "Les processus anormaux, avec de quoi les arrêter sur place.",
  icon: "gauge",
  sizes: ["m", "l"],
  refresh: 5,
  async render(el, ctx) {
    const data = await ctx.request("overview");
    await ensureCatalog();
    const now = Date.now();
    for (const [id, until] of armed) if (until < now) armed.delete(id);
    for (const [id, outcome] of outcomes) if (outcome.until < now) outcomes.delete(id);

    const suspects = data.suspects;
    const top = data.top[0];
    // Ne réécrit le widget que si ce qu'il montre a changé.
    const signature = JSON.stringify([
      suspects.map((suspect) => [suspect.id, suspect.reasons[0] && reasonInfo(suspect.reasons[0], suspect).short, displayName(suspect)]),
      [...armed.keys()], [...outcomes.entries()].map(([id, outcome]) => [id, outcome.short]),
      suspects.length ? null : top && [top.key, bytes(top.privateBytes)],
    ]);
    if (ctx.state.signature === signature && el.firstElementChild) return;
    const first = ctx.state.signature === undefined;
    ctx.state.signature = signature;

    if (!suspects.length) {
      el.innerHTML = `<div class="empty" style="padding:8px 0">${T.icon("check", 24)}<span>Rien d’anormal</span>
        ${top ? `<span class="name block" title="${esc(displayName(top))}" style="max-width:100%;min-width:0">La plus gourmande${NB}: ${esc(displayName(top))}, ${bytes(top.privateBytes)}</span>` : ""}</div>`;
      return;
    }

    let shown = [];
    const build = () => {
      shown = fitRows(el, suspects, (suspect) => {
        const reason = suspect.reasons[0];
        const info = reasonInfo(reason, suspect);
        const outcome = outcomes.get(suspect.id);
        let action = "";
        if (outcome) {
          action = `<span class="sys-done" title="${esc(outcome.text)}">${esc(outcome.short)}</span>`;
        } else if (!suspect.protected && suspect.targets.length) {
          action = armed.has(suspect.id)
            ? `<button class="btn btn-danger sys-mini" type="button" data-stop="${esc(suspect.id)}">Confirmer</button>`
            : `<button class="btn sys-mini" type="button" data-stop="${esc(suspect.id)}">Arrêter</button>`;
        }
        return `<div class="w-row" data-key="${esc(suspect.id)}">${appIcon(suspect)}
          <div class="sys-w-text">${nameSpan(suspect, "block")}<div class="sys-w-reason ${toneText(reason.tone)}" title="${esc(info.title)}">${esc(info.short)}</div></div>
          ${action || "<span></span>"}</div>`;
      }, { gap: 8, listClass: "sys-w-list" });
    };
    // Les lignes restantes glissent quand une autre arrive ou part.
    if (first) build();
    else M.swap(el, build);

    el.querySelectorAll(".w-row[data-key]").forEach((row) => {
      row.addEventListener("click", () => ctx.open("system/processes"));
    });
    el.querySelectorAll("[data-stop]").forEach((button) => button.addEventListener("click", async (event) => {
      event.stopPropagation();
      const suspect = shown.find((candidate) => candidate.id === button.dataset.stop);
      if (!suspect) return;
      if (!armed.has(suspect.id)) {
        armed.set(suspect.id, Date.now() + 4000);
        this.render(el, ctx);
        setTimeout(() => { if (armed.delete(suspect.id)) this.render(el, ctx); }, 4100);
        return;
      }
      armed.delete(suspect.id);
      try {
        const result = await ctx.request("terminate", { targets: suspect.targets });
        outcomes.set(suspect.id, { short: "Arrêté", text: `${result.stopped}${NB}processus arrêté${result.stopped > 1 ? "s" : ""}`, until: Date.now() + 6000 });
      } catch (error) {
        outcomes.set(suspect.id, { short: "Échec", text: sentence(error.message), until: Date.now() + 8000 });
      }
      this.render(el, ctx);
    }));
  },
});

