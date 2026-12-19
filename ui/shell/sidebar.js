/* --- Statut des modules dans la barre latérale -------------------------- */

function mountSidebarStatus() {
  const root = $("sidebarStatus");
  const providers = [...A.modules.values()].filter((module) => module.sidebar);
  if (!providers.length) return;
  const provider = providers[0];
  const ctx = {
    request: (method, args) => A.request(provider.id, method, args),
    navigate: (route, args) => navigate(moduleRoute(provider.id, route), args),
  };
  // Barre repliée : seule l'icône marquée `data-side-icon` reste visible, la
  // carte entière sort en infobulle au survol.
  const syncIcon = () => {
    const icon = root.querySelector("[data-side-icon]");
    $("statusIcon").replaceChildren(...(icon ? [icon.cloneNode(true)] : []));
  };
  const render = () => provider.sidebar.render(root, ctx).then(syncIcon, () => { root.innerHTML = ""; syncIcon(); });
  render();
  setInterval(render, (provider.sidebar.refresh || 10) * 1000);
}

/* Réglages › Modules : chaque module s'active ou se désactive. Le choix
   s'applique au prochain démarrage (aucun fil de fond n'est arrêté en
   route) : une ligne se déplie pour relancer Atelier. */
let modulesChanged = false;

function renderModules(root) {
  const NB = A.NBSP;
  const order = [...(boot.modules || []), ...(boot.disabled || [])];
  const all = [...A.modules.values(), ...A.dormantModules.values()]
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const wanted = new Set(root.dataset.disabled ? JSON.parse(root.dataset.disabled) : boot.disabled || []);
  const nameOf = (id) => (A.modules.get(id) || A.dormantModules.get(id))?.name || id;
  const setName = (boot.sets || []).find((set) => set.id === boot.set)?.name || boot.set;
  root.innerHTML = `
    <div class="set-row">
      <span class="set-text"><span class="set-title">Set ${A.escape(setName)}</span><span class="set-desc">Le point de départ choisi au premier lancement. Chaque module s’allume ou s’éteint ci-dessous, qu’il soit dans le set ou non.</span></span>
      <span class="set-control"><button class="btn" type="button" id="changeSet">Changer de set</button></span>
    </div>` + all.map((module) => {
    const count = [...A.widgets.values()].filter((widget) => widget.module === module.id).length;
    const style = module.color ? ` style="--mod: var(--hue-${module.color})"` : "";
    return `<label class="set-row toggle"${style}>
      ${A.icon(module.icon || "grid", 20, 'class="set-mark"')}
      <span class="set-text">
        <span class="set-title">${A.escape(module.name)}</span>
        <span class="set-desc">${A.escape(module.description || "")}${count ? `${A.sep}${count}${NB}widget${count > 1 ? "s" : ""}` : ""}</span>
      </span>
      <input type="checkbox" data-module="${A.escape(module.id)}" ${wanted.has(module.id) ? "" : "checked"} /><span class="track"><span class="thumb"></span></span>
    </label>`;
  }).join("") + A.failures.map((failure) => `
    <div class="set-row">
      ${A.icon("alert", 20, 'class="set-mark set-error"')}
      <span class="set-text"><span class="set-title set-error">Module «${NB}${A.escape(nameOf(failure.id))}${NB}» en échec</span><span class="set-desc">${A.escape(A.sentence(failure.message))}</span></span>
    </div>`).join("") + `
    <div class="fold${modulesChanged ? " open" : ""}" id="restartRow"><div>
      <div class="set-row">
        <span class="set-text"><span class="set-title">Redémarrage nécessaire</span><span class="set-desc">Les changements s’appliquent au prochain démarrage d’Atelier.</span></span>
        <span class="set-control"><button class="btn btn-primary" type="button" id="restart">${A.icon("refresh", 16)}Redémarrer Atelier</button></span>
      </div>
    </div></div>`;

  root.querySelectorAll("[data-module]").forEach((box) => box.addEventListener("change", async () => {
    try {
      const result = await saving(A.request("core", "modules.set", { id: box.dataset.module, enabled: box.checked }));
      root.dataset.disabled = JSON.stringify(result.disabled);
      modulesChanged = JSON.stringify(result.disabled) !== JSON.stringify([...(boot.disabled || [])].sort());
      root.querySelector("#restartRow").classList.toggle("open", modulesChanged);
    } catch {
      box.checked = !box.checked;
    }
  }));
  root.querySelector("#changeSet").addEventListener("click", () => navigate("welcome"));
  root.querySelector("#restart").addEventListener("click", async (event) => {
    const done = busyButton(event.currentTarget, "Redémarrage…");
    try {
      await A.request("core", "restart");
    } catch (error) {
      done();
      A.toast(`Relance impossible${NB}: ${error.message}`, "error");
    }
  });
}

/* --- Barre latérale repliable et infobulles ----------------------------- */

const compact = () => document.documentElement.dataset.sidebar === "compact";

function setCompact(value) {
  hideSideTip();
  A.motion.transition(() => {
    document.documentElement.dataset.sidebar = value ? "compact" : "full";
    updateToggle();
  }, ["sidebar"]);
  A.request("core", "appearance.set", { compactSidebar: value }).catch(() => {});
}

function updateToggle() {
  const label = compact() ? "Déplier la barre latérale" : "Replier la barre latérale";
  const toggle = $("sidebarToggle");
  toggle.innerHTML = A.icon("sidebar", 18);
  toggle.setAttribute("aria-label", label);
  toggle.title = label;
  toggle.setAttribute("aria-expanded", String(!compact()));
}

const sideTip = $("sideTip");

function showSideTip(target, html, wide) {
  sideTip.innerHTML = html;
  sideTip.classList.toggle("wide", Boolean(wide));
  const side = $("sidebar").getBoundingClientRect();
  const box = target.getBoundingClientRect();
  sideTip.style.left = `${side.right + 8}px`;
  const height = sideTip.offsetHeight;
  const top = Math.min(Math.max(8, box.top + box.height / 2 - height / 2), window.innerHeight - height - 8);
  sideTip.style.top = `${top}px`;
  sideTip.classList.add("shown");
}

function hideSideTip() {
  clearTimeout(tipTimer);
  sideTip.classList.remove("shown");
}

// Repliée, chaque entrée donne son nom au survol ou au clavier ; le logo
// donne la version ; l'icône d'état donne la carte entière.
function tipFor(element) {
  if (!compact()) return null;
  if (element.id === "brand") return { html: `<div>Atelier</div><div class="tip-sub">Version ${A.escape(boot.version)}</div>` };
  if (element.id === "statusIcon") return { html: $("sidebarStatus").innerHTML, wide: true };
  if (element.dataset.tip) return { html: A.escape(element.dataset.tip) };
  return null;
}

// Au premier survol, 300 ms avant l'infobulle, pour qu'elle ne surgisse pas
// à chaque passage de la souris ; aucune attente au clavier, ni quand une
// infobulle est déjà là.
let tipTimer = 0;
for (const type of ["mouseover", "focusin"]) {
  $("sidebar").addEventListener(type, (event) => {
    const element = event.target.closest("[data-tip], #brand, #statusIcon");
    const tip = element && tipFor(element);
    clearTimeout(tipTimer);
    if (!tip) return hideSideTip();
    const delay = type === "focusin" || sideTip.classList.contains("shown") ? 0 : 300;
    tipTimer = setTimeout(() => showSideTip(element, tip.html, tip.wide), delay);
  });
}
$("sidebar").addEventListener("mouseleave", hideSideTip);
$("sidebar").addEventListener("focusout", hideSideTip);
$("sideScroll").addEventListener("scroll", hideSideTip, { passive: true });

// Filets entre les étages : visibles seulement quand du contenu passe dessous.
function updateEdges() {
  const list = $("sideScroll");
  $("sidebar").classList.toggle("above", list.scrollTop > 0);
  $("sidebar").classList.toggle("below", list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  $("titlebar").classList.toggle("above", $("scroll").scrollTop > 0);
}
$("sideScroll").addEventListener("scroll", updateEdges, { passive: true });
$("scroll").addEventListener("scroll", updateEdges, { passive: true });
new ResizeObserver(updateEdges).observe($("sideScroll"));
