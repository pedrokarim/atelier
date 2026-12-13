/*
  Module « Temps d'écran », moitié page : ses pages, ses graphiques et ses
  widgets. Les données viennent de la moitié Rust (`src/modules/screen_time`).

  Dessin et mouvements : maquettes validées en décembre 2026
  (atelier-dev/prototypes : journee, historique, applications, budgets,
  suivi-reglages, accueil). Une page pose son gabarit une fois, puis ne fait
  que changer ses valeurs : les barres poussent, les chiffres roulent, les
  lignes glissent à leur nouvelle place.
*/

const MODULE = "screen-time";
const T = Atelier;
const M = T.motion;
const NB = T.NBSP;
const { pageHead, fitRows } = T;

