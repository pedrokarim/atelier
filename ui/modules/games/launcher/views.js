/* --- Lanceur plein écran : les trois affichages ------------------------- */

/* Chaque affichage rend `{ select(animate) }` ; `view.ctx` porte l'état, la
   liste visible et la pose du fond. */

function listView(view) {
  const { state, list, root } = view;
  root.innerHTML = `<div class="gl-list-view">
    <div class="gl-list-col goo">
      <div class="goo-shapes"></div>
      <div class="goo-content">
        ${list.length ? '<span class="gl-hl" data-goo></span><div class="gl-act"></div>' : ""}
        ${list.map((entry) => `<div class="gl-row" data-id="${esc(entry.id)}">
          ${smallIconHtml(entry)}
          <b title="${esc(entry.name)}">${esc(entry.name)}</b>
          <small>${entry.favorite ? `<span class="gl-fav">${T.icon("star", 13)}</span>` : esc(entry.launcherName || "")}</small>
        </div>`).join("")}
        ${list.length ? "" : '<p class="gl-empty">Aucun jeu ne correspond.</p>'}
      </div>
    </div>
    <div class="gl-detail"></div>
  </div>`;
  hydrate(root);
  const column = root.querySelector(".gl-list-col");
  const goo = gooMirror(column);
  const highlight = root.querySelector(".gl-hl");
  const actions = root.querySelector(".gl-act");
  let timer = 0;

  function select(animate = true) {
    const row = root.querySelector(`.gl-row[data-id="${CSS.escape(state.selected || "")}"]`) || root.querySelector(".gl-row");
    if (!row) { view.backdrop(null); return; }
    state.selected = row.dataset.id;
    const entry = view.byId(state.selected);
    root.querySelectorAll(".gl-row").forEach((node) => node.classList.toggle("sel", node === row));
    const y = row.offsetTop;
    if (!animate) highlight.style.transition = actions.style.transition = "none";
    highlight.style.transform = `translateY(${y}px)`;
    actions.style.transform = `translateY(${y + 6}px)`;
    if (!animate) requestAnimationFrame(() => { highlight.style.transition = actions.style.transition = ""; });
    // Les boutons rentrent dans la goutte, puis en ressortent une fois la goutte posée.
    actions.classList.remove("out");
    clearTimeout(timer);
    timer = setTimeout(() => {
      actions.innerHTML = launchButtonsHtml(state, entry, { goo: true });
      requestAnimationFrame(() => actions.classList.add("out"));
    }, animate && !T.motion.still() ? 220 : 0);
    row.scrollIntoView({ block: "nearest", behavior: animate ? "smooth" : "auto" });
    view.backdrop(entry);
    const detail = root.querySelector(".gl-detail");
    detail.innerHTML = `${logoHtml(entry)}${statsHtml(state, entry)}${pathHtml(entry)}`;
    hydrate(detail);
    T.motion.stagger(detail.children, { step: 45, y: 12 });
  }

  return { select, destroy: () => { clearTimeout(timer); goo.stop(); } };
}

function gridView(view) {
  const { state, list, root } = view;
  root.innerHTML = `<div class="gl-grid-wrap">
    <div class="gl-grid-view"><div class="gl-grid">${list.map((entry) => `
      <button class="gl-card" type="button" data-id="${esc(entry.id)}">
        ${coverHtml(entry)}
        ${entry.favorite ? `<span class="gl-badge">${T.icon("star", 14)}</span>` : ""}
        <b title="${esc(entry.name)}">${esc(entry.name)}</b>
        <small>${hasLauncher(entry) ? `${launcherIconHtml(state, entry, "")}<span>${esc(entry.launcherName || "")}</span>` : "Sans launcher"}</small>
      </button>`).join("")}</div>
      ${list.length ? "" : '<p class="gl-empty">Aucun jeu ne correspond.</p>'}</div>
    <div class="gl-grid-bar"></div>
  </div>`;
  hydrate(root);
  T.motion.stagger(root.querySelectorAll(".gl-card"), { step: 18, y: 14 });

  function select(animate = true) {
    const card = root.querySelector(`.gl-card[data-id="${CSS.escape(state.selected || "")}"]`) || root.querySelector(".gl-card");
    if (!card) { view.backdrop(null); return; }
    state.selected = card.dataset.id;
    const entry = view.byId(state.selected);
    root.querySelectorAll(".gl-card").forEach((node) => node.classList.toggle("sel", node === card));
    card.scrollIntoView({ block: "nearest", behavior: animate ? "smooth" : "auto" });
    view.backdrop(entry);
    const week = state.time[entry.id]?.period?.total || 0;
    root.querySelector(".gl-grid-bar").innerHTML = `<span class="gl-name">${esc(entry.name)}</span><span class="gl-muted">${minutes(week)} cette semaine, ${esc(lowerFirst(lastPlayed(state.played[entry.id])))}</span><span class="gl-launch">${launchButtonsHtml(state, entry)}</span>`;
  }

  /* Colonnes de la grille : les flèches haut et bas sautent d'une rangée. */
  const columns = () => getComputedStyle(root.querySelector(".gl-grid")).gridTemplateColumns.split(" ").length;
  return { select, columns };
}

function carouselView(view) {
  const { state, list, root } = view;
  root.innerHTML = `<div class="gl-car-view"><div class="gl-car-text"></div>
    <div class="gl-car-row">${list.map((entry) => `<button class="gl-car-card" type="button" data-id="${esc(entry.id)}">${bannerHtml(entry)}
      <span class="gl-car-name">${entry.art?.icon ? artImg(entry.art.icon, "") : ""}<span>${esc(entry.name)}</span></span></button>`).join("")}</div>
    ${list.length ? "" : '<p class="gl-empty">Aucun jeu ne correspond.</p>'}</div>`;
  hydrate(root);

  function select() {
    const card = root.querySelector(`.gl-car-card[data-id="${CSS.escape(state.selected || "")}"]`) || root.querySelector(".gl-car-card");
    if (!card) { view.backdrop(null); return; }
    state.selected = card.dataset.id;
    const entry = view.byId(state.selected);
    root.querySelectorAll(".gl-car-card").forEach((node) => node.classList.toggle("sel", node === card));
    const row = root.querySelector(".gl-car-row");
    row.scrollLeft = Math.max(0, card.offsetLeft - row.clientWidth / 2 + 180);
    view.backdrop(entry);
    const text = root.querySelector(".gl-car-text");
    text.innerHTML = `${logoHtml(entry)}${statsHtml(state, entry)}<span class="gl-launch">${launchButtonsHtml(state, entry)}</span>`;
    hydrate(text);
    T.motion.stagger(text.children, { step: 50, y: 14 });
  }

  return { select };
}

const LAUNCHER_VIEWS = { list: listView, grid: gridView, carousel: carouselView };
