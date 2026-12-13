/*
  Module « Système », moitié page : ce qui occupe la mémoire et le
  processeur, les processus qui ont l'air anormaux, et les actions pour y
  remédier. Les relevés viennent de la moitié Rust (`src/modules/system`).

  Une seule page, « Processus » (maquette validée en décembre 2026,
  atelier-dev/prototypes/processus.html) : la mémoire en une barre, le
  processeur en courbe, ce qui est à traiter, la liste complète, puis la
  surveillance. Elle s'écrit une fois ; chaque relevé ne change ensuite que
  les valeurs, et les lignes réordonnées glissent à leur nouvelle place.
*/

const MODULE = "system";
const T = Atelier;
const M = T.motion;
const NB = T.NBSP;
const { bytes, bytesHtml, percent, sentence, pageHead, fitRows } = T;
const esc = T.escape;

