/* --- Raccourcis --------------------------------------------------------- */

function keysHtml(spec, { pop = false, down = [] } = {}) {
  if (!spec) return '<span class="sp-none">Aucun raccourci</span>';
  return spec.split("+").map((part, index) =>
    `<kbd class="sp-key${pop ? " pop" : ""}${down.includes(part) ? " down" : ""}" style="animation-delay:${index * 50}ms" title="${T.escape(part)}">${T.escape(part)}</kbd>`,
  ).join('<span class="sp-plus" aria-hidden="true">+</span>');
}

function hotkeyState(status, suspended) {
  if (suspended || status.suspended) return `<span class="sp-tone-muted">${T.icon("pause", 14)}Suspendu le temps de la saisie</span>`;
  if (status.refused && !status.active) return `<span class="sp-tone-bad">${T.icon("alert", 14)}Refusé par Windows</span>`;
  if (status.refused) return `<span class="sp-tone-warn">${T.icon("alert", 14)}Nouveau raccourci refusé, l’ancien reste actif</span>`;
  if (status.active) return `<span class="sp-tone-ok">${T.icon("check", 14)}Actif partout</span>`;
  return `<span class="sp-tone-muted">${T.icon("info", 14)}Désactivé</span>`;
}

/* Traduit `KeyboardEvent.code` vers les noms que la moitié Rust sait relire. */
function keyName(event) {
  const code = event.code || "";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  if (/^Numpad[0-9]$/.test(code)) return "Num" + code.slice(6);
  const named = {
    Space: "Space", Enter: "Enter", NumpadEnter: "Enter", Tab: "Tab",
    Backspace: "Backspace", Escape: "Escape", Insert: "Insert", Delete: "Delete",
    Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
    ArrowLeft: "Left", ArrowUp: "Up", ArrowRight: "Right", ArrowDown: "Down",
    Pause: "Pause", PrintScreen: "PrintScreen",
  };
  return named[code] || null;
}

const modifiersOf = (event) => [
  event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Win",
].filter(Boolean);

const CAPTURE_HINT = "Composez la combinaison. Échap annule, Suppr retire le raccourci.";

/*
  Un raccourci et sa capture. La capture démarre sur un clic, jamais sur le
  simple focus. Les raccourcis globaux sont suspendus pendant ce temps : sans
  cela, composer une combinaison existante lancerait une lecture au lieu
  d'être saisie. `onChange` reçoit la nouvelle combinaison.
*/
function hotkeyControl(block, { spec, status }, ctx, onChange) {
  const button = block.querySelector(".sp-capture");
  const stateNode = block.querySelector(".sp-hk-state");
  const errorNode = block.querySelector(".sp-hk-error");
  const hintNode = block.querySelector(".sp-hk-hint");
  let current = spec;
  let previous = spec;
  let capturing = false;

  function render({ held = [], pop = false } = {}) {
    if (capturing) {
      button.innerHTML = `<span class="sp-keys">${held.length
        ? `${keysHtml(held.join("+"), { down: held })}<span class="sp-plus" aria-hidden="true">+</span>`
        : '<span class="sp-prompt">Composez la combinaison…</span>'}</span>${T.icon("keyboard", 16)}`;
    } else {
      button.innerHTML = `<span class="sp-keys">${keysHtml(current, { pop: pop && !motion.still() })}</span>${T.icon("keyboard", 16)}`;
    }
    stateNode.innerHTML = hotkeyState(status, capturing);
    errorNode.textContent = !capturing && status.error ? T.sentence(status.error) : "";
  }

  function start() {
    if (capturing) return;
    capturing = true;
    previous = current;
    button.classList.add("capturing");
    button.classList.remove("invalid");
    hintNode.textContent = CAPTURE_HINT;
    render();
    ctx.request("hotkey.suspend").catch(() => {});
  }

  function stop(restore) {
    if (!capturing) return;
    capturing = false;
    if (restore) current = previous;
    button.classList.remove("capturing");
    hintNode.textContent = "";
    const changed = !restore && current !== previous;
    render({ pop: changed });
    ctx.request("hotkey.resume").catch(() => {});
    if (changed) onChange(current);
  }

  button.addEventListener("click", start);
  button.addEventListener("blur", () => stop(false));
  ctx.onCleanup(() => stop(true));

  button.addEventListener("keyup", (event) => {
    if (capturing) render({ held: modifiersOf(event) });
  });

  button.addEventListener("keydown", (event) => {
    if (!capturing) return;
    event.preventDefault();
    event.stopPropagation();

    // Échap rend la combinaison précédente : une capture lancée par erreur
    // ne doit rien coûter.
    if (event.key === "Escape") {
      stop(true);
      button.blur();
      return;
    }
    // Un modificateur seul ne forme pas encore un raccourci : il s'enfonce.
    if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) {
      render({ held: modifiersOf(event) });
      return;
    }

    const modifiers = modifiersOf(event);
    if ((event.key === "Delete" || event.key === "Backspace") && !modifiers.length) {
      current = "";
      stop(false);
      button.blur();
      return;
    }

    const name = keyName(event);
    if (!name) return;

    if (!modifiers.length) {
      button.classList.remove("invalid");
      void button.offsetWidth;
      button.classList.add("invalid");
      hintNode.textContent = `Ce raccourci serait actif partout, même en écrivant${NB}: ajoutez Ctrl, Alt, Shift ou Win.`;
      return;
    }

    current = [...modifiers, name].join("+");
    button.classList.remove("invalid");
    stop(false);
    button.blur();
  });

  render();

  return {
    get value() {
      return current;
    },
    /* Après l'enregistrement : la combinaison retenue et l'état de Windows. */
    update(nextSpec, nextStatus, { pop = false } = {}) {
      const moved = nextSpec !== current;
      current = nextSpec;
      status = nextStatus;
      button.classList.toggle("invalid", Boolean(nextStatus.refused) && !capturing);
      if (!capturing) render({ pop: pop || moved });
    },
    /* Le raccourci vient de servir : ses touches s'enfoncent l'une après l'autre. */
    press() {
      if (capturing || motion.still()) return;
      const keys = [...button.querySelectorAll(".sp-key")];
      keys.forEach((key, index) => setTimeout(() => key.classList.add("down"), index * 70));
      setTimeout(() => keys.forEach((key) => key.classList.remove("down")), 380 + keys.length * 70);
    },
  };
}

