/* --- Invocations : la bannière choisie ----------------------------------- */

const lastTop = (view, pool) => [...pool.pulls].reverse().find((pull) => !pull.free && pull.resetsTop !== false && pull.rank === view.topRank);

/* Ce que dit l'historique du prochain objet de rang maximal. */
function nextText(view, pool) {
  if (pool.featured) {
    const { name, count: drawn, limit, obtained } = pool.featured;
    const label = name ? esc(name) : "Dernière bannière";
    const status = obtained ? "Vedette obtenue" : obtained === null ? "Vedette inconnue" : "Garantie de la vedette";
    return `<span>${label}<br>${status} · ${count(drawn)} / ${limit}${pool.batchSize ? " lots" : ""}</span>`;
  }
  if (!pool.duel) return "";
  if (pool.promised === null) return `${pool.duel} ou vedette promise${NB}: l’historique commence trop tard pour le dire.`;
  return pool.promised
    ? `Le prochain ${view.topRank} étoiles sera la vedette${NB}: le dernier ${pool.duel} est perdu.`
    : `Le prochain ${view.topRank} étoiles se joue au ${pool.duel}.`;
}

function pityUnit(view, pool, value) {
  return pool.batchSize ? `lot${value > 1 ? "s" : ""} de ${pool.batchSize}` : value > 1 ? view.many : view.one;
}

function gaugeHtml(view, pool, rank, value, hard, exact = true, orBetter = false) {
  const left = Math.max(0, hard - value);
  return `<div class="pl-gauge" data-rank="${rankKey(view, rank)}">
      <div class="pl-gauge-text">${starsHtml(view, rank)}<span>${orBetter ? "ou plus " : ""}garanti dans ${exact ? "" : "au plus "}<b>${count(left)}${NB}${pityUnit(view, pool, left)}</b></span><span class="pl-gauge-of">${count(value)} / ${hard}</span></div>
      <div class="meter"><div class="meter-fill" style="width:${Math.min(100, (value / hard) * 100)}%"></div></div>
    </div>`;
}

function factHtml(icon, label, value, note) {
  return `<div class="pl-fact"><dt>${T.icon(icon, 15)}${label}</dt><dd class="stat-value">${value}</dd><small title="${esc(note)}">${esc(note) || NB}</small></div>`;
}

function factsHtml(view, pool) {
  const draws = pool.won + pool.lost;
  const second = view.topRank - 1;
  return `<dl class="pl-facts">
      ${factHtml("layers", T.capitalize(view.many), count(pool.total), pool.free ? `${count(pool.free)} offerts, hors pity` : pool.unitCost ? `Équivalent à ${count(pool.total * pool.unitCost)} ${pool.currency || view.currency}` : "Tirage offert")}
      ${factHtml("star", `${view.topRank} étoiles`, count(pool.topCount), share(pool.topCount, pool.total))}
      ${factHtml("gauge", `Pity moyenne ${view.topRank} étoiles`, pool.topAverage ? decimal(pool.topAverage) : "–", !pool.hardTop ? "Seuil inconnu" : pool.topAverage ? `sur ${pool.hardTop}${pool.batchSize ? " lots" : ""} au plus` : "Pas assez d’historique")}
      ${pool.duel ? factHtml("target", `${pool.duel} gagnés`, draws ? `${pool.won} sur ${draws}` : "–", draws ? share(pool.won, draws) : "Aucun pour l’instant") : ""}
      ${factHtml("star", `${second} étoiles`, count(pool.secondCount), pool.secondAverage ? `${share(pool.secondCount, pool.total)}, pity moyenne ${decimal(pool.secondAverage)}` : share(pool.secondCount, pool.total))}
    </dl>`;
}

function drawStage(host, view, pool, game) {
  const top = lastTop(view, pool);
  const last = top || (view.game === "silver" ? pool.pulls.at(-1) : null);
  const next = nextText(view, pool);
  host.innerHTML = `
    <div class="pl-scene">
      <div class="pl-scenery" aria-hidden="true">${bannerHtml(game)}</div>
      <div class="pl-art${["weapon", "motive"].includes(last?.kind) ? " weapon" : ""}" aria-hidden="true"></div>
      <div class="pl-stage-body">
        <div class="pl-now">
          ${!pool.hardTop ? `<strong>${units(view, pool.total)}</strong>` : pool.finished ? `<strong>${T.icon("check", 20)}Bannière terminée</strong>` : `<div class="hero">${count(pool.top)}<span class="unit">${pityUnit(view, pool, pool.top)}</span></div>`}
          ${last ? `<span>${pool.finished || !pool.hardTop ? "" : top ? "Depuis " : "Dernier tirage · "}<b>${esc(last.name)}</b><span class="sep"></span>${pullDay(last.time)}</span>` : pool.finished ? units(view, pool.total) : "Depuis le début de l’historique"}
        </div>
        ${!pool.hardTop ? "<span>Seuil de garantie inconnu</span>" : pool.finished ? "" : `<div class="pl-gauges">
          ${gaugeHtml(view, pool, view.topRank, pool.top, pool.hardTop, pool.topExact)}
          ${gaugeHtml(view, pool, view.topRank - 1, pool.second, pool.hardSecond, true, pool.secondOrBetter)}
        </div>`}
        ${next ? `<p class="pl-next">${T.icon(pool.promised || pool.featured?.obtained ? "check" : "target", 17)}${next}</p>` : ""}
      </div>
    </div>
    ${factsHtml(view, pool)}`;
  hydrate(host);
  if (!last?.item) return;
  const art = host.querySelector(".pl-art");
  pullImage(view.game, last.item, "splash").then((url) => {
    if (!url || !art.isConnected) return;
    art.innerHTML = `<img alt="" src="${url}">`;
    M.enter(art.firstElementChild, "fade");
  });
}
