/*
  Module « Twitch », moitié page. La moitié Rust (`src/modules/stream`) tient
  la connexion au compte Twitch, la WebSocket EventSub et les réponses dans le
  chat ; cette moitié montre l'état et mène la connexion.
*/

const MODULE = "stream";
const T = Atelier;
const NB = T.NBSP;
const { pageHead } = T;
