/* --- Pièces communes aux pages ------------------------------------------- */

/*
  Colonnes en HTML : `n` emplacements, une infobulle et un clic délégués.
  Le gabarit est posé une fois ; `setBars` change les hauteurs, et les
  colonnes poussent par transition CSS.
*/
function chartHtml({ id, height = 240, yLabels, xHtml = "" }) {
  return `<div class="scr-chart" style="--scr-chart-h:${height}px">
    <div class="scr-y">${yLabels.map(([top, text]) => `<span style="top:${top}%">${text}</span>`).join("")}</div>
    <div class="scr-plot">
      <span class="scr-gridline" style="top:0"></span><span class="scr-gridline" style="top:50%"></span>
      <div class="scr-bars" id="${id}"></div>
    </div>
    <div class="scr-x">${xHtml}</div>
  </div>`;
}

/* Une entrée de classement (Journée) : icône, nom, durée, barre. */
function rankRow(key) {
  return `<div class="scr-rank" data-key="${T.escape(key)}" role="button" tabindex="0">
    ${appIcon(key)}${nameSpan(key, "scr-rank-name")}<span class="scr-rank-time"></span>
    <span class="scr-track"><i></i></span>
  </div>`;
}

function onActivate(container, selector, fn) {
  container.addEventListener("click", (event) => {
    const item = event.target.closest(selector);
    if (item && container.contains(item)) fn(item, event);
  });
  container.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const item = event.target.closest(selector);
    if (!item || item !== event.target) return;
    event.preventDefault();
    fn(item, event);
  });
}

