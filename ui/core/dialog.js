/* --- Boîtes de dialogue ------------------------------------------------ */

/*
  Ouvre une boîte de dialogue. `build(body, close)` remplit le corps ;
  `actions` : [{ label, primary, danger, ghost, run(close) }].
*/
function dialog({ title, subtitle, wide, build, actions = [] }) {
  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  backdrop.innerHTML = `
      <div class="modal${wide ? " wide" : ""}" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div class="modal-title">${escape(title)}</div>
          ${subtitle ? `<div class="modal-sub">${escape(subtitle)}</div>` : ""}
        </div>
        <div class="modal-body"></div>
        <div class="modal-actions"></div>
      </div>`;
  const body = backdrop.querySelector(".modal-body");
  const footer = backdrop.querySelector(".modal-actions");

  // Le dialogue s'efface là où il était ; l'action confirmée n'attend pas.
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    Promise.all([
      leave(backdrop.firstElementChild, "rise"),
      leave(backdrop, "fade"),
    ]).then(() => backdrop.remove());
  };
  const onKey = (event) => {
    if (event.key === "Escape") { event.stopPropagation(); close(); }
  };
  document.addEventListener("keydown", onKey, true);
  backdrop.addEventListener("mousedown", (event) => { if (event.target === backdrop) close(); });

  for (const action of actions) {
    if (action.spacer) {
      footer.insertAdjacentHTML("beforeend", '<div class="spacer"></div>');
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = `btn${action.primary ? " btn-primary" : ""}${action.danger ? " btn-danger" : ""}${action.ghost ? " btn-ghost" : ""}`;
    button.innerHTML = `${action.icon ? icon(action.icon, 15) : ""}${escape(action.label)}`;
    button.addEventListener("click", () => action.run ? action.run(close) : close());
    footer.appendChild(button);
  }
  if (!actions.length) footer.remove();

  if (build) build(body, close);
  document.body.appendChild(backdrop);
  const focusable = body.querySelector("input, select, button") || footer.querySelector(".btn-primary");
  if (focusable) focusable.focus();
  return close;
}

function confirm(title, body, label = "Confirmer", danger = true) {
  return new Promise((done) => {
    dialog({
      title,
      build: (root) => { root.innerHTML = `<div style="color:var(--text-2);white-space:pre-wrap">${escape(body)}</div>`; },
      actions: [
        { label: "Annuler", ghost: true, run: (close) => { close(); done(false); } },
        { label, primary: !danger, danger, run: (close) => { close(); done(true); } },
      ],
    });
  });
}
