/* --- Mise en forme -------------------------------------------------------- */

/* Marque « aucune donnée », construite à chaque lecture par le noyau. */
function none() {
  return T.none;
}

/* « 52 min », « 2 h 05 » : toujours deux chiffres après « h », pour que la
   forme reste la même quand les chiffres roulent. */
function hm(seconds) {
  const minutes = Math.max(0, Math.round((seconds || 0) / 60));
  if (minutes < 60) return `${minutes}${NB}min`;
  return `${Math.floor(minutes / 60)}${NB}h${NB}${String(minutes % 60).padStart(2, "0")}`;
}

/* « 12:47 », « 1:02:47 » : un chronomètre. */
function stopwatch(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function plural(count, word) {
  return `${count}${NB}${word}${count > 1 ? "s" : ""}`;
}

function nowSeconds() {
  const now = new Date();
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

function sinceText(milliseconds) {
  if (!milliseconds) return "";
  return T.duration((Date.now() - milliseconds) / 1000);
}

function hourLabel(hour) {
  return `De ${hour}${NB}h à ${hour + 1}${NB}h`;
}

/* Variation par rapport à une référence : texte et sens (hausse, baisse). */
function deltaHtml(current, reference) {
  const comparison = T.delta(current, reference);
  if (!comparison) return null;
  const kind = comparison.change > 2 ? "scr-up" : comparison.change < -2 ? "scr-down" : "scr-flat";
  return `<span class="${kind}">${comparison.text}</span>`;
}

/*
  Chiffres qui roulent, même quand le nombre de chiffres change : la
  nouvelle forme est posée à zéro, puis roule à l'image suivante.
  shortcut: Atelier.motion.roll pose sans rouler quand la forme change, contourné ici ; à retirer quand le noyau le gère.
*/
function rollTo(element, text) {
  const value = String(text);
  const shape = (chars) => chars.replace(/\d/g, "0");
  if (element._rollPending != null) {
    element._rollPending = value;
    return;
  }
  if (element._roll && shape(element._roll.join("")) === shape(value)) {
    M.roll(element, value);
    return;
  }
  M.roll(element, shape(value));
  if (M.still()) {
    M.roll(element, value);
    return;
  }
  void element.offsetWidth;
  element._rollPending = value;
  requestAnimationFrame(() => {
    const next = element._rollPending;
    element._rollPending = null;
    rollTo(element, next);
  });
}

/*
  Grande durée : heures et minutes roulent, l'unité en petit. Sous une
  heure, les minutes seules.
*/
function bigDuration(element, seconds) {
  const minutes = Math.max(0, Math.round((seconds || 0) / 60));
  const mode = minutes >= 60 ? "h" : "min";
  if (element._bigMode !== mode) {
    element._bigMode = mode;
    element.innerHTML = mode === "h"
      ? '<span class="rolling"></span><span class="unit">h</span><span class="rolling"></span>'
      : '<span class="rolling"></span><span class="unit">min</span>';
    element._parts = element.querySelectorAll(".rolling");
  }
  if (mode === "h") {
    rollTo(element._parts[0], String(Math.floor(minutes / 60)));
    rollTo(element._parts[1], String(minutes % 60).padStart(2, "0"));
  } else {
    rollTo(element._parts[0], String(minutes));
  }
}

/* Sous-titre d'un chiffre : il peut être tronqué en largeur étroite, son texte complet reste en infobulle. */
function setSub(node, html) {
  node.innerHTML = html;
  node.title = node.textContent;
}

/* Ajoute ou retire une classe le temps de rejouer son animation CSS. */
function replay(element, className) {
  if (!element || M.still()) return;
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

/*
  État d'enregistrement d'une page qui enregistre elle-même (Budgets) :
  « Enregistrement… », puis « Enregistré » avec une coche qui se trace.
*/
function saveIndicator(node) {
  // Même coche que l'indicateur de la fenêtre principale (shell/settings/parts.js, saving).
  // shortcut: recopie de l'indicateur du shell, qui n'est pas exposé hors d'autosave ; à retirer quand le noyau l'exposera.
  const CHECK = '<svg class="save-check" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';
  return {
    saving() {
      node.dataset.kind = "";
      node.title = "";
      node.innerHTML = "<span>Enregistrement…</span>";
    },
    saved(animate = true) {
      node.dataset.kind = "ok";
      node.title = "";
      node.innerHTML = `${CHECK}<span>Enregistré</span>`;
      if (animate) M.draw(node.querySelector("path"), 380);
    },
    error(text) {
      node.dataset.kind = "error";
      node.title = text;
      node.innerHTML = `${T.icon("alert", 14)}<span>${T.escape(text)}</span>`;
    },
  };
}

