/* --- Orbes de chargement ---------------------------------------------- */

/*
  <atelier-orb state="searching" size="64" label="Lecture des processus…">
  dessine une des neuf orbes de thinking-orbs (ui/vendor/thinking-orbs.js).
  Le moteur a deux réglages, 64 et 20 px ; une autre taille prend le plus
  proche et l'agrandit. L'encre suit le thème d'Atelier. Toutes les orbes
  partagent une horloge et une seule boucle d'animation, qui s'arrête quand
  aucune n'est visible ; « réduire les animations » donne une image fixe.
*/
const ORB_STATES = {
  working: "Travail en cours…",
  searching: "Recherche en cours…",
  solving: "Analyse en cours…",
  listening: "Écoute en cours…",
  connecting: "Connexion en cours…",
  weaving: "Assemblage en cours…",
  composing: "Rédaction en cours…",
  breathing: "Réflexion en cours…",
  shaping: "Préparation en cours…",
};
const orbsOnScreen = new Set();
let orbFrame = 0;

function orbTick() {
  orbFrame = 0;
  if (!orbsOnScreen.size) return;
  const seconds = performance.now() / 1000;
  for (const orb of orbsOnScreen) orb.paint(seconds);
  if (!reducedMotion.matches) orbFrame = requestAnimationFrame(orbTick);
}

function orbWake() {
  if (!orbFrame && orbsOnScreen.size && document.visibilityState !== "hidden") {
    orbFrame = requestAnimationFrame(orbTick);
  }
}
document.addEventListener("visibilitychange", orbWake);
reducedMotion.addEventListener("change", orbWake);

const orbVisibility = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) orbsOnScreen.add(entry.target);
    else orbsOnScreen.delete(entry.target);
  }
  orbWake();
});

class OrbElement extends HTMLElement {
  static get observedAttributes() { return ["state", "size", "label"]; }

  connectedCallback() {
    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.appendChild(this.canvas);
    }
    this.setup();
    orbVisibility.observe(this);
  }

  disconnectedCallback() {
    orbVisibility.unobserve(this);
    orbsOnScreen.delete(this);
  }

  attributeChangedCallback() {
    if (this.canvas) this.setup();
  }

  setup() {
    const state = ORB_STATES[this.getAttribute("state")] ? this.getAttribute("state") : "working";
    const size = Math.max(12, Number(this.getAttribute("size")) || 20);
    const ratio = Math.min(2, devicePixelRatio || 1);
    const engine = window.ThinkingOrbs;
    this.setAttribute("role", "img");
    this.setAttribute("aria-label", this.getAttribute("label") || ORB_STATES[state]);
    this.style.width = this.style.height = `${size}px`;
    this.canvas.width = this.canvas.height = Math.round(size * ratio);
    this.ratio = ratio;
    this.size = size;
    if (!engine) return;
    const preset = engine.resolvePreset(state, size >= 40 ? 64 : 20);
    this.draw = engine.MODE_DRAWS[preset.mode];
    this.speed = preset.speed;
    this.opts = preset.opts;
    // Une image tout de suite, même hors de l'écran ou animations réduites.
    this.paint(reducedMotion.matches ? 0.6 / this.speed : performance.now() / 1000);
  }

  paint(seconds) {
    if (!this.draw) return;
    const context = this.canvas.getContext("2d");
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.clearRect(0, 0, this.size, this.size);
    const dark = document.documentElement.dataset.theme !== "light";
    this.draw(context, this.size, seconds * this.speed, dark, this.opts);
  }
}
customElements.define("atelier-orb", OrbElement);

/** Une orbe, en HTML, à poser dans un gabarit. */
function orb(state = "working", size = 20, label = "") {
  return `<atelier-orb state="${escape(state)}" size="${Number(size) || 20}"${label ? ` label="${escape(label)}"` : ""}></atelier-orb>`;
}

/**
 * Un chargement de bloc : orbe et phrase. N'apparaît qu'après 150 ms, pour
 * qu'un chargement rapide ne clignote pas.
 */
function loading(text = "Chargement…", state = "working", size = 64) {
  return `<div class="loading" role="status">${orb(state, size, text)}<span>${escape(text)}</span></div>`;
}
