/*
  <atelier-bot size="40" state="idle" shape="clover" material="fur" label="…">
  dessine un avatar de bot-avatars (moteur dans ui/vendor/bot-avatars.js, global
  BotAvatars), sans React. À charger après le moteur ; sans lui, l'élément garde
  sa place et reste vide.

  - size : côté en px (16 au moins, 40 par défaut). Le canevas déborde de la
    boîte (×1,5, plus haut que bas) pour que les sauts ne soient pas coupés :
    un parent en overflow: hidden les rogne.
  - state : idle, working ou sleeping.
  - shape : une des dix-huit formes (clover par défaut, voir SHAPES).
  - material : fur (peluche, par défaut) ou plastic.
  - label : texte lu par les lecteurs d'écran, sinon la forme et l'état.

  Une seule boucle d'animation pour tous les avatars visibles ; elle s'arrête
  quand aucun n'est à l'écran, quand la fenêtre est cachée et avec « réduire
  les animations » (image fixe de l'état). Les couleurs sont celles de la
  matière de chaque forme ; le thème d'Atelier (data-theme sur <html>) est
  transmis au moteur et suivi en direct.
*/
(() => {
  if (typeof customElements === "undefined" || customElements.get("atelier-bot")) return;

  const STATES = { idle: "default", working: "working", sleeping: "sleeping" };
  const STATE_LABELS = { idle: "au repos", working: "au travail", sleeping: "en veille" };
  const MATERIALS = { fur: "fabric", plastic: "plastic" };
  const SHAPES = [
    "clover", "flower", "triangle", "square", "blob", "ghost", "circle", "drop", "star",
    "droid", "mech", "alien", "hexagon", "cat", "cloud", "pill", "pebble", "puddle",
  ];
  /* Le pelage par défaut de la bibliothèque (FUR_STOCK) : la clé de cuisson en dépend. */
  const FUR = { length: 1, density: 1.6, fuzz: 0.9, clumps: 0.4, curl: 0.7, gravity: 0.9 };
  const DEPTH = 0.65;
  /* Délai au-delà duquel un avatar s'affiche même si sa matière n'est pas prête. */
  const SHOW_WITHIN = 4000;

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const engine = () => window.BotAvatars || null;
  const ratio = () => Math.min(2, devicePixelRatio || 1);
  const currentTheme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

  /* Une graine 0–1 par instance, pour que deux avatars voisins ne clignent pas ensemble. */
  let instances = 0;
  function hashSeed(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return ((h >>> 0) % 1000) / 1000;
  }

  const pathCache = new Map();
  function bodyPath(d) {
    let p = pathCache.get(d);
    if (!p) pathCache.set(d, (p = new Path2D(d)));
    return p;
  }
  /* Les antennes, une pièce par sous-chemin : chacune s'arrondit seule. */
  const partsCache = new Map();
  function partPaths(d) {
    let p = partsCache.get(d);
    if (!p) partsCache.set(d, (p = d.split(/(?=M)/).filter((s) => s.trim()).map((s) => new Path2D(s))));
    return p;
  }

  /* --- Boucle commune ------------------------------------------------------ */

  const bots = new Set();
  const onScreen = new Set();
  let frame = 0;
  let last = 0;

  function tick(now) {
    frame = 0;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    for (const bot of onScreen) bot.step(dt);
    if (onScreen.size && !document.hidden && !reducedMotion.matches) frame = requestAnimationFrame(tick);
  }

  function wake() {
    if (frame || !onScreen.size || document.hidden || reducedMotion.matches) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  }

  function halt() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  document.addEventListener("visibilitychange", () => (document.hidden ? halt() : wake()));
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) halt();
    for (const bot of bots) bot.setup();
    wake();
  });

  const visibility = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) onScreen.add(entry.target);
      else onScreen.delete(entry.target);
    }
    if (onScreen.size) wake();
    else halt();
  });

  /* Le thème d'Atelier change : le moteur le reçoit, une image fixe se repeint. */
  new MutationObserver(() => {
    const theme = currentTheme();
    for (const bot of bots) bot.setTheme(theme);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  /* --- Élément ------------------------------------------------------------- */

  class BotElement extends HTMLElement {
    static get observedAttributes() { return ["size", "state", "shape", "material", "label"]; }

    connectedCallback() {
      if (!this.canvas) {
        this.canvas = document.createElement("canvas");
        this.canvas.setAttribute("aria-hidden", "true");
        Object.assign(this.canvas.style, { position: "absolute", display: "block", pointerEvents: "none", opacity: "0" });
        this.appendChild(this.canvas);
        this.seed = hashSeed(`atelier-bot-${instances++}`);
      }
      bots.add(this);
      this.setup();
      visibility.observe(this);
    }

    disconnectedCallback() {
      visibility.unobserve(this);
      onScreen.delete(this);
      bots.delete(this);
      if (!onScreen.size) halt();
      // Retiré avant d'être montré : un retour dans la page refait l'attente.
      if (this.waiting) this.look = null;
      this.stopWaiting();
      this.stopStill();
      if (this.idleWarm) cancelIdleCallback(this.idleWarm);
      this.idleWarm = 0;
    }

    attributeChangedCallback() {
      if (this.canvas && this.isConnected) this.setup();
    }

    setup() {
      const stateName = STATES[this.getAttribute("state")] ? this.getAttribute("state") : "idle";
      const shape = SHAPES.includes(this.getAttribute("shape")) ? this.getAttribute("shape") : "clover";
      const material = MATERIALS[this.getAttribute("material")] ? this.getAttribute("material") : "fur";
      const size = Math.max(16, Math.round(Number(this.getAttribute("size")) || 40));
      this.size = size;
      this.state = STATES[stateName];

      Object.assign(this.style, {
        display: "inline-block", position: "relative", flex: "none", verticalAlign: "middle",
        width: `${size}px`, height: `${size}px`,
      });
      this.setAttribute("role", "img");

      const lib = engine();
      // Sans moteur : la place est gardée, rien n'est dessiné.
      if (!lib) {
        this.setAttribute("aria-label", this.getAttribute("label") || `Bot, ${STATE_LABELS[stateName]}`);
        return;
      }
      const preset = lib.botAvatarPresets[shape];
      this.setAttribute("aria-label", this.getAttribute("label") || `Bot ${preset.label}, ${STATE_LABELS[stateName]}`);

      // Le canevas déborde de la boîte et remonte de RISE : la place des sauts.
      const full = size * lib.OVERSCAN;
      const side = (lib.OVERSCAN - 1) / 2;
      Object.assign(this.canvas.style, {
        width: `${full}px`, height: `${full}px`,
        left: `${-size * side}px`, top: `${-size * (side + lib.RISE)}px`,
        transition: reducedMotion.matches ? "none" : "opacity 0.3s ease-out",
      });

      this.cfg = this.buildConfig(lib, shape, MATERIALS[material], preset);
      if (!this.sim) this.sim = new lib.Sim(this.seed, this.state);
      else this.sim.setState(this.state);

      const look = `${shape}|${material}|${size}`;
      if (look !== this.look) {
        const first = this.look == null || !this.shown;
        this.look = look;
        this.stopStill();
        if (first) {
          // Première apparition : invisible tant que la matière n'est pas cuite.
          this.scheduleWarm(lib);
          this.waitForMaterial(lib, true);
        } else {
          // Changement de forme, de matière ou de taille : l'image actuelle reste jusqu'à la nouvelle.
          this.warm(lib);
          this.waitForMaterial(lib, false);
        }
      }
      if (!this.waiting) this.refresh();
    }

    buildConfig(lib, shape, shading, preset) {
      const brightness = preset.brightness ?? 1;
      const saturation = preset.saturation ?? 1.5;
      const vivid = Math.min(2.5, Math.max(1.5, saturation)) - 1.5;
      const tinted = brightness === 1 && saturation === 1
        ? preset.color
        : lib.shade(preset.color, (Math.min(2, Math.max(0, brightness)) - 1) * 0.35, (Math.min(1.5, Math.max(0, saturation)) - 1) * 0.5);
      const body = lib.richer(tinted, vivid);
      const lit = lib.LIGHT_DEFAULTS[shading === "fabric" ? "fabric" : "other"];
      const parts = lib.SHAPE_PARTS[shape];
      return {
        path: bodyPath(lib.SHAPE_PATHS[shape]),
        parts: parts ? partPaths(parts) : undefined,
        face: preset.face,
        faceX: preset.faceX,
        faceY: preset.faceY,
        faceScale: preset.faceScale,
        color: body,
        ink: lib.autoInk(body),
        shading,
        shadow: lit.shadow,
        highlight: lit.highlight,
        depth: DEPTH,
        roundness: 1,
        fur: FUR,
        vivid,
        light: lit.light,
        rim: lit.rim,
        spread: lit.spread,
        typeKey: shape,
        still: reducedMotion.matches,
        furOnIdle: true,
        whirl: { strength: 0, size: 1, width: 1, length: 1, tilt: 1 },
        theme: currentTheme(),
      };
    }

    /* Prépare la forme (et le pelage, en tâches de fond) de la matière. */
    warm(lib) {
      const cfg = this.cfg;
      const a = (cfg.light * Math.PI) / 180;
      lib.warmPlastic(cfg.typeKey, cfg.path, this.size * ratio(), DEPTH, cfg.shading === "fabric", FUR, cfg.light, lib.stockLights(Math.sin(a), -Math.cos(a)));
    }

    scheduleWarm(lib) {
      if (this.idleWarm) cancelIdleCallback(this.idleWarm);
      this.idleWarm = requestIdleCallback(() => {
        this.idleWarm = 0;
        if (this.isConnected && this.cfg) this.warm(lib);
      });
    }

    /*
      Attend que la matière soit prête avant de montrer l'avatar (hidden) ou
      de remplacer son image actuelle. Les cuissons passent en tranches longues
      pendant l'attente (hurry) ; au bout de SHOW_WITHIN, l'avatar s'affiche.
    */
    waitForMaterial(lib, hidden) {
      this.stopWaiting();
      this.waiting = true;
      lib.hurry(true);
      this.hurried = true;
      this.showTimer = setTimeout(() => this.reveal(), SHOW_WITHIN);
      const check = () => {
        if (!this.waiting) return;
        if (hidden) {
          lib.takeMissed();
          this.paint(this.currentPose(lib));
          if (lib.takeMissed()) return;
        }
        if (!lib.bakesPending()) this.reveal();
      };
      this.landedOff = lib.onLanded(check);
      check();
    }

    stopWaiting() {
      this.waiting = false;
      clearTimeout(this.showTimer);
      if (this.landedOff) this.landedOff();
      this.landedOff = null;
      const lib = engine();
      if (this.hurried && lib) lib.hurry(false);
      this.hurried = false;
    }

    reveal() {
      if (!this.waiting) return;
      this.stopWaiting();
      this.shown = true;
      this.canvas.style.opacity = "1";
      this.refresh();
    }

    /* Image fixe (animations réduites) ou image courante de la simulation. */
    refresh() {
      if (reducedMotion.matches) this.paintStill();
      else if (this.sim) this.paint(this.sim.pose);
    }

    /*
      Image fixe : le pelage se cuit en tâche de fond, l'image est refaite à
      chaque cuisson terminée tant qu'elle en attend une.
    */
    paintStill() {
      const lib = engine();
      if (!lib || !this.cfg || !this.isConnected) return this.stopStill();
      lib.takeMissed();
      this.paint(lib.restPose(this.state));
      if (!lib.takeMissed()) this.stopStill();
      else if (!this.stillOff) this.stillOff = lib.onLanded(() => this.paintStill());
    }

    stopStill() {
      if (this.stillOff) this.stillOff();
      this.stillOff = null;
    }

    currentPose(lib) {
      return reducedMotion.matches || !this.sim ? lib.restPose(this.state) : this.sim.pose;
    }

    setTheme(theme) {
      if (!this.cfg || this.cfg.theme === theme) return;
      this.cfg.theme = theme;
      if (!this.waiting && reducedMotion.matches) this.paintStill();
    }

    /* Une image de la boucle : la simulation avance, l'image suit si l'avatar est montré. */
    step(dt) {
      if (!this.sim || reducedMotion.matches) return;
      this.sim.update(dt);
      if (!this.waiting) this.paint(this.sim.pose);
    }

    paint(pose) {
      const lib = engine();
      if (!lib || !this.cfg || this.broken) return;
      const dpr = ratio();
      const want = Math.round(this.size * lib.OVERSCAN * dpr);
      if (this.canvas.width !== want || this.canvas.height !== want) this.canvas.width = this.canvas.height = want;
      const context = this.canvas.getContext("2d");
      if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.cfg.dpr = dpr;
      try {
        lib.draw(context, this.size, pose, this.cfg);
      } catch (error) {
        // Une erreur du moteur arrête cet avatar seul, une fois, sans casser la boucle.
        this.broken = true;
        console.error("atelier-bot :", error);
      }
    }
  }

  customElements.define("atelier-bot", BotElement);
})();
