/* --- Invocations : aides -------------------------------------------------- */

/* La page ne connaît aucun jeu : noms de bannières, vocabulaire, rang maximal
   et monnaie viennent de la moitié Rust (`src/modules/games/pulls`). */

const count = (value) => value.toLocaleString("fr-FR");
const decimal = (value) => value.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const share = (part, total) => (total ? `${((part / total) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}${NB}%` : "–");

/* « 1 vœu », « 54 vœux », dans les mots du jeu. */
const units = (view, value) => `${count(value)}${NB}${value > 1 ? view.many : view.one}`;

/* « 5 étoiles », le chiffre suivi de l'icône. */
const rankKey = (view, rank) => rank >= view.topRank ? "top" : rank === view.topRank - 1 ? "second" : "low";
const starsHtml = (view, rank) =>
  `<span class="pl-stars" data-rank="${rankKey(view, rank)}" aria-label="${rank} étoiles">${rank}${T.icon("star", 12)}</span>`;

/* L'heure est celle du serveur de jeu : elle s'affiche telle quelle. */
function pullDate(time) {
  const [year, month, day, hour, minute] = time.split(/[- :]/).map(Number);
  return new Date(year, month - 1, day, hour, minute);
}
const pullDay = (time) => pullDate(time).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const pullTime = (time) => `${pullDay(time)}, ${time.slice(11, 13)}${NB}h${NB}${time.slice(14, 16)}`;

/* Une pity incertaine : l'historique commence peut-être après le précédent. */
const pityText = (pull) => (pull.exact ? count(pull.pity) : `au moins ${count(pull.pity)}`);

function duelText(pool, pull) {
  return {
    won: `${pool.duel} gagné`,
    lost: `${pool.duel} perdu`,
    guaranteed: "Vedette promise",
    unknown: "",
  }[pull.duel] || "";
}

/* --- Images --- */

const pullImages = new Map();
function pullImage(game, item, slot) {
  const key = `${game}/${item}/${slot}`;
  if (!pullImages.has(key)) {
    const request = T.request(MODULE, "pulls.image", { game, item, slot }).catch(() => null);
    pullImages.set(key, request);
    // Une image absente (réseau coupé) se redemande à l'affichage suivant.
    request.then((url) => { if (!url) pullImages.delete(key); });
  }
  return pullImages.get(key);
}

/* Le portrait d'un objet ; son initiale tant que l'image n'est pas là. */
function portraitHtml(view, pull) {
  const image = pull.item ? `<img alt="" data-pull="${esc(pull.item)}">` : "";
  return `<span class="pl-portrait" data-rank="${rankKey(view, pull.rank)}"><span aria-hidden="true">${esc(pull.name.slice(0, 1).toUpperCase())}</span>${image}</span>`;
}

function hydratePulls(root, view) {
  for (const image of root.querySelectorAll("img[data-pull]:not([src])")) {
    pullImage(view.game, image.dataset.pull, "icon").then((url) => { if (url) image.src = url; });
  }
}
