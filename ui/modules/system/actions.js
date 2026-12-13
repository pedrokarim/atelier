/* --- Actions ----------------------------------------------------------- */

/* Pendant une boîte de dialogue ou un menu, les listes ne bougent pas. */
function interacting() {
  return Boolean(document.querySelector(".backdrop, .popover"));
}

async function stopTargets(request, item, targets) {
  try {
    const result = await request("terminate", { targets });
    const name = displayName(item);
    T.toast(result.stopped > 1 ? `${result.stopped}${NB}processus de ${name} arrêtés.` : `${name} est arrêté.`, "success");
    if (result.errors.length) T.toast(sentence(result.errors[0]), "error");
    return true;
  } catch (error) {
    T.toast(sentence(error.message), "error");
    return false;
  }
}

async function closeWindows(request, item, entries) {
  let windows = 0;
  let failure = null;
  for (const entry of entries) {
    try {
      const result = await request("close", { target: { pid: entry.pid, started: entry.started } });
      windows += result.windows;
    } catch (error) {
      failure = error;
    }
  }
  if (windows) {
    T.toast(`${displayName(item)} a reçu la demande de fermeture. Elle peut vous proposer d’enregistrer.`, "success");
  } else if (failure) {
    T.toast(sentence(failure.message), "error");
  }
}

/*
  Confirme puis arrête. Une application qui a des fenêtres se voit d'abord
  proposer une fermeture polie, qui lui laisse le temps d'enregistrer.
*/
function confirmStop(request, item, options, done) {
  const targets = options.targets;
  const many = targets.length > 1;
  const name = displayName(item);
  const windowed = (options.windowed || []).length > 0;

  T.dialog({
    title: many ? `Arrêter les ${targets.length}${NB}processus de ${name}${NB}?` : `Arrêter ${name}${NB}?`,
    build(body) {
      body.innerHTML = `
        <div style="color:var(--text-2)">
          <p style="margin:0 0 8px">L’arrêt est immédiat${NB}: ${many ? "ces processus n’ont" : "le processus n’a"} pas l’occasion d’enregistrer, et ce qui ne l’était pas est perdu.</p>
          ${windowed ? "<p style=\"margin:0\">Pour laisser à l’application le temps d’enregistrer, demandez plutôt la fermeture de ses fenêtres.</p>" : ""}
        </div>
        ${item.path ? `<div class="sys-paths"><span class="sys-path" title="${esc(item.path)}">${esc(item.path)}</span></div>` : ""}`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      ...(windowed ? [{
        label: "Demander la fermeture",
        run: async (close) => { close(); await closeWindows(request, item, options.windowed); done(); },
      }] : []),
      {
        label: "Arrêter",
        danger: true,
        icon: "power",
        run: async (close) => { close(); await stopTargets(request, item, targets); done(); },
      },
    ],
  });
}

async function setIgnored(request, item, ignored) {
  try {
    await request("ignore", { key: item.key, ignored });
    T.toast(ignored
      ? `${displayName(item)} n’est plus signalée. Elle reste dans la liste des processus.`
      : `${displayName(item)} est de nouveau surveillée.`, "success");
  } catch (error) {
    T.toast(sentence(error.message), "error");
  }
}

async function reveal(request, item) {
  try {
    await request("reveal", { key: item.key });
  } catch (error) {
    T.toast(sentence(error.message), "error");
  }
}

