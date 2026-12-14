/*
  Module « Jeux », moitié page : la bibliothèque des jeux et logiciels
  qu'Atelier lance. Les fiches viennent de la moitié Rust (`src/modules/games`).

  Deux pages (maquettes validées en décembre 2026, atelier-dev/prototypes) :

  - Bibliothèque (jeux.html) : un jeu par ligne, son launcher, ce que fait
    le clic, son temps de la semaine et l'origine de sa jaquette ; la fiche
    d'un jeu dans un panneau à droite (images, lancement, processus comptés,
    budget quotidien, favori, raccourci clavier) ;
  - Réglages : l'apparence du lanceur et des widgets, le raccourci du
    lanceur, où Atelier cherche les jeux, d'où viennent les images.

  Le lanceur plein écran (lanceur.html, Ctrl + Alt + G) s'ouvre dans sa
  propre fenêtre : launcher/*.js.

  Chaque modification part tout de suite (`entry.save`) ; la moitié Rust la
  garde à part et la réapplique après chaque détection.
*/

const MODULE = "games";
const T = Atelier;
const M = T.motion;
const NB = T.NBSP;
const esc = T.escape;
const { pageHead } = T;

