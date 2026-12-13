/* --- Petits mouvements -------------------------------------------------- */

const digit = (c) => /\d/.test(c);

/*
  Chiffres qui roulent (motion.roll). Une valeur d'une forme nouvelle part de
  zéros et roule jusqu'à elle, comme dans les maquettes. `null` affiche le
  tiret des valeurs absentes.
*/
function rollTo(el, text) {
  if (!el) return;
  if (text == null) {
    el._roll = null;
    el._target = null;
    el.classList.remove("rolling");
    el.removeAttribute("role");
    el.removeAttribute("aria-label");
    el.innerHTML = T.none;
    return;
  }
  const value = String(text);
  const chars = [...value];
  const old = el._roll;
  const fits = old && old.length === chars.length
    && old.every((c, i) => digit(c) === digit(chars[i]) && (digit(c) || c === chars[i]));
  el._target = value;
  if (fits || motion.still()) {
    motion.roll(el, value);
    return;
  }
  // Le gabarit se pose sur des zéros, sans glisser ; la vraie valeur roule
  // à l'image suivante, une fois la transition rétablie par motion.roll.
  motion.roll(el, value.replace(/\d/g, "0"));
  void el.offsetWidth;
  requestAnimationFrame(() => {
    if (el._target === value) motion.roll(el, value);
  });
}

/* Coche tracée quand une liste se vide. */
function drawCheck(scope) {
  const path = scope.querySelector("svg path, svg polyline");
  if (path && path.getTotalLength) motion.draw(path, 500);
}

function setTone(el, tone) {
  el.classList.toggle("is-warn", tone === "warn");
  el.classList.toggle("is-bad", tone === "bad");
}

