/*
  Module « Synthèse vocale », moitié page. Une seule page, Lecture : en haut
  le lecteur (texte à lire, onde) et les deux raccourcis, en dessous les
  réglages, enregistrés seuls. La moitié Rust (`src/modules/speech`) détient
  les raccourcis globaux, lit le presse-papiers, traduit et ouvre Edge.

  La lecture se fait dans une fenêtre Edge qui ne renvoie pas sa progression :
  l'onde bouge pendant une durée estimée d'après la longueur du texte et le
  débit, rien de plus.
*/

const MODULE = "speech";
const T = Atelier;
const NB = T.NBSP;
const { pageHead } = T;
const motion = T.motion;

