/* --- Widget Jeux du bureau : les quatre formes --------------------------- */

/*
  Maquette validée : atelier-dev/prototypes/bureau.html. Chaque forme
  reçoit `(root, data)` et rend `destroy()` au besoin.
  - Étagère : jaquettes ; au survol, la jaquette s'ouvre sur la bannière ;
  - Vedette : la bannière du jeu choisi, une rangée de vignettes dessous ;
  - Colonne : une ligne par jeu, une goutte suit la souris ;
  - Tuiles : trois jeux, chacun sa carte.
*/

/* Ce qu'on dit d'un jeu sous son nom : le temps du jour, sinon la
   dernière partie, sinon ce qui le lance. */
function deskLine(data, entry) {
  const today = data.time[entry.id]?.today?.total || 0;
  if (today >= 60) return `${T.duration(today)} aujourd’hui`;
  const played = data.played[entry.id];
  if (played) return lastPlayed(played);
  return hasLauncher(entry) ? `Via ${entry.launcherName || targetLabel(entry.launcherPath)}` : "Sans launcher";
}

const deskLogo = (entry) => entry.art?.logo
  ? artImg(entry.art.logo, "gd-logo", ` alt="${esc(entry.name)}"`)
  : `<span class="gd-logo as-text">${esc(entry.name)}</span>`;

const deskLaunch = (data, entry) => `<span class="gd-go">${launchButtonsHtml(data, entry)}</span>`;

function shelfView(root, data) {
  const list = data.games;
  root.innerHTML = `<div class="gd-shelf gd-surface" data-hit data-drag>
    <div class="gd-shelf-row">${list.map((entry) => `
      <div class="gd-item" tabindex="0" data-id="${esc(entry.id)}">
        <span class="gd-item-cover">${coverHtml(entry)}</span>
        <span class="gd-item-banner">${bannerHtml(entry)}</span>
        <span class="gd-over">${deskLogo(entry)}<small>${esc(deskLine(data, entry))}</small>${deskLaunch(data, entry)}</span>
      </div>`).join("")}</div>
    <div class="gd-foot"><span><b>Mes jeux</b> ${list.length} installé${list.length > 1 ? "s" : ""}</span><button class="gd-link" type="button" data-open-launcher>${data.settings?.hotkey ? T.keyCaps(data.settings.hotkey) : ""}Tout voir</button></div>
  </div>`;
  const row = root.querySelector(".gd-shelf-row");
  const items = [...root.querySelectorAll(".gd-item")];
  const clipped = () => row.classList.toggle("clipped", row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
  const hot = (item) => {
    if (item?.classList.contains("hot")) return;
    items.forEach((candidate) => candidate.classList.toggle("hot", candidate === item));
    clearTimeout(row.reveal);
    // La largeur grandit en ressort : on fait défiler une fois l'ouverture finie,
    // pour que la jaquette ouverte reste entière, bouton compris.
    row.reveal = setTimeout(() => {
      if (item) {
        const left = item.offsetLeft - items[0].offsetLeft;
        const target = Math.min(left, Math.max(row.scrollLeft, left + item.offsetWidth - row.clientWidth));
        if (target !== row.scrollLeft) row.scrollTo({ left: target, behavior: "smooth" });
      }
      clipped();
    }, 580);
  };
  // La rangée qui défile passe sous une souris immobile : seul un vrai
  // mouvement change la jaquette ouverte.
  const pointer = { x: -1, y: -1 };
  for (const item of items) {
    item.addEventListener("pointermove", (event) => {
      if (event.clientX === pointer.x && event.clientY === pointer.y) return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      hot(item);
    });
    item.addEventListener("focus", () => hot(item));
  }
  root.querySelector(".gd-shelf").addEventListener("pointerleave", () => hot(null));
  row.addEventListener("scroll", clipped, { passive: true });
  requestAnimationFrame(clipped);
}

function featureView(root, data) {
  const list = data.games.slice(0, 6);
  root.innerHTML = `<div class="gd-feature gd-surface" data-hit data-drag>
    <div class="gd-hero">${list.map((entry, index) => `<div class="gd-layer${index ? "" : " on"}" data-layer="${esc(entry.id)}">${bannerHtml(entry)}</div>`).join("")}
      <div class="gd-hero-text"></div></div>
    <div class="gd-thumbs">${list.map((entry, index) => `<button class="gd-thumb" type="button" data-pick="${esc(entry.id)}" aria-current="${index === 0}" aria-label="${esc(entry.name)}">${bannerHtml(entry)}</button>`).join("")}</div>
  </div>`;
  const text = root.querySelector(".gd-hero-text");
  const pick = (id) => {
    const entry = list.find((candidate) => candidate.id === id);
    if (!entry) return;
    root.querySelectorAll(".gd-layer").forEach((layer) => layer.classList.toggle("on", layer.dataset.layer === id));
    root.querySelectorAll(".gd-thumb").forEach((thumb) => thumb.setAttribute("aria-current", String(thumb.dataset.pick === id)));
    const time = data.time[entry.id] || {};
    const week = time.period?.total || 0;
    const stats = week >= 60
      ? `<span><b>${minutes(time.today?.total || 0)}</b> aujourd’hui</span><span><b>${minutes(week)}</b> cette semaine</span>`
      : `<span>${esc(deskLine(data, entry))}</span>`;
    text.innerHTML = `${deskLogo(entry)}<div class="gd-stats">${stats}</div>${deskLaunch(data, entry)}`;
    hydrate(text);
    T.motion.stagger(text.children, { step: 50, y: 10 });
  };
  root.querySelectorAll(".gd-thumb").forEach((thumb) => thumb.addEventListener("pointerenter", () => pick(thumb.dataset.pick)));
  if (list[0]) pick(list[0].id);
}

function columnView(root, data) {
  const list = data.games.slice(0, 8);
  root.innerHTML = `<div class="gd-col gd-surface goo" data-hit>
    <div class="goo-shapes"></div>
    <div class="goo-content">
      <div class="gd-col-head" data-drag><b>Mes jeux</b><span>temps du jour</span></div>
      <div class="gd-col-list">
        <span class="gd-col-hl" data-goo data-goo-fade="1"></span>
        ${list.map((entry) => `<div class="gd-col-row" data-id="${esc(entry.id)}">
          <span class="gd-col-thumb">${smallIconHtml(entry)}</span>
          <span class="gd-col-name"><b>${esc(entry.name)}</b><small>${esc(deskLine(data, entry))}</small></span>
          <button class="gd-col-play" type="button" data-hit data-goo data-goo-fade="1" data-launch="${esc(entry.id)}" title="${esc(usesLauncher(entry) ? `Lancer via ${entry.launcherName || "le launcher"}` : "Lancer")}">${T.icon("play", 14)}</button>
        </div>`).join("")}
      </div>
    </div></div>`;
  const listBox = root.querySelector(".gd-col-list");
  const highlight = root.querySelector(".gd-col-hl");
  listBox.addEventListener("pointerover", (event) => {
    const row = event.target.closest(".gd-col-row");
    if (!row) return;
    highlight.style.transform = `translateY(${row.offsetTop}px)`;
    highlight.classList.add("on");
  });
  listBox.addEventListener("pointerleave", () => highlight.classList.remove("on"));
  return T.goo(root.querySelector(".gd-col")).stop;
}

function tileView(root, data) {
  const list = data.games.slice(0, 3);
  root.innerHTML = `<div class="gd-tiles">${list.map((entry) => `
    <div class="gd-tile" tabindex="0" data-hit data-drag>
      <span class="gd-tile-cover">${coverHtml(entry)}</span>
      <span class="gd-tile-banner">${bannerHtml(entry)}</span>
      <span class="gd-over">${deskLogo(entry)}<small>${esc(deskLine(data, entry))}</small>${deskLaunch(data, entry)}</span>
    </div>`).join("")}</div>`;
}

/* Taille de chaque forme : assez pour ce qui se déplie, et l'ombre. */
const SHELF_FORMS = {
  shelf: { view: shelfView, canvas: { width: 960, height: 300 } },
  feature: { view: featureView, canvas: { width: 660, height: 420 } },
  column: { view: columnView, canvas: { width: 420, height: 580 } },
  tile: { view: tileView, canvas: { width: 640, height: 320 } },
};
