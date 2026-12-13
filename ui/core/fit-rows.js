/*
  Remplit un widget avec autant de lignes que sa hauteur en accueille, puis
  « et N autres » (sauf `more: false`, pour un classement qui s'arrête à ce
  qui tient). Le nombre de lignes est mesuré, jamais fixé à l'avance.
  Options : `gap` (px), `more`, `listClass`. Renvoie les lignes affichées.
*/
function fitRows(el, rows, renderRow, options = {}) {
  const gap = options.gap === undefined ? "" : ` style="gap:${options.gap}px"`;
  const listClass = options.listClass ? ` ${options.listClass}` : "";
  el.innerHTML = `<div class="w-list${listClass}"${gap}></div><div class="w-foot"></div>`;
  const list = el.firstElementChild;
  const foot = el.lastElementChild;
  const overflowing = () => el.scrollHeight > el.clientHeight + 0.5;
  const more = options.more !== false;
  const setFoot = (shown) => {
    const rest = more ? rows.length - shown : 0;
    foot.hidden = rest <= 0;
    foot.textContent = rest > 0 ? `et ${rest}${NBSP}autre${rest > 1 ? "s" : ""}` : "";
  };

  let shown = 0;
  for (const row of rows) {
    list.insertAdjacentHTML("beforeend", renderRow(row));
    setFoot(shown + 1);
    if (overflowing()) {
      list.lastElementChild.remove();
      break;
    }
    shown += 1;
  }
  setFoot(shown);
  // La mention « et N autres » peut elle-même manquer de place.
  while (shown > 0 && overflowing()) {
    list.lastElementChild.remove();
    shown -= 1;
    setFoot(shown);
  }
  return rows.slice(0, shown);
}
