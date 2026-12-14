/* --- Projets : ligne du tableau et fenêtres ---------------------------- */

/* La ligne d'un projet, la confirmation du nettoyage et l'ajout d'un
   dossier, appelés par la vue Projets (projects.js). */

/* Inactif depuis plus d'un mois. */
const IDLE_MS = 30 * 86400000;

function relativePath(project) {
  const root = project.root.replace(/\\$/, "");
  return project.path.toLowerCase().startsWith(`${root.toLowerCase()}\\`)
    ? project.path.slice(root.length + 1)
    : project.path;
}

const isIdle = (project) => Boolean(project.active) && Date.now() - project.active > IDLE_MS;

function projectRow(project) {
  const name = T.escape(project.name);
  const relative = relativePath(project);
  const arts = project.artifacts.map((artifact) => `<span class="st-art" title="${T.escape(artifact.path)}">${code(artifact.kind)}${bytes(artifact.bytes)}</span>`).join("");
  const when = project.active ? `<span class="st-when">${isIdle(project) ? "<b>inactif</b>, " : ""}modifié ${ago(project.active)}</span>` : "";
  return `
    <div class="st-row" data-path="${T.escape(project.path)}">
      ${checkbox(`aria-label="Sélectionner ${name}"`)}
      <div class="st-min">
        <div class="st-row-name" title="${name}">${name}</div>
        ${relative === project.name ? "" : `<span class="st-path" title="${T.escape(project.path)}">${T.escape(relative)}</span>`}
        <div class="st-arts">${arts}${when}</div>
      </div>
      <div class="st-row-size">${bytes(project.bytes)}</div>
      <button class="btn-icon" type="button" data-menu aria-label="Autres actions" aria-haspopup="menu" aria-expanded="false">${T.icon("more", 16)}</button>
    </div>`;
}

function confirmClean(request, chosen, done) {
  const paths = chosen.flatMap((project) => project.artifacts.map((artifact) => artifact.path));
  const total = chosen.reduce((sum, project) => sum + project.bytes, 0);
  const shown = paths.slice(0, 6);
  const many = paths.length > 1;
  const more = paths.length - shown.length;

  T.dialog({
    title: `Supprimer ${many ? `${paths.length}${NB}dossiers` : "ce dossier"} de build${NB}?`,
    build(body) {
      body.innerHTML = `
        <p style="margin:0 0 12px;color:var(--text-2)">${bytes(total)} seront libérés. ${many ? "Ils se recréent" : "Il se recrée"} à la prochaine installation ou compilation (${code("npm install")}, ${code("cargo build")}), qui sera plus longue que d’habitude.</p>
        ${shown.map((path) => `<span class="st-path" title="${T.escape(path)}">${T.escape(path)}</span>`).join("")}
        ${more ? `<div class="field-hint" style="margin-top:4px">et ${more}${NB}autre${more > 1 ? "s" : ""}</div>` : ""}`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Supprimer",
        danger: true,
        icon: "trash",
        run: async (close) => {
          close();
          try {
            const result = await request("projects.clean", { paths });
            T.toast(`${bytes(result.freed)} libérés.`, "success");
            if (result.errors.length) {
              T.toast(sentence(result.errors[0]) + (result.errors.length > 1 ? ` (${result.errors.length}${NB}dossiers concernés)` : ""), "error");
            }
          } catch (error) {
            T.toast(sentence(error.message), "error");
          }
          done();
        },
      },
    ],
  });
}

function addRoot(request, roots, done) {
  T.dialog({
    title: "Ajouter un dossier de projets",
    build(body) {
      body.innerHTML = `
        <div class="field" style="margin:0">
          <label class="field-label" for="root-path">Dossier</label>
          <input class="input" id="root-path" placeholder="D:\\dev" spellcheck="false" autocomplete="off" />
          <div class="field-hint">Collez son chemin depuis l’Explorateur. La recherche descend jusqu’à 8${NB}niveaux.</div>
        </div>`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Ajouter",
        primary: true,
        run: async (close) => {
          const input = document.querySelector("#root-path");
          const value = input.value.trim().replace(/^"|"$/g, "");
          if (!value) {
            input.classList.add("invalid");
            return;
          }
          if (roots.some((root) => samePath(root.replace(/\\$/, ""), value.replace(/\\$/, "")))) {
            input.classList.add("invalid");
            T.toast("Ce dossier est déjà dans la liste.", "info");
            return;
          }
          try {
            await done([...roots, value]);
            close();
          } catch {
            input.classList.add("invalid");
          }
        },
      },
    ],
  });
}
