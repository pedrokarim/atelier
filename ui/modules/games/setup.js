/*
  Module « Jeux », moitié page : la bibliothèque des jeux et logiciels
  qu'Atelier lance. Les fiches viennent de la moitié Rust (`src/modules/games`).

  Une page, « Bibliothèque » (maquette validée en décembre 2026,
  atelier-dev/prototypes/jeux.html) :

  - la liste : un jeu par ligne, son launcher, ce que fait le clic, son
    temps de la semaine et l'origine de sa jaquette ;
  - la fiche d'un jeu, dans un panneau à droite : images, lancement,
    processus comptés dans le temps d'écran, favori ;
  - où Atelier cherche les jeux, d'où viennent les images.

  Chaque modification part tout de suite (`entry.save`) ; la moitié Rust la
  garde à part et la réapplique après chaque détection.

  shortcut: section Apparence (lanceur plein écran, widgets du bureau) absente,
  à ajouter avec ces affichages (phases 3 et 4 de l'intégration).
*/

const MODULE = "games";
const T = Atelier;
const NB = T.NBSP;
const esc = T.escape;
const { pageHead } = T;

