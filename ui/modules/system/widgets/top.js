T.widget({
  id: "system.top",
  module: MODULE,
  title: "Les plus gourmandes",
  description: "Les applications qui occupent le plus de mémoire, tous processus confondus.",
  icon: "memory",
  sizes: ["m", "l"],
  refresh: 5,
  async render(el, ctx) {
    const data = await ctx.request("overview");
    await ensureCatalog();
    const top = data.top.filter((group) => group.privateBytes > 0);
    if (!top.length) {
      ctx.state.keys = null;
      el.innerHTML = `<div class="empty">${T.icon("memory", 24)}<span>Aucune mesure disponible</span></div>`;
      return;
    }
    const max = Math.max(1, ...top.map((group) => group.privateBytes));
    const width = (group) => `${(group.privateBytes / max) * 100}%`;
    const keys = top.map((group) => group.key).join("\n");

    // Même classement : seules les valeurs et les barres bougent.
    if (ctx.state.keys === keys && el.querySelector(".w-row")) {
      el.querySelectorAll(".w-row[data-key]").forEach((row) => {
        const group = top.find((candidate) => candidate.key === row.dataset.key);
        if (!group) return;
        setValue(row.querySelector(".value"), group.privateBytes, bytes, 700);
        row.querySelector(".bar").style.width = width(group);
      });
      return;
    }
    const first = ctx.state.keys === undefined;
    ctx.state.keys = keys;
    const build = () => fitRows(el, top, (group) => `
      <div class="w-row" data-key="${esc(group.key)}" title="${esc(group.path || group.name)}">${appIcon(group)}${nameSpan(group)}<span class="value" data-value="${group.privateBytes}">${bytes(group.privateBytes)}</span>
      <span></span><div class="bar" style="width:${first ? 0 : width(group)}"></div></div>`,
    // Un classement s'arrête à ce qui tient, sans « et N autres ».
    { gap: ctx.size === "l" ? 12 : 8, more: false, listClass: "sys-w-list" });
    if (first) {
      build();
      // Au premier rendu, les barres se remplissent depuis zéro.
      void el.offsetWidth;
      el.querySelectorAll(".w-row[data-key]").forEach((row) => {
        const group = top.find((candidate) => candidate.key === row.dataset.key);
        row.querySelector(".bar").style.width = width(group);
      });
    } else {
      M.swap(el, build);
    }
    el.querySelectorAll(".w-row[data-key]").forEach((row) => row.addEventListener("click", () =>
      ctx.open("system/processes", { focus: row.dataset.key })));
  },
});
