/* --- Widgets ----------------------------------------------------------- */

T.widget({
  id: "storage.volumes",
  module: MODULE,
  title: "Espace disque",
  description: "La place libre sur chaque disque, et ce qui se vide sans perte.",
  icon: "hardDrive",
  sizes: ["m", "s"],
  refresh: 60,
  async render(el, ctx) {
    const { state } = ctx;
    const { volumes, reclaimable } = await ctx.request("volumes");
    if (!volumes.length) {
      state.key = null;
      el.innerHTML = `<div class="empty">${T.icon("hardDrive", 24)}Aucun disque</div>`;
      return;
    }
    const open = () => ctx.open("storage/overview");

    if (ctx.size === "s") {
      // Petit : la place libre du disque système, et sa barre.
      const volume = volumes.find((candidate) => candidate.system) || volumes[0];
      const parts = partsOf(volume, reclaimable);
      const first = state.key !== `s:${volume.root}`;
      if (first) {
        state.key = `s:${volume.root}`;
        const name = T.escape(volumeName(volume));
        el.innerHTML = `
          <div class="st-w st-w-small">
            <div class="w-hero" data-free></div>
            <div class="w-sub" title="${name}">libres sur ${T.escape(volume.root.slice(0, 2))}</div>
            ${barHtml(volume)}
          </div>`;
        el.firstElementChild.addEventListener("click", open);
        T.tip(el.querySelector(".st-bar"), (event) => {
          const part = event.target.closest(".st-part");
          return part && state.volume ? partTip(state.volume, partsOf(state.volume, state.reclaim), part.dataset.part) : "";
        });
      }
      state.volume = volume;
      state.reclaim = reclaimable;
      M.tween(el.querySelector("[data-free]"), volume.free, { format: bytesHtml, duration: 1000, from: first ? 0 : undefined });
      const bar = el.querySelector(".st-bar");
      if (first) requestAnimationFrame(() => requestAnimationFrame(() => setBar(bar, volume, parts)));
      else setBar(bar, volume, parts);
      return;
    }

    // Moyen : une barre empilée par disque, autant qu'il en tient, puis la légende.
    const withReclaim = volumes.some((volume) => partsOf(volume, reclaimable).reclaim > 0);
    const key = `m:${volumes.map((volume) => volume.root).join("|")}:${withReclaim}`;
    const first = state.key !== key;
    if (first) {
      state.key = key;
      el.innerHTML = `
        <div class="st-w">
          <div class="st-w-vols">${volumes.map((volume) => {
            const name = T.escape(volumeName(volume));
            return `
              <div class="st-w-vol" data-root="${T.escape(volume.root)}">
                <div class="st-w-top"><span class="st-w-name" title="${name}">${name}</span><span class="st-w-free" data-free></span></div>
                ${barHtml(volume)}
              </div>`;
          }).join("")}</div>
          <div class="st-legend">${legendHtml(withReclaim)}</div>
        </div>`;
      const box = el.firstElementChild;
      const list = box.querySelector(".st-w-vols");
      const legend = box.querySelector(".st-legend");
      // Autant de disques qu'il en tient ; la légende part en dernier.
      const overflowing = () => el.scrollHeight > el.clientHeight + 0.5;
      let hidden = 0;
      const note = () => {
        legend.querySelector(".st-w-more")?.remove();
        if (hidden) legend.insertAdjacentHTML("beforeend", `<span class="st-w-more">et ${hidden}${NB}autre${hidden > 1 ? "s" : ""}</span>`);
      };
      while (overflowing() && list.children.length > 1) {
        list.lastElementChild.remove();
        hidden += 1;
        note();
      }
      if (overflowing()) legend.remove();
      box.addEventListener("click", open);
      bindPartHighlight(list, box.querySelector(".st-legend") || document.createElement("div"));
      T.tip(list, (event) => {
        const part = event.target.closest(".st-part");
        const volume = part && state.volumes?.find((candidate) => candidate.root === part.closest(".st-w-vol").dataset.root);
        return volume ? partTip(volume, partsOf(volume, state.reclaim), part.dataset.part) : "";
      });
    }
    state.volumes = volumes;
    state.reclaim = reclaimable;
    const apply = () => volumes.forEach((volume, index) => {
      const row = el.querySelector(`.st-w-vol[data-root="${CSS.escape(volume.root)}"]`);
      if (!row) return;
      const free = row.querySelector("[data-free]");
      free.className = `st-w-free${volumeTone(volume) ? ` ${volumeTone(volume)}` : ""}`;
      M.tween(free, volume.free, { format: (value) => `${bytes(value)} libres`, duration: 1000, from: first ? 0 : undefined });
      setBar(row.querySelector(".st-bar"), volume, partsOf(volume, reclaimable), first ? index * 90 : 0);
    });
    if (first) requestAnimationFrame(() => requestAnimationFrame(apply));
    else apply();
  },
});

