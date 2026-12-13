/*
  Module « Stockage », moitié page : ce qui remplit le disque, et ce qui peut
  partir. Les mesures viennent de la moitié Rust (`src/modules/storage`) ;
  une taille y est toujours la place réellement occupée sur le disque.

  Une seule page, « Espace disque », en trois vues choisies en tête (maquette
  atelier-dev/prototypes/encombrement.html) : la vue d'ensemble, les dossiers
  lourds, les projets. La vue se choisit aussi par la route
  (`storage/overview?view=folders`) ; les anciennes routes `storage/projects`
  et `storage/explore` mènent à la bonne vue.

  Deux endroits bougent fort : les barres des disques, qui rendent la place
  quand on vide un cache, et la carte proportionnelle des dossiers lourds, où
  l'on entre dans un dossier en zoomant sur sa case. Le reste est calme.
*/

const MODULE = "storage";
const T = Atelier;
const M = T.motion;
const NB = T.NBSP;
const { bytes, bytesHtml, percent, sentence, pageHead, fitRows } = T;

