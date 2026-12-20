/* --- Écran d'accueil : le set de modules -----------------------------------
   Au tout premier lancement (boot.onboarding), Atelier n'a démarré aucun
   module : cet écran, seul dans la fenêtre, propose les sets côte à côte.
   Depuis Réglages › Modules, le même écran dit ce qui s'allume et ce qui
   s'éteint. Le choix part par `welcome.choose`, puis Atelier relance.
   Les sets, leurs textes et leurs modules viennent de l'hôte (boot.sets) :
   un set de plus côté Rust apparaît ici sans rien changer. */

// Tous les modules, dans l'ordre de la barre latérale.
function welcomeModules() {
  const order = boot.catalog || [];
  return [...A.modules.values(), ...A.dormantModules.values()]
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

// Ce que le choix d'un set change par rapport aux modules qui tournent.
function setChanges(members) {
  const NB = A.NBSP;
  const running = new Set(boot.modules || []);
  const wanted = new Set(members);
  const names = (ids) => ids.map((id) => welcomeModules().find((module) => module.id === id)?.name || id).join(", ");
  const on = members.filter((id) => !running.has(id));
  const off = [...running].filter((id) => !wanted.has(id));
  if (!on.length && !off.length) return { same: true, text: "Ce sont déjà les modules actifs." };
  const parts = [];
  if (on.length) parts.push(`S’allument${NB}: ${names(on)}.`);
  if (off.length) parts.push(`S’éteignent${NB}: ${names(off)}.`);
  return { same: false, text: parts.join(" ") };
}

// Aperçu de l'accueil qu'un set donne : ses modules en vignettes, à leur
// couleur, de tailles variées comme sur la vraie grille. Illustration seule :
// les noms sont dans la liste en dessous.
const BOARD_SPANS = [[2, 2], [2, 1], [1, 1], [1, 1], [2, 1], [1, 1], [1, 1], [2, 1]];

function setBoard(members) {
  const tiles = members.map((module, index) => {
    const [columns, rows] = BOARD_SPANS[index % BOARD_SPANS.length];
    const style = `grid-column: span ${columns}; grid-row: span ${rows};${module.color ? ` --mod: var(--hue-${module.color});` : ""}`;
    return `<span class="welcome-tile" style="${style}">${A.icon(module.icon || "grid", rows > 1 ? 28 : 20)}</span>`;
  }).join("");
  // Places libres jusqu'au bout de la dernière rangée (deux au moins) : les
  // aperçus de deux sets gardent la même hauteur.
  const used = members.reduce((total, _, index) => {
    const [columns, rows] = BOARD_SPANS[index % BOARD_SPANS.length];
    return total + columns * rows;
  }, 0);
  const free = Math.max(12, Math.ceil(used / 6) * 6) - used;
  return `<div class="welcome-board" aria-hidden="true" data-slop-ignore>${tiles}${'<span class="welcome-tile free"></span>'.repeat(free)}</div>`;
}

// Atelier se présente au tout premier lancement : son logo, sa version.
function welcomeBrand() {
  const mark = document.querySelector(".brand-mark");
  return `<div class="welcome-brand">${mark ? mark.outerHTML : ""}<span><b>Atelier</b><span>Version ${A.escape(boot.version)}</span></span></div>`;
}

async function chooseSet(button, params) {
  const done = busyButton(button, "Redémarrage…");
  try {
    await A.request("core", "welcome.choose", params);
  } catch (error) {
    done();
    A.toast(`Choix non enregistré${A.NBSP}: ${error.message}`, "error");
  }
}

function renderWelcome(view) {
  const NB = A.NBSP;
  const first = Boolean(boot.onboarding);
  const sets = boot.sets || [];
  const setOf = (id) => sets.find((set) => set.id === id);
  const modules = welcomeModules();

  const block = (set) => {
    const change = first ? null : setChanges(set.modules);
    const members = modules.filter((module) => set.modules.includes(module.id));
    const items = members.map((module) => `
      <li${module.color ? ` style="--mod: var(--hue-${module.color})"` : ""}>${A.icon(module.icon || "grid", 18, 'class="welcome-icon"')}<span class="welcome-item"><span class="welcome-name">${A.escape(module.name)}</span><span class="welcome-desc">${A.escape(module.description || "")}</span></span></li>`).join("");
    return `
      <section class="welcome-set" aria-labelledby="set-${A.escape(set.id)}"${set.color ? ` style="--set: var(--hue-${set.color})"` : ""}>
        ${setBoard(members)}
        <h2 id="set-${A.escape(set.id)}">${A.escape(set.name)}</h2>
        <p class="welcome-text">${A.escape(set.summary)}</p>
        <div class="welcome-fold" id="fold-${A.escape(set.id)}"><ul class="welcome-modules">${items}</ul></div>
        <button class="welcome-more" type="button" aria-expanded="false" aria-controls="fold-${A.escape(set.id)}">${A.icon("chevronRight", 16, 'class="set-chevron"')}<span>Voir les ${members.length}${NB}modules</span></button>
        ${change ? `<p class="welcome-change">${A.escape(change.text)}</p>` : ""}
        <button class="btn btn-primary welcome-use" type="button" data-set="${A.escape(set.id)}" ${change?.same ? "disabled" : ""}>Utiliser le set ${A.escape(set.name)}</button>
      </section>`;
  };

  const base = setOf(boot.set) ? boot.set : sets[0]?.id;
  view.innerHTML = (first ? welcomeBrand() : "") + pageHead(first ? "Choisir un set de modules" : "Changer de set",
    `Un set précoche des modules. Tous restent disponibles dans Réglages${NB}› Modules, où chacun s’allume ou s’éteint.`) + `
    <div class="welcome${first ? " first" : ""}">
      <div class="welcome-sets">${sets.map(block).join("")}</div>
      <button class="btn btn-ghost" type="button" id="pickToggle" aria-expanded="false" aria-controls="pickFold">${A.icon("chevronRight", 16, 'class="set-chevron"')}Choisir les modules un par un</button>
      <div class="fold" id="pickFold"><div>
        <div class="set-list">
          <div class="set-row">
            <span class="set-text"><span class="set-title">Partir du set</span><span class="set-desc">Ses modules sont cochés${NB}; ajoutez ou retirez-en à la main.</span></span>
            <span class="set-control"><span class="segmented" role="group" aria-label="Set de départ">${sets.map((set) =>
              `<button type="button" data-base="${A.escape(set.id)}" aria-pressed="${set.id === base}">${A.escape(set.name)}</button>`).join("")}</span></span>
          </div>
          ${modules.map((module) => `
          <label class="set-row toggle">
            <span class="set-text"><span class="set-title">${A.escape(module.name)}</span><span class="set-desc">${A.escape(module.description || "")}</span></span>
            <input type="checkbox" data-pick="${A.escape(module.id)}" /><span class="track"><span class="thumb"></span></span>
          </label>`).join("")}
        </div>
        <div class="welcome-apply"><button class="btn btn-primary" type="button" id="pickApply">Activer ces modules</button></div>
      </div></div>
    </div>`;

  let chosenBase = base;
  const fill = (id) => {
    chosenBase = id;
    view.querySelectorAll("[data-base]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.base === id)));
    const members = setOf(id)?.modules || [];
    view.querySelectorAll("[data-pick]").forEach((box) => { box.checked = members.includes(box.dataset.pick); });
  };
  fill(base);

  // Chaque liste montre ses premiers modules sous un fondu ; le bouton la
  // déroule. Une liste assez courte pour tenir entière n'a ni fondu ni bouton.
  view.querySelectorAll(".welcome-set").forEach((card) => {
    const fold = card.querySelector(".welcome-fold");
    const more = card.querySelector(".welcome-more");
    const fits = () => fold.scrollHeight <= fold.clientHeight + 2;
    if (fits()) { fold.classList.add("whole"); more.hidden = true; return; }
    more.addEventListener("click", () => {
      const open = fold.classList.toggle("open");
      more.setAttribute("aria-expanded", String(open));
      more.querySelector("span").textContent = open ? "Réduire" : `Voir les ${fold.querySelectorAll("li").length}${NB}modules`;
    });
  });
  view.querySelectorAll("[data-set]").forEach((button) =>
    button.addEventListener("click", () => chooseSet(button, { set: button.dataset.set })));
  view.querySelectorAll("[data-base]").forEach((button) =>
    button.addEventListener("click", () => fill(button.dataset.base)));
  view.querySelector("#pickToggle").addEventListener("click", (event) => {
    const open = view.querySelector("#pickFold").classList.toggle("open");
    event.currentTarget.setAttribute("aria-expanded", String(open));
  });
  view.querySelector("#pickApply").addEventListener("click", (event) => {
    const picked = [...view.querySelectorAll("[data-pick]:checked")].map((box) => box.dataset.pick);
    chooseSet(event.currentTarget, { set: chosenBase, modules: picked });
  });
}
