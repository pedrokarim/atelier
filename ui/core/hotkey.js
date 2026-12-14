/* --- Raccourcis clavier globaux ----------------------------------------- */

/* Les touches d'une combinaison (« Ctrl+Alt+G »), dessinées en touches. */
function keysHtml(spec, { pop = false, down = [] } = {}) {
  if (!spec) return '<span class="hk-none">Aucun raccourci</span>';
  return spec.split("+").map((part, index) =>
    `<kbd class="hk-key${pop ? " pop" : ""}${down.includes(part) ? " down" : ""}" style="animation-delay:${index * 50}ms" title="${escape(part)}">${escape(part)}</kbd>`,
  ).join('<span class="hk-plus" aria-hidden="true">+</span>');
}

function hotkeyState(status, suspended) {
  if (suspended || status.suspended) return `<span class="hk-muted">${icon("pause", 14)}Suspendu le temps de la saisie</span>`;
  if (status.refused && !status.active) return `<span class="hk-bad">${icon("alert", 14)}Refusé par Windows</span>`;
  if (status.refused) return `<span class="hk-warn">${icon("alert", 14)}Nouveau raccourci refusé, l’ancien reste actif</span>`;
  if (status.active) return `<span class="hk-ok">${icon("check", 14)}Actif partout</span>`;
  return `<span class="hk-muted">${icon("info", 14)}Désactivé</span>`;
}

/* Traduit `KeyboardEvent.code` vers les noms que `hotkey::parse` sait relire. */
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

/* Le bloc d'un raccourci : titre, bouton de capture, état, erreur, aide. */
function hotkeyFieldHtml(id, title, label) {
  return `
    <div class="hk" data-hk="${escape(id)}">
      ${title ? `<div class="hk-title">${title}</div>` : ""}
      <button class="hk-capture" type="button" aria-label="${escape(label)}"></button>
      <div class="hk-state" aria-live="polite"></div>
      <div class="hk-error"></div>
      <div class="hk-hint"></div>
    </div>`;
}

/*
  Un raccourci et sa capture, dans un bloc de `hotkeyFieldHtml`. La capture
  démarre sur un clic, jamais sur le simple focus. Les raccourcis globaux du
  module sont suspendus pendant ce temps (`suspend`, `resume`) : sans cela,
  composer une combinaison existante la déclencherait au lieu d'être saisie.
  `onChange` reçoit la nouvelle combinaison.
*/
function hotkeyField(block, { spec, status = {} }, { suspend, resume, onCleanup }, onChange) {
  const button = block.querySelector(".hk-capture");
  const stateNode = block.querySelector(".hk-state");
  const errorNode = block.querySelector(".hk-error");
  const hintNode = block.querySelector(".hk-hint");
  let current = spec;
  let previous = spec;
  let capturing = false;

  function render({ held = [], pop = false } = {}) {
    if (capturing) {
      button.innerHTML = `<span class="hk-keys">${held.length
        ? `${keysHtml(held.join("+"), { down: held })}<span class="hk-plus" aria-hidden="true">+</span>`
        : '<span class="hk-prompt">Composez la combinaison…</span>'}</span>${icon("keyboard", 16)}`;
    } else {
      button.innerHTML = `<span class="hk-keys">${keysHtml(current, { pop: pop && !still() })}</span>${icon("keyboard", 16)}`;
    }
    stateNode.innerHTML = hotkeyState(status, capturing);
    errorNode.textContent = !capturing && status.error ? sentence(status.error) : "";
  }

  function start() {
    if (capturing) return;
    capturing = true;
    previous = current;
    button.classList.add("capturing");
    button.classList.remove("invalid");
    hintNode.textContent = CAPTURE_HINT;
    render();
    Promise.resolve(suspend && suspend()).catch(() => {});
  }

  function stop(restore) {
    if (!capturing) return;
    capturing = false;
    if (restore) current = previous;
    button.classList.remove("capturing");
    hintNode.textContent = "";
    const changed = !restore && current !== previous;
    render({ pop: changed });
    Promise.resolve(resume && resume()).catch(() => {});
    if (changed) onChange(current);
  }

  button.addEventListener("click", start);
  button.addEventListener("blur", () => stop(false));
  if (onCleanup) onCleanup(() => stop(true));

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
      hintNode.textContent = `Ce raccourci serait actif partout, même en écrivant${NBSP}: ajoutez Ctrl, Alt, Shift ou Win.`;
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
      status = nextStatus || {};
      button.classList.toggle("invalid", Boolean(status.refused) && !capturing);
      if (!capturing) render({ pop: pop || moved });
    },
    /* Le raccourci vient de servir : ses touches s'enfoncent l'une après l'autre. */
    press() {
      if (capturing || still()) return;
      const keys = [...button.querySelectorAll(".hk-key")];
      keys.forEach((key, index) => setTimeout(() => key.classList.add("down"), index * 70));
      setTimeout(() => keys.forEach((key) => key.classList.remove("down")), 380 + keys.length * 70);
    },
  };
}

/* --- Rappels de raccourcis ---------------------------------------------
   Une touche de clavier en relief, son symbole dessus. `keyCaps` prend
   « Shift+Enter » (touches pressées ensemble), « ArrowUp ArrowDown »
   (au choix, côte à côte) ou « arrows » (les quatre flèches en T inversé).
   `keyHint` ajoute ce que fait la touche ; `keyHints` enfonce les touches
   dessinées quand on presse les vraies, et rend chaque rappel cliquable. */

const KEY_GLYPHS = {
  ArrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  ArrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  ArrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  ArrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  Enter: '<path d="M19 5v6a3 3 0 0 1-3 3H6M10 10l-4 4 4 4"/>',
  Shift: '<path d="M12 4 4 12h4.5v7h7v-7H20z"/>',
};
const KEY_NAMES = {
  ArrowUp: "Flèche haut", ArrowDown: "Flèche bas", ArrowLeft: "Flèche gauche", ArrowRight: "Flèche droite",
  Enter: "Entrée", Shift: "Maj", Escape: "Échap", Control: "Ctrl", Space: "Espace",
};
const KEY_TEXT = { Shift: "Maj", Escape: "Échap", Control: "Ctrl", Space: "Espace" };

/* Le nom d'une touche tel que les rappels l'écrivent (« f » devient « F »). */
function capKey(key) {
  if (key === "Control") return "Ctrl";
  return key.length === 1 ? key.toUpperCase() : key;
}

function keyCap(key) {
  const glyph = KEY_GLYPHS[key] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${KEY_GLYPHS[key]}</svg>` : "";
  const text = key.startsWith("Arrow") || key === "Enter" ? "" : escape(KEY_TEXT[key] || key);
  const wide = key === "Enter" || key === "Space" ? " wide" : "";
  return `<kbd class="kc${wide}" data-key="${escape(key)}" title="${escape(KEY_NAMES[key] || key)}">${glyph}${text}</kbd>`;
}

function keyCaps(spec) {
  if (spec === "arrows") {
    return `<span class="kc-tee">${["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"].map(keyCap).join("")}</span>`;
  }
  return `<span class="kc-group">${spec.split(/[+ ]/).filter(Boolean).map(keyCap).join("")}</span>`;
}

/* `action: false` : un rappel qui ne se clique pas (les flèches). */
function keyHint(combo, label, { action = true } = {}) {
  const tag = action ? 'button type="button"' : 'span aria-hidden="true"';
  return `<${tag} class="kc-hint" data-combo="${escape(combo)}">${keyCaps(combo)}<span>${escape(label)}</span></${action ? "button" : "span"}>`;
}

function keyHints(root, onPress) {
  const release = () => root.querySelectorAll(".kc.down").forEach((cap) => cap.classList.remove("down"));
  const pressed = (event) => {
    const key = capKey(event.key);
    const held = new Set([event.shiftKey && "Shift", event.ctrlKey && "Ctrl", event.altKey && "Alt", key].filter(Boolean));
    root.querySelectorAll("[data-combo]").forEach((hint) => {
      const combo = hint.dataset.combo;
      if (combo === "arrows" || combo.includes(" ")) {
        hint.querySelector(`.kc[data-key="${key}"]`)?.classList.add("down");
        return;
      }
      const parts = combo.split("+");
      // La combinaison entière, et rien de plus : Maj + Entrée n'enfonce
      // pas le rappel d'Entrée seule.
      if (parts.length === held.size && parts.every((part) => held.has(part))) {
        hint.querySelectorAll(".kc").forEach((cap) => cap.classList.add("down"));
      } else if (parts.length > 1 && parts.includes(key) && parts.every((part) => part === key || held.has(part) || !["Shift", "Ctrl", "Alt"].includes(part))) {
        hint.querySelector(`.kc[data-key="${key}"]`)?.classList.add("down");
      }
    });
  };
  window.addEventListener("keydown", pressed, true);
  window.addEventListener("keyup", release, true);
  window.addEventListener("blur", release);
  root.addEventListener("click", (event) => {
    const hint = event.target.closest("button.kc-hint");
    if (!hint || !root.contains(hint)) return;
    const caps = hint.querySelectorAll(".kc");
    caps.forEach((cap) => cap.classList.add("down"));
    setTimeout(() => caps.forEach((cap) => cap.classList.remove("down")), 140);
    onPress?.(hint.dataset.combo);
  });
}
