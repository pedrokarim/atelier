/* --- Choix de l'application Edge (PWA) ---------------------------------- */

/* Liste les applications installées dans Edge, celle de Just Tools en
   premier ; `onPick` reçoit celle qu'on choisit. */
async function chooseEdgeApp(ctx, onPick) {
  const apps = await ctx.request("apps").catch(() => []);
  if (!apps.length) {
    T.toast(`Aucune application installée dans Edge. Ouvrez le site dans Edge, puis menu «${NB}…${NB}», Applications, «${NB}Installer ce site en tant qu’application${NB}».`, "error");
    return;
  }
  const isJustTools = (app) => Number(/just[ -]tools/i.test(`${app.name} ${app.url || ""}`));
  const ranked = [...apps].sort((a, b) => isJustTools(b) - isJustTools(a) || a.name.localeCompare(b.name, "fr"));
  T.dialog({
    title: "Applications installées dans Edge",
    subtitle: "Celle de Just Tools est proposée en premier.",
    build(body, close) {
      body.innerHTML = `<div class="sp-apps">${ranked.map((app, index) => `
        <button class="sp-app" type="button" data-index="${index}">
          <span class="sp-app-text">
            <span class="sp-app-name" title="${T.escape(app.name)}">${T.escape(app.name)}</span>
            <span class="sp-app-id" title="${T.escape(app.id)}">${T.escape(app.id)}</span>
          </span>
          <span class="sp-app-profile">${T.escape(app.profile)}</span>
        </button>`).join("")}</div>`;
      motion.stagger(body.querySelectorAll(".sp-app"), { step: 40 });
      body.querySelectorAll(".sp-app").forEach((node) => node.addEventListener("click", () => {
        close();
        onPick(ranked[Number(node.dataset.index)]);
      }));
    },
    actions: [{ label: "Annuler", ghost: true }],
  });
}
