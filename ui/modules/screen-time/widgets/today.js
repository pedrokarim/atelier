T.widget({
  id: "screen-time.today",
  module: MODULE,
  title: "Temps d’écran",
  description: "Le total du jour sur un cadran de 24 heures, comparé à votre moyenne.",
  icon: "clock",
  sizes: ["m", "s", "l", "w"],
  refresh: 10,
  events: ["screen-time.day-changed"],
  async render(el, ctx) {
    const day = await ctx.request("day");
    await ensureCatalog(ctx.request, day.catalogVersion);
    const state = ctx.state;
    const large = ctx.size === "l";
    const side = ctx.size === "m" || ctx.size === "w";

    if (!state.root) {
      el.innerHTML = `<div class="scr-wday${large ? " large" : ""}${side ? " side" : ""}">
        <div class="scr-dial-wrap"><div class="scr-dial">${dialSvg(large)}
          <div class="scr-dial-center"><div class="scr-dial-total"></div>${large ? '<div class="scr-dial-sub"></div>' : ""}</div>
        </div></div>
        ${side ? `<div class="scr-wday-side"><div class="scr-wday-delta"></div><div class="scr-chips${ctx.size === "m" ? " stacked" : ""}"></div></div>` : ""}
        ${large ? '<div class="scr-chips"></div>' : ""}
      </div>`;
      state.root = el.firstElementChild;
      state.total = el.querySelector(".scr-dial-total");
      state.sub = el.querySelector(".scr-dial-sub, .scr-wday-delta");
      state.chips = el.querySelector(".scr-chips");
      state.hours = [...el.querySelectorAll(".scr-dial-hour")];
      state.now = el.querySelector(".scr-dial-now");
      state.first = true;
      T.tip(el.querySelector(".scr-dial svg"), (event) => {
        const group = event.target.closest(".scr-dial-hour");
        if (!group || !state.day) return "";
        const hour = Number(group.dataset.hour);
        return `<div class="tooltip-title">${hourLabel(hour)}</div><div class="tooltip-row"><span class="grow">Temps d’écran</span><b>${state.day.hours[hour] ? T.duration(state.day.hours[hour]) : "–"}</b></div>`;
      });
    }
    state.day = day;
    headMeta(el, "Aujourd’hui");

    // Les arcs : longueur et opacité selon le temps de chaque heure.
    const values = [];
    state.hours.forEach((group, hour) => {
      const path = group.querySelector(".value");
      const ratio = Math.min(1, (day.hours[hour] || 0) / 3600);
      const a0 = hour * DIAL_STEP + DIAL_GAP;
      const full = (hour + 1) * DIAL_STEP - DIAL_GAP;
      if (!state.first) { path.style.strokeDasharray = ""; path.style.strokeDashoffset = ""; }
      path.setAttribute("d", ratio > 0 ? arc(a0, a0 + (full - a0) * Math.max(0.08, ratio), DIAL_R) : "");
      path.style.opacity = 0.35 + 0.65 * ratio;
      if (ratio > 0) values.push(path);
    });
    const angle = (nowSeconds() / 86400) * 360;

    // Le total roule depuis zéro jusqu'à la vraie valeur, à la première entrée.
    const setTotal = () => bigDuration(state.total, day.total);
    if (state.first) {
      state.first = false;
      bigDuration(state.total, 0);
      M.onEnter(el, () => {
        values.forEach((path, index) => M.draw(path, 500, 150 + index * 70));
        requestAnimationFrame(() => { state.now.style.transform = `rotate(${angle}deg)`; });
        setTimeout(setTotal, M.still() ? 0 : 200);
      });
    } else {
      state.now.style.transform = `rotate(${angle}deg)`;
      setTotal();
    }

    const delta = deltaHtml(day.total, day.average7);
    const paused = day.live && day.live.paused;
    if (state.sub) {
      state.sub.innerHTML = paused ? "Suivi suspendu" : delta ? `${delta} par rapport à votre moyenne` : day.total ? "Pas encore de moyenne pour comparer" : "Rien d’enregistré pour l’instant";
      state.sub.title = state.sub.textContent;
    }

    if (state.chips) {
      const count = ctx.size === "m" ? 2 : ctx.size === "w" ? 4 : 3;
      const top = day.apps.filter((app) => app.active > 0).slice(0, count);
      M.swap(state.chips, () => { state.chips.innerHTML = top.map(chipHtml).join(""); }, { enter: "fade" });
    }
  },
});

