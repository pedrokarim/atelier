/*
  Module « Performances », moitié page : ce qui freine l'ordinateur pendant
  un jeu, mesuré chaque seconde. Les relevés viennent de la moitié Rust
  (`src/modules/performance`).

  Les pages posent leur gabarit une fois, puis ne changent que les valeurs :
  les courbes défilent d'un cran par seconde, les chiffres roulent, la
  jauge de puissance suit la carte. Les widgets font de même avec
  `ctx.state`. Maquettes validées : atelier-dev/prototypes, en-direct.html,
  materiel.html et accueil.html.
*/

const MODULE = "performance";
const T = Atelier;
const NB = T.NBSP;
const motion = T.motion;
const { bytes, percent, pageHead } = T;

