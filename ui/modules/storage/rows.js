/* --- Lignes qui partent ou arrivent ------------------------------------ */

const { collapse, grow } = M;

/* État de l'enregistrement dans l'en-tête, pour les réglages sans formulaire
   (dossiers de projets, projets ignorés). */
async function saving(root, work) {
  const node = root.querySelector(".save-state");
  const show = (kind, text) => T.saveMark(node, kind, text);
  show("busy");
  try {
    const result = await work();
    show("ok");
    return result;
  } catch (error) {
    show("error", "Non enregistré");
    T.toast(sentence(error.message), "error");
    throw error;
  }
}

