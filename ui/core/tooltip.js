/* --- Infobulle --------------------------------------------------------- */

let tooltipNode = null;

function tooltipElement() {
  if (!tooltipNode) {
    tooltipNode = document.createElement("div");
    tooltipNode.className = "tooltip";
    document.body.appendChild(tooltipNode);
  }
  return tooltipNode;
}

function showTooltip(html, x, y) {
  const node = tooltipElement();
  node.innerHTML = html;
  node.classList.add("visible");
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  let left = x + 14;
  let top = y + 14;
  if (left + width > window.innerWidth - 8) left = x - width - 14;
  if (top + height > window.innerHeight - 8) top = y - height - 14;
  node.style.left = `${Math.max(8, left)}px`;
  node.style.top = `${Math.max(8, top)}px`;
}

function hideTooltip() {
  if (tooltipNode) tooltipNode.classList.remove("visible");
}

/* Attache une infobulle ; `content` peut être une fonction (évaluée au survol). */
function tip(element, content) {
  element.addEventListener("mousemove", (event) => {
    const html = typeof content === "function" ? content(event) : content;
    if (html) showTooltip(html, event.clientX, event.clientY);
    else hideTooltip();
  });
  element.addEventListener("mouseleave", hideTooltip);
}
