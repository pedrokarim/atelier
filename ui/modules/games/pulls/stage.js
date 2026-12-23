/* --- Invocations : la bannière choisie ----------------------------------- */

const lastTop = (view, pool) => [...pool.pulls].reverse().find((pull) => pull.rank === view.topRank);

/* Ce que dit l'historique du prochain objet de rang maximal. */
function nextText(view, pool) {
  if (!pool.duel) return "";
  if (pool.promised === null) return `${pool.duel} ou vedette promise${NB}: l’historique commence trop tard pour le dire.`;
  return pool.promised
    ? `Le prochain ${view.topRank} étoiles sera la vedette${NB}: le dernier ${pool.duel} est perdu.`
    : `Le prochain ${view.topRank} étoiles se joue au ${pool.duel}.`;
}

function gaugeHtml(view, rank, value, hard, exact = true, orBetter = false) {
  const left = Math.max(0, hard - value);
  return `<div class="pl-gauge">
      <div class="pl-gauge-text">${starsHtml(view, rank)}<span>${orBetter ? "ou plus " : ""}garanti dans ${exact ? "" : "au plus "}<b>${units(view, left)}</b></span><span class="pl-gauge-of">${count(value)} sur ${hard}</span></div>
      <div class="meter"><div class="meter-fill" style="width:${Math.min(100, (value / hard) * 100)}%"></div></div>
    </div>`;
}

function factHtml(label, value, note) {
  return `<div class="pl-fact"><dt>${label}</dt><dd>${value}</dd><small title="${esc(note)}">${esc(note) || NB}</small></div>`;
}

function factsHtml(view, pool) {
  const draws = pool.won + pool.lost;
  const second = view.topRank - 1;
  return `<dl class="pl-facts">
      ${factHtml("Total", count(pool.total), pool.unitCost ? `Équivalent à ${count(pool.total * pool.unitCost)} ${view.currency}` : "Tirage offert")}
      ${factHtml(`${view.topRank} étoiles`, count(pool.topCount), share(pool.topCount, pool.total))}
      ${factHtml(`Pity moyenne ${view.topRank} étoiles`, pool.topAverage ? decimal(pool.topAverage) : "–", pool.topAverage ? `sur ${pool.hardTop} au plus` : "Pas assez d’historique")}
      ${pool.duel ? factHtml(`${pool.duel} gagnés`, draws ? `${pool.won} sur ${draws}` : "–", draws ? share(pool.won, draws) : "Aucun pour l’instant") : ""}
      ${factHtml(`${second} étoiles`, count(pool.secondCount), pool.secondAverage ? `${share(pool.secondCount, pool.total)}, pity moyenne ${decimal(pool.secondAverage)}` : share(pool.secondCount, pool.total))}
    </dl>`;
}

function drawStage(host, view, pool) {
  const last = lastTop(view, pool);
  host.innerHTML = `
    <div class="pl-art${last?.kind === "weapon" ? " weapon" : ""}" aria-hidden="true"></div>
    <div class="pl-stage-body">
      ${pool.finished ? `<div class="pl-now"><h2>Bannière terminée</h2><span>${last ? `<b>${esc(last.name)}</b>, le ${pullDay(last.time)}` : units(view, pool.total)}</span></div>` : `<div class="pl-now"><span class="hero">${count(pool.top)}</span><span>${pool.top > 1 ? view.many : view.one} depuis ${last ? `<b>${esc(last.name)}</b>, le ${pullDay(last.time)}` : "le début de l’historique"}</span></div>
      <div class="pl-gauges">
        ${gaugeHtml(view, view.topRank, pool.top, pool.hardTop, pool.topExact)}
        ${gaugeHtml(view, view.topRank - 1, pool.second, pool.hardSecond, true, pool.secondOrBetter)}
      </div>`}
      <p class="pl-next">${nextText(view, pool)}</p>
    </div>
    ${factsHtml(view, pool)}`;
  if (!last?.item) return;
  const art = host.querySelector(".pl-art");
  pullImage(view.game, last.item, "splash").then((url) => {
    if (!url || !art.isConnected) return;
    art.innerHTML = `<img alt="" src="${url}">`;
    M.enter(art.firstElementChild, "fade");
  });
}
