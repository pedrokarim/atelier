/* --- Réglages ------------------------------------------------------------

   Maquette validée : atelier-dev/prototypes/reglages.html. Chaque réglage
   s'enregistre seul ; l'en-tête dit « Enregistrement… » puis « Enregistré »,
   et la coche se trace. Une section qui change se redessine seule : la page
   n'est jamais reconstruite, pour que ses interrupteurs et ses déplis
   gardent leur mouvement. */

const PALETTE_INFO = {
  atelier: { name: "Atelier", text: "Gris neutres et bleu, la palette d’origine." },
  ardoise: { name: "Ardoise", text: "Gris froids et sarcelle." },
  prune: { name: "Prune", text: "Papier chaud et prune." },
};
const ICON_SAMPLE = ["home", "chart", "target", "folder", "settings", "search", "activity", "speaker", "message", "package"];
const THEME_CHOICES = [["system", "Comme Windows"], ["light", "Clair"], ["dark", "Sombre"]];
const SETTINGS_SECTIONS = [
  ["appearance", "Apparence"],
  ["startup", "Démarrage"],
  ["desktop", "Widgets du bureau"],
  ["modules", "Modules"],
  ["updates", "Mises à jour"],
  ["install", "Installation"],
  ["data", "Données"],
  ["about", "À propos"],
];
/* Ce qu'Atelier reprend d'autres projets, en plus des jeux d'icônes. */
const LICENSES = [
  ["Geist", "SIL OFL 1.1, Vercel"],
  ["thinking-orbs 0.3.1", "MIT, Jakub Antalik"],
  ["bot-avatars", "MIT, Jakub Antalik"],
  ["border-beam", "MIT, Jakub Antalik"],
  ["Logos", "Claude, Anthropic et OpenAI sont des marques de leurs propriétaires, citées pour désigner leur service."],
];

/* Licence d'un jeu d'icônes ; l'auteur est nommé quand la licence l'exige (CC BY). */
function iconLicense(set) {
  const license = (set.license || "").replace(/^CC-BY-(\d)\.(\d)$/, "CC BY $1.$2");
  return license.startsWith("CC BY") && set.author ? `${license}, ${set.author}` : license;
}

/* Copie dans le presse-papiers. La page n'est pas un contexte sûr : l'API
   peut manquer, d'où le repli. */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}
// shortcut: copie posée par la page, pour l'assistant aussi ; à rapatrier dans le noyau (ui/core/) quand une fenêtre de widget en aura besoin.
A.copyText = copyText;

/* « Enregistrement… » pendant la requête, puis « Enregistré » et sa coche tracée. */
async function saving(task) {
  const show = (html, kind = "") => {
    const target = $("page").querySelector(".save-state");
    if (!target) return null;
    target.dataset.kind = kind;
    target.innerHTML = html;
    return target;
  };
  show("<span>Enregistrement…</span>");
  try {
    const result = await task;
    const target = show('<svg class="save-check" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg><span>Enregistré</span>', "ok");
    if (target) A.motion.draw(target.querySelector("path"), 380);
    return result;
  } catch (error) {
    show(`${A.icon("alert", 14)}<span>Non enregistré</span>`, "error");
    A.toast(A.sentence(error.message), "error");
    throw error;
  }
}

/* Un bouton occupé : son icône tourne, son texte dit ce qui se passe. */
function busyButton(button, text) {
  const before = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `${A.icon("refresh", 16, 'class="set-spin"')}${A.escape(text)}`;
  return () => { button.disabled = false; button.innerHTML = before; };
}

/* Le nouveau thème s'ouvre en cercle depuis le bouton cliqué (transition de vue). */
function revealTheme(dark, origin) {
  if (document.documentElement.dataset.theme === (dark ? "dark" : "light")) return;
  if (!origin || !document.startViewTransition || A.motion.still()) {
    A.setTheme(dark);
    return;
  }
  const box = origin.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const transition = document.startViewTransition({ update: () => A.setTheme(dark), types: ["theme"] });
  // Fenêtre cachée ou transition interrompue : `ready` est rejetée, le thème est déjà posé.
  transition.ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
    { duration: 560, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
  )).catch(() => {});
  transition.finished.catch(() => {});
}

function toggleRow(id, title, desc, checked, extra = "") {
  return `
    <label class="set-row toggle">
      <span class="set-text"><span class="set-title">${title}</span>${desc ? `<span class="set-desc">${desc}</span>` : ""}${extra}</span>
      <input type="checkbox" id="${id}" ${checked ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
    </label>`;
}
