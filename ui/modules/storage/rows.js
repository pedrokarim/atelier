/* --- Lignes qui partent ou arrivent ------------------------------------ */

const { collapse, grow } = M;

/* État de l'enregistrement dans l'en-tête, pour les réglages sans formulaire
   (dossiers de projets, projets ignorés). */
async function saving(root, work) {
  const node = root.querySelector(".save-state");
  const show = (kind, text) => {
    if (!node) return;
    node.dataset.kind = kind;
    node.innerHTML = `${kind === "ok" ? T.icon("check", 14) : kind === "error" ? T.icon("alert", 14) : ""}<span>${T.escape(text)}</span>`;
  };
  show("", "Enregistrement…");
  try {
    const result = await work();
    show("ok", "Enregistré");
    return result;
  } catch (error) {
    show("error", "Non enregistré");
    T.toast(sentence(error.message), "error");
    throw error;
  }
}

