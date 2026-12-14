/* --- Menus ------------------------------------------------------------- */

let openPopover = null;

function closePopover() {
  if (openPopover) {
    openPopover.node.remove();
    if (openPopover.anchor) openPopover.anchor.setAttribute("aria-expanded", "false");
    openPopover = null;
  }
}

/*
  Menu contextuel. `items` : { label, icon, action, danger, checked } ou
  "separator", ou { label: "…", heading: true }, ou { sizes, current, choose }.
*/
function popover(anchor, items) {
  closePopover();
  const node = document.createElement("div");
  node.className = "popover";
  node.setAttribute("role", "menu");

  for (const item of items) {
    if (item === "separator") {
      node.insertAdjacentHTML("beforeend", '<div class="popover-sep"></div>');
    } else if (item.heading) {
      node.insertAdjacentHTML("beforeend", `<div class="popover-label">${escape(item.label)}</div>`);
    } else if (item.sizes) {
      const row = document.createElement("div");
      row.className = "popover-sizes";
      for (const size of item.sizes) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = sizeLabel(size);
        button.title = sizeName(size);
        button.setAttribute("aria-pressed", String(size === item.current));
        button.addEventListener("click", () => { closePopover(); item.choose(size); });
        row.appendChild(button);
      }
      node.appendChild(row);
    } else {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `popover-item${item.danger ? " danger" : ""}`;
      button.innerHTML = `${item.icon ? icon(item.icon, 15) : ""}<span>${escape(item.label)}</span>${item.checked ? `<span class="check">${icon("check", 15)}</span>` : ""}`;
      button.addEventListener("click", () => { closePopover(); item.action(); });
      node.appendChild(button);
    }
  }

  document.body.appendChild(node);
  const rect = anchor.getBoundingClientRect();
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  // Le menu reste dans le panneau qui porte son bouton (fiche, fenêtre de
  // dialogue) : il ne déborde pas sur la page derrière.
  const frame = anchor.closest(".gm-drawer, .dialog, [role='dialog']")?.getBoundingClientRect()
    ?? { left: 0, right: window.innerWidth };
  const min = frame.left + 8;
  const max = frame.right - width - 8;
  let left = rect.right - width;
  let top = rect.bottom + 4;
  if (left < min) left = rect.left;
  left = Math.max(min, Math.min(left, max));
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4);
  node.style.left = `${Math.max(8, left)}px`;
  node.style.top = `${top}px`;
  node.dataset.side = top < rect.top ? "above" : "below";

  anchor.setAttribute("aria-expanded", "true");
  openPopover = { node, anchor };
  const first = node.querySelector("button");
  if (first) first.focus({ preventScroll: true });
}

document.addEventListener("mousedown", (event) => {
  if (openPopover && !openPopover.node.contains(event.target) && event.target !== openPopover.anchor && !openPopover.anchor.contains(event.target)) {
    closePopover();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && openPopover) {
    event.stopPropagation();
    closePopover();
  }
}, true);
window.addEventListener("blur", () => { closePopover(); hideTooltip(); });

function sizeLabel(size) {
  return { s: "S", m: "M", l: "L", w: "XL" }[size] || size.toUpperCase();
}

function sizeName(size) {
  return { s: "Petit", m: "Moyen", l: "Grand", w: "Bandeau" }[size] || size;
}
