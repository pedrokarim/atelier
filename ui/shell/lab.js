/* --- Laboratoire : chaque widget dans chacune de ses tailles ------------ */

/*
  Page de contrôle, absente du menu (route « lab ») : l'audit de mise en page
  y vérifie chaque combinaison de widget et de taille. « lab?module=<id> »
  ne montre que les widgets d'un module.
*/
function renderLab(page, moduleId) {
  page.innerHTML = pageHead("Laboratoire des widgets",
    "Chaque widget, dans chacune de ses tailles. Page de contrôle de la mise en page, absente du menu.");

  const labMounts = [];
  cleanups.push(() => labMounts.forEach((mount) => mount.destroy()));

  // Les orbes de chargement : `A.orb(état, taille)` ou `A.loading(texte, état)`.
  if (!moduleId) {
    const section = document.createElement("section");
    section.className = "lab-section";
    section.innerHTML = `<h2 class="lab-title">Orbes de chargement <span class="card-sub">A.orb(état, taille)</span></h2>
      <div class="lab-orbs">${Object.entries(A.ORB_STATES).map(([state, label]) => `
        <figure class="lab-orb">
          <div class="lab-orb-row">${A.orb(state, 64)}${A.orb(state, 20)}</div>
          <figcaption><strong>${A.escape(state)}</strong><span>${A.escape(label)}</span></figcaption>
        </figure>`).join("")}</div>`;
    page.appendChild(section);
  }

  for (const widget of A.widgets.values()) {
    if (moduleId && widget.module !== moduleId) continue;
    const section = document.createElement("section");
    section.className = "lab-section";
    section.innerHTML = `<h2 class="lab-title">${A.escape(widget.title)} <span class="card-sub">${A.escape(widget.id)}</span></h2><div class="board"></div>`;
    const board = section.querySelector(".board");
    for (const size of widget.sizes) {
      const instance = { id: `lab-${widget.id}-${size}`, widget: widget.id, size, settings: {} };
      const frame = widgetFrame(instance);
      board.appendChild(frame);
      labMounts.push(A.mountWidget(frame, instance));
    }
    page.appendChild(section);
  }
}
