/*
  Effet « gooey », d'après liquid-gooey de Libraries.dev (Jakub Antalik,
  MIT) : les formes qui se touchent fusionnent comme une goutte, le texte
  reste net. Un flou gaussien sur les formes, puis une matrice qui durcit
  l'alpha ; seules les formes passent dans le filtre, jamais le texte.

    <div class="goo">
      <div class="goo-shapes"></div>        ← rempli par goo()
      <div class="goo-content">
        <div data-goo>…</div>               ← chaque élément reçoit sa forme
      </div>
    </div>

  Les formes suivent la position, la taille et l'arrondi de leur élément à
  chaque image : on anime le contenu en CSS, la goutte suit.
*/

/* Le lanceur de jeux et les widgets libres du bureau s'en servent ; la
   couleur des formes est `--goo-fill` (styles/desk.css). */
let gooReady = false;

function gooInject() {
  if (gooReady) return;
  gooReady = true;
  // Même pente que le couple 18/-7 du filtre d'origine.
  const contrast = 22;
  const intercept = Math.round((0.5 - contrast * (5 / 12)) * 100) / 100;
  document.body.insertAdjacentHTML("afterbegin", `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <filter id="atelier-goo" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur"/>
      <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${contrast} ${intercept}" result="goo"/>
      <feComposite in="SourceGraphic" in2="goo" operator="atop"/>
    </filter></defs></svg>`);
}

/* Fait suivre une forme à chaque [data-goo] du conteneur, y compris ceux
   ajoutés plus tard. Rend `stop()`. */
function goo(root) {
  gooInject();
  const shapes = root.querySelector(".goo-shapes");
  shapes.replaceChildren();
  const pairs = new Map();

  const sync = () => {
    const live = new Set(root.querySelectorAll(".goo-content [data-goo]"));
    for (const [el, shape] of pairs) if (!live.has(el)) { shape.remove(); pairs.delete(el); }
    for (const el of live) if (!pairs.has(el)) {
      const shape = document.createElement("i");
      shape.className = "goo-shape";
      shapes.appendChild(shape);
      pairs.set(el, shape);
    }
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(root.querySelector(".goo-content"), { childList: true, subtree: true });

  const stopLoop = motion.loop(() => {
    if (!root.isConnected) { stop(); return; }
    // Le calque des formes défile avec le contenu : on mesure depuis le haut
    // du contenu, et le calque couvre toute la hauteur défilable. Sous un
    // `zoom`, les mesures sont agrandies et les longueurs posées le seront
    // encore : on divise par le zoom.
    const base = root.getBoundingClientRect();
    const zoom = root.currentCSSZoom || 1;
    const tall = root.scrollHeight > root.clientHeight ? `${root.scrollHeight}px` : "";
    if (shapes.style.height !== tall) { shapes.style.height = tall; shapes.style.bottom = tall ? "auto" : ""; }
    for (const [el, shape] of pairs) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const hidden = style.visibility === "hidden" || box.width < 1 || box.height < 1;
      shape.style.cssText = hidden ? "display:none" :
        `transform:translate(${(box.left - base.left) / zoom + root.scrollLeft}px,${(box.top - base.top) / zoom + root.scrollTop}px);` +
        `width:${box.width / zoom}px;height:${box.height / zoom}px;` +
        `border-radius:${style.borderRadius};opacity:${el.dataset.gooFade ? style.opacity : 1};`;
    }
  });
  function stop() { stopLoop(); observer.disconnect(); }
  return { stop, sync };
}
