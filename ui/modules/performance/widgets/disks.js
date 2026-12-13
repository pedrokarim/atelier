T.widget({
  id: "performance.disks",
  module: MODULE,
  title: "Disques",
  description: "La part du temps où chaque disque travaille, et ce qu’il lit ou écrit.",
  icon: "hardDrive",
  sizes: ["m", "s"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot || !snapshot.cpu) return waiting(el, ctx);
    const disks = [...(snapshot.disks || [])].sort((a, b) => b.active - a.active);
    if (!disks.length) return emptyWidget(el, ctx, "hardDrive", "Aucun disque mesuré");

    if (ctx.size === "s") {
      const busiest = disks[0];
      const state = mount(el, ctx, "s", `<div class="perf-w">
        <div class="perf-w-big"><span class="perf-num"></span><small>%</small></div>
        <div class="perf-w-sub"></div>
        <div class="perf-m-track"><i></i></div>
      </div>`);
      const root = state.root;
      rollTo(root.querySelector(".perf-num"), integer.format(busiest.active));
      setTone(root.querySelector(".perf-w-big"), levelTone(busiest.active, 60, 90));
      const sub = `Disque ${busiest.name}`;
      const subNode = root.querySelector(".perf-w-sub");
      subNode.textContent = sub;
      subNode.title = `${sub}${NB}: lecture ${rate(busiest.read)}, écriture ${rate(busiest.write)}`;
      root.querySelector(".perf-m-track > i").style.width = `${Math.min(100, busiest.active)}%`;
      return;
    }

    const state = mount(el, ctx, "m", '<div class="perf-w-fit"></div>');
    const names = disks.map((disk) => disk.name).sort().join("|");
    const height = el.clientHeight;
    if (state.names !== names || state.height !== height) {
      state.names = names;
      state.height = height;
      T.fitRows(state.root, disks, (disk) => `
        <div class="w-row" data-disk="${T.escape(disk.name)}">
          <span class="state ok">${T.icon("hardDrive", 16)}</span>
          <span class="name">Disque ${T.escape(disk.name)}</span>
          <span class="value"></span>
          <span></span><div class="bar" style="width:0"></div>
        </div>`, { gap: 12, more: false });
    }
    const list = state.root.querySelector(".w-list");
    const rows = [...list.children];
    // Le disque le plus occupé remonte en tête en glissant.
    motion.reorder(rows, () => disks.forEach((disk) => {
      const row = rows.find((node) => node.dataset.disk === disk.name);
      if (!row) return;
      row.title = `Disque ${disk.name}${NB}: lecture ${rate(disk.read)}, écriture ${rate(disk.write)}`;
      rollTo(row.querySelector(".value"), percent(disk.active));
      row.querySelector(".bar").style.width = `${Math.min(100, disk.active)}%`;
      list.append(row);
    }));
  },
});

