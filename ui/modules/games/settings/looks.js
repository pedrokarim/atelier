/* --- Réglages : apparence du lanceur et des widgets --------------------- */

/* Les identifiants suivent les formes de `config.rs` (OVERLAY_FORMS…). */
const LOOKS = [
  {
    id: "overlay", title: "Lanceur plein écran", desc: "Un voile sur l’écran, la bibliothèque par-dessus.",
    opts: [
      ["list", "Liste", "La sélection glisse comme une goutte ; la bannière remplit l’écran."],
      ["grid", "Grille", "Toutes les jaquettes, filtres par launcher."],
      ["carousel", "Carrousel", "Une grande bannière, les cartes dessous."],
    ],
  },
  {
    id: "shelf", title: "Widget Jeux", desc: "Posé sur le bureau.", widget: "games.shelf",
    opts: [
      ["shelf", "Étagère", "Au survol, la jaquette s’ouvre sur la bannière."],
      ["feature", "Vedette", "La bannière du jeu choisi, les autres dessous."],
      ["column", "Colonne", "Une ligne par jeu, avec le temps du jour."],
      ["tile", "Tuiles", "Un jeu par widget, à épingler."],
    ],
  },
  {
    id: "media", title: "Widget Média", desc: "Toutes les sources audio en cours.", widget: "games.media",
    opts: [
      ["bar", "Barre", "La première source en grand, les autres en pastilles."],
      ["stack", "Pile", "Des cartes empilées qui s’écartent au survol."],
      ["disc", "Disque", "La pochette en rond, les sources autour."],
    ],
    extra: { field: "mediaOrder", label: "Ordre des sources", options: [["arrival", "Par ordre d’arrivée"], ["latest", "La dernière qui joue"]] },
  },
  {
    id: "island", title: "Île", desc: "Les raccourcis : jeux, son, réseau, capture, alimentation.", widget: "games.island",
    opts: [
      ["rail", "Rail", "Collé au bord ; les panneaux coulent du rail."],
      ["top", "Île du haut", "Une pastille qui s’ouvre au survol."],
      ["bubble", "Bulle", "Un bouton rond, les raccourcis en arc."],
    ],
    extra: { field: "islandSide", label: "Bord", options: [["left", "Gauche"], ["right", "Droite"]] },
  },
];

/* `pinned` : les widgets libres déjà posés sur le bureau. */
function looksHtml(settings, pinned) {
  return LOOKS.map((look) => `
    <div class="gm-look" data-look="${look.id}">
      <div class="gm-look-head"><div><b>${look.title}</b><small>${look.desc}</small></div>
        ${look.id === "overlay" ? `<button class="btn" type="button" data-open-launcher>${T.icon("external", 15)}Ouvrir le lanceur</button>` : ""}
        ${look.widget && T.deskWidgets.has(look.widget) ? `<label class="gm-look-pin toggle"><span>Sur le bureau</span><input type="checkbox" data-pin="${look.widget}" ${pinned.has(look.widget) ? "checked" : ""}><span class="track"><span class="thumb"></span></span></label>` : ""}</div>
      <div class="gm-look-opts" role="group" aria-label="${esc(look.title)}">${look.opts.map(([id, name, desc]) => `
        <button class="gm-look-opt" type="button" data-opt="${id}" aria-pressed="${settings[look.id] === id}">
          <span class="gm-shot" data-preview="${look.id}-${id}"><span>${esc(name)}</span></span><b>${esc(name)}</b><small>${esc(desc)}</small>
        </button>`).join("")}</div>
      ${look.id === "overlay" ? `<div class="gm-look-extra">${T.hotkeyFieldHtml("launcher", "Raccourci du lanceur", "Changer le raccourci du lanceur")}</div>` : ""}
      ${look.extra ? `<div class="gm-look-extra"><span>${look.extra.label}</span><div class="segmented" role="group" data-field="${look.extra.field}">${look.extra.options.map(([value, label]) =>
        `<button type="button" data-value="${value}" aria-pressed="${settings[look.extra.field] === value}">${label}</button>`).join("")}</div></div>` : ""}
    </div>`).join("");
}

/* Les aperçus sont des images gardées dans le programme, demandées une fois. */
function loadPreviews(box, ctx) {
  for (const shot of box.querySelectorAll("[data-preview]")) {
    ctx.request("look.preview", { id: shot.dataset.preview }).then((url) => {
      if (url) shot.innerHTML = `<img src="${url}" alt="">`;
    }).catch(() => {});
  }
}

/* Pose ou retire un widget libre ; sa fenêtre prend la taille de la forme
   choisie. */
async function pinDesk(widget, on, settings) {
  const layout = await T.request("core", "layout");
  const current = layout.desktop.filter((item) => item.widget === widget);
  if (!on) {
    for (const item of current) await T.request("core", "widget.unpin", { id: item.id });
    return;
  }
  if (current.length) return;
  const definition = T.deskWidgets.get(widget);
  await T.request("core", "widget.pin", { instance: { widget, size: "s", settings: {}, canvas: definition.canvas(settings) } });
}

function bindLooks(box, model) {
  box.addEventListener("change", async (event) => {
    const input = event.target.closest("[data-pin]");
    if (!input) return;
    try {
      await pinDesk(input.dataset.pin, input.checked, model.settings);
    } catch (error) {
      input.checked = !input.checked;
      T.toast(T.sentence(error.message || error), "error");
    }
  });
  box.addEventListener("click", async (event) => {
    const opt = event.target.closest(".gm-look-opt");
    const segment = event.target.closest(".segmented [data-value]");
    if (event.target.closest("[data-open-launcher]")) {
      T.request("core", "overlay.open", { id: "games.launcher" }).catch((error) => T.toast(T.sentence(error.message || error), "error"));
      return;
    }
    const change = opt ? { [opt.closest("[data-look]").dataset.look]: opt.dataset.opt }
      : segment ? { [segment.closest("[data-field]").dataset.field]: segment.dataset.value } : null;
    if (!change) return;
    const group = (opt || segment).parentElement;
    group.querySelectorAll("[aria-pressed]").forEach((node) => node.setAttribute("aria-pressed", String(node === (opt || segment))));
    try {
      await model.save(change);
    } catch (error) {
      T.toast(T.sentence(error.message || error), "error");
    }
  });
}
