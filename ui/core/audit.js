/* --- Audit d'intégrité de la mise en page ------------------------------ */

/*
  Mesure la page rendue et renvoie la liste des défauts visibles :
  défilement horizontal, élément qui sort de son conteneur ou que son cadre
  rogne, blocs voisins qui se chevauchent, texte coupé net ou tronqué sans
  infobulle, fenêtre flottante qui sort de l'écran, texte écrasé (un ou
  deux mots par ligne), texte qui sort de sa boîte, contraste insuffisant.

  Utilisé par `scripts/audit/audit.py`, et appelable à la main depuis les
  outils de développement : `Atelier.audit()`.
*/
/* « rgb(…) », « rgba(…) » ou « color(srgb …) » (sortie de color-mix) → [r, g, b, a], r, g, b de 0 à 255. */
function parseColor(text) {
  let match = text.match(/^rgba?\(([^)]+)\)$/);
  if (match) {
    const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  }
  match = text.match(/^color\(srgb ([^)]+)\)$/);
  if (match) {
    const parts = match[1].split(/[\s/]+/).filter(Boolean).map(Number);
    return [parts[0] * 255, parts[1] * 255, parts[2] * 255, parts.length > 3 ? parts[3] : 1];
  }
  return null;
}

function blend(top, bottom) {
  const alpha = top[3];
  return [0, 1, 2].map((index) => top[index] * alpha + bottom[index] * (1 - alpha)).concat(1);
}

function luminance(color) {
  const [r, g, b] = color.slice(0, 3).map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/*
  Contraste entre la couleur du texte d'un élément et le fond sur lequel il
  est posé (fonds superposés compris). Null quand le fond est une image, un
  dégradé, ou reste transparent jusqu'en haut (un widget sur le bureau).
*/
function contrastOf(element) {
  const style = getComputedStyle(element);
  const text = parseColor(style.color);
  if (!text) return null;
  let opacity = 1;
  const layers = [];
  for (let node = element; node; node = node.parentElement) {
    const nodeStyle = getComputedStyle(node);
    opacity *= Number(nodeStyle.opacity);
    if (nodeStyle.backgroundImage !== "none") return null;
    const background = parseColor(nodeStyle.backgroundColor);
    if (!background) return null;
    if (background[3] > 0) layers.push(background);
    if (background[3] >= 1) break;
  }
  if (!layers.length || layers[layers.length - 1][3] < 1) return null;
  // Caché exprès par un parent (le texte des toasts sous la pile) : rien à lire.
  if (opacity === 0) return null;
  let ground = layers.pop();
  while (layers.length) ground = blend(layers.pop(), ground);
  const ink = blend([text[0], text[1], text[2], text[3] * opacity], ground);
  const [light, dark] = [luminance(ink), luminance(ground)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function audit(root = document.body) {
  const TOLERANCE = 1;
  const issues = [];

  const describe = (element) => {
    const parts = [];
    for (let node = element; node && node !== document.body && parts.length < 4; node = node.parentElement) {
      let part = node.tagName.toLowerCase();
      if (node.id) part += `#${node.id}`;
      const classes = [...node.classList].slice(0, 2);
      if (classes.length) part += `.${classes.join(".")}`;
      parts.unshift(part);
    }
    const text = (element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
    return text ? `${parts.join(" > ")} « ${text} »` : parts.join(" > ");
  };

  const rectOf = (element) => {
    const r = element.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  };

  const add = (kind, element, detail, other) => {
    // Un seul signalement par élément et par nature : les descendants d'un
    // élément déjà signalé héritent du même défaut.
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (node.auditFlag === kind) return;
    }
    element.auditFlag = kind;
    issues.push({
      kind,
      element: describe(element),
      rect: rectOf(element),
      detail,
      other: other ? describe(other) : undefined,
    });
  };

  const isVisible = (element) => {
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    // Un parent transparent cache tout ce qu'il contient (le texte des toasts sous la pile).
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (Number(getComputedStyle(parent).opacity) === 0) return false;
    }
    const r = element.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };

  // Les dessins SVG ont leur propre géométrie ; les infobulles et menus
  // flottent volontairement par-dessus le reste.
  const skip = (element) =>
    (element.closest("svg") && element.tagName.toLowerCase() !== "svg") ||
    element.closest(".tooltip:not(.visible)") ||
    // Les chiffres cachés d'un nombre qui roule sont masqués par construction.
    element.closest(".roll-col");

  const floating = (element) => ["absolute", "fixed"].includes(getComputedStyle(element).position);

  for (const node of document.querySelectorAll("*")) node.auditFlag = undefined;

  // 1. Défilement horizontal de la page.
  const page = document.scrollingElement || document.documentElement;
  if (page.scrollWidth > page.clientWidth + TOLERANCE) {
    issues.push({ kind: "défilement horizontal", element: "page", detail: `${page.scrollWidth} px de contenu pour ${page.clientWidth} px de fenêtre` });
  }

  const elements = [...root.querySelectorAll("*")].filter((element) => !skip(element) && isVisible(element));

  for (const element of elements) {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    const parent = element.parentElement;

    // 2. Sortie du conteneur direct (flux normal uniquement).
    const bleeds = style.getPropertyValue("--audit-bleed").trim() === "1";
    if (parent && parent !== document.documentElement && !floating(element) && style.display !== "contents" && !bleeds) {
      const outer = parent.getBoundingClientRect();
      const parentStyle = getComputedStyle(parent);
      const scrollsX = ["auto", "scroll"].includes(parentStyle.overflowX);
      const scrollsY = ["auto", "scroll"].includes(parentStyle.overflowY);
      const overX = !scrollsX && (box.left < outer.left - TOLERANCE || box.right > outer.right + TOLERANCE);
      const overY = !scrollsY && (box.top < outer.top - TOLERANCE || box.bottom > outer.bottom + TOLERANCE);
      if (overX || overY) {
        const dx = Math.max(outer.left - box.left, box.right - outer.right, 0);
        const dy = Math.max(outer.top - box.top, box.bottom - outer.bottom, 0);
        add("sort de son conteneur", element, `dépasse de ${Math.round(Math.max(dx, dy))} px`, parent);
      }
    }

    // 3. Contenu rogné par un ancêtre qui masque ce qui dépasse.
    for (let ancestor = parent; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
      const ancestorStyle = getComputedStyle(ancestor);
      const clipX = ["hidden", "clip"].includes(ancestorStyle.overflowX);
      const clipY = ["hidden", "clip"].includes(ancestorStyle.overflowY);
      if (!clipX && !clipY && ancestorStyle.overflowX === "visible" && ancestorStyle.overflowY === "visible") continue;
      // Un cadre qui coupe exprès (une liste repliée sous un fondu) le déclare
      // par --audit-clip: 1 ; il n'est vérifié qu'une fois déplié.
      if (ancestorStyle.getPropertyValue("--audit-clip").trim() === "1") continue;
      const frame = ancestor.getBoundingClientRect();
      const cutX = clipX && (box.left < frame.left - TOLERANCE || box.right > frame.right + TOLERANCE);
      const cutY = clipY && (box.top < frame.top - TOLERANCE || box.bottom > frame.bottom + TOLERANCE);
      if (cutX || cutY) add("rogné par son cadre", element, "une partie n'est pas visible", ancestor);
      break;
    }

    // 4. Texte coupé net, ou tronqué sans le texte complet en infobulle.
    if (element.scrollWidth > element.clientWidth + TOLERANCE && style.overflowX !== "visible" && element.children.length === 0) {
      if (style.textOverflow === "ellipsis") {
        if (!element.closest("[title]")) add("tronqué sans infobulle", element, "le texte complet n'est lisible nulle part");
      } else if (!["auto", "scroll"].includes(style.overflowX)) {
        add("texte coupé", element, `${element.scrollWidth} px de texte pour ${element.clientWidth} px`);
      }
    }

    // 5. Blocs voisins qui se chevauchent.
    const children = [...element.children].filter((child) => !skip(child) && !floating(child) && isVisible(child));
    if (children.length >= 2 && children.length <= 120) {
      // Un élément en ligne qui passe à la ligne a un rectangle englobant
      // trompeur : on compare ses lignes une à une.
      const boxes = children.map((child) =>
        getComputedStyle(child).display === "inline" ? [...child.getClientRects()] : [child.getBoundingClientRect()]);
      for (let i = 0; i < children.length; i++) {
        for (let j = i + 1; j < children.length; j++) {
          let worst = null;
          for (const a of boxes[i]) {
            for (const b of boxes[j]) {
              const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (overlapX > TOLERANCE && overlapY > TOLERANCE) worst = [overlapX, overlapY];
            }
          }
          if (worst) {
            add("chevauchement", children[j], `recouvre ${Math.round(worst[0])} × ${Math.round(worst[1])} px`, children[i]);
          }
        }
      }
    }
  }

  // 7 à 9 portent sur le texte lui-même, ligne par ligne : la boîte d'un
  // paragraphe peut tenir dans son parent alors que ses mots en sortent, ou
  // qu'il ne lui reste que la place d'un mot par ligne.
  const blockOf = (node) => {
    for (let element = node.parentElement; element; element = element.parentElement) {
      const display = getComputedStyle(element).display;
      if (!display.startsWith("inline") && display !== "contents") return element;
    }
    return document.body;
  };
  const blocks = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.textContent.trim() && node.parentElement && !skip(node.parentElement) && isVisible(node.parentElement)
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const block = blockOf(node);
    if (!blocks.has(block)) blocks.set(block, []);
    blocks.get(block).push(node);
  }

  const range = document.createRange();
  for (const [block, nodes] of blocks) {
    const blockStyle = getComputedStyle(block);
    const frame = block.getBoundingClientRect();
    const lines = new Map();
    let characters = 0;
    let spill = 0;
    let left = Infinity;
    let right = -Infinity;
    for (const node of nodes) {
      characters += node.textContent.trim().length;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width < 0.5) continue;
        const top = Math.round(rect.top);
        lines.set(top, Math.max(lines.get(top) || 0, rect.right));
        left = Math.min(left, rect.left);
        right = Math.max(right, rect.right);
        spill = Math.max(spill, rect.right - frame.right, frame.left - rect.left);
      }
    }

    // 7. Texte écrasé : la place d'un ou deux mots par ligne.
    if (lines.size >= 3 && characters / lines.size < 14 && blockStyle.whiteSpace !== "nowrap") {
      add("texte écrasé", block, `${lines.size} lignes de ${Math.round(characters / lines.size)} caractères en moyenne, ${Math.round(frame.width)} px de large`);
    }

    // 8. Texte qui sort de sa boîte sans être masqué (le point 4 couvre le
    // texte masqué).
    const bleeds = blockStyle.getPropertyValue("--audit-bleed").trim() === "1";
    // 4 px de marge : l'espace qui finit une ligne compte dans le
    // rectangle du texte et dépasse parfois d'un ou deux pixels.
    if (spill > 4 && blockStyle.overflowX === "visible" && !bleeds) {
      // Un ancêtre qui masque ce qui dépasse le coupe net, sans points de
      // suspension : le texte n'est plus lisible en entier.
      let clipper = null;
      for (let ancestor = block.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
        const overflow = getComputedStyle(ancestor).overflowX;
        if (overflow === "visible") continue;
        if (["hidden", "clip"].includes(overflow)) clipper = ancestor;
        break;
      }
      const cut = clipper && (() => {
        const box = clipper.getBoundingClientRect();
        return right > box.right + TOLERANCE || left < box.left - TOLERANCE;
      })();
      if (cut) add("texte coupé", block, `${Math.round(spill)} px de texte masqués par son cadre, sans points de suspension`, clipper);
      else add("texte qui déborde", block, `${Math.round(spill)} px de texte hors de sa boîte`);
    }

    // 9. Contraste du texte sur son fond (WCAG AA : 4,5:1, 3:1 en grand),
    // élément par élément : un <b> ou un <span> a souvent sa propre couleur.
    for (const element of new Set(nodes.map((node) => node.parentElement))) {
      if (element.closest(":disabled, [aria-disabled='true']")) continue;
      const contrast = contrastOf(element);
      if (!contrast) continue;
      const style = getComputedStyle(element);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const needed = large ? 3 : 4.5;
      if (contrast < needed - 0.05) add("contraste insuffisant", element, `${contrast.toFixed(2)}:1 pour ${needed}:1 attendu`);
    }
  }

  // 6. Fenêtres flottantes ouvertes : entièrement à l'écran.
  for (const element of document.querySelectorAll(".popover, .modal, .toast, .tooltip.visible")) {
    if (!isVisible(element)) continue;
    const r = element.getBoundingClientRect();
    if (r.left < -TOLERANCE || r.top < -TOLERANCE || r.right > innerWidth + TOLERANCE || r.bottom > innerHeight + TOLERANCE) {
      add("hors de l'écran", element, `${Math.round(r.right)} × ${Math.round(r.bottom)} pour une fenêtre de ${innerWidth} × ${innerHeight}`);
    }
  }

  for (const node of document.querySelectorAll("*")) node.auditFlag = undefined;
  return issues;
}
