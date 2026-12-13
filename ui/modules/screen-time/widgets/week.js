T.widget({
  id: "screen-time.week",
  module: MODULE,
  title: "Cette semaine",
  description: "Les sept derniers jours, et la moyenne quotidienne.",
  icon: "chart",
  sizes: ["m", "l", "w"],
  refresh: 60,
  events: ["screen-time.day-changed"],
  async render(el, ctx) {
    const range = await ctx.request("range", { days: 7 });
    const state = ctx.state;
    if (!state.root) {
      el.innerHTML = `<div class="scr-wweek">${range.days.map(() => '<div class="scr-wday-col"><div class="col"></div><span class="lbl"></span></div>').join("")}<div class="scr-wavg"></div></div>`;
      state.root = el.firstElementChild;
      state.days = [...el.querySelectorAll(".scr-wday-col")];
      state.avg = el.querySelector(".scr-wavg");
      T.tip(state.root, (event) => {
        const column = event.target.closest(".scr-wday-col");
        if (!column || !state.range) return "";
        const entry = state.range.days[state.days.indexOf(column)];
        return `<div class="tooltip-title">${T.capitalize(T.dateLabel(entry.date))}</div><div class="tooltip-row"><span class="grow">Temps d’écran</span><b>${entry.total ? T.duration(entry.total) : "–"}</b></div>`;
      });
    }
    state.range = range;
    headMeta(el, `moyenne ${T.duration(range.average)}, ${T.duration(range.total)} au total`);

    const max = Math.max(3600, range.average, ...range.days.map((entry) => entry.total)) / 0.92;
    const n = range.days.length;
    range.days.forEach((entry, index) => {
      const column = state.days[index];
      column.classList.toggle("today", index === n - 1);
      column.querySelector(".lbl").textContent = T.dateLabel(entry.date, "weekday");
    });
    const apply = () => {
      range.days.forEach((entry, index) => {
        const col = state.days[index].querySelector(".col");
        col.style.transitionDelay = state.shown ? "0ms" : `${index * 60}ms`;
        col.style.height = `${(entry.total / max) * 100}%`;
      });
      const ratio = range.average / max;
      // La moyenne : le trait en pointillé ; sa valeur est dans l'en-tête.
      state.avg.style.bottom = `calc(22px + (100% - 22px) * ${ratio})`;
      state.avg.style.opacity = range.average ? 1 : 0;
      state.shown = true;
    };
    if (state.shown) apply();
    else M.onEnter(el, () => requestAnimationFrame(apply));
  },
});

