/* --- Invocations : objets obtenus, mois et liste ------------------------- */

const TOP_SHOWN = 12;
const ROWS_STEP = 20;

/* Les objets de rang maximal, du plus récent au plus ancien, avec leur pity. */
function drawTops(host, view, pool, ui) {
  const tops = pool.pulls.filter((pull) => pull.rank === view.topRank).reverse();
  if (!tops.length) {
    host.innerHTML = `<div class="gm-empty"><b>Pas encore de ${view.topRank} étoiles sur cette bannière</b>${units(view, pool.total)} dans l’historique.</div>`;
    return;
  }
  const shown = ui.allTops ? tops : tops.slice(0, TOP_SHOWN);
  host.innerHTML = `<ul class="pl-tops">${shown.map((pull) => {
    const duel = duelText(pool, pull);
    return `<li>
        ${portraitHtml(view, pull)}
        <div class="pl-top-text"><b title="${esc(pull.name)}">${esc(pull.name)}</b><small title="${pullTime(pull.time)}">${pullDay(pull.time)}</small></div>
        <div class="pl-top-pity" title="${pull.exact ? "Pity" : "L’historique commence peut-être après le précédent"}">${pull.free ? "<small>Offert</small>" : (pull.exact ? "" : "<small>au moins</small> ") + count(pull.pity)}</div>
        ${pool.hardTop ? `<div class="meter"><div class="meter-fill" style="width:${Math.min(100, (pull.pity / pool.hardTop) * 100)}%"></div></div>` : ""}
        ${pool.duel ? `<small class="pl-duel" data-duel="${pull.duel}">${duel ? T.icon(pull.duel === "guaranteed" ? "lock" : pull.duel === "lost" ? "x" : "check", 13) + duel : NB}</small>` : ""}
      </li>`;
  }).join("")}</ul>${tops.length > shown.length ? `<div class="pl-more"><button class="btn btn-small" type="button" data-all-tops>Afficher les ${count(tops.length)}</button></div>` : ""}`;
  hydratePulls(host, view);
}

/* Le mois en cours et les douze d'avant, vides compris. */
function monthBars(view, pool) {
  const months = new Map();
  for (const pull of pool.pulls) {
    const key = pull.time.slice(0, 7);
    const month = months.get(key) || { total: 0, top: 0, second: 0 };
    month.total += 1;
    if (pull.rank === view.topRank) month.top += 1;
    if (pull.rank === view.topRank - 1) month.second += 1;
    months.set(key, month);
  }
  const now = new Date();
  return Array.from({ length: 13 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 12 + index, 1);
    const month = months.get(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`) || { total: 0, top: 0, second: 0 };
    const row = (label, value) => `<div class="tooltip-row"><span class="grow">${label}</span><b>${count(value)}</b></div>`;
    return {
      value: month.total,
      label: date.toLocaleDateString("fr-FR", { month: "short" }),
      tip: `<div class="tooltip-title">${T.capitalize(date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }))}</div>
        ${row("Total", month.total)}${row(`${view.topRank} étoiles`, month.top)}${row(`${view.topRank - 1} étoiles`, month.second)}`,
    };
  });
}

const KINDS = { character: "Personnage", weapon: "Arme", motive: "Mobile" };

function drawRows(host, view, pool, ui) {
  const rowKind = (pull) => esc((view.game !== "silver" && pull.banner) || KINDS[pull.kind] || "–");
  const query = ui.query.trim().toLowerCase();
  const list = pool.pulls
    .map((pull, index) => ({ ...pull, number: index + 1 }))
    .filter((pull) => (ui.rank === "all" || pull.rank === Number(ui.rank)) && (!query || pull.name.toLowerCase().includes(query)))
    .reverse();
  const shown = list.slice(0, ui.shown);
  if (!list.length) {
    host.innerHTML = '<div class="gm-empty"><b>Aucun résultat</b>Essayez un autre nom ou changez le nombre d’étoiles.</div>';
    return;
  }
  host.innerHTML = `<div class="pl-row pl-row-head"><span></span><span>Objet</span><span>${view.game === "endfield" ? "Bannière" : "Type"}</span><span class="num">Pity${pool.batchSize ? " (lots)" : ""}</span><span>Date${["silver", "endfield"].includes(view.game) ? " (UTC)" : ""}</span><span class="num">N°</span></div>
    ${shown.map((pull) => `<div class="pl-row">
      ${portraitHtml(view, pull)}
      <span class="pl-row-name"><b title="${esc(pull.name)}">${esc(pull.name)}</b>${starsHtml(view, pull.rank)}</span>
      <span class="pl-row-kind" title="${rowKind(pull)}">${rowKind(pull)}</span>
      <span class="num">${pull.free ? "Offert" : pull.pity ? pityText(pull) : ""}</span>
      <span class="pl-row-date">${pullTime(pull.time)}</span>
      <span class="num pl-row-number">${count(pull.number)}</span>
    </div>`).join("")}
    ${list.length > shown.length ? `<div class="pl-more"><button class="btn btn-small" type="button" data-more>Afficher ${Math.min(ROWS_STEP, list.length - shown.length)} de plus</button><span>${count(shown.length)} sur ${count(list.length)}</span></div>` : ""}`;
  hydratePulls(host, view);
}
