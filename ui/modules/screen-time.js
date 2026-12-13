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

/* --- Styles propres au module ------------------------------------------ */

const style = document.createElement("style");
style.textContent = `
/* Pages : la largeur du contenu décide des colonnes (container queries). */
.scr-page { container-type: inline-size; }
.scr-head-tools { display: flex; align-items: center; gap: 8px; min-width: 0; }
.scr-meta { color: var(--muted); font-size: 12px; line-height: 16px; white-space: nowrap; }
/* Dans les grilles du module, l'écart de la grille suffit (comme .stack). */
:is(.scr-row, .scr-budget-grid, .scr-settings) > .card + .card { margin-top: 0; }
.scr-card-head { display: flex; align-items: baseline; gap: 12px; min-width: 0; margin-bottom: 16px; }
.scr-card-head .card-title { flex: 1; min-width: 0; margin: 0; }
.scr-card-head .scr-meta { flex: none; }

/* Résumé chiffré : colonnes égales séparées par un filet. */
.scr-summary { display: grid; grid-template-columns: repeat(var(--scr-cols, 3), minmax(0, 1fr)); row-gap: 24px; }
.scr-summary.four { --scr-cols: 4; }
.scr-stat { min-width: 0; padding: 0 24px; }
.scr-stat:first-child { padding-left: 0; }
.scr-stat:last-child { padding-right: 0; }
.scr-stat + .scr-stat { border-left: 1px solid var(--border); }
.scr-stat-label { color: var(--muted); font-size: 12.5px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scr-big { display: flex; align-items: baseline; height: 48px; margin-top: 12px; font-family: var(--font-display); font-size: 40px; line-height: 48px; font-weight: 300; letter-spacing: -0.035em; white-space: nowrap; }
.scr-big .unit { font-size: 16px; line-height: 20px; font-weight: 400; letter-spacing: 0; color: var(--muted); margin: 0 4px; }
.scr-big.compact { font-size: 32px; }
.scr-big .scr-arrow { display: inline-flex; align-self: center; margin: 0 8px; color: var(--muted); }
.scr-big .none { align-self: center; }
/* Le sous-titre passe à la ligne plutôt que d'être coupé. */
.scr-stat-sub { margin-top: 8px; color: var(--muted); font-size: 12.5px; line-height: 16px; }
.scr-stat-app { display: flex; align-items: center; gap: 12px; height: 48px; margin-top: 12px; min-width: 0; }
.scr-stat-app .app-icon { width: 36px; height: 36px; border-radius: 11px; font-size: 14px; }
.scr-stat-app .name { font-size: 18px; line-height: 24px; font-weight: 500; }
.scr-up { color: var(--critical-text); font-weight: 600; }
.scr-down { color: var(--good-text); font-weight: 600; }
.scr-flat { color: var(--text-2); font-weight: 600; }
@container (max-width: 980px) {
  .scr-summary.four { --scr-cols: 2; }
  .scr-summary.four .scr-stat:nth-child(3) { border-left: 0; padding-left: 0; }
  .scr-summary.four .scr-stat:nth-child(2) { padding-right: 0; }
}
@container (max-width: 720px) {
  .scr-big { font-size: 32px; }
  .scr-big.compact { font-size: 28px; }
}

/* Colonnes : heures de la journée, jours de l'historique. */
.scr-chart { display: grid; grid-template-columns: 40px minmax(0, 1fr); grid-template-rows: var(--scr-chart-h, 240px) 16px; column-gap: 8px; row-gap: 8px; }
.scr-y { position: relative; }
.scr-y span { position: absolute; right: 0; transform: translateY(-50%); color: var(--muted); font-size: 12px; line-height: 16px; white-space: nowrap; }
.scr-plot { position: relative; border-bottom: 1px solid var(--axis); }
.scr-gridline { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--grid); }
.scr-bars { position: absolute; inset: 0; display: grid; grid-template-columns: repeat(var(--scr-n, 24), minmax(0, 1fr)); column-gap: var(--scr-gap, 4px); align-items: end; }
.scr-bar { height: 100%; min-width: 0; display: flex; align-items: flex-end; justify-content: center; }
.scr-bar i { display: block; width: 100%; max-width: 64px; height: 0; border-radius: var(--scr-r, 6px) var(--scr-r, 6px) 2px 2px; background: color-mix(in srgb, var(--mod) 62%, var(--surface)); transition: height 720ms var(--ease-out), background 140ms ease, opacity 160ms ease; }
.scr-bar.strong i, .scr-bar.hl i { background: var(--mod); }
.scr-bar.dim i { background: color-mix(in srgb, var(--mod) 22%, var(--surface)); }
.scr-bars.hovering .scr-bar:not(.hl) i { opacity: 0.45; }
.scr-bar.clickable { cursor: pointer; }
.scr-x { grid-column: 2; position: relative; color: var(--muted); font-size: 12px; line-height: 16px; }
.scr-x span { position: absolute; top: 0; white-space: nowrap; transform: translateX(-50%); }
.scr-x span.start { transform: none; }
.scr-x span.end { transform: translateX(-100%); }
.scr-x span.now { color: var(--text); font-weight: 600; }
.scr-avg-line { position: absolute; left: 0; right: 0; bottom: 0; height: 0; border-top: 1.5px dashed var(--text-2); opacity: 0; pointer-events: none; transition: bottom 720ms var(--ease-out), opacity 300ms ease; }
.scr-avg-legend { display: inline-flex; align-items: center; gap: 8px; }
.scr-avg-legend i { width: 16px; border-top: 1.5px dashed var(--text-2); }
.scr-avg-legend b { color: var(--text-2); font-weight: 600; }
.scr-chart-empty { position: absolute; top: 0; left: 0; right: 0; bottom: 50%; display: grid; place-items: center; color: var(--muted); }

/* Journée : graphique et classement côte à côte. */
.scr-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--space-section); align-items: start; }
@container (max-width: 900px) { .scr-row { grid-template-columns: minmax(0, 1fr); } }
.scr-ranks { position: relative; display: flex; flex-direction: column; }
.scr-rank { position: relative; z-index: 1; display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 6px; align-items: center; padding: 8px 12px; margin: 0 -12px; border-radius: var(--radius); cursor: pointer; outline: none; --audit-bleed: 1; }
.scr-rank:focus-visible { box-shadow: inset 0 0 0 2px var(--accent); }
.scr-rank .app-icon { width: 24px; height: 24px; border-radius: 7px; }
.scr-rank-time { color: var(--text-2); white-space: nowrap; }
.scr-track { height: 4px; border-radius: 2px; background: var(--surface-2); overflow: hidden; }
.scr-rank .scr-track { grid-column: 2 / 4; }
.scr-track i { display: block; width: 0; height: 100%; border-radius: 2px; background: var(--mod); transition: width 800ms var(--ease-out); }
.scr-more { margin-top: 12px; }

/* Chronologie. */
.scr-timeline { --scr-label: 160px; position: relative; display: grid; grid-template-columns: var(--scr-label) minmax(0, 1fr); column-gap: 16px; row-gap: 8px; align-items: center; }
@container (max-width: 640px) { .scr-timeline { --scr-label: 112px; } }
.scr-tl-app { grid-column: 1; display: flex; align-items: center; gap: 12px; min-width: 0; }
.scr-tl-app .app-icon { width: 24px; height: 24px; border-radius: 7px; }
.scr-tl-track { grid-column: 2; position: relative; height: 24px; border-radius: 8px; background: var(--surface-2); overflow: hidden; }
.scr-tl-track i { position: absolute; top: 5px; bottom: 5px; min-width: 2px; border-radius: 3px; background: var(--mod); transform-origin: left center; }
.scr-tl-track i.open { top: 0; bottom: 0; border-radius: 0; background: color-mix(in srgb, var(--mod) 16%, transparent); }
/* Le trait « maintenant » se pose par-dessus les pistes, hors de la grille ; il s'arrête au-dessus des heures (16 px + 4 + 8 d'écart). */
.scr-tl-now { position: absolute; top: 0; bottom: 28px; left: calc(var(--scr-label) + 16px); right: 0; pointer-events: none; }
.scr-tl-now span { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--ink); }
.scr-tl-hours { grid-column: 2; position: relative; height: 16px; margin-top: 4px; color: var(--muted); font-size: 12px; line-height: 16px; }
.scr-tl-hours span { position: absolute; top: 0; white-space: nowrap; }
.scr-legend { display: inline-flex; align-items: center; gap: 16px; color: var(--muted); font-size: 12px; line-height: 16px; white-space: nowrap; }
.scr-legend span { display: inline-flex; align-items: center; gap: 6px; }
.scr-legend i { width: 10px; height: 10px; border-radius: 3px; background: var(--mod); }
.scr-legend i.open { background: color-mix(in srgb, var(--mod) 16%, var(--surface-2)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mod) 35%, transparent); }

/* Historique : calendrier des 13 dernières semaines. */
.scr-cal { display: grid; grid-template-columns: 32px repeat(13, 20px) 24px minmax(0, 1fr); grid-template-rows: 16px repeat(7, 20px); gap: 4px; align-items: center; }
.scr-cal-month, .scr-cal-wd, .scr-cal-head { color: var(--muted); font-size: 12px; line-height: 16px; white-space: nowrap; }
.scr-cal-month { grid-row: 1; min-width: 0; }
.scr-cal-head { grid-row: 1; grid-column: 16; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.scr-cell { width: 20px; height: 20px; border-radius: 5px; background: var(--surface-2); outline: 2px solid transparent; outline-offset: 1px; transition: opacity 360ms ease, outline-color 120ms ease; }
.scr-cell[data-date] { cursor: pointer; }
.scr-cell.l1 { background: color-mix(in srgb, var(--mod) 20%, var(--surface-2)); }
.scr-cell.l2 { background: color-mix(in srgb, var(--mod) 40%, var(--surface-2)); }
.scr-cell.l3 { background: color-mix(in srgb, var(--mod) 65%, var(--surface-2)); }
.scr-cell.l4 { background: var(--mod); }
.scr-cell.out { opacity: 0.22; }
.scr-cell.today { outline-color: var(--border-strong); }
.scr-cell.hl { outline-color: var(--ink); }
.scr-wd-avg { grid-column: 16; display: grid; grid-template-columns: minmax(0, 1fr) 64px; align-items: center; gap: 12px; min-width: 0; }
.scr-wd-track { height: 8px; border-radius: 4px; background: var(--surface-2); overflow: hidden; }
.scr-wd-track i { display: block; width: 0; height: 100%; border-radius: 4px; background: var(--mod); transition: width 800ms var(--ease-out); }
.scr-wd-value { text-align: right; color: var(--text-2); font-size: 12.5px; white-space: nowrap; }
.scr-cal-head .short { display: none; }
/* Calendrier étroit : la moyenne de chaque jour en chiffres seuls, sans sa barre. */
@container (max-width: 760px) {
  .scr-cal-head .long { display: none; }
  .scr-cal-head .short { display: inline; }
  .scr-wd-avg { grid-template-columns: minmax(0, 1fr); }
  .scr-wd-track { display: none; }
}
.scr-cal-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 16px; color: var(--muted); font-size: 12px; line-height: 16px; }
.scr-cal-legend .scr-cell { width: 12px; height: 12px; border-radius: 3px; }
.scr-cal-legend .note { margin-left: auto; }

/* Historique : classement qui se réordonne. */
.scr-rk { position: relative; z-index: 1; display: grid; grid-template-columns: 20px 24px minmax(0, 0.8fr) minmax(0, 1.2fr) 80px; align-items: center; column-gap: 12px; height: 52px; margin: 0 -12px; padding: 0 12px; border-radius: var(--radius); cursor: pointer; outline: none; --audit-bleed: 1; }
.scr-rk:focus-visible { box-shadow: inset 0 0 0 2px var(--accent); }
.scr-rk .app-icon { width: 24px; height: 24px; border-radius: 7px; }
.scr-rk-pos { color: var(--muted); font-size: 12px; text-align: right; }
.scr-rk-main { min-width: 0; }
.scr-rk-name, .scr-rk-note { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scr-rk-name { font-weight: 500; line-height: 18px; }
.scr-rk-note { color: var(--muted); font-size: 12px; line-height: 16px; }
.scr-rk .scr-track { height: 6px; border-radius: 3px; }
.scr-rk-time { text-align: right; color: var(--text-2); white-space: nowrap; }
/* Étroit : la barre laisse sa place à la note (« 7 jours, 2 h 42 par jour d'usage »). */
@container (max-width: 760px) {
  .scr-rk { grid-template-columns: 20px 24px minmax(0, 1fr) 80px; }
  .scr-rk .scr-track { display: none; }
}

/* Applications : une ligne par application, détail sous la ligne. */
.scr-search { position: relative; display: flex; min-width: 0; }
.scr-search svg { position: absolute; left: 12px; top: 10px; color: var(--muted); pointer-events: none; }
.scr-search .input { width: 240px; max-width: 100%; padding-left: 36px; }
.btn.scr-pressed { background: var(--ink); color: var(--on-ink); }
.scr-apps-card { container-type: inline-size; }
.scr-table { --scr-cols: minmax(0, 1fr) 96px 156px 104px 112px 120px 20px; }
.scr-thead, .scr-app-row { display: grid; grid-template-columns: var(--scr-cols); column-gap: 16px; align-items: center; padding: 0 12px; }
.scr-thead { height: 36px; margin: 0 -12px 4px; border-bottom: 1px solid var(--border); --audit-bleed: 1; }
.scr-th { justify-self: end; display: inline-flex; flex-direction: row-reverse; align-items: center; gap: 4px; min-width: 0; height: 28px; padding: 0; border: 0; background: none; color: var(--muted); font-size: 12px; font-weight: 500; white-space: nowrap; cursor: pointer; transition: color var(--dur-instant) ease; }
.scr-th:hover { color: var(--text); }
.scr-th.left { justify-self: start; flex-direction: row; }
.scr-th[aria-sort] { color: var(--text); font-weight: 600; }
.scr-th svg { opacity: 0; transition: transform 220ms var(--ease-out), opacity var(--dur-fast) ease; }
.scr-th[aria-sort] svg { opacity: 1; }
.scr-th[aria-sort="ascending"] svg { transform: rotate(180deg); }
.scr-rows { position: relative; display: flex; flex-direction: column; margin: 0 -12px; --audit-bleed: 1; }
.scr-app { position: relative; z-index: 1; border-radius: var(--radius); transition: background 160ms ease; }
.scr-app.open { background: color-mix(in srgb, var(--surface-2) 65%, transparent); }
.scr-app-row { height: 52px; border-radius: var(--radius); cursor: pointer; outline: none; }
.scr-app-row:focus-visible { box-shadow: inset 0 0 0 2px var(--accent); }
.scr-app-name { display: flex; align-items: center; gap: 12px; min-width: 0; }
.scr-app-name .app-icon { width: 24px; height: 24px; border-radius: 7px; }
.scr-app-name .name { font-weight: 500; }
.scr-app-name mark { border-radius: 3px; background: color-mix(in srgb, var(--mod) 24%, transparent); color: inherit; }
.scr-hidden-mark { flex: none; display: inline-flex; align-items: center; gap: 4px; color: var(--muted); font-size: 12px; }
.scr-num { display: block; min-width: 0; text-align: right; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scr-num.strong { color: var(--text); font-weight: 600; }
.scr-col-open, .scr-col-last { min-width: 0; }
.scr-week-cell { display: flex; align-items: center; justify-content: flex-end; gap: 12px; min-width: 0; }
.scr-spark { flex: none; display: flex; align-items: flex-end; gap: 2px; height: 20px; }
.scr-spark i { width: 4px; height: 0; border-radius: 1.5px; background: color-mix(in srgb, var(--mod) 50%, var(--surface-2)); transition: height 600ms var(--ease-out); }
.scr-spark i:last-child { background: var(--mod); }
.scr-chev { justify-self: end; display: grid; color: var(--muted); transform: rotate(90deg); transition: transform 260ms var(--ease-out); }
.scr-app.open .scr-chev { transform: rotate(-90deg); }
.scr-detail { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 320ms var(--ease-out); }
.scr-app.open .scr-detail { grid-template-rows: 1fr; }
.scr-detail > div { min-height: 0; overflow: hidden; visibility: hidden; transition: visibility 0s linear 320ms; }
.scr-app.open .scr-detail > div { visibility: visible; transition-delay: 0s; }
.scr-detail-inner { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 300px); gap: 16px 32px; padding: 4px 12px 24px 48px; }
.scr-d-label { margin-bottom: 12px; color: var(--muted); font-size: 12px; line-height: 16px; }
.scr-d-bars { display: grid; grid-template-columns: repeat(30, minmax(0, 1fr)); gap: 3px; align-items: end; height: 96px; border-bottom: 1px solid var(--axis); }
.scr-d-bars i { height: 0; min-width: 0; border-radius: 3px 3px 1px 1px; background: color-mix(in srgb, var(--mod) 60%, var(--surface)); cursor: pointer; transition: height 560ms var(--ease-out), background 120ms ease; }
.scr-d-bars i:last-child, .scr-d-bars i:hover { background: var(--mod); }
.scr-d-empty { grid-column: 1 / -1; align-self: center; text-align: center; color: var(--muted); font-size: 12.5px; }
.scr-d-axis { display: flex; justify-content: space-between; gap: 12px; margin-top: 8px; color: var(--muted); font-size: 12px; line-height: 16px; }
.scr-path { display: block; margin-bottom: 8px; color: var(--muted); font: 12px/16px var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; user-select: text; }
.scr-fact { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 1px solid var(--border); font-size: 13px; line-height: 18px; }
.scr-fact span:first-child { flex: none; color: var(--muted); }
.scr-fact span:last-child { min-width: 0; color: var(--text-2); text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scr-d-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; }
@container (max-width: 860px) {
  .scr-table { --scr-cols: minmax(0, 1fr) 88px 148px 96px 108px 20px; }
  .scr-col-open { display: none; }
}
@container (max-width: 660px) {
  .scr-table { --scr-cols: minmax(0, 1fr) 84px 140px 92px 20px; }
  .scr-col-last { display: none; }
  .scr-detail-inner { grid-template-columns: minmax(0, 1fr); padding-left: 12px; }
}

/* Budgets : une carte par budget, l'anneau se remplit avec le temps du jour. */
.scr-budget-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-section); align-items: start; }
@container (max-width: 900px) { .scr-budget-grid { grid-template-columns: minmax(0, 1fr); } }
.scr-budget { display: flex; flex-direction: column; }
.scr-b-head { display: flex; align-items: center; gap: 12px; min-width: 0; margin-bottom: 24px; }
.scr-b-head .app-icon { width: 36px; height: 36px; border-radius: 11px; font-size: 14px; }
.scr-b-titles { flex: 1; min-width: 0; }
.scr-b-name { display: block; font-size: 15px; line-height: 20px; font-weight: 600; }
.scr-b-sub { display: block; margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.toggle.scr-switch { flex: none; gap: 0; padding: 0; border: 0; }
.scr-b-body { display: grid; grid-template-columns: 132px minmax(0, 1fr); align-items: center; gap: 24px; }
.scr-ring-box { position: relative; width: 132px; height: 132px; }
.scr-ring { width: 132px; height: 132px; overflow: visible; transition: opacity 300ms ease; }
.scr-ring circle { fill: none; stroke-width: 12; }
.scr-ring .base { stroke: var(--surface-2); }
.scr-ring .fill { stroke: var(--mod); stroke-linecap: round; transition: stroke-dashoffset 1100ms var(--ease-out), stroke 300ms ease; }
.scr-ring .lap { stroke: var(--critical-text); stroke-width: 6; stroke-linecap: round; transition: stroke-dashoffset 1100ms var(--ease-out); }
.scr-ring .lap-base { stroke: color-mix(in srgb, var(--critical-text) 14%, var(--surface)); stroke-width: 6; opacity: 0; transition: opacity 300ms ease; }
.scr-budget.over .scr-ring .lap-base { opacity: 1; }
.scr-ring .notch { stroke: var(--surface); stroke-width: 3; stroke-linecap: round; transform-origin: 70px 70px; transition: transform 600ms var(--ease-out); }
.scr-budget.soon .scr-ring .fill { stroke: var(--warning-text); }
.scr-budget.over .scr-ring .fill { stroke: color-mix(in srgb, var(--mod) 40%, var(--surface)); }
.scr-budget.paused .scr-ring { opacity: 0.35; }
.scr-ring-center { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; text-align: center; pointer-events: none; }
.scr-ring-value { font-size: 22px; line-height: 26px; font-weight: 400; letter-spacing: -0.02em; white-space: nowrap; }
.scr-budget.over .scr-ring-value { font-size: 18px; line-height: 24px; }
.scr-ring-label { color: var(--muted); font-size: 12px; line-height: 16px; }
.scr-b-info { min-width: 0; }
.scr-b-state { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; line-height: 16px; font-weight: 600; color: var(--good-text); white-space: nowrap; }
.scr-budget.soon .scr-b-state { color: var(--warning-text); }
.scr-budget.over .scr-b-state { color: var(--critical-text); }
.scr-budget.paused .scr-b-state { color: var(--muted); }
.scr-b-used { display: flex; align-items: baseline; gap: 8px; min-width: 0; margin-top: 8px; white-space: nowrap; }
.scr-b-big { font-family: var(--font-display); font-size: 30px; line-height: 36px; font-weight: 300; letter-spacing: -0.03em; }
.scr-b-of { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--muted); }
.scr-b-line { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scr-b-actions { display: flex; gap: 8px; margin-top: 16px; }
.scr-b-actions .btn svg { transform: rotate(90deg); transition: transform 260ms var(--ease-out); }
.scr-b-actions .btn[aria-expanded="true"] { background: var(--ink); color: var(--on-ink); }
.scr-b-actions .btn[aria-expanded="true"] svg { transform: rotate(-90deg); }
.scr-b-edit { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 320ms var(--ease-out); }
.scr-budget.editing .scr-b-edit { grid-template-rows: 1fr; }
.scr-b-edit > div { min-height: 0; overflow: hidden; visibility: hidden; transition: visibility 0s linear 320ms; }
.scr-budget.editing .scr-b-edit > div { visibility: visible; transition-delay: 0s; }
.scr-b-edit-inner { margin-top: 24px; }
.scr-edit-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; padding: 12px 0; border-top: 1px solid var(--border); }
.scr-edit-text { flex: 1 1 160px; min-width: 0; }
.scr-edit-title { font-weight: 500; line-height: 20px; }
.scr-edit-hint { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; }
.scr-edit-hint.bad { color: var(--critical-text); }
.scr-edit-foot { display: flex; padding-top: 12px; border-top: 1px solid var(--border); }
.scr-stepper { flex: none; display: flex; align-items: center; gap: 4px; }
.scr-stepper .input { width: 52px; padding: 0 8px; text-align: right; }
.scr-stepper .scr-unit { min-width: 28px; color: var(--muted); }
.scr-empty-ring { width: 72px; height: 72px; margin-bottom: 8px; }
.scr-empty-ring circle { fill: none; stroke: var(--border-strong); stroke-width: 6; stroke-dasharray: 4 7; stroke-linecap: round; }
.scr-empty-card { grid-column: 1 / -1; }
.scr-empty-title { color: var(--text); font-size: 14px; font-weight: 600; }
.scr-empty-text { max-width: 52ch; }

/* Réglages du suivi : listes de réglages et aperçu de ce que vit un budget. */
.scr-settings { display: grid; grid-template-columns: minmax(0, 760px) minmax(0, 1fr); column-gap: var(--space-section); row-gap: 32px; align-items: start; }
.scr-settings > .scr-section { grid-column: 1; }
.scr-settings > .scr-aside { grid-column: 2; grid-row: 1 / span 3; position: sticky; top: 24px; }
@container (max-width: 1080px) {
  .scr-settings { grid-template-columns: minmax(0, 1fr); }
  .scr-settings > .scr-aside { grid-column: 1; grid-row: auto; position: static; }
  .scr-settings > .scr-section, .scr-settings > .scr-aside { max-width: 760px; }
}
.scr-section-head { margin-bottom: 12px; }
.scr-section-head h2 { margin: 0; font-size: 15px; line-height: 20px; font-weight: 600; }
.scr-section-head p { margin: 4px 0 0; color: var(--muted); }
.scr-set-list { border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-md), var(--highlight); overflow: hidden; }
.scr-set-row { position: relative; display: flex; align-items: center; gap: 16px; min-height: 64px; padding: 12px 20px; }
.scr-set-row + .scr-set-row::before { content: ""; position: absolute; top: 0; left: 20px; right: 20px; height: 1px; background: var(--border); }
label.scr-set-row { cursor: pointer; }
label.scr-set-row:hover { background: color-mix(in srgb, var(--surface-2) 50%, transparent); }
.scr-set-row.toggle { border: 0; }
.scr-set-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.scr-set-title { font-size: 14px; line-height: 20px; font-weight: 500; }
.scr-set-desc { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; }
.scr-set-desc.bad { color: var(--critical-text); }
.scr-set-desc b { color: var(--text-2); font-weight: 600; }
.scr-set-row .scr-stepper .input { width: 60px; }
.scr-preview { padding: 20px; }
.scr-preview .segmented { display: flex; }
.scr-preview .segmented button { flex: 1; min-width: 0; }
.scr-pv-track { position: relative; height: 10px; margin-top: 24px; border-radius: 5px; background: var(--surface-2); }
.scr-pv-fill { position: absolute; left: 0; top: 0; bottom: 0; width: 0; border-radius: 5px; background: var(--mod); }
.scr-pv-over { position: absolute; top: 0; bottom: 0; right: 0; border-radius: 0 5px 5px 0; background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--critical-text) 22%, transparent) 0 4px, transparent 4px 8px); transition: left 500ms var(--ease-out); }
.scr-pv-overfill { position: absolute; top: 0; bottom: 0; width: 0; border-radius: 0 5px 5px 0; background: var(--critical-text); }
.scr-pv-tick { position: absolute; top: -4px; width: 2px; height: 18px; margin-left: -1px; border-radius: 1px; background: var(--border-strong); transition: left 500ms var(--ease-out), background 160ms ease; }
.scr-pv-tick.passed { background: var(--ink); }
.scr-pv-dot { position: absolute; top: 50%; left: 0; width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%; background: var(--surface); box-shadow: 0 0 0 4px var(--mod), var(--shadow-sm); }
.scr-pv-dot.over { box-shadow: 0 0 0 4px var(--critical-text), var(--shadow-sm); }
.scr-pv-axis { display: flex; justify-content: space-between; margin-top: 12px; color: var(--muted); font-size: 12px; line-height: 16px; }
.scr-events { display: flex; flex-direction: column; margin-top: 24px; }
.scr-ev { display: grid; grid-template-columns: 12px 56px minmax(0, 1fr); column-gap: 12px; padding: 8px 0; color: var(--muted); transition: color 200ms ease; }
.scr-ev + .scr-ev { border-top: 1px solid var(--border); }
.scr-ev-dot { width: 8px; height: 8px; margin-top: 6px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--border-strong); transition: background 200ms ease, box-shadow 200ms ease; }
.scr-ev-time { height: 20px; align-items: center; white-space: nowrap; }
.scr-ev-text { min-width: 0; line-height: 20px; }
.scr-ev.lit { color: var(--text); }
.scr-ev.lit .scr-ev-dot { background: var(--ink); box-shadow: none; }
.scr-ev.lit .scr-ev-time { color: var(--text-2); }
.scr-ev.off { opacity: 0.6; }

/* --- Widgets --------------------------------------------------------- */

.scr-w-meta { flex: 0 1 auto; min-width: 0; max-width: 50%; overflow: hidden; text-overflow: ellipsis; color: var(--muted); font-size: 12px; white-space: nowrap; }
.widget.size-s .scr-w-meta { display: none; }

/* Temps d'écran : cadran des 24 heures. */
.scr-wday { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.scr-wday.side { flex-direction: row; align-items: center; gap: 16px; }
.scr-dial-wrap { flex: 1; min-height: 0; min-width: 0; display: grid; place-items: center; container-type: size; }
.scr-wday.side .scr-dial-wrap { flex: none; width: 120px; height: 120px; }
.scr-dial { position: relative; width: min(100cqw, 100cqh, 300px); aspect-ratio: 1; }
.scr-dial svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.scr-dial-seg { fill: none; stroke: var(--mod); stroke-width: 16; stroke-linecap: round; }
.scr-dial-seg.track { stroke: var(--surface-2); }
.scr-dial-hour { cursor: default; }
.scr-dial-tick { stroke: var(--axis); stroke-width: 1.5; stroke-linecap: round; }
.scr-dial-label { fill: var(--muted); font-size: 11px; text-anchor: middle; dominant-baseline: middle; }
.scr-dial-now { transform-origin: 150px 150px; transition: transform 1400ms var(--ease-out); }
.scr-dial-now circle { fill: var(--ink); stroke: var(--surface); stroke-width: 3; }
.scr-dial-center { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; text-align: center; pointer-events: none; }
/* La taille du total suit celle du cadran (18 % de son côté), sans dépasser 22 ou 44 px. */
.scr-dial-total { display: flex; align-items: baseline; font-family: var(--font-display); font-size: min(22px, 18cqmin); line-height: 1.2; font-weight: 300; letter-spacing: -0.03em; white-space: nowrap; }
.scr-wday.large .scr-dial-total { font-size: min(44px, 15cqmin); }
.scr-dial-total .unit { font-size: 0.4em; line-height: 1; font-weight: 400; letter-spacing: 0; color: var(--muted); margin: 0 0.12em; }
.scr-dial-sub { max-width: 150px; margin-top: 4px; color: var(--muted); font-size: 12.5px; line-height: 18px; }
.scr-wday-side { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.scr-wday-delta { color: var(--muted); font-size: 12.5px; line-height: 18px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.scr-chips { display: flex; gap: 8px; min-width: 0; }
.scr-wday.large .scr-chips { margin-top: 16px; }
.scr-chips.stacked { flex-direction: column; }
.scr-chip { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 8px; border-radius: var(--radius-sm); background: var(--surface-2); font-size: 12.5px; }
.scr-chip .app-icon { width: 18px; height: 18px; border-radius: 5px; font-size: 10px; }
.scr-chip .name { flex: 1; }
.scr-chip b { flex: none; font-weight: 600; }

/* En ce moment. */
.scr-now-app { display: flex; align-items: center; gap: 12px; min-width: 0; }
.scr-now-name { font-size: 14px; line-height: 18px; font-weight: 600; }
.scr-wnow.wide .scr-now-name { font-size: 16px; line-height: 22px; }
.scr-now-sub { color: var(--muted); font-size: 12px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scr-wnow { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.scr-now-timer { margin-top: auto; padding-top: 8px; min-width: 0; }
.scr-now-big { font-family: var(--font-display); font-size: 32px; line-height: 36px; font-weight: 300; letter-spacing: -0.03em; white-space: nowrap; }
.scr-now-line { margin-top: 2px; color: var(--muted); font-size: 12.5px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scr-now-line b { color: var(--text); font-weight: 600; }
.scr-share { height: 6px; margin-top: 8px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
.scr-share i { display: block; width: 0; height: 100%; border-radius: 3px; background: var(--mod); transition: width 900ms var(--ease-out); }
.scr-now-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: auto; }
.scr-now-grid .scr-now-big { font-size: 22px; line-height: 28px; }
.scr-now-label { color: var(--muted); font-size: 12px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Les plus utilisées : classement en direct. */
.scr-wranks { position: relative; display: flex; flex-direction: column; gap: 8px; }
.scr-wrk { display: grid; grid-template-columns: 20px 24px minmax(0, 1fr) 64px; align-items: center; gap: 12px; height: 32px; background: var(--surface); }
.scr-wrk .app-icon { width: 24px; height: 24px; border-radius: 7px; }
.scr-wrk-pos { color: var(--muted); font-size: 12px; text-align: right; transition: color 300ms ease; }
.scr-wrk.up .scr-wrk-pos { color: var(--good-text); }
.scr-wrk-main { min-width: 0; }
.scr-wrk-main .name { display: block; font-size: 13px; line-height: 16px; }
.scr-wrk .scr-track { margin-top: 4px; }
.scr-wrk-time { text-align: right; color: var(--text-2); white-space: nowrap; }

/* Cette semaine. */
.scr-wweek { position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 12px; align-items: end; padding-bottom: 22px; }
.scr-wday-col { position: relative; height: 100%; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; }
.scr-wday-col .col { width: 100%; max-width: 44px; height: 0; border-radius: 10px 10px 4px 4px; background: color-mix(in srgb, var(--mod) 35%, var(--surface-2)); transition: height 900ms var(--ease-out), background 160ms ease; }
.scr-wday-col.today .col { background: var(--mod); }
.scr-wday-col:hover .col { background: color-mix(in srgb, var(--mod) 70%, var(--surface-2)); }
.scr-wday-col.today:hover .col { background: var(--mod); }
.scr-wday-col .lbl { position: absolute; bottom: -22px; font-size: 12px; line-height: 16px; color: var(--muted); white-space: nowrap; }
.scr-wday-col.today .lbl { color: var(--text); font-weight: 600; }
.scr-wavg { position: absolute; left: 0; right: 0; bottom: 22px; height: 0; border-top: 1.5px dashed var(--text-2); opacity: 0; pointer-events: none; transition: opacity 400ms ease, bottom 900ms var(--ease-out); }

/* Budgets du jour : anneaux. */
.scr-wbudgets { display: grid; grid-template-columns: repeat(var(--scr-cols, 1), minmax(0, 1fr)); gap: 12px 16px; align-content: start; }
.scr-wb { display: grid; grid-template-columns: 40px minmax(0, 1fr); align-items: center; gap: 12px; min-width: 0; }
.scr-wb-ring { width: 40px; height: 40px; transform: rotate(-90deg); }
.scr-wb-ring circle { fill: none; stroke-width: 5; }
.scr-wb-ring .bg { stroke: var(--surface-2); }
.scr-wb-ring .fg { stroke: var(--mod); stroke-linecap: round; transition: stroke-dashoffset 1200ms var(--ease-out), stroke 300ms ease; }
.scr-wb.soon .fg { stroke: var(--warning-text); }
.scr-wb.over .fg { stroke: var(--critical-text); }
.scr-wb-text { min-width: 0; }
.scr-wb-name { display: block; font-weight: 500; line-height: 18px; }
.scr-wb-sub { font-size: 12px; line-height: 16px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scr-wb.soon .scr-wb-sub { color: var(--warning-text); }
.scr-wb.over .scr-wb-sub { color: var(--critical-text); }
.scr-wb-more { display: flex; align-items: center; height: 40px; color: var(--muted); font-size: 12px; }

`;
document.head.appendChild(style);

/* --- Catalogue des applications (noms et icônes) ------------------------ */

const catalog = { version: -1, apps: {}, loading: null };

async function ensureCatalog(request, version) {
  if (version === catalog.version) return;
  if (!catalog.loading) {
    catalog.loading = request("catalog").then((result) => {
      catalog.version = result.version;
      catalog.apps = result.apps;
    }).finally(() => { catalog.loading = null; });
  }
  await catalog.loading;
}

function appName(key) {
  const info = catalog.apps[key];
  if (info) return info.name;
  const file = key.split("\\").pop().replace(/\.exe$/, "");
  return file.charAt(0).toUpperCase() + file.slice(1);
}

function isHidden(key) {
  return Boolean(catalog.apps[key] && catalog.apps[key].hidden);
}

function appIcon(key, size = "") {
  const info = catalog.apps[key];
  const cls = `app-icon${size ? ` ${size}` : ""}`;
  if (info && info.icon) return `<img class="${cls}" src="${info.icon}" alt="" />`;
  return `<span class="${cls} placeholder">${T.escape(appName(key).charAt(0).toUpperCase())}</span>`;
}

/* Nom d'application tronqué si nécessaire, avec le nom complet en infobulle. */
function nameSpan(key, extra = "") {
  const name = T.escape(appName(key));
  return `<span class="name${extra ? ` ${extra}` : ""}" title="${name}">${name}</span>`;
}

/* --- Mise en forme -------------------------------------------------------- */

/* Marque « aucune donnée », construite à chaque lecture par le noyau. */
function none() {
  return T.none;
}

/* « 52 min », « 2 h 05 » : toujours deux chiffres après « h », pour que la
   forme reste la même quand les chiffres roulent. */
function hm(seconds) {
  const minutes = Math.max(0, Math.round((seconds || 0) / 60));
  if (minutes < 60) return `${minutes}${NB}min`;
  return `${Math.floor(minutes / 60)}${NB}h${NB}${String(minutes % 60).padStart(2, "0")}`;
}

/* « 12:47 », « 1:02:47 » : un chronomètre. */
function stopwatch(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function plural(count, word) {
  return `${count}${NB}${word}${count > 1 ? "s" : ""}`;
}

function nowSeconds() {
  const now = new Date();
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

function sinceText(milliseconds) {
  if (!milliseconds) return "";
  return T.duration((Date.now() - milliseconds) / 1000);
}

function hourLabel(hour) {
  return `De ${hour}${NB}h à ${hour + 1}${NB}h`;
}

/* Variation par rapport à une référence : texte et sens (hausse, baisse). */
function deltaHtml(current, reference) {
  const comparison = T.delta(current, reference);
  if (!comparison) return null;
  const kind = comparison.change > 2 ? "scr-up" : comparison.change < -2 ? "scr-down" : "scr-flat";
  return `<span class="${kind}">${comparison.text}</span>`;
}

/*
  Chiffres qui roulent, même quand le nombre de chiffres change : la
  nouvelle forme est posée à zéro, puis roule à l'image suivante.
  shortcut: Atelier.motion.roll pose sans rouler quand la forme change, contourné ici ; à retirer quand le noyau le gère.
*/
function rollTo(element, text) {
  const value = String(text);
  const shape = (chars) => chars.replace(/\d/g, "0");
  if (element._rollPending != null) {
    element._rollPending = value;
    return;
  }
  if (element._roll && shape(element._roll.join("")) === shape(value)) {
    M.roll(element, value);
    return;
  }
  M.roll(element, shape(value));
  if (M.still()) {
    M.roll(element, value);
    return;
  }
  void element.offsetWidth;
  element._rollPending = value;
  requestAnimationFrame(() => {
    const next = element._rollPending;
    element._rollPending = null;
    rollTo(element, next);
  });
}

/*
  Grande durée : heures et minutes roulent, l'unité en petit. Sous une
  heure, les minutes seules.
*/
function bigDuration(element, seconds) {
  const minutes = Math.max(0, Math.round((seconds || 0) / 60));
  const mode = minutes >= 60 ? "h" : "min";
  if (element._bigMode !== mode) {
    element._bigMode = mode;
    element.innerHTML = mode === "h"
      ? '<span class="rolling"></span><span class="unit">h</span><span class="rolling"></span>'
      : '<span class="rolling"></span><span class="unit">min</span>';
    element._parts = element.querySelectorAll(".rolling");
  }
  if (mode === "h") {
    rollTo(element._parts[0], String(Math.floor(minutes / 60)));
    rollTo(element._parts[1], String(minutes % 60).padStart(2, "0"));
  } else {
    rollTo(element._parts[0], String(minutes));
  }
}

/* Sous-titre d'un chiffre : il peut être tronqué en largeur étroite, son texte complet reste en infobulle. */
function setSub(node, html) {
  node.innerHTML = html;
  node.title = node.textContent;
}

/* Ajoute ou retire une classe le temps de rejouer son animation CSS. */
function replay(element, className) {
  if (!element || M.still()) return;
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

/*
  État d'enregistrement d'une page qui enregistre elle-même (Budgets) :
  « Enregistrement… », puis « Enregistré » avec une coche qui se trace.
*/
function saveIndicator(node) {
  // Même coche que l'indicateur de la fenêtre principale (shell.html, saving).
  // shortcut: recopie de l'indicateur du shell, qui n'est pas exposé hors d'autosave ; à retirer quand le noyau l'exposera.
  const CHECK = '<svg class="save-check" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';
  return {
    saving() {
      node.dataset.kind = "";
      node.title = "";
      node.innerHTML = "<span>Enregistrement…</span>";
    },
    saved(animate = true) {
      node.dataset.kind = "ok";
      node.title = "";
      node.innerHTML = `${CHECK}<span>Enregistré</span>`;
      if (animate) M.draw(node.querySelector("path"), 380);
    },
    error(text) {
      node.dataset.kind = "error";
      node.title = text;
      node.innerHTML = `${T.icon("alert", 14)}<span>${T.escape(text)}</span>`;
    },
  };
}

/* --- Graphiques de la fiche d'une application ---------------------------- */

/* Rectangle à extrémité arrondie côté données, carré côté ligne de base. */
function columnPath(x, y, width, height, radius = 4) {
  if (height <= 0) return "";
  const r = Math.min(radius, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

function niceMax(value) {
  // Graduations rondes en minutes ou en heures.
  const steps = [300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600, 28800, 36000, 43200, 57600, 86400];
  for (const step of steps) if (value <= step) return step;
  return Math.ceil(value / 3600) * 3600;
}

function tickLabel(seconds) {
  if (seconds === 0) return "0";
  if (seconds < 3600) return `${Math.round(seconds / 60)}${NB}min`;
  return `${+(seconds / 3600).toFixed(1)}${NB}h`.replace(".", ",");
}

/*
  Histogramme en colonnes de la fiche. `bars` : [{ value, label, tip,
  onClick, dim }]. Une seule série, une seule couleur.
*/
function columnChart(container, bars, options = {}) {
  const width = options.width || 720;
  const height = options.height || 190;
  const padLeft = 40;
  const padBottom = 22;
  const padTop = 10;
  const plotWidth = width - padLeft;
  const plotHeight = height - padTop - padBottom;
  const max = niceMax(Math.max(1, ...bars.map((bar) => bar.value)));
  const slot = plotWidth / bars.length;
  const barWidth = Math.min(24, Math.max(3, slot - 2 - Math.min(10, slot * 0.28)));
  const y = (value) => padTop + plotHeight - (value / max) * plotHeight;

  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${T.escape(options.label || "")}">`;
  for (const fraction of [0.5, 1]) {
    const value = max * fraction;
    svg += `<line class="gridline" x1="${padLeft}" x2="${width}" y1="${y(value)}" y2="${y(value)}"/>`;
    svg += `<text class="tick" x="${padLeft - 8}" y="${y(value) + 3.5}" text-anchor="end">${tickLabel(value)}</text>`;
  }
  bars.forEach((bar, index) => {
    const x = padLeft + index * slot + (slot - barWidth) / 2;
    const top = y(bar.value);
    svg += `<g class="slot" data-index="${index}">`;
    svg += `<rect class="hit${bar.onClick ? " clickable" : ""}" x="${padLeft + index * slot}" y="${padTop}" width="${slot}" height="${plotHeight + padBottom}"/>`;
    if (bar.value > 0) svg += `<path class="mark${bar.dim ? " dim" : ""}" d="${columnPath(x, top, barWidth, padTop + plotHeight - top)}" style="fill:var(--mod)"/>`;
    if (bar.label) svg += `<text class="tick" x="${x + barWidth / 2}" y="${height - 6}" text-anchor="middle">${T.escape(bar.label)}</text>`;
    svg += "</g>";
  });
  svg += `<line class="baseline" x1="${padLeft}" x2="${width}" y1="${padTop + plotHeight + 0.5}" y2="${padTop + plotHeight + 0.5}"/></svg>`;
  container.innerHTML = `<div class="chart">${svg}</div>`;

  container.querySelectorAll(".slot").forEach((group) => {
    const bar = bars[Number(group.dataset.index)];
    if (bar.tip) T.tip(group, bar.tip);
    if (bar.onClick) group.addEventListener("click", bar.onClick);
  });
}

function stateLabel(state) {
  return {
    ok: `${T.icon("check", 13)}Dans le budget`,
    soon: `${T.icon("alert", 13)}Bientôt atteint`,
    over: `${T.icon("ban", 13)}Dépassé`,
  }[state];
}

function metricLabel(metric) {
  return metric === "open" ? "lancée" : "au premier plan";
}

function actionLabel(action) {
  return action === "close" ? "Fermer l’application" : "Prévenir";
}

function budgetMeter(status) {
  const ratio = Math.min(1, status.used / Math.max(1, status.limit));
  return `<div class="meter ${status.state}"><div class="meter-fill" style="width:${ratio * 100}%"></div></div>`;
}

/* --- Pièces communes aux pages ------------------------------------------- */

/*
  Colonnes en HTML : `n` emplacements, une infobulle et un clic délégués.
  Le gabarit est posé une fois ; `setBars` change les hauteurs, et les
  colonnes poussent par transition CSS.
*/
function chartHtml({ id, height = 240, yLabels, xHtml = "" }) {
  return `<div class="scr-chart" style="--scr-chart-h:${height}px">
    <div class="scr-y">${yLabels.map(([top, text]) => `<span style="top:${top}%">${text}</span>`).join("")}</div>
    <div class="scr-plot">
      <span class="scr-gridline" style="top:0"></span><span class="scr-gridline" style="top:50%"></span>
      <div class="scr-bars" id="${id}"></div>
    </div>
    <div class="scr-x">${xHtml}</div>
  </div>`;
}

/* Une entrée de classement (Journée) : icône, nom, durée, barre. */
function rankRow(key) {
  return `<div class="scr-rank" data-key="${T.escape(key)}" role="button" tabindex="0">
    ${appIcon(key)}${nameSpan(key, "scr-rank-name")}<span class="scr-rank-time"></span>
    <span class="scr-track"><i></i></span>
  </div>`;
}

function onActivate(container, selector, fn) {
  container.addEventListener("click", (event) => {
    const item = event.target.closest(selector);
    if (item && container.contains(item)) fn(item, event);
  });
  container.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const item = event.target.closest(selector);
    if (!item || item !== event.target) return;
    event.preventDefault();
    fn(item, event);
  });
}

/* --- Page : la journée --------------------------------------------------- */

async function renderDay(root, ctx) {
  root.classList.add("scr-page");
  let date = ctx.params.date || T.isoDate(new Date());
  let day = null;
  let showAll = false;
  let sequence = 0;
  const TOP = 6;

  root.innerHTML = pageHead('<span id="dayTitle"></span>', '<span id="daySub"></span>', `
      <button class="btn-icon" id="previous" title="Jour précédent" type="button">${T.icon("chevronLeft", 17)}</button>
      <button class="btn" id="todayButton" type="button">Aujourd’hui</button>
      <button class="btn-icon" id="next" title="Jour suivant" type="button">${T.icon("chevronRight", 17)}</button>`) + `
    <div class="stack">
      <section class="card" aria-label="Résumé de la journée">
        <div class="scr-summary four">
          <div class="scr-stat">
            <div class="scr-stat-label" id="totalLabel">Temps d’écran</div>
            <div class="scr-big" id="total"></div>
            <div class="scr-stat-sub" id="totalSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Application la plus utilisée</div>
            <div class="scr-stat-app" id="topApp"></div>
            <div class="scr-stat-sub" id="topSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Lancements</div>
            <div class="scr-big"><span class="rolling" id="launches"></span></div>
            <div class="scr-stat-sub" id="launchesSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Activité</div>
            <div class="scr-big compact" id="activity"></div>
            <div class="scr-stat-sub" title="Première et dernière utilisation">Première et dernière utilisation</div>
          </div>
        </div>
      </section>

      <div class="scr-row">
        <section class="card">
          <div class="scr-card-head"><h2 class="card-title">Heure par heure</h2><span class="scr-meta">Temps au premier plan</span></div>
          ${chartHtml({
            id: "hours",
            yLabels: [[0, `1${NB}h`], [50, `30${NB}min`]],
            xHtml: [0, 6, 12, 18].map((hour) => `<span class="${hour ? "" : "start"}" style="left:${(hour / 24) * 100}%">${hour}${NB}h</span>`).join(""),
          })}
        </section>
        <section class="card">
          <div class="scr-card-head"><h2 class="card-title">Les plus utilisées</h2><span class="scr-meta" id="rankMeta"></span></div>
          <div class="scr-ranks" id="ranks"></div>
          <div class="empty" id="ranksEmpty" hidden>${T.icon("apps", 26)}Aucune application pour l’instant.</div>
          <button class="btn btn-ghost scr-more" id="more" type="button" hidden></button>
        </section>
      </div>

      <section class="card">
        <div class="scr-card-head">
          <h2 class="card-title">Chronologie</h2>
          <span class="scr-legend"><span><i></i>Au premier plan</span><span><i class="open"></i>Ouvert</span></span>
        </div>
        <div id="timeline"></div>
      </section>
    </div>`;

  const $ = (selector) => root.querySelector(selector);
  const hours = $("#hours");
  hours.innerHTML = Array.from({ length: 24 }, (_, hour) => `<div class="scr-bar strong" data-hour="${hour}"><i></i></div>`).join("");
  const ranks = $("#ranks");
  const rankRows = new Map();
  M.trail(ranks, ".scr-rank");

  /* Infobulle d'une heure : le total et les applications de cette heure. */
  T.tip(hours, (event) => {
    const bar = event.target.closest(".scr-bar");
    if (!bar || !day) return "";
    const hour = Number(bar.dataset.hour);
    const value = day.hours[hour];
    const apps = day.apps
      .map((app) => ({ key: app.key, value: app.hours[hour] }))
      .filter((app) => app.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 4);
    return `<div class="tooltip-title">${hourLabel(hour)}</div>
      <div class="tooltip-row"><span class="grow">Total</span><b>${value ? T.duration(value) : "–"}</b></div>
      ${apps.map((app) => `<div class="tooltip-row">${appIcon(app.key)}<span class="grow">${T.escape(appName(app.key))}</span><b>${T.duration(app.value)}</b></div>`).join("")}`;
  });

  T.tip(ranks, (event) => {
    const row = event.target.closest(".scr-rank");
    const app = row && day && day.apps.find((candidate) => candidate.key === row.dataset.key);
    if (!app) return "";
    return `<div class="tooltip-title">${T.escape(appName(app.key))}</div>
      <div class="tooltip-row"><span class="grow">Au premier plan</span><b>${T.duration(app.active)}</b></div>
      <div class="tooltip-row"><span class="grow">Ouvert</span><b>${T.duration(app.open)}</b></div>
      <div class="tooltip-row"><span class="grow">Lancements</span><b>${app.launches}</b></div>`;
  });
  onActivate(ranks, ".scr-rank", (row) => ctx.navigate("apps", { key: row.dataset.key }));

  $("#previous").addEventListener("click", () => go(T.addDays(date, -1)));
  $("#next").addEventListener("click", () => go(T.addDays(date, 1)));
  $("#todayButton").addEventListener("click", () => go(T.isoDate(new Date())));
  $("#more").addEventListener("click", () => { showAll = !showAll; fillRanks(true); });

  function fillSummary() {
    const today = T.isoDate(new Date());
    // La date complète est dessous : le titre dit « Hier » plutôt que de répéter le jour.
    const yesterday = T.isoDate(new Date(Date.now() - 864e5));
    $("#dayTitle").textContent = day.isToday ? "Aujourd’hui" : date === yesterday ? "Hier" : T.capitalize(T.dateLabel(date, "weekdayLong"));
    $("#daySub").textContent = T.capitalize(T.dateLabel(date));
    $("#todayButton").disabled = day.isToday;
    $("#next").disabled = date >= today;

    $("#totalLabel").innerHTML = `Temps d’écran${day.isToday && day.live && day.live.paused ? `${T.sep}suivi suspendu` : ""}`;
    bigDuration($("#total"), day.total);
    const delta = deltaHtml(day.total, day.average7);
    setSub($("#totalSub"), delta
      ? `${delta} par rapport à la moyenne (${T.duration(day.average7)})`
      : "Pas encore assez d’historique pour comparer");

    const top = day.apps.find((app) => app.active > 0);
    const topBox = $("#topApp");
    if (topBox.dataset.key !== (top ? top.key : "")) {
      topBox.dataset.key = top ? top.key : "";
      topBox.innerHTML = top ? `${appIcon(top.key)}${nameSpan(top.key)}` : none();
      replay(topBox, "swap-in");
    }
    setSub($("#topSub"), top ? T.duration(top.active) : "");

    rollTo($("#launches"), String(day.launches));
    const used = day.apps.filter((app) => app.active > 0 || app.open > 0).length;
    setSub($("#launchesSub"), `${plural(used, "application")} utilisée${used > 1 ? "s" : ""}`);

    const activity = $("#activity");
    const first = day.focus.length ? day.focus[0].start : null;
    const last = day.focus.length ? day.focus[day.focus.length - 1].end : null;
    if (first == null) {
      activity.dataset.mode = "none";
      activity.innerHTML = none();
    } else {
      if (activity.dataset.mode !== "range") {
        activity.dataset.mode = "range";
        activity.innerHTML = `<span class="rolling"></span><span class="scr-arrow">${T.icon("arrowRight", 18)}</span><span class="rolling"></span>`;
      }
      const [from, to] = activity.querySelectorAll(".rolling");
      rollTo(from, T.clock(first));
      rollTo(to, T.clock(last));
    }
  }

  function fillHours() {
    const current = day.isToday ? new Date().getHours() : 24;
    hours.querySelectorAll(".scr-bar").forEach((bar, hour) => {
      const value = day.hours[hour] || 0;
      bar.classList.toggle("dim", hour > current);
      bar.querySelector("i").style.height = `${Math.min(100, (value / 3600) * 100)}%`;
    });
  }

  function fillRanks(animate) {
    const apps = day.apps.filter((app) => app.active > 0 || app.open > 0);
    const shown = showAll ? apps : apps.slice(0, TOP);
    const max = Math.max(1, ...apps.map((app) => app.active));
    const before = [...ranks.querySelectorAll(".scr-rank")];
    const wanted = new Set(shown.map((app) => app.key));
    const entering = [];
    M.reorder(before.filter((row) => wanted.has(row.dataset.key)), () => {
      for (const row of before) if (!wanted.has(row.dataset.key)) { row.remove(); rankRows.delete(row.dataset.key); }
      for (const app of shown) {
        let row = rankRows.get(app.key);
        if (!row) {
          ranks.insertAdjacentHTML("beforeend", rankRow(app.key));
          row = ranks.lastElementChild;
          rankRows.set(app.key, row);
          entering.push(row);
        }
        ranks.appendChild(row);
      }
    });
    if (animate && before.length) M.stagger(entering, { step: 25 });
    for (const app of shown) {
      const row = rankRows.get(app.key);
      const name = row.querySelector(".name");
      if (name.textContent !== appName(app.key)) { name.textContent = appName(app.key); name.title = appName(app.key); }
      row.querySelector(".scr-track i").style.width = `${(app.active / max) * 100}%`;
      M.tween(row.querySelector(".scr-rank-time"), app.active, { format: T.duration, duration: 800 });
    }
    $("#ranksEmpty").hidden = apps.length > 0;
    $("#rankMeta").textContent = day.isToday ? "Aujourd’hui" : T.capitalize(T.dateLabel(date, "short"));
    const more = $("#more");
    more.hidden = apps.length <= TOP;
    more.textContent = showAll ? "Réduire la liste" : `Afficher les ${apps.length - TOP}${NB}autres`;
  }

  function fillTimeline(animate) {
    const box = $("#timeline");
    const keys = day.apps.filter((app) => app.active > 0 || app.open > 0).slice(0, 8).map((app) => app.key);
    if (!keys.length) {
      box.innerHTML = `<div class="empty">${T.icon("clock", 26)}Rien d’enregistré pour cette journée.</div>`;
      return;
    }
    const left = (second) => `${(second / 86400) * 100}%`;
    const width = (span) => `${((span.end - span.start) / 86400) * 100}%`;
    const rows = keys.map((key, index) => {
      const open = day.sessions.filter((span) => span.app === key)
        .map((span) => `<i class="open" style="left:${left(span.start)};width:${width(span)}"></i>`).join("");
      const focus = day.focus.filter((span) => span.app === key)
        .map((span) => `<i data-start="${span.start}" data-end="${span.end}" data-app="${T.escape(key)}" style="left:${left(span.start)};width:${width(span)}"></i>`).join("");
      return `<div class="scr-tl-app" style="grid-row:${index + 1}">${appIcon(key)}${nameSpan(key)}</div><div class="scr-tl-track" style="grid-row:${index + 1}">${open}${focus}</div>`;
    }).join("");
    const now = day.isToday ? `<div class="scr-tl-now"><span style="left:${left(nowSeconds())}"></span></div>` : "";
    box.innerHTML = `<div class="scr-timeline">${rows}${now}<div class="scr-tl-hours" style="grid-row:${keys.length + 1}">${[0, 6, 12, 18].map((hour) => `<span style="left:${(hour / 24) * 100}%">${hour}${NB}h</span>`).join("")}</div></div>`;
    if (animate && !M.still()) {
      box.querySelectorAll(".scr-tl-track i").forEach((block, index) => block.animate(
        [{ transform: "scaleX(0)" }, { transform: "none" }],
        { duration: 500, delay: Math.min(400, index * 6), easing: M.token("--ease-out"), fill: "backwards" },
      ));
    }
  }

  T.tip($("#timeline"), (event) => {
    const block = event.target.closest("i[data-start]");
    if (!block) return "";
    const start = Number(block.dataset.start);
    const end = Number(block.dataset.end);
    return `<div class="tooltip-title">${T.escape(appName(block.dataset.app))}</div>
      <div class="tooltip-row"><span class="grow">Au premier plan</span><b>${T.duration(end - start)}</b></div>
      <div class="tooltip-row"><span class="grow">De ${T.clock(start)} à ${T.clock(end)}</span></div>`;
  });

  async function draw(animate = false) {
    const ticket = ++sequence;
    const next = await ctx.request("day", { date });
    await ensureCatalog(ctx.request, next.catalogVersion);
    if (ticket !== sequence) return;
    day = next;
    fillSummary();
    fillHours();
    fillRanks(animate);
    fillTimeline(animate);
  }

  function go(next) {
    if (next === date) return;
    date = next;
    showAll = false;
    replay($("#dayTitle"), "swap-in");
    draw(true).catch((error) => T.toast(T.sentence(error.message || error), "error"));
  }

  await draw(true);
  M.stagger(root.querySelectorAll(".stack > .card, .scr-row > .card"), { step: 50 });
  ctx.every(15, () => { if (date === T.isoDate(new Date())) draw().catch(() => {}); });
  ctx.on("screen-time.day-changed", () => draw().catch(() => {}));
}

/* --- Page : historique --------------------------------------------------- */

async function renderHistory(root, ctx) {
  root.classList.add("scr-page");
  let period = [7, 30, 90].includes(Number(ctx.params.days)) ? Number(ctx.params.days) : 7;
  const today = T.isoDate(new Date());
  const weekdayOf = (iso) => (T.parseDate(iso).getDay() + 6) % 7;
  // Le calendrier commence le lundi d'il y a douze semaines.
  const calendarDays = 12 * 7 + weekdayOf(today) + 1;
  let range = null;
  let sequence = 0;

  const calendar = await ctx.request("range", { days: calendarDays });
  const totals = new Map(calendar.days.map((entry) => [entry.date, entry.total]));

  root.innerHTML = pageHead("Historique", "Le temps au premier plan, jour après jour.", `
    <div class="segmented" id="period" role="group" aria-label="Période">
      ${[7, 30, 90].map((value) => `<button type="button" data-days="${value}" aria-pressed="${value === period}">${value}${NB}jours</button>`).join("")}
    </div>`) + `
    <div class="stack">
      <section class="card" aria-label="Résumé de la période">
        <div class="scr-summary">
          <div class="scr-stat">
            <div class="scr-stat-label" id="totalLabel"></div>
            <div class="scr-big" id="total"></div>
            <div class="scr-stat-sub" id="totalSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Moyenne par jour</div>
            <div class="scr-big" id="average"></div>
            <div class="scr-stat-sub" id="averageSub"></div>
          </div>
          <div class="scr-stat">
            <div class="scr-stat-label">Période précédente</div>
            <div class="scr-big" id="previous"></div>
            <div class="scr-stat-sub" id="previousSub"></div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="scr-card-head"><h2 class="card-title">Par jour</h2><span class="scr-meta scr-avg-legend"><i></i>moyenne <b id="avgText"></b></span></div>
        ${chartHtml({ id: "daily", yLabels: [] })}
      </section>

      <section class="card">
        <div class="scr-card-head"><h2 class="card-title">Calendrier</h2><span class="scr-meta">13 dernières semaines</span></div>
        <div class="scr-cal" id="cal"></div>
        <div class="scr-cal-legend" id="calLegend"></div>
      </section>

      <section class="card">
        <div class="scr-card-head"><h2 class="card-title">Applications les plus utilisées</h2><span class="scr-meta" id="rankMeta"></span></div>
        <div class="scr-ranks" id="ranking"></div>
        <div class="empty" id="rankEmpty" hidden>${T.icon("chart", 26)}Pas encore d’historique sur cette période.</div>
      </section>
    </div>`;

  const $ = (selector) => root.querySelector(selector);
  const bars = $("#daily");
  const plot = bars.parentElement;
  plot.insertAdjacentHTML("beforeend", '<div class="scr-avg-line" id="avgLine"></div>');
  const yAxis = root.querySelector(".scr-y");
  const xAxis = root.querySelector(".scr-x");

  /* --- Calendrier, posé une fois ----------------------------------------- */
  const calendarMax = Math.max(0, ...calendar.days.map((entry) => entry.total));
  const level = (total) => (!total || !calendarMax ? 0 : Math.max(1, Math.min(4, Math.ceil((total / calendarMax) * 4))));
  {
    let html = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."]
      .map((label, row) => `<span class="scr-cal-wd" style="grid-row:${row + 2}">${label}</span>`).join("");
    // Le mois au-dessus de la semaine qui contient son premier jour ; chaque
    // étiquette s'étend sur trois semaines, et celle du début s'efface si le
    // mois suivant commence moins de trois semaines plus loin.
    const months = [];
    let lastMonth = -1;
    for (let index = 0; index < calendar.days.length; index += 7) {
      const week = index / 7;
      const sunday = calendar.days[Math.min(calendar.days.length - 1, index + 6)];
      const shown = week === 0 ? T.parseDate(calendar.days[0].date) : T.parseDate(sunday.date);
      if (shown.getMonth() !== lastMonth) {
        lastMonth = shown.getMonth();
        months.push({ week, label: new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(shown) });
      }
    }
    months.forEach((month, index) => {
      const next = months[index + 1];
      if (next && next.week - month.week < 3) return;
      html += `<span class="scr-cal-month" style="grid-column:${month.week + 2} / span 3">${month.label}</span>`;
    });
    calendar.days.forEach((entry, index) => {
      const week = Math.floor(index / 7);
      const row = index % 7;
      html += `<span class="scr-cell l${level(entry.total)}${entry.date === today ? " today" : ""}" data-date="${entry.date}" style="grid-column:${week + 2};grid-row:${row + 2}"></span>`;
    });
    html += '<span class="scr-cal-head" title="Moyenne par jour de la semaine"><span class="long">Moyenne par jour de la semaine</span><span class="short">Moyenne</span></span>';
    html += Array.from({ length: 7 }, (_, row) => `<div class="scr-wd-avg" style="grid-row:${row + 2}"><span class="scr-wd-track"><i></i></span><span class="scr-wd-value"></span></div>`).join("");
    $("#cal").innerHTML = html;
    $("#calLegend").innerHTML = `<span>0${NB}h</span>${[0, 1, 2, 3, 4].map((value) => `<i class="scr-cell l${value}"></i>`).join("")}<span>${calendarMax ? T.duration(calendarMax) : `1${NB}h`}</span><span class="note">Cliquez sur un jour pour l’ouvrir</span>`;
  }

  /* --- Classement ----------------------------------------------------------- */
  const ranking = $("#ranking");
  const rankRows = new Map();
  M.trail(ranking, ".scr-rk");
  onActivate(ranking, ".scr-rk", (row) => ctx.navigate("apps", { key: row.dataset.key }));

  function fillSummary() {
    $("#totalLabel").textContent = `Total sur ${period}${NB}jours`;
    bigDuration($("#total"), range.total);
    const first = range.days[0].date;
    const last = range.days[range.days.length - 1].date;
    setSub($("#totalSub"), `Du ${T.dateLabel(first, "short")} au ${T.dateLabel(last, "short")}`);
    bigDuration($("#average"), range.average);
    setSub($("#averageSub"), range.recordedDays
      ? `Sur ${plural(range.recordedDays, "jour")} enregistré${range.recordedDays > 1 ? "s" : ""}`
      : "Aucun jour enregistré");
    bigDuration($("#previous"), range.previousTotal);
    const delta = range.total ? deltaHtml(range.total, range.previousTotal) : null;
    setSub($("#previousSub"), delta ? `${delta} sur les ${period}${NB}derniers jours` : "Pas de comparaison possible");
  }

  function fillBars(rebuild) {
    const n = range.days.length;
    const max = niceMax(Math.max(3600, range.average, ...range.days.map((entry) => entry.total)));
    yAxis.innerHTML = `<span style="top:0">${tickLabel(max)}</span><span style="top:50%">${tickLabel(max / 2)}</span>`;
    if (rebuild) {
      bars.style.setProperty("--scr-n", n);
      bars.style.setProperty("--scr-gap", n <= 7 ? "24px" : n <= 30 ? "6px" : "2px");
      bars.style.setProperty("--scr-r", n <= 7 ? "8px" : n <= 30 ? "4px" : "2px");
      bars.innerHTML = range.days.map((entry, index) => `<div class="scr-bar clickable${index === n - 1 ? " strong" : ""}" data-date="${entry.date}"><i></i></div>`).join("");
    }
    const columns = bars.querySelectorAll(".scr-bar i");
    const apply = () => columns.forEach((column, index) => {
      column.style.transitionDelay = rebuild ? `${Math.round((index * 420) / n)}ms` : "0ms";
      column.style.height = `${(range.days[index].total / max) * 100}%`;
    });
    if (rebuild && !M.still()) requestAnimationFrame(() => requestAnimationFrame(apply));
    else apply();

    const line = $("#avgLine");
    line.style.bottom = `${(range.average / max) * 100}%`;
    line.style.opacity = range.average ? 1 : 0;
    M.tween($("#avgText"), range.average, { format: T.duration, duration: 700 });
    plot.querySelector(".scr-chart-empty")?.remove();
    if (!range.total) plot.insertAdjacentHTML("beforeend", '<div class="scr-chart-empty">Aucun jour enregistré sur cette période.</div>');

    // Étiquettes : chaque jour sur 7 jours, sinon tous les 5 ou 15 jours en partant d'aujourd'hui.
    const every = n <= 7 ? 1 : n <= 30 ? 5 : 15;
    xAxis.innerHTML = range.days.map((entry, index) => {
      if ((n - 1 - index) % every) return "";
      const date = T.parseDate(entry.date);
      const text = n <= 7 ? `${T.dateLabel(entry.date, "weekday")} ${date.getDate()}` : T.dateLabel(entry.date, "short");
      const end = n > 7 && index === n - 1;
      const position = end ? 100 : ((index + 0.5) / n) * 100;
      return `<span class="${end ? "end " : ""}${index === n - 1 ? "now" : ""}" style="left:${position}%">${text}</span>`;
    }).join("");
  }

  function fillCalendar() {
    const start = range.days[0].date;
    root.querySelectorAll(".scr-cell[data-date]").forEach((cell) => {
      const out = cell.dataset.date < start;
      cell.style.transitionDelay = M.still() ? "" : `${Math.min(500, Math.round((T.parseDate(today) - T.parseDate(cell.dataset.date)) / 86400000) * 5)}ms`;
      cell.classList.toggle("out", out);
    });
    // Moyenne de chaque jour de la semaine, sur les jours enregistrés de la période.
    const sums = Array(7).fill(0);
    const counts = Array(7).fill(0);
    for (const entry of range.days) {
      if (!entry.total) continue;
      const row = weekdayOf(entry.date);
      sums[row] += entry.total;
      counts[row] += 1;
    }
    const averages = sums.map((sum, row) => (counts[row] ? sum / counts[row] : 0));
    const max = Math.max(1, ...averages);
    root.querySelectorAll(".scr-wd-avg").forEach((row, index) => {
      row.querySelector("i").style.width = `${(averages[index] / max) * 100}%`;
      M.tween(row.querySelector(".scr-wd-value"), averages[index], { format: (value) => (value ? T.duration(value) : "–"), duration: 800 });
    });
  }

  function fillRanking() {
    const apps = range.apps.filter((app) => app.active > 0).slice(0, 15);
    const wanted = new Set(apps.map((app) => app.key));
    const before = [...ranking.querySelectorAll(".scr-rk:not([hidden])")];
    const entering = [];
    M.reorder(before.filter((row) => wanted.has(row.dataset.key)), () => {
      for (const row of ranking.querySelectorAll(".scr-rk")) row.hidden = !wanted.has(row.dataset.key);
      for (const app of apps) {
        let row = rankRows.get(app.key);
        if (!row) {
          ranking.insertAdjacentHTML("beforeend", `<div class="scr-rk" data-key="${T.escape(app.key)}" role="button" tabindex="0" hidden>
            <span class="scr-rk-pos"></span>${appIcon(app.key)}
            <span class="scr-rk-main"><span class="scr-rk-name" title="${T.escape(appName(app.key))}">${T.escape(appName(app.key))}</span><span class="scr-rk-note"></span></span>
            <span class="scr-track"><i></i></span><span class="scr-rk-time"></span>
          </div>`);
          row = ranking.lastElementChild;
          rankRows.set(app.key, row);
        }
        if (row.hidden) entering.push(row);
        row.hidden = false;
        ranking.appendChild(row);
      }
    });
    M.stagger(entering, { step: 30 });
    const max = Math.max(1, ...apps.map((app) => app.active));
    apps.forEach((app, index) => {
      const row = rankRows.get(app.key);
      row.querySelector(".scr-rk-pos").textContent = index + 1;
      const note = `${plural(app.days, "jour")}, ${T.duration(app.active / Math.max(1, app.days))} par jour d’usage`;
      const noteNode = row.querySelector(".scr-rk-note");
      noteNode.textContent = note;
      noteNode.title = note;
      row.querySelector(".scr-track i").style.width = `${(app.active / max) * 100}%`;
      M.tween(row.querySelector(".scr-rk-time"), app.active, { format: T.duration, duration: 800 });
    });
    $("#rankEmpty").hidden = apps.length > 0;
    $("#rankMeta").textContent = `Sur ${period}${NB}jours`;
  }

  /* --- Survol partagé : un jour s'allume dans les colonnes et dans le calendrier. */
  const dayTip = (event) => {
    const item = event.target.closest("[data-date]");
    if (!item || item.closest(".scr-cal-legend")) return "";
    const date = item.dataset.date;
    const total = totals.get(date) || 0;
    const title = T.capitalize(T.dateLabel(date));
    if (!total) return `<div class="tooltip-title">${title}</div><div class="tooltip-row"><span class="grow">Pas d’enregistrement ce jour-là</span></div>`;
    const delta = T.delta(total, range ? range.average : 0);
    return `<div class="tooltip-title">${title}</div>
      <div class="tooltip-row"><span class="grow">Temps d’écran</span><b>${T.duration(total)}</b></div>
      ${delta ? `<div class="tooltip-row"><span class="grow">Par rapport à la moyenne</span><b>${delta.text}</b></div>` : ""}
      <div class="tooltip-row"><span class="grow">Cliquer pour ouvrir la journée</span></div>`;
  };
  const highlight = (date) => {
    bars.classList.toggle("hovering", Boolean(date && bars.querySelector(`[data-date="${date}"]`)));
    root.querySelectorAll(".scr-bar.hl, .scr-cell.hl").forEach((node) => node.classList.remove("hl"));
    if (date) root.querySelectorAll(`.scr-bar[data-date="${date}"], .scr-cell[data-date="${date}"]`).forEach((node) => node.classList.add("hl"));
  };
  for (const zone of [bars, $("#cal")]) {
    T.tip(zone, dayTip);
    zone.addEventListener("mouseover", (event) => highlight(event.target.closest("[data-date]")?.dataset.date));
    zone.addEventListener("mouseleave", () => highlight(null));
    zone.addEventListener("click", (event) => {
      const item = event.target.closest("[data-date]");
      if (item) ctx.navigate("today", { date: item.dataset.date });
    });
  }

  async function draw(rebuild) {
    const ticket = ++sequence;
    const next = await ctx.request("range", { days: period });
    await ensureCatalog(ctx.request, next.catalogVersion);
    if (ticket !== sequence) return;
    range = next;
    for (const entry of range.days) totals.set(entry.date, entry.total);
    fillSummary();
    fillBars(rebuild);
    fillCalendar();
    fillRanking();
  }

  root.querySelectorAll("#period button").forEach((button) => button.addEventListener("click", () => {
    const value = Number(button.dataset.days);
    if (value === period) return;
    period = value;
    root.querySelectorAll("#period button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    draw(true).catch((error) => T.toast(T.sentence(error.message || error), "error"));
  }));

  await draw(true);
  M.stagger(root.querySelectorAll(".stack > .card"), { step: 50 });
  if (!M.still()) {
    root.querySelectorAll(".scr-cal .scr-cell[data-date]").forEach((cell, index) => cell.animate(
      [{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "none" }],
      { duration: 420, delay: 200 + Math.floor(index / 7) * 35 + (index % 7) * 12, easing: M.token("--ease-out"), fill: "backwards" },
    ));
  }
}

/* --- Page : toutes les applications ------------------------------------- */

async function renderApps(root, ctx) {
  root.classList.add("scr-page");
  const result = await ctx.request("apps");
  await ensureCatalog(ctx.request, result.catalogVersion);
  let apps = result.apps;
  let sort = { key: "total", dir: "desc" };
  let query = "";
  let showHidden = false;

  root.innerHTML = pageHead("Applications", "Toutes les applications vues par Atelier, avec leur temps cumulé.", `
      <label class="scr-search">${T.icon("search", 16)}<input class="input" id="search" type="search" placeholder="Rechercher…" autocomplete="off" aria-label="Rechercher une application" /></label>
      <button class="btn" id="hiddenToggle" type="button" aria-pressed="false">${T.icon("eye", 15)}<span>Afficher les masquées</span></button>`) + `
    <section class="card scr-apps-card">
      <div class="scr-card-head"><h2 class="card-title"><span class="rolling" id="count"></span> <span id="countWord">applications</span></h2><span class="scr-meta" id="meta"></span></div>
      <div class="scr-table" role="table" aria-label="Applications">
        <div class="scr-thead" role="row" id="thead"></div>
        <div class="scr-rows" id="rows" role="rowgroup"></div>
        <div class="empty" id="empty" hidden></div>
      </div>
    </section>`;

  const $ = (selector) => root.querySelector(selector);
  const COLUMNS = [
    { key: "name", label: "Application", left: true },
    { key: "today", label: "Aujourd’hui" },
    { key: "week", label: "7 derniers jours" },
    { key: "total", label: "Total" },
    { key: "open", label: "Ouvert (total)", cls: "scr-col-open" },
    { key: "lastUsed", label: "Dernière utilisation", cls: "scr-col-last" },
  ];
  $("#thead").innerHTML = COLUMNS.map((column) => `<button class="scr-th${column.left ? " left" : ""} ${column.cls || ""}" type="button" role="columnheader" data-sort="${column.key}">${column.label}${T.icon("arrowDown", 14)}</button>`).join("") + "<span></span>";

  const rowsBox = $("#rows");
  const rowsByKey = new Map();
  M.trail(rowsBox, ".scr-app");

  const todayIso = T.isoDate(new Date());
  const relativeDay = (iso) => {
    if (!iso) return "";
    const diff = Math.round((T.parseDate(todayIso) - T.parseDate(iso)) / 86400000);
    if (diff === 0) return "Aujourd’hui";
    if (diff === 1) return "Hier";
    return T.dateLabel(iso, "short");
  };

  function nameHtml(app) {
    const name = T.escape(appName(app.key));
    const marked = query
      ? name.replace(new RegExp(`(${T.escape(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"), "<mark>$1</mark>")
      : name;
    return `${appIcon(app.key)}<span class="name" title="${name}">${marked}</span>${isHidden(app.key) ? `<span class="scr-hidden-mark">${T.icon("eyeOff", 14)}masquée</span>` : ""}`;
  }
  const cell = (field, seconds, strong = false) => (seconds
    ? `<span class="scr-num${strong ? " strong" : ""}" data-cell="${field}" title="${T.duration(seconds)}">${T.duration(seconds)}</span>`
    : `<span class="scr-num" data-cell="${field}">${none()}</span>`);

  function rowInner(app) {
    const days = app.weekDays || [];
    const weekMax = Math.max(1, ...days);
    return `<div class="scr-app-row" tabindex="0" role="button" aria-expanded="false">
      <span class="scr-app-name" role="cell">${nameHtml(app)}</span>
      ${cell("today", app.today)}
      <span class="scr-week-cell" role="cell"><span class="scr-spark" aria-hidden="true">${days.map((value) => `<i data-h="${value ? Math.max(8, (value / weekMax) * 100) : 0}"></i>`).join("")}</span>${cell("week", app.week)}</span>
      ${cell("total", app.total, true)}
      <span class="scr-col-open">${cell("open", app.open)}</span>
      <span class="scr-num scr-col-last" title="${app.lastUsed ? T.capitalize(T.dateLabel(app.lastUsed)) : ""}">${relativeDay(app.lastUsed) || none()}</span>
      <span class="scr-chev" aria-hidden="true">${T.icon("chevronRight", 16)}</span>
    </div>
    <div class="scr-detail"><div></div></div>`;
  }

  function ensureRow(app) {
    let row = rowsByKey.get(app.key);
    if (!row) {
      row = document.createElement("div");
      row.className = "scr-app";
      row.dataset.key = app.key;
      row.setAttribute("role", "row");
      row.hidden = true;
      row.innerHTML = rowInner(app);
      rowsBox.appendChild(row);
      rowsByKey.set(app.key, row);
    }
    return row;
  }

  /* Les sept colonnes de la semaine poussent quand la ligne apparaît. */
  function growSpark(row, delay = 0) {
    row.querySelectorAll(".scr-spark i").forEach((bar, index) => {
      bar.style.transitionDelay = `${delay + index * 40}ms`;
      bar.style.height = Number(bar.dataset.h) ? `${bar.dataset.h}%` : "2px";
    });
  }

  const VALUE = {
    today: (app) => app.today,
    week: (app) => app.week,
    total: (app) => app.total,
    open: (app) => app.open,
    lastUsed: (app) => (app.lastUsed ? T.parseDate(app.lastUsed).getTime() : 0),
  };

  function visibleList() {
    const direction = sort.dir === "asc" ? 1 : -1;
    const byName = (a, b) => appName(a.key).localeCompare(appName(b.key), "fr");
    const compare = (a, b) => (sort.key === "name" ? byName(a, b) : VALUE[sort.key](a) - VALUE[sort.key](b));
    return apps
      .filter((app) => showHidden || !isHidden(app.key))
      .filter((app) => !query || appName(app.key).toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => direction * compare(a, b) || byName(a, b));
  }

  function draw(initial = false) {
    const list = visibleList();
    const shown = new Set(list.map((app) => app.key));
    list.forEach(ensureRow);
    const rows = [...rowsByKey.values()];
    const before = rows.filter((row) => !row.hidden);
    const entering = rows.filter((row) => row.hidden && shown.has(row.dataset.key));
    M.reorder(before, () => {
      for (const row of rows) {
        row.hidden = !shown.has(row.dataset.key);
        if (row.hidden) close(row);
      }
      for (const app of list) rowsBox.appendChild(rowsByKey.get(app.key));
    });
    if (!initial) {
      M.stagger(entering, { step: 25 });
      entering.forEach((row) => growSpark(row, 120));
    }
    // Le surlignage de la recherche suit la saisie.
    for (const app of list) rowsByKey.get(app.key).querySelector(".scr-app-name").innerHTML = nameHtml(app);

    root.querySelectorAll(".scr-th").forEach((th) => {
      if (th.dataset.sort === sort.key) th.setAttribute("aria-sort", sort.dir === "asc" ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });
    rollTo($("#count"), String(list.length));
    $("#countWord").textContent = list.length > 1 ? "applications" : "application";
    const hiddenCount = apps.filter((app) => isHidden(app.key)).length;
    $("#meta").textContent = hiddenCount
      ? (showHidden ? `Dont ${hiddenCount}${NB}masquée${hiddenCount > 1 ? "s" : ""}` : `${hiddenCount}${NB}masquée${hiddenCount > 1 ? "s" : ""} non affichée${hiddenCount > 1 ? "s" : ""}`)
      : "";
    const empty = $("#empty");
    empty.hidden = list.length > 0;
    $("#thead").style.visibility = list.length ? "" : "hidden";
    if (!list.length) {
      empty.innerHTML = query
        ? `${T.icon("search", 26)}<span>Aucune application ne correspond à «${NB}${T.escape(query)}${NB}».</span><button class="btn" type="button" id="clearSearch">Effacer la recherche</button>`
        : `${T.icon("apps", 26)}<span>Aucune application pour l’instant.</span>`;
      empty.querySelector("#clearSearch")?.addEventListener("click", () => {
        $("#search").value = "";
        query = "";
        draw();
        $("#search").focus();
      });
    }
  }

  /* --- Détail sous la ligne --------------------------------------------- */

  function close(row) {
    row.classList.remove("open");
    row.querySelector(".scr-app-row").setAttribute("aria-expanded", "false");
  }

  async function open(row) {
    const key = row.dataset.key;
    rowsByKey.forEach((other) => { if (other !== row) close(other); });
    row.classList.add("open");
    row.querySelector(".scr-app-row").setAttribute("aria-expanded", "true");
    const holder = row.querySelector(".scr-detail > div");
    if (!holder.firstChild) holder.innerHTML = `<div class="scr-detail-inner"><div class="scr-d-label">Chargement…</div></div>`;
    const app = await ctx.request("app", { key });
    await ensureCatalog(ctx.request, app.catalogVersion);
    if (!row.classList.contains("open")) return;
    holder.innerHTML = detailHtml(app);
    const columns = holder.querySelectorAll(".scr-d-bars i");
    // Les 30 jours poussent pendant que le détail s'ouvre.
    const apply = () => columns.forEach((bar, index) => {
      bar.style.transitionDelay = `${80 + index * 12}ms`;
      bar.style.height = `${Number(bar.dataset.h) || 0}%`;
    });
    if (M.still()) apply(); else requestAnimationFrame(() => requestAnimationFrame(apply));
    T.tip(holder.querySelector(".scr-d-bars"), (event) => {
      const bar = event.target.closest("i[data-index]");
      if (!bar) return "";
      const entry = app.days[Number(bar.dataset.index)];
      return `<div class="tooltip-title">${T.capitalize(T.dateLabel(entry.date))}</div>
        <div class="tooltip-row"><span class="grow">Au premier plan</span><b>${entry.active ? T.duration(entry.active) : "–"}</b></div>
        <div class="tooltip-row"><span class="grow">Ouvert</span><b>${entry.open ? T.duration(entry.open) : "–"}</b></div>`;
    });
    holder.querySelector(".scr-d-bars").addEventListener("click", (event) => {
      const bar = event.target.closest("i[data-index]");
      if (bar) ctx.navigate("today", { date: app.days[Number(bar.dataset.index)].date });
    });
    holder.querySelector('[data-act="budget"]').addEventListener("click", () => editBudget(ctx, key, app.budget, () => refreshDetail(row)));
    holder.querySelector('[data-act="rename"]').addEventListener("click", () => rename(row, app));
    holder.querySelector('[data-act="hide"]').addEventListener("click", () => toggleHidden(row, key));
    holder.querySelector('[data-act="day"]').addEventListener("click", () => ctx.navigate("app", { key }));
  }

  function refreshDetail(row) {
    if (row.classList.contains("open")) open(row).catch(() => {});
  }

  function detailHtml(app) {
    const info = app.info || {};
    const monthMax = Math.max(1, ...app.days.map((entry) => entry.active));
    const month = app.days.reduce((sum, entry) => sum + entry.active, 0);
    const budget = app.budget;
    const path = T.escape(info.path || app.key);
    return `<div class="scr-detail-inner">
      <div>
        <div class="scr-d-label">30 derniers jours, au premier plan</div>
        <div class="scr-d-bars">${month ? app.days.map((entry, index) => `<i data-index="${index}" data-h="${(entry.active / monthMax) * 100}"></i>`).join("") : '<span class="scr-d-empty">Jamais au premier plan sur ces 30 jours</span>'}</div>
        <div class="scr-d-axis"><span>${T.dateLabel(app.days[0].date, "short")}</span><span>Aujourd’hui</span></div>
      </div>
      <div>
        <span class="scr-path" title="${path}">${path}</span>
        <div class="scr-fact"><span>Ouvert aujourd’hui</span><span>${app.today.open ? T.duration(app.today.open) : "–"}</span></div>
        <div class="scr-fact"><span>Lancements aujourd’hui</span><span>${app.today.launches}</span></div>
        <div class="scr-fact"><span>Moyenne sur 30 jours</span><span>${T.duration(month / 30)}</span></div>
        ${app.runningSince ? `<div class="scr-fact"><span>Lancée depuis</span><span>${T.escape(sinceText(app.runningSince))}</span></div>` : ""}
        <div class="scr-fact"><span>Budget</span><span>${budget ? `${T.duration(budget.minutes * 60)} par jour${budget.enabled ? "" : ", en pause"}` : "Aucun"}</span></div>
      </div>
      <div class="scr-d-actions">
        <button class="btn" type="button" data-act="budget">${T.icon("target", 15)}${budget ? "Modifier le budget" : "Fixer un budget"}</button>
        <button class="btn" type="button" data-act="rename">${T.icon("edit", 15)}Renommer</button>
        <button class="btn" type="button" data-act="hide">${T.icon(info.hidden ? "eye" : "eyeOff", 15)}${info.hidden ? "Réafficher" : "Masquer des statistiques"}</button>
        <button class="btn btn-ghost" type="button" data-act="day">${T.icon("clock", 15)}Sessions du jour</button>
      </div>
    </div>`;
  }

  async function reloadCatalog() {
    catalog.version = -1;
    await ensureCatalog(ctx.request, -2);
  }

  async function toggleHidden(row, key) {
    const hidden = !isHidden(key);
    await ctx.request("app.hide", { key, hidden });
    await reloadCatalog();
    const name = appName(key);
    if (hidden && !showHidden) {
      // La ligne se referme puis quitte la liste ; le temps reste enregistré.
      close(row);
      if (M.still()) draw();
      else row.animate([{ opacity: 1 }, { opacity: 0, transform: "translateX(-8px)" }], { duration: 220, easing: M.token("--ease-in") }).finished.then(draw);
    } else {
      draw();
      refreshDetail(row);
    }
    T.toast(hidden ? `${name} est masquée des statistiques. Son temps reste enregistré.` : `${name} réapparaît dans les statistiques.`, "success");
  }

  function rename(row, app) {
    const info = app.info || {};
    T.dialog({
      title: "Renommer l’application",
      subtitle: `Nom d’origine${NB}: ${info.originalName || appName(app.key)}. Laissez vide pour le rétablir.`,
      build(body) {
        body.innerHTML = `<label class="field-label" for="newName">Nom affiché</label><input class="input" id="newName" value="${T.escape(info.name !== info.originalName ? info.name || "" : "")}" placeholder="${T.escape(info.originalName || appName(app.key))}" />`;
      },
      actions: [
        { label: "Annuler", ghost: true },
        {
          label: "Renommer",
          primary: true,
          run: async (closeDialog) => {
            const name = document.getElementById("newName").value;
            await ctx.request("app.rename", { key: app.key, name });
            await reloadCatalog();
            closeDialog();
            const node = row.querySelector(".scr-app-name");
            draw();
            replay(node, "swap-in");
            refreshDetail(row);
            T.toast(name.trim() ? `Renommée en «${NB}${name.trim()}${NB}».` : `Nom d’origine rétabli${NB}: ${appName(app.key)}.`, "success");
          },
        },
      ],
    });
  }

  /* --- Tri, recherche, masquées -------------------------------------------- */

  $("#thead").addEventListener("click", (event) => {
    const th = event.target.closest(".scr-th");
    if (!th) return;
    const key = th.dataset.sort;
    // Deuxième clic sur la même colonne : le sens s'inverse.
    sort = key === sort.key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" ? "asc" : "desc" };
    draw();
  });
  $("#search").addEventListener("input", (event) => { query = event.target.value.trim(); draw(); });
  $("#search").addEventListener("keydown", (event) => {
    if (event.key === "Escape" && query) { event.target.value = ""; query = ""; draw(); }
  });
  $("#hiddenToggle").addEventListener("click", (event) => {
    showHidden = !showHidden;
    const button = event.currentTarget;
    button.setAttribute("aria-pressed", String(showHidden));
    button.classList.toggle("scr-pressed", showHidden);
    button.querySelector("span").textContent = showHidden ? "Masquées affichées" : "Afficher les masquées";
    draw();
  });
  onActivate(rowsBox, ".scr-app-row", (header) => {
    const row = header.parentElement;
    if (row.classList.contains("open")) close(row);
    else open(row).catch((error) => T.toast(T.sentence(error.message || error), "error"));
  });

  draw(true);
  M.stagger([root.querySelector(".scr-apps-card")], { step: 0 });
  [...rowsByKey.values()].filter((row) => !row.hidden).forEach((row, index) => growSpark(row, 200 + Math.min(index, 20) * 30));

  // Depuis la Journée ou l'Historique : ?key=… ouvre la ligne de cette application.
  const wanted = ctx.params.key;
  if (wanted) {
    let row = rowsByKey.get(wanted);
    if (row && row.hidden && isHidden(wanted)) { $("#hiddenToggle").click(); row = rowsByKey.get(wanted); }
    if (row && !row.hidden) {
      open(row).catch(() => {});
      setTimeout(() => row.scrollIntoView({ block: "center", behavior: M.still() ? "auto" : "smooth" }), 300);
    }
  }

  // Les durées du jour avancent : la liste se met à jour sans se redessiner.
  ctx.every(60, async () => {
    const next = await ctx.request("apps").catch(() => null);
    if (!next) return;
    apps = next.apps;
    for (const app of apps) {
      const row = rowsByKey.get(app.key);
      if (!row) continue;
      for (const field of ["today", "week", "total", "open"]) {
        const node = row.querySelector(`[data-cell="${field}"]`);
        const value = app[field];
        node.className = `scr-num${field === "total" && value ? " strong" : ""}`;
        node.innerHTML = value ? T.duration(value) : none();
        node.title = value ? T.duration(value) : "";
      }
      const days = app.weekDays || [];
      const weekMax = Math.max(1, ...days);
      row.querySelectorAll(".scr-spark i").forEach((bar, index) => {
        const value = days[index] || 0;
        bar.dataset.h = value ? Math.max(8, (value / weekMax) * 100) : 0;
        bar.style.transitionDelay = "0ms";
        bar.style.height = value ? `${bar.dataset.h}%` : "2px";
      });
    }
    draw();
  });
}

/* --- Page : fiche d'une application ------------------------------------- */

/*
  Gardée pour les liens existants (l'assistant ouvre « screen-time/app ») et
  pour le détail du jour : heures et sessions. Le détail courant s'ouvre
  sous la ligne, dans la page Applications.
*/
async function renderApp(root, ctx) {
  root.classList.add("scr-page");
  const key = ctx.params.key;

  async function draw() {
    const app = await ctx.request("app", { key });
    await ensureCatalog(ctx.request, app.catalogVersion);
    const info = app.info || {};
    const week = app.days.slice(-7).reduce((sum, day) => sum + day.active, 0);
    const month = app.days.reduce((sum, day) => sum + day.active, 0);
    const budget = app.budget;

    root.innerHTML = `
      <div class="page-head">
        <button class="btn-icon" id="back" type="button" title="Retour aux applications">${T.icon("chevronLeft", 17)}</button>
        ${appIcon(key, "lg")}
        <div class="titles">
          <h1 class="page-title wrap">${T.escape(appName(key))}</h1>
          <p class="page-lede scr-path" title="${T.escape(info.path || key)}" style="margin:4px 0 0">${T.escape(info.path || key)}</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="rename" type="button">${T.icon("edit", 15)}Renommer</button>
          <button class="btn" id="hide" type="button">${T.icon(info.hidden ? "eye" : "eyeOff", 15)}${info.hidden ? "Réafficher" : "Masquer"}</button>
          <button class="btn btn-primary" id="budget" type="button">${T.icon("target", 15)}${budget ? "Modifier le budget" : "Fixer un budget"}</button>
        </div>
      </div>
      <div class="stack">
        <section class="card">
          <div class="scr-summary">
            <div class="scr-stat">
              <div class="scr-stat-label">Aujourd’hui</div>
              <div class="scr-big" id="todayValue"></div>
              <div class="scr-stat-sub" title="ouvert ${T.duration(app.today.open)}, ${plural(app.today.launches, "lancement")}">ouvert ${T.duration(app.today.open)}, ${plural(app.today.launches, "lancement")}</div>
            </div>
            <div class="scr-stat">
              <div class="scr-stat-label">7 derniers jours</div>
              <div class="scr-big" id="weekValue"></div>
              <div class="scr-stat-sub" title="${T.duration(week / 7)} par jour en moyenne">${T.duration(week / 7)} par jour en moyenne</div>
            </div>
            <div class="scr-stat">
              <div class="scr-stat-label">${app.runningSince ? "Lancée depuis" : "30 derniers jours"}</div>
              <div class="scr-big" id="thirdValue"></div>
              <div class="scr-stat-sub" data-fit>${app.runningSince ? `en cours depuis ${new Date(app.runningSince).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "au premier plan"}</div>
            </div>
          </div>
        </section>

        ${budget ? `
        <section class="card">
          <div class="card-head"><div class="card-title">Budget du jour</div><div class="spacer"></div><span class="state ${budget.state}">${stateLabel(budget.state)}</span></div>
          ${budgetMeter(budget)}
          <div class="stat-note" style="margin-top:8px">${T.duration(budget.used)} sur ${T.duration(budget.limit)} ${metricLabel(budget.metric)}${budget.extension ? ` (dont ${budget.extension}${NB}min de rallonge)` : ""}${T.sep}${actionLabel(budget.action)}</div>
        </section>` : ""}

        <section class="card">
          <div class="card-head"><div class="card-title">30 derniers jours</div><div class="spacer"></div><div class="card-sub">Temps au premier plan</div></div>
          <div id="days"></div>
        </section>

        <section class="card">
          <div class="card-head"><div class="card-title">Aujourd’hui, heure par heure</div></div>
          <div id="hours"></div>
        </section>

        <section class="card">
          <div class="card-head"><div class="card-title">Sessions d’aujourd’hui</div><div class="spacer"></div><div class="card-sub">Du lancement à la fermeture</div></div>
          <div id="sessions"></div>
        </section>
      </div>`;

    root.querySelectorAll("[data-fit]").forEach((node) => { node.title = node.textContent; });
    bigDuration(root.querySelector("#todayValue"), app.today.active);
    bigDuration(root.querySelector("#weekValue"), week);
    bigDuration(root.querySelector("#thirdValue"), app.runningSince ? (Date.now() - app.runningSince) / 1000 : month);

    root.querySelector("#back").addEventListener("click", () => ctx.navigate("apps", { key }));
    root.querySelector("#budget").addEventListener("click", () => editBudget(ctx, key, budget, draw));
    root.querySelector("#hide").addEventListener("click", async () => {
      await ctx.request("app.hide", { key, hidden: !info.hidden });
      catalog.version = -1;
      T.toast(info.hidden ? "L’application réapparaît dans les statistiques." : "L’application est masquée des statistiques. Son temps reste enregistré.", "success");
      draw();
    });
    root.querySelector("#rename").addEventListener("click", () => {
      T.dialog({
        title: "Renommer l’application",
        subtitle: `Nom d’origine${NB}: ${info.originalName || appName(key)}. Laissez vide pour le rétablir.`,
        build(body) {
          body.innerHTML = `<input class="input" id="newName" aria-label="Nom affiché" value="${T.escape(info.name !== info.originalName ? info.name || "" : "")}" placeholder="${T.escape(info.originalName || appName(key))}" />`;
        },
        actions: [
          { label: "Annuler", ghost: true },
          {
            label: "Renommer",
            primary: true,
            run: async (close) => {
              const name = document.getElementById("newName").value;
              await ctx.request("app.rename", { key, name });
              catalog.version = -1;
              close();
              draw();
            },
          },
        ],
      });
    });

    columnChart(root.querySelector("#days"), app.days.map((day, index) => ({
      value: day.active,
      label: index % 5 === 0 || index === app.days.length - 1 ? T.dateLabel(day.date, "short") : "",
      tip: `<div class="tooltip-title">${T.capitalize(T.dateLabel(day.date))}</div>
        <div class="tooltip-row"><span class="grow">Au premier plan</span><b>${T.duration(day.active)}</b></div>
        <div class="tooltip-row"><span class="grow">Ouvert</span><b>${T.duration(day.open)}</b></div>`,
      onClick: () => ctx.navigate("today", { date: day.date }),
    })), { height: 180, label: "Temps au premier plan, 30 derniers jours" });

    const currentHour = new Date().getHours();
    columnChart(root.querySelector("#hours"), app.today.hours.map((value, hour) => ({
      value,
      dim: hour > currentHour,
      label: hour % 3 === 0 ? `${hour}${NB}h` : "",
      tip: `<div class="tooltip-title">${hourLabel(hour)}</div><div class="tooltip-row"><span class="grow">Au premier plan</span><b>${T.duration(value)}</b></div>`,
    })), { height: 160, label: "Temps au premier plan, heure par heure" });

    const sessions = root.querySelector("#sessions");
    if (app.sessions.length) {
      sessions.innerHTML = `<div class="rank">${app.sessions.slice().reverse().map((session) => {
        const focused = app.focus
          .filter((span) => span.end > session.start && span.start < session.end)
          .reduce((sum, span) => sum + Math.min(span.end, session.end) - Math.max(span.start, session.start), 0);
        return `<div class="rank-row" style="grid-template-columns:minmax(0,1fr) auto auto">
          <div class="rank-name num">${T.clock(session.start)}<span class="range-arrow">${T.icon("arrowRight", 13)}</span>${T.clock(session.end)}</div>
          <div class="rank-value" style="width:auto">${T.duration(focused)} au premier plan</div>
          <div class="rank-value" style="width:90px;color:var(--text);font-weight:600">${T.duration(session.end - session.start)}</div>
        </div>`;
      }).join("")}</div>`;
    } else {
      sessions.innerHTML = `<div class="empty">${T.icon("clock", 26)}Pas lancée aujourd’hui.</div>`;
    }
  }

  await draw();
  ctx.every(15, () => draw().catch(() => {}));
}

/* --- Budgets ------------------------------------------------------------- */

/*
  Fenêtre d'un budget : création (sans `existing`) ou modification
  complète depuis la page Applications et la fiche.
*/
function editBudget(ctx, key, existing, done, taken = new Set()) {
  const minutes = existing ? existing.minutes : 60;
  const metric = existing ? existing.metric : "active";
  const action = existing ? existing.action : "notify";
  const keys = Object.keys(catalog.apps)
    .filter((candidate) => candidate === key || (!catalog.apps[candidate].hidden && !taken.has(candidate)))
    .sort((a, b) => appName(a).localeCompare(appName(b), "fr"));
  if (!keys.length) {
    T.toast("Toutes les applications ont déjà un budget.", "info");
    return;
  }
  const choice = (name, value, title, desc, checked) => `
    <label class="choice"><input type="radio" name="${name}" value="${value}" ${checked ? "checked" : ""} /><span class="choice-dot"></span>
      <span><span class="choice-title">${title}</span><span class="choice-desc">${desc}</span></span></label>`;

  T.dialog({
    title: existing ? "Modifier le budget" : "Nouveau budget",
    subtitle: "Une durée quotidienne, remise à zéro chaque nuit à minuit.",
    build(body) {
      body.innerHTML = `
        <div class="field">
          <label class="field-label" for="budgetApp">Application</label>
          <select class="input" id="budgetApp" ${key ? "disabled" : ""}>
            ${keys.map((candidate) => `<option value="${T.escape(candidate)}" ${candidate === key ? "selected" : ""}>${T.escape(appName(candidate))}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <span class="field-label">Durée par jour</span>
          <div class="input-group">
            <input class="input" id="budgetHours" inputmode="numeric" aria-label="Heures" value="${Math.floor(minutes / 60)}" /><span class="input-suffix">h</span>
            <input class="input" id="budgetMinutes" inputmode="numeric" aria-label="Minutes" value="${minutes % 60}" /><span class="input-suffix">min</span>
          </div>
        </div>
        <div class="field">
          <span class="field-label">Ce qui est compté</span>
          <div class="choices">
            ${choice("metric", "active", "Le temps au premier plan", "Quand l’application est devant vous et que vous êtes là.", metric === "active")}
            ${choice("metric", "open", "Le temps où elle est lancée", "Même réduite ou en arrière-plan. Plus strict.", metric === "open")}
          </div>
        </div>
        <div class="field" style="margin-bottom:0">
          <span class="field-label">Quand le budget est épuisé</span>
          <div class="choices">
            ${choice("action", "notify", "Prévenir", "Une notification à l’approche puis à l’épuisement, et des rappels ensuite.", action === "notify")}
            ${choice("action", "close", "Fermer l’application", "Après un compte à rebours. Une rallonge reste possible depuis la notification.", action === "close")}
          </div>
        </div>`;
    },
    actions: [
      ...(existing ? [{
        label: "Supprimer",
        danger: true,
        run: async (close) => {
          await ctx.request("budget.delete", { key });
          close();
          T.toast("Budget supprimé.", "success");
          done();
        },
      }, { spacer: true }] : []),
      { label: "Annuler", ghost: true },
      {
        label: existing ? "Enregistrer" : "Ajouter le budget",
        primary: true,
        run: async (close) => {
          const hoursField = document.getElementById("budgetHours");
          const minutesField = document.getElementById("budgetMinutes");
          const hoursText = hoursField.value.trim();
          const minutesText = minutesField.value.trim();
          const total = (parseInt(hoursText, 10) || 0) * 60 + (parseInt(minutesText, 10) || 0);
          const wrong = !/^\d*$/.test(hoursText) || !/^\d*$/.test(minutesText) || total <= 0;
          hoursField.classList.toggle("invalid", wrong);
          minutesField.classList.toggle("invalid", wrong);
          if (wrong) {
            T.toast("Indiquez une durée d’au moins une minute.", "error");
            hoursField.focus();
            return;
          }
          const budget = {
            app: key || document.getElementById("budgetApp").value,
            minutes: Math.min(1440, total),
            metric: document.querySelector('input[name="metric"]:checked').value,
            action: document.querySelector('input[name="action"]:checked').value,
            enabled: existing ? existing.enabled : true,
          };
          try {
            await ctx.request("budget.save", { budget });
            close();
            T.toast(`Budget enregistré${NB}: ${T.duration(budget.minutes * 60)} par jour pour ${appName(budget.app)}.`, "success");
            done(budget.app);
          } catch (error) {
            T.toast(T.sentence(error.message || error), "error");
          }
        },
      },
    ],
  });
}

async function renderBudgets(root, ctx) {
  root.classList.add("scr-page");
  let settings = await ctx.request("settings");
  const lede = () => `Une durée par jour et par application, remise à zéro à minuit. Atelier prévient ${settings.warn_minutes}${NB}min avant la fin${NB}; selon le budget, il rappelle ensuite à l’ordre ou ferme l’application après ${settings.close_grace_seconds}${NB}s de compte à rebours.`;

  root.innerHTML = pageHead("Budgets", lede(),
    `${T.saveState()}<button class="btn btn-primary" id="add" type="button">${T.icon("plus", 15)}Nouveau budget</button>`) +
    '<div class="scr-budget-grid" id="grid"></div>';

  const $ = (selector) => root.querySelector(selector);
  const grid = $("#grid");
  const saver = saveIndicator($(".save-state"));
  const cards = new Map();
  let statuses = [];

  // Anneau du budget, et anneau intérieur du dépassement (un deuxième tour = le budget encore une fois).
  const R = 60;
  const C = 2 * Math.PI * R;
  const R2 = 49;
  const C2 = 2 * Math.PI * R2;
  const METRIC = { active: ["Au premier plan", "au premier plan", "Quand l’application est devant vous et que vous êtes là."], open: ["Lancée", "lancée", "Même réduite ou en arrière-plan. Plus strict."] };
  const ACTION = { notify: ["Prévenir", "Une notification à l’approche puis à la fin, et des rappels ensuite."], close: ["Fermer l’application", "Après un compte à rebours. Une rallonge reste possible depuis la notification."] };
  const STATE = { ok: ["check", "Dans le budget"], soon: ["alert", "Bientôt atteint"], over: ["ban", "Dépassé"], paused: ["pause", "En pause"] };

  function cardHtml(status) {
    const key = T.escape(status.app);
    const segmented = (field, options, current) => `<div class="segmented" data-field="${field}" role="group">${Object.entries(options).map(([value, [label]]) => `<button type="button" data-value="${value}" aria-pressed="${value === current}">${label}</button>`).join("")}</div>`;
    return `<section class="card scr-budget" data-key="${key}">
      <div class="scr-b-head">
        ${appIcon(status.app)}
        <span class="scr-b-titles">${nameSpan(status.app, "scr-b-name")}<span class="scr-b-sub"></span></span>
        <label class="toggle scr-switch"><input type="checkbox" data-field="enabled" aria-label="Budget actif" ${status.enabled ? "checked" : ""} /><span class="track"><span class="thumb"></span></span></label>
      </div>
      <div class="scr-b-body">
        <div class="scr-ring-box">
          <svg class="scr-ring" viewBox="0 0 140 140" aria-hidden="true"><g transform="rotate(-90 70 70)">
            <circle class="base" cx="70" cy="70" r="${R}" />
            <circle class="fill" cx="70" cy="70" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C}" />
            <circle class="lap-base" cx="70" cy="70" r="${R2}" />
            <circle class="lap" cx="70" cy="70" r="${R2}" stroke-dasharray="${C2}" stroke-dashoffset="${C2}" />
          </g><line class="notch" x1="70" y1="5" x2="70" y2="15" /></svg>
          <div class="scr-ring-center"><span class="scr-ring-value"></span><span class="scr-ring-label"></span></div>
        </div>
        <div class="scr-b-info">
          <span class="scr-b-state"></span>
          <div class="scr-b-used"><span class="scr-b-big"></span><span class="scr-b-of"></span></div>
          <div class="scr-b-line"></div>
          <div class="scr-b-actions"><button class="btn" type="button" data-edit aria-expanded="false">${T.icon("chevronRight", 15)}Modifier</button></div>
        </div>
      </div>
      <div class="scr-b-edit"><div><div class="scr-b-edit-inner">
        <div class="scr-edit-row">
          <div class="scr-edit-text"><div class="scr-edit-title">Durée par jour</div><div class="scr-edit-hint" data-hint="duration">Remise à zéro chaque nuit à minuit.</div></div>
          <div class="scr-stepper">
            <button class="btn-icon" type="button" data-step="-15" title="15 minutes de moins">${T.icon("minus", 16)}</button>
            <input class="input" inputmode="numeric" data-field="hours" aria-label="Heures" /><span class="scr-unit">h</span>
            <input class="input" inputmode="numeric" data-field="mins" aria-label="Minutes" /><span class="scr-unit">min</span>
            <button class="btn-icon" type="button" data-step="15" title="15 minutes de plus">${T.icon("plus", 16)}</button>
          </div>
        </div>
        <div class="scr-edit-row">
          <div class="scr-edit-text"><div class="scr-edit-title">Ce qui est compté</div><div class="scr-edit-hint" data-hint="metric"></div></div>
          ${segmented("metric", METRIC, status.metric)}
        </div>
        <div class="scr-edit-row">
          <div class="scr-edit-text"><div class="scr-edit-title">Quand le budget est épuisé</div><div class="scr-edit-hint" data-hint="action"></div></div>
          ${segmented("action", ACTION, status.action)}
        </div>
        <div class="scr-edit-foot"><button class="btn btn-ghost btn-danger" type="button" data-delete>${T.icon("trash", 15)}Supprimer le budget</button></div>
      </div></div></div>
    </section>`;
  }

  /* Met une carte à jour : anneau, chiffres, état. `first` : entrée, le deuxième tour attend le premier. */
  function update(card, status, first = false) {
    const used = status.used;
    const limit = Math.max(1, status.limit);
    const state = status.enabled ? status.state : "paused";
    card.classList.remove("ok", "soon", "over", "paused");
    card.classList.add(state);
    const sub = `${T.duration(status.minutes * 60)} par jour, ${METRIC[status.metric][1]}, ${ACTION[status.action][0].toLowerCase()}`;
    const subNode = card.querySelector(".scr-b-sub");
    subNode.textContent = sub;
    subNode.title = sub;
    const [stateIcon, stateText] = STATE[state];
    card.querySelector(".scr-b-state").innerHTML = `${T.icon(stateIcon, 14)}${stateText}`;
    rollTo(card.querySelector(".scr-b-big"), hm(used));
    const of = card.querySelector(".scr-b-of");
    of.textContent = `sur ${T.duration(limit)}`;
    of.title = of.textContent;
    const line = `${status.metric === "open" ? "Lancée" : "Au premier plan"} aujourd’hui${status.extension ? `, dont ${status.extension}${NB}min de rallonge` : ""}`;
    card.querySelector(".scr-b-line").textContent = line;
    card.querySelector(".scr-b-line").title = line;

    const over = used >= limit;
    const reached = over && used - limit < 60;
    rollTo(card.querySelector(".scr-ring-value"), state === "paused" ? "–" : reached ? hm(0) : over ? `+${hm(used - limit)}` : hm(limit - used));
    card.querySelector(".scr-ring-label").textContent = state === "paused" ? "en pause" : reached ? "atteint" : over ? "de trop" : "restantes";

    const fill = card.querySelector(".fill");
    const lap = card.querySelector(".lap");
    const apply = () => {
      fill.style.strokeDashoffset = C * (1 - Math.min(1, used / limit));
      lap.style.transitionDelay = first ? "1000ms" : "0ms";
      lap.style.strokeDashoffset = C2 * (1 - Math.min(1, Math.max(0, (used - limit) / limit)));
    };
    if (first && !M.still()) M.onEnter(card, () => requestAnimationFrame(apply));
    else apply();
    // L'encoche : le moment où Atelier prévient, quelques minutes avant la fin.
    const warn = settings.warn_minutes * 60;
    const notch = card.querySelector(".notch");
    notch.style.display = warn > 0 && warn < limit ? "" : "none";
    notch.style.transform = `rotate(${((limit - warn) / limit) * 360}deg)`;

    const editing = card.contains(document.activeElement) && document.activeElement.matches(".input");
    if (!editing && !card._typing) {
      card.querySelector('[data-field="hours"]').value = Math.floor(status.minutes / 60);
      card.querySelector('[data-field="mins"]').value = status.minutes % 60;
    }
    card.querySelector('[data-hint="metric"]').textContent = METRIC[status.metric][2];
    card.querySelector('[data-hint="action"]').textContent = ACTION[status.action][1];
    card.querySelectorAll(".segmented").forEach((group) => {
      const current = status[group.dataset.field];
      group.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.value === current)));
    });
    const toggle = card.querySelector('[data-field="enabled"]');
    toggle.checked = status.enabled;
    toggle.closest("label").title = status.enabled ? "Mettre en pause" : "Reprendre";
  }

  function showEmpty() {
    cards.clear();
    grid.innerHTML = `<section class="card scr-empty-card"><div class="empty">
      <svg class="scr-empty-ring" viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" /></svg>
      <div class="scr-empty-title">Aucun budget</div>
      <div class="scr-empty-text">Fixez par exemple 1${NB}h${NB}30 de jeu par jour${NB}: Atelier vous prévient à l’approche, puis ferme le jeu si vous le souhaitez.</div>
      <button class="btn btn-primary" type="button" id="addEmpty" style="margin-top:12px">${T.icon("plus", 15)}Nouveau budget</button>
    </div></section>`;
    $("#addEmpty").addEventListener("click", addBudget);
  }

  function apply(list, entering = null) {
    statuses = list;
    if (!list.length) {
      showEmpty();
      return;
    }
    if (!cards.size) grid.innerHTML = "";
    const wanted = new Set(list.map((status) => status.app));
    for (const [key, card] of cards) {
      if (!wanted.has(key)) { card.remove(); cards.delete(key); }
    }
    const fresh = [];
    for (const status of list) {
      let card = cards.get(status.app);
      if (!card) {
        grid.insertAdjacentHTML("beforeend", cardHtml(status));
        card = grid.lastElementChild;
        cards.set(status.app, card);
        fresh.push(card);
        update(card, status, true);
      } else {
        update(card, status);
      }
      grid.appendChild(card);
    }
    M.stagger(entering ? fresh.filter((card) => card.dataset.key === entering) : fresh, { step: 60 });
  }

  async function draw(entering = null) {
    const result = await ctx.request("budgets");
    await ensureCatalog(ctx.request, result.catalogVersion);
    apply(result.budgets, entering);
  }

  /* Enregistre un budget modifié dans sa carte. */
  async function save(key, patch) {
    const status = statuses.find((candidate) => candidate.app === key);
    if (!status) return;
    const budget = { app: key, minutes: status.minutes, metric: status.metric, action: status.action, enabled: status.enabled, ...patch };
    Object.assign(status, patch);
    const card = cards.get(key);
    if (card) update(card, status);
    saver.saving();
    try {
      const list = await ctx.request("budget.save", { budget });
      apply(list);
      saver.saved();
    } catch (error) {
      saver.error(T.sentence(error.message || error));
      T.toast(T.sentence(error.message || error), "error");
    }
  }

  function addBudget() {
    editBudget(ctx, null, null, (key) => {
      draw(key).then(() => cards.get(key)?.scrollIntoView({ block: "nearest", behavior: M.still() ? "auto" : "smooth" }));
      saver.saved();
    }, new Set(statuses.map((status) => status.app)));
  }

  async function remove(card, key) {
    const ok = await T.confirm("Supprimer ce budget ?", `Le budget de ${appName(key)} disparaît. Le temps déjà compté reste dans l’historique.`, "Supprimer");
    if (!ok) return;
    saver.saving();
    try {
      const list = await ctx.request("budget.delete", { key });
      await M.leave(card, "shrink");
      // Les cartes suivantes glissent pour reprendre la place.
      const others = [...grid.querySelectorAll(".scr-budget")].filter((other) => other !== card);
      M.reorder(others, () => { card.remove(); cards.delete(key); });
      apply(list);
      saver.saved();
      T.toast(`Budget de ${appName(key)} supprimé.`, "success");
    } catch (error) {
      saver.error(T.sentence(error.message || error));
    }
  }

  grid.addEventListener("click", (event) => {
    const card = event.target.closest(".scr-budget");
    if (!card) return;
    const key = card.dataset.key;
    const editButton = event.target.closest("[data-edit]");
    if (editButton) {
      const editing = card.classList.toggle("editing");
      editButton.setAttribute("aria-expanded", String(editing));
      return;
    }
    const step = event.target.closest("[data-step]");
    if (step) {
      const status = statuses.find((candidate) => candidate.app === key);
      const minutes = Math.max(15, Math.min(1440, status.minutes + Number(step.dataset.step)));
      clearDurationError(card);
      if (minutes !== status.minutes) save(key, { minutes });
      return;
    }
    const choice = event.target.closest(".segmented button");
    if (choice) {
      const field = choice.closest(".segmented").dataset.field;
      const status = statuses.find((candidate) => candidate.app === key);
      if (status[field] !== choice.dataset.value) save(key, { [field]: choice.dataset.value });
      return;
    }
    if (event.target.closest("[data-delete]")) remove(card, key);
  });
  grid.addEventListener("change", (event) => {
    if (event.target.dataset.field !== "enabled") return;
    save(event.target.closest(".scr-budget").dataset.key, { enabled: event.target.checked });
  });
  // Durée tapée au clavier : enregistrée après une pause de frappe.
  grid.addEventListener("input", (event) => {
    const field = event.target.dataset.field;
    if (field !== "hours" && field !== "mins") return;
    const card = event.target.closest(".scr-budget");
    clearTimeout(card._typing);
    card._typing = setTimeout(() => {
      card._typing = 0;
      const hoursText = card.querySelector('[data-field="hours"]').value.trim();
      const minutesText = card.querySelector('[data-field="mins"]').value.trim();
      const total = (Number(hoursText) || 0) * 60 + (Number(minutesText) || 0);
      const wrong = !/^\d*$/.test(hoursText) || !/^\d*$/.test(minutesText) || total <= 0;
      card.querySelectorAll(".scr-stepper .input").forEach((input) => input.classList.toggle("invalid", wrong));
      const hint = card.querySelector('[data-hint="duration"]');
      hint.classList.toggle("bad", wrong);
      hint.textContent = wrong ? "Indiquez une durée d’au moins une minute." : "Remise à zéro chaque nuit à minuit.";
      if (wrong) {
        saver.error(`À corriger${NB}: durée du budget ${appName(card.dataset.key)}`);
        return;
      }
      save(card.dataset.key, { minutes: Math.min(1440, total) });
    }, 700);
  });
  function clearDurationError(card) {
    card.querySelectorAll(".scr-stepper .input").forEach((input) => input.classList.remove("invalid"));
    const hint = card.querySelector('[data-hint="duration"]');
    hint.classList.remove("bad");
    hint.textContent = "Remise à zéro chaque nuit à minuit.";
  }

  $("#add").addEventListener("click", addBudget);
  saver.saved(false);
  await draw();
  ctx.every(10, () => draw().catch(() => {}));
  ctx.every(60, async () => {
    settings = await ctx.request("settings").catch(() => settings);
    root.querySelector(".page-lede").innerHTML = lede();
  });
}

/* --- Réglages du suivi --------------------------------------------------- */

async function renderSettings(root, ctx) {
  root.classList.add("scr-page");
  const [settings, live] = await Promise.all([ctx.request("settings"), ctx.request("live")]);

  // Bornes et pas de chaque durée : les mêmes que la moitié Rust (Settings::clamp).
  const NUMBERS = {
    idle: { key: "idle_minutes", unit: "min", step: 1, min: 1, max: 120 },
    warn: { key: "warn_minutes", unit: "min", step: 1, min: 0, max: 120 },
    extension: { key: "extension_minutes", unit: "min", step: 5, min: 1, max: 240 },
    grace: { key: "close_grace_seconds", unit: "s", step: 10, min: 10, max: 600 },
    reminder: { key: "reminder_minutes", unit: "min", step: 5, min: 5, max: 240 },
  };

  const numberRow = (id, title, hint) => `
    <div class="scr-set-row">
      <span class="scr-set-text"><label class="scr-set-title" for="${id}">${title}</label><span class="scr-set-desc" data-default="${T.escape(hint)}">${hint}</span></span>
      <span class="scr-stepper">
        <button class="btn-icon" type="button" data-step="-1" data-for="${id}" title="Moins">${T.icon("minus", 16)}</button>
        <input class="input" id="${id}" inputmode="numeric" value="${settings[NUMBERS[id].key]}" />
        <span class="scr-unit">${NUMBERS[id].unit}</span>
        <button class="btn-icon" type="button" data-step="1" data-for="${id}" title="Plus">${T.icon("plus", 16)}</button>
      </span>
    </div>`;

  root.innerHTML = pageHead("Réglages du suivi", "Comment Atelier décide qu’une application est utilisée, et comment se comportent les budgets.", T.saveState()) + `
    <div class="scr-settings">
      <section class="scr-section">
        <div class="scr-section-head"><h2>Suivi</h2><p>Quand une application compte comme utilisée.</p></div>
        <div class="scr-set-list">
          <label class="scr-set-row toggle" data-autosave="off">
            <span class="scr-set-text"><span class="scr-set-title">Suspendre le suivi</span><span class="scr-set-desc" id="pausedDesc"></span></span>
            <input type="checkbox" id="paused" ${live.paused ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
          </label>
          <label class="scr-set-row toggle">
            <span class="scr-set-text"><span class="scr-set-title">Le plein écran compte comme une utilisation</span><span class="scr-set-desc">Une manette ou un film ne produisent aucune saisie aux yeux de Windows. Sans cette option, une partie à la manette passerait pour une absence.</span></span>
            <input type="checkbox" id="fullscreen" ${settings.fullscreen_counts_as_active ? "checked" : ""} /><span class="track"><span class="thumb"></span></span>
          </label>
          ${numberRow("idle", "Absence au bout de", "Sans clavier ni souris pendant ce temps, l’application au premier plan cesse d’être comptée.")}
        </div>
      </section>

      <section class="scr-section">
        <div class="scr-section-head"><h2>Budgets</h2><p>Ce qui se passe quand un budget arrive à sa fin.</p></div>
        <div class="scr-set-list">
          ${numberRow("warn", "Prévenir avant la fin", "0 pour ne pas prévenir.")}
          ${numberRow("extension", "Rallonge accordée", "Proposée par le bouton de la notification.")}
          ${numberRow("grace", "Compte à rebours avant fermeture", "De 10 à 600 secondes.")}
          ${numberRow("reminder", "Rappel en cas de dépassement", `Budgets «${NB}Prévenir${NB}» uniquement.`)}
        </div>
      </section>

      <aside class="scr-aside" aria-label="Aperçu">
        <div class="scr-section-head"><h2>Ce que vit un budget</h2><p>Exemple${NB}: 1${NB}h${NB}30 par jour, avec ces réglages.</p></div>
        <div class="card scr-preview">
          <div class="segmented" id="mode" role="group" aria-label="Quand le budget est épuisé" data-autosave="off">
            <button type="button" data-value="notify" aria-pressed="true">Prévenir</button>
            <button type="button" data-value="close" aria-pressed="false">Fermer l’application</button>
          </div>
          <div class="scr-pv-track">
            <span class="scr-pv-over" id="pvOver"></span>
            <span class="scr-pv-fill" id="pvFill"></span>
            <span class="scr-pv-overfill" id="pvOverfill"></span>
            <span id="pvTicks"></span>
            <span class="scr-pv-dot" id="pvDot"></span>
          </div>
          <div class="scr-pv-axis"><span id="pvStart"></span><span id="pvEnd"></span></div>
          <div class="scr-events" id="pvEvents"></div>
        </div>
      </aside>

      <section class="scr-section">
        <div class="scr-section-head"><h2>Données</h2><p>Un fichier JSON par journée, lisible et exportable. Rien ne quitte cet ordinateur.</p></div>
        <div class="scr-set-list">
          <div class="scr-set-row">
            <span class="scr-set-text"><span class="scr-set-title">Dossier du module</span><span class="scr-set-desc">L’historique, les budgets et les réglages du suivi.</span></span>
            <button class="btn" id="openData" type="button">${T.icon("folder", 15)}Ouvrir le dossier</button>
          </div>
        </div>
      </section>
    </div>`;

  const $ = (selector) => root.querySelector(selector);

  function drawPaused() {
    $("#pausedDesc").innerHTML = $("#paused").checked
      ? "<b>Le suivi est en pause.</b> Il reprend tout seul au prochain lancement d’Atelier."
      : "Plus rien n’est compté tant que l’interrupteur est actif. Reprend tout seul au prochain lancement d’Atelier.";
  }
  drawPaused();
  $("#paused").addEventListener("change", async (event) => {
    drawPaused();
    try {
      await ctx.request("pause", { paused: event.target.checked });
    } catch (error) {
      event.target.checked = !event.target.checked;
      drawPaused();
      T.toast(T.sentence(error.message || error), "error");
    }
  });

  /* Valeur d'un champ : nombre entier dans ses bornes, sinon le message à afficher. */
  function check(id) {
    const spec = NUMBERS[id];
    const text = $(`#${id}`).value.trim();
    if (!/^\d+$/.test(text)) return { error: "chaque durée doit être un nombre entier" };
    const value = Number(text);
    if (value < spec.min || value > spec.max) {
      return { error: id === "grace" ? `le compte à rebours va de 10 à 600${NB}s` : `entre ${spec.min} et ${spec.max}${NB}${spec.unit}` };
    }
    return { value };
  }

  function setError(id, message) {
    const input = $(`#${id}`);
    const desc = input.closest(".scr-set-row").querySelector(".scr-set-desc");
    input.classList.toggle("invalid", Boolean(message));
    desc.classList.toggle("bad", Boolean(message));
    desc.textContent = message ? `${T.capitalize(message)}.` : desc.dataset.default;
  }

  async function save() {
    const results = Object.fromEntries(Object.keys(NUMBERS).map((id) => [id, check(id)]));
    let firstError = null;
    for (const [id, result] of Object.entries(results)) {
      setError(id, result.error || "");
      if (result.error && !firstError) firstError = result.error;
    }
    if (firstError) throw T.invalidInput(firstError);
    const next = { ...settings, fullscreen_counts_as_active: $("#fullscreen").checked };
    for (const [id, result] of Object.entries(results)) next[NUMBERS[id].key] = result.value;
    const saved = await ctx.request("settings.save", { settings: next });
    Object.assign(settings, saved || next);
    drawPreview();
  }
  const saver = T.autosave(root, save);

  // − et + : la valeur glisse dans le sens du pas, puis s'enregistre.
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-step]");
    if (!button) return;
    const id = button.dataset.for;
    const spec = NUMBERS[id];
    const input = $(`#${id}`);
    const direction = Number(button.dataset.step);
    const current = Number.parseInt(input.value, 10);
    const base = Number.isFinite(current) ? current : settings[spec.key];
    const next = Math.max(spec.min, Math.min(spec.max, base + direction * spec.step));
    if (next === current && !input.classList.contains("invalid")) return;
    input.value = next;
    if (!M.still()) input.animate([{ transform: `translateY(${direction * -6}px)`, opacity: 0.3 }, { transform: "none", opacity: 1 }], { duration: 260, easing: M.token("--ease-out") });
    saver.flush();
  });

  $("#openData").addEventListener("click", () => ctx.request("open.data").catch((error) => T.toast(T.sentence(error.message || error), "error")));

  /* --- Aperçu : ce que vit un budget de 1 h 30 ------------------------------- */
  const LIMIT = 90;
  const START = 60;
  const END = 150;
  let mode = "notify";
  let progress = 0;
  let started = performance.now();
  const at = (minute) => ((minute - START) / (END - START)) * 100;
  const clock = (minute) => `${Math.floor(minute / 60)}${NB}h${NB}${String(Math.round(minute) % 60).padStart(2, "0")}`;
  $("#pvStart").textContent = clock(START);
  $("#pvEnd").textContent = clock(END);

  function events() {
    const warn = settings.warn_minutes;
    const extra = `${settings.extension_minutes}${NB}min`;
    const list = [{ minute: LIMIT - warn, time: warn ? clock(LIMIT - warn) : "–", text: warn ? `Notification${NB}: plus que ${warn}${NB}min` : "Pas de notification avant la fin", off: !warn }];
    if (mode === "notify") {
      list.push({ minute: LIMIT, time: clock(LIMIT), text: `Budget épuisé${NB}: notification, avec une rallonge de ${extra}` });
      const reminder = settings.reminder_minutes;
      list.push({ minute: LIMIT + reminder, time: clock(LIMIT + reminder), text: `Rappel, puis toutes les ${reminder}${NB}min` });
    } else {
      const grace = settings.close_grace_seconds;
      list.push({ minute: LIMIT, time: clock(LIMIT), text: `Budget épuisé${NB}: compte à rebours de ${grace}${NB}s, rallonge de ${extra} possible` });
      list.push({ minute: LIMIT + grace / 60, time: clock(LIMIT + grace / 60), text: "L’application se ferme" });
    }
    return list;
  }
  // Les repères sur la piste : la notification, la limite, puis les rappels ou la fermeture.
  function ticks() {
    const list = settings.warn_minutes ? [LIMIT - settings.warn_minutes] : [];
    list.push(LIMIT);
    if (mode === "notify") for (let minute = LIMIT + settings.reminder_minutes; minute <= END; minute += settings.reminder_minutes) list.push(minute);
    else list.push(LIMIT + settings.close_grace_seconds / 60);
    return list.filter((minute) => minute >= START && minute <= END);
  }
  const stopAt = () => (mode === "close" ? Math.min(END, LIMIT + settings.close_grace_seconds / 60) : END);

  function drawPreview() {
    const box = $("#pvEvents");
    const list = events();
    if (box.children.length !== list.length) {
      box.innerHTML = list.map(() => '<div class="scr-ev"><span class="scr-ev-dot"></span><span class="scr-ev-time"></span><span class="scr-ev-text"></span></div>').join("");
    }
    list.forEach((entry, index) => {
      const row = box.children[index];
      row.dataset.minute = entry.minute;
      row.classList.toggle("off", Boolean(entry.off));
      const time = row.querySelector(".scr-ev-time");
      if (entry.time === "–") { time._roll = null; time.classList.remove("rolling"); time.textContent = "–"; }
      else rollTo(time, entry.time);
      row.querySelector(".scr-ev-text").textContent = entry.text;
    });
    // Les repères glissent à leur nouvelle place plutôt que d'être recréés.
    const holder = $("#pvTicks");
    const wanted = ticks();
    while (holder.children.length > wanted.length) holder.lastElementChild.remove();
    while (holder.children.length < wanted.length) holder.insertAdjacentHTML("beforeend", `<span class="scr-pv-tick" style="left:${at(LIMIT)}%"></span>`);
    requestAnimationFrame(() => [...holder.children].forEach((tick, index) => {
      tick.dataset.minute = wanted[index];
      tick.style.left = `${at(wanted[index])}%`;
    }));
    $("#pvOver").style.left = `${at(LIMIT)}%`;
    paint();
  }

  function paint() {
    const minute = START + (stopAt() - START) * progress;
    const x = at(minute);
    // Jusqu'à la limite, la couleur du module ; au-delà, celle du dépassement.
    const limitX = at(LIMIT);
    $("#pvFill").style.width = `${Math.min(x, limitX)}%`;
    $("#pvOverfill").style.left = `${limitX}%`;
    $("#pvOverfill").style.width = `${Math.max(0, x - limitX)}%`;
    $("#pvDot").style.left = `${x}%`;
    $("#pvDot").classList.toggle("over", minute > LIMIT);
    root.querySelectorAll(".scr-pv-tick").forEach((tick) => tick.classList.toggle("passed", Number(tick.dataset.minute) <= minute + 0.01));
    root.querySelectorAll(".scr-ev").forEach((row) => row.classList.toggle("lit", !row.classList.contains("off") && Number(row.dataset.minute) <= minute + 0.01));
  }

  $("#mode").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.dataset.value === mode) return;
    mode = button.dataset.value;
    $("#mode").querySelectorAll("button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    progress = 0;
    started = performance.now();
    drawPreview();
  });
  drawPreview();

  /* La tête de lecture traverse la piste en six secondes, s'arrête, puis recommence. */
  if (M.still()) {
    progress = 1;
    paint();
  } else {
    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    ctx.onCleanup(M.loop((now) => {
      const t = (now - started) / 6000;
      if (t > 1.35) { started = now; progress = 0; }
      else progress = easeInOut(Math.min(1, t));
      paint();
    }));
  }
}

/* --- Déclaration du module ---------------------------------------------- */

T.module({
  id: MODULE,
  name: "Temps d’écran",
  icon: "clock",
  color: "orange",
  // Demandes proposées par le panneau de l'assistant sur ses pages.
  assist: {
    suggestions: [
      "Sur quoi j’ai passé le plus de temps aujourd’hui ?",
      "Compare cette semaine à la précédente",
      "Mets un budget de 2 h par jour sur Steam",
    ],
  },
  description: "Temps passé dans chaque application, et budgets quotidiens.",
  pages: [
    { id: "today", title: "Journée", icon: "clock", render: renderDay },
    { id: "history", title: "Historique", icon: "chart", render: renderHistory },
    { id: "apps", title: "Applications", icon: "apps", render: renderApps },
    { id: "budgets", title: "Budgets", icon: "target", render: renderBudgets },
    { id: "settings", title: "Réglages du suivi", icon: "sliders", render: renderSettings },
    { id: "app", title: "Application", hidden: true, render: renderApp },
  ],
  /* Rappel discret, en bas de la barre latérale. */
  sidebar: {
    refresh: 5,
    async render(root, ctx) {
      const live = await ctx.request("live");
      await ensureCatalog(ctx.request, live.catalogVersion);
      if (live.paused) {
        root.innerHTML = `<div style="display:flex;align-items:center;gap:8px;color:var(--text-2)"><span data-side-icon style="display:flex">${T.icon("pause", 16)}</span>Suivi suspendu</div>`;
        return;
      }
      const key = live.foreground;
      root.innerHTML = `
        <div style="color:var(--muted);font-size:11px;margin-bottom:6px">Aujourd’hui${T.sep}<b style="color:var(--text)">${T.duration(live.total)}</b></div>
        ${key ? `<div style="display:flex;align-items:center;gap:8px;min-width:0"><span data-side-icon style="display:flex;flex:none">${appIcon(key)}</span><div style="min-width:0;flex:1">${nameSpan(key, "semibold block")}
          <div style="color:var(--muted);font-size:11px">${live.idle ? "en pause (absence)" : `${T.duration(live.foregroundToday)} aujourd’hui`}</div></div></div>` : `<div style="color:var(--muted)">Aucune application au premier plan</div>`}`;
    },
  },
});

/* --- Widgets ------------------------------------------------------------- */

/*
  Petite mention à droite du titre d'un widget (« Aujourd'hui »,
  « 63 h au total »).
  shortcut: posée dans l'en-tête du cadre, que le noyau construit ; à remplacer par une option du noyau quand elle existera.
*/
function headMeta(el, text) {
  const head = el.closest(".widget")?.querySelector(".widget-head");
  if (!head) return;
  let meta = head.querySelector(".scr-w-meta");
  if (!meta) {
    meta = document.createElement("span");
    meta.className = "scr-w-meta";
    head.insertBefore(meta, head.querySelector(".widget-menu"));
  }
  meta.textContent = text;
  meta.title = text;
}

/* Hauteur disponible d'un widget, mesurée ; à défaut, celle de sa taille. */
function bodyHeight(el, size) {
  return el.clientHeight || { s: 120, m: 120, l: 332, w: 120 }[size] || 120;
}

/* Cadran des 24 heures : 24 arcs, la longueur de chacun suit le temps de l'heure. */
const DIAL_R = 116;
const DIAL_STEP = (Math.PI * 2) / 24;
const DIAL_GAP = 0.07;

function polar(angle, radius) {
  return [150 + radius * Math.sin(angle), 150 - radius * Math.cos(angle)];
}

function arc(a0, a1, radius) {
  const [x0, y0] = polar(a0, radius);
  const [x1, y1] = polar(a1, radius);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function dialSvg(labels) {
  let html = "";
  for (let hour = 0; hour < 24; hour++) {
    html += `<g class="scr-dial-hour" data-hour="${hour}"><path class="scr-dial-seg track" d="${arc(hour * DIAL_STEP + DIAL_GAP, (hour + 1) * DIAL_STEP - DIAL_GAP, DIAL_R)}" /><path class="scr-dial-seg value" d="" /></g>`;
  }
  if (labels) {
    for (let hour = 0; hour < 24; hour++) {
      const [x0, y0] = polar(hour * DIAL_STEP, 96);
      const [x1, y1] = polar(hour * DIAL_STEP, hour % 6 ? 99 : 102);
      html += `<line class="scr-dial-tick" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" />`;
      if (hour % 6 === 0) {
        const [lx, ly] = polar(hour * DIAL_STEP, 143);
        html += `<text class="scr-dial-label" x="${lx}" y="${ly}">${hour}${NB}h</text>`;
      }
    }
  }
  html += `<g class="scr-dial-now" style="transform:rotate(0deg)"><circle cx="150" cy="${150 - DIAL_R}" r="6" /></g>`;
  return `<svg viewBox="${labels ? "0 0 300 300" : "24 24 252 252"}" aria-hidden="true">${html}</svg>`;
}

function chipHtml(app) {
  const name = T.escape(appName(app.key));
  return `<div class="scr-chip" data-key="${T.escape(app.key)}" title="${name}${NB}: ${T.duration(app.active)}">${appIcon(app.key)}<span class="name">${name}</span><b>${T.duration(app.active)}</b></div>`;
}

T.widget({
  id: "screen-time.today",
  module: MODULE,
  title: "Temps d’écran",
  description: "Le total du jour sur un cadran de 24 heures, comparé à votre moyenne.",
  icon: "clock",
  sizes: ["m", "s", "l", "w"],
  refresh: 10,
  events: ["screen-time.day-changed"],
  async render(el, ctx) {
    const day = await ctx.request("day");
    await ensureCatalog(ctx.request, day.catalogVersion);
    const state = ctx.state;
    const large = ctx.size === "l";
    const side = ctx.size === "m" || ctx.size === "w";

    if (!state.root) {
      el.innerHTML = `<div class="scr-wday${large ? " large" : ""}${side ? " side" : ""}">
        <div class="scr-dial-wrap"><div class="scr-dial">${dialSvg(large)}
          <div class="scr-dial-center"><div class="scr-dial-total"></div>${large ? '<div class="scr-dial-sub"></div>' : ""}</div>
        </div></div>
        ${side ? `<div class="scr-wday-side"><div class="scr-wday-delta"></div><div class="scr-chips${ctx.size === "m" ? " stacked" : ""}"></div></div>` : ""}
        ${large ? '<div class="scr-chips"></div>' : ""}
      </div>`;
      state.root = el.firstElementChild;
      state.total = el.querySelector(".scr-dial-total");
      state.sub = el.querySelector(".scr-dial-sub, .scr-wday-delta");
      state.chips = el.querySelector(".scr-chips");
      state.hours = [...el.querySelectorAll(".scr-dial-hour")];
      state.now = el.querySelector(".scr-dial-now");
      state.first = true;
      T.tip(el.querySelector(".scr-dial svg"), (event) => {
        const group = event.target.closest(".scr-dial-hour");
        if (!group || !state.day) return "";
        const hour = Number(group.dataset.hour);
        return `<div class="tooltip-title">${hourLabel(hour)}</div><div class="tooltip-row"><span class="grow">Temps d’écran</span><b>${state.day.hours[hour] ? T.duration(state.day.hours[hour]) : "–"}</b></div>`;
      });
    }
    state.day = day;
    headMeta(el, "Aujourd’hui");

    // Les arcs : longueur et opacité selon le temps de chaque heure.
    const values = [];
    state.hours.forEach((group, hour) => {
      const path = group.querySelector(".value");
      const ratio = Math.min(1, (day.hours[hour] || 0) / 3600);
      const a0 = hour * DIAL_STEP + DIAL_GAP;
      const full = (hour + 1) * DIAL_STEP - DIAL_GAP;
      if (!state.first) { path.style.strokeDasharray = ""; path.style.strokeDashoffset = ""; }
      path.setAttribute("d", ratio > 0 ? arc(a0, a0 + (full - a0) * Math.max(0.08, ratio), DIAL_R) : "");
      path.style.opacity = 0.35 + 0.65 * ratio;
      if (ratio > 0) values.push(path);
    });
    const angle = (nowSeconds() / 86400) * 360;

    // Le total roule depuis zéro jusqu'à la vraie valeur, à la première entrée.
    const setTotal = () => bigDuration(state.total, day.total);
    if (state.first) {
      state.first = false;
      bigDuration(state.total, 0);
      M.onEnter(el, () => {
        values.forEach((path, index) => M.draw(path, 500, 150 + index * 70));
        requestAnimationFrame(() => { state.now.style.transform = `rotate(${angle}deg)`; });
        setTimeout(setTotal, M.still() ? 0 : 200);
      });
    } else {
      state.now.style.transform = `rotate(${angle}deg)`;
      setTotal();
    }

    const delta = deltaHtml(day.total, day.average7);
    const paused = day.live && day.live.paused;
    if (state.sub) {
      state.sub.innerHTML = paused ? "Suivi suspendu" : delta ? `${delta} par rapport à votre moyenne` : day.total ? "Pas encore de moyenne pour comparer" : "Rien d’enregistré pour l’instant";
      state.sub.title = state.sub.textContent;
    }

    if (state.chips) {
      const count = ctx.size === "m" ? 2 : ctx.size === "w" ? 4 : 3;
      const top = day.apps.filter((app) => app.active > 0).slice(0, count);
      M.swap(state.chips, () => { state.chips.innerHTML = top.map(chipHtml).join(""); }, { enter: "fade" });
    }
  },
});

T.widget({
  id: "screen-time.now",
  module: MODULE,
  title: "En ce moment",
  description: "L’application au premier plan, depuis quand, et son total du jour.",
  icon: "activity",
  sizes: ["s", "m"],
  refresh: 2,
  async render(el, ctx) {
    const live = await ctx.request("live");
    await ensureCatalog(ctx.request, live.catalogVersion);
    const state = ctx.state;
    const key = live.foreground;
    const empty = live.paused || !key;

    if (empty) {
      if (state.mode !== "empty") {
        state.mode = "empty";
        el.innerHTML = `<div class="empty" style="flex:1">${T.icon(live.paused ? "pause" : "monitor", 24)}<span></span></div>`;
      }
      el.querySelector(".empty span").textContent = live.paused ? "Suivi suspendu" : "Aucune application au premier plan";
      clearInterval(el._scrTick);
      return;
    }

    const wide = ctx.size === "m";
    if (state.mode !== "app") {
      state.mode = "app";
      state.key = null;
      el.innerHTML = wide
        ? `<div class="scr-wnow wide">
            <div class="scr-now-app"></div>
            <div class="scr-now-grid">
              <div><div class="scr-now-label">Sans interruption</div><div class="scr-now-big" data-since></div></div>
              <div><div class="scr-now-label">Aujourd’hui</div><div class="scr-now-big" data-today></div><div class="scr-share"><i></i></div></div>
              <div><div class="scr-now-label">Lancée depuis</div><div class="scr-now-big" data-started></div></div>
            </div>
          </div>`
        : `<div class="scr-wnow">
            <div class="scr-now-app"></div>
            <div class="scr-now-timer">
              <div class="scr-now-big" data-since></div>
              <div class="scr-now-line" data-line></div>
              <div class="scr-share"><i></i></div>
            </div>
          </div>`;
    }

    // L'application change : elle entre par le bas, floue puis nette.
    const appBox = el.querySelector(".scr-now-app");
    if (state.key !== key) {
      state.key = key;
      appBox.innerHTML = `${appIcon(key, wide ? "lg" : "md")}<div style="min-width:0;flex:1">${nameSpan(key, "block scr-now-name")}<div class="scr-now-sub" data-status></div></div>`;
      replay(appBox, "swap-in");
    }
    appBox.querySelector("[data-status]").textContent = live.idle ? "absence détectée" : "au premier plan";

    state.live = live;
    state.fetched = Date.now();
    const tick = () => {
      const current = state.live;
      if (!current) return;
      const elapsed = current.idle ? 0 : (Date.now() - state.fetched) / 1000;
      const since = current.foregroundSince != null ? Math.max(0, nowSeconds() - current.foregroundSince) : 0;
      const today = current.foregroundToday + elapsed;
      const total = Math.max(1, current.total + elapsed);
      const sinceNode = el.querySelector("[data-since]");
      if (current.idle) {
        sinceNode._roll = null;
        sinceNode.textContent = "–";
      } else {
        rollTo(sinceNode, stopwatch(since));
      }
      const share = Math.min(100, Math.round((today / total) * 100));
      el.querySelector(".scr-share i").style.width = `${share}%`;
      el.querySelector(".scr-share").title = `${share}${NB}% du temps d’écran du jour`;
      const line = el.querySelector("[data-line]");
      if (line) {
        line.innerHTML = `<b>${T.duration(today)}</b> aujourd’hui, ${share}${NB}%`;
        line.title = `${T.duration(today)} aujourd’hui, ${share}${NB}% du temps d’écran du jour`;
      }
      const todayNode = el.querySelector("[data-today]");
      if (todayNode) rollTo(todayNode, hm(today));
      const startedNode = el.querySelector("[data-started]");
      if (startedNode) {
        const started = current.running[current.foreground];
        if (started) rollTo(startedNode, hm((Date.now() - started) / 1000));
        else { startedNode._roll = null; startedNode.textContent = "–"; }
      }
    };
    tick();
    // Le chronomètre avance chaque seconde entre deux lectures.
    clearInterval(el._scrTick);
    el._scrTick = setInterval(() => {
      if (!el.isConnected || ctx.state !== state) { clearInterval(el._scrTick); return; }
      tick();
    }, 1000);
  },
});

T.widget({
  id: "screen-time.running",
  module: MODULE,
  title: "Applications lancées",
  description: "Ce qui tourne en ce moment, et depuis combien de temps.",
  icon: "hourglass",
  sizes: ["m", "l"],
  refresh: 5,
  async render(el, ctx) {
    const live = await ctx.request("live");
    await ensureCatalog(ctx.request, live.catalogVersion);
    const running = Object.entries(live.running)
      .filter(([key]) => !isHidden(key))
      .sort((a, b) => (a[1] || Infinity) - (b[1] || Infinity));
    if (!running.length) {
      el.innerHTML = `<div class="empty">${T.icon("monitor", 24)}Aucune application lancée</div>`;
      return;
    }
    // Les lignes glissent quand une application arrive ou part.
    M.swap(el, () => fitRows(el, running, ([key, started]) => `
      <div class="w-row" data-key="${T.escape(key)}">${appIcon(key)}<span class="name-cell">${nameSpan(key)}${key === live.foreground ? '<span class="badge live mini">actif</span>' : ""}</span>
      <span class="value">${started ? sinceText(started) : none()}</span></div>`));
  },
});

T.widget({
  id: "screen-time.top",
  module: MODULE,
  title: "Les plus utilisées",
  description: "Le classement des applications du jour, en direct.",
  icon: "apps",
  sizes: ["l", "m"],
  refresh: 15,
  events: ["screen-time.day-changed"],
  async render(el, ctx) {
    const day = await ctx.request("day");
    await ensureCatalog(ctx.request, day.catalogVersion);
    const state = ctx.state;
    headMeta(el, "en direct");
    const apps = day.apps.filter((app) => app.active > 0);
    if (!apps.length) {
      state.mode = "empty";
      el.innerHTML = `<div class="empty">${T.icon("apps", 24)}Rien pour l’instant aujourd’hui</div>`;
      return;
    }
    if (state.mode !== "list") {
      state.mode = "list";
      el.innerHTML = '<div class="scr-wranks"></div>';
      state.list = el.firstElementChild;
      state.rows = new Map();
    }
    // Autant de lignes que la hauteur en accueille (32 px, 8 d'écart).
    const count = Math.max(1, Math.floor((bodyHeight(el, ctx.size) + 8) / 40));
    const shown = apps.slice(0, count);
    const max = Math.max(1, shown[0].active);
    const wanted = new Set(shown.map((app) => app.key));
    const before = [...state.list.children];
    M.reorder(before.filter((row) => wanted.has(row.dataset.key)), () => {
      for (const row of before) if (!wanted.has(row.dataset.key)) { row.remove(); state.rows.delete(row.dataset.key); }
      shown.forEach((app, index) => {
        let row = state.rows.get(app.key);
        if (!row) {
          state.list.insertAdjacentHTML("beforeend", `<div class="scr-wrk" data-key="${T.escape(app.key)}"><span class="scr-wrk-pos"></span>${appIcon(app.key)}<div class="scr-wrk-main">${nameSpan(app.key)}<div class="scr-track"><i></i></div></div><span class="scr-wrk-time"></span></div>`);
          row = state.list.lastElementChild;
          state.rows.set(app.key, row);
        }
        const pos = row.querySelector(".scr-wrk-pos");
        const was = Number(pos.textContent || index + 1);
        row.classList.toggle("up", index + 1 < was);
        pos.textContent = index + 1;
        state.list.appendChild(row);
      });
    });
    const grow = () => shown.forEach((app) => {
      const row = state.rows.get(app.key);
      row.querySelector(".scr-track i").style.width = `${(app.active / max) * 100}%`;
      M.tween(row.querySelector(".scr-wrk-time"), app.active, { format: T.duration, duration: 800, from: state.ready ? undefined : 0 });
    });
    if (state.ready) grow();
    else {
      state.ready = true;
      M.onEnter(el, () => requestAnimationFrame(grow));
    }
  },
});

T.widget({
  id: "screen-time.week",
  module: MODULE,
  title: "Cette semaine",
  description: "Les sept derniers jours, et la moyenne quotidienne.",
  icon: "chart",
  sizes: ["m", "l", "w"],
  refresh: 60,
  events: ["screen-time.day-changed"],
  async render(el, ctx) {
    const range = await ctx.request("range", { days: 7 });
    const state = ctx.state;
    if (!state.root) {
      el.innerHTML = `<div class="scr-wweek">${range.days.map(() => '<div class="scr-wday-col"><div class="col"></div><span class="lbl"></span></div>').join("")}<div class="scr-wavg"></div></div>`;
      state.root = el.firstElementChild;
      state.days = [...el.querySelectorAll(".scr-wday-col")];
      state.avg = el.querySelector(".scr-wavg");
      T.tip(state.root, (event) => {
        const column = event.target.closest(".scr-wday-col");
        if (!column || !state.range) return "";
        const entry = state.range.days[state.days.indexOf(column)];
        return `<div class="tooltip-title">${T.capitalize(T.dateLabel(entry.date))}</div><div class="tooltip-row"><span class="grow">Temps d’écran</span><b>${entry.total ? T.duration(entry.total) : "–"}</b></div>`;
      });
    }
    state.range = range;
    headMeta(el, `moyenne ${T.duration(range.average)}, ${T.duration(range.total)} au total`);

    const max = Math.max(3600, range.average, ...range.days.map((entry) => entry.total)) / 0.92;
    const n = range.days.length;
    range.days.forEach((entry, index) => {
      const column = state.days[index];
      column.classList.toggle("today", index === n - 1);
      column.querySelector(".lbl").textContent = T.dateLabel(entry.date, "weekday");
    });
    const apply = () => {
      range.days.forEach((entry, index) => {
        const col = state.days[index].querySelector(".col");
        col.style.transitionDelay = state.shown ? "0ms" : `${index * 60}ms`;
        col.style.height = `${(entry.total / max) * 100}%`;
      });
      const ratio = range.average / max;
      // La moyenne : le trait en pointillé ; sa valeur est dans l'en-tête.
      state.avg.style.bottom = `calc(22px + (100% - 22px) * ${ratio})`;
      state.avg.style.opacity = range.average ? 1 : 0;
      state.shown = true;
    };
    if (state.shown) apply();
    else M.onEnter(el, () => requestAnimationFrame(apply));
  },
});

T.widget({
  id: "screen-time.budgets",
  module: MODULE,
  title: "Budgets du jour",
  description: "Où en est chaque budget : temps utilisé et temps restant.",
  icon: "target",
  sizes: ["m", "l", "s"],
  refresh: 10,
  async render(el, ctx) {
    const result = await ctx.request("budgets");
    await ensureCatalog(ctx.request, result.catalogVersion);
    const state = ctx.state;
    const rank = { over: 0, soon: 1, ok: 2 };
    const budgets = result.budgets
      .filter((budget) => budget.enabled)
      .sort((a, b) => rank[a.state] - rank[b.state] || b.used / b.limit - a.used / a.limit);

    if (!budgets.length) {
      state.mode = "empty";
      el.innerHTML = `<div class="empty" style="padding:8px 0">${T.icon("target", 24)}Aucun budget actif<button class="btn" type="button" style="margin-top:4px" id="create">Créer un budget</button></div>`;
      el.querySelector("#create").addEventListener("click", () => ctx.open("screen-time/budgets"));
      return;
    }

    const columns = ctx.size === "m" ? 2 : 1;
    if (state.mode !== "list") {
      state.mode = "list";
      el.innerHTML = `<div class="scr-wbudgets" style="--scr-cols:${columns}"></div>`;
      state.list = el.firstElementChild;
      state.rows = new Map();
    }
    // Autant d'anneaux que la place en accueille (40 px, 12 d'écart) ; le dernier cède sa place à « et N autres ».
    const rows = Math.max(1, Math.floor((bodyHeight(el, ctx.size) + 12) / 52));
    const capacity = rows * columns;
    const shown = budgets.length > capacity ? budgets.slice(0, capacity - 1) : budgets;
    const rest = budgets.length - shown.length;
    const C = 2 * Math.PI * 16;

    const wanted = new Set(shown.map((budget) => budget.app));
    const before = [...state.list.querySelectorAll(".scr-wb")];
    const entering = [];
    M.reorder(before.filter((row) => wanted.has(row.dataset.key)), () => {
      for (const row of before) if (!wanted.has(row.dataset.key)) { row.remove(); state.rows.delete(row.dataset.key); }
      for (const budget of shown) {
        let row = state.rows.get(budget.app);
        if (!row) {
          state.list.insertAdjacentHTML("beforeend", `<div class="scr-wb" data-key="${T.escape(budget.app)}">
            <svg class="scr-wb-ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="bg" cx="20" cy="20" r="16" /><circle class="fg" cx="20" cy="20" r="16" stroke-dasharray="${C}" stroke-dashoffset="${C}" /></svg>
            <div class="scr-wb-text">${nameSpan(budget.app, "scr-wb-name")}<div class="scr-wb-sub"></div></div>
          </div>`);
          row = state.list.lastElementChild;
          state.rows.set(budget.app, row);
          entering.push(row);
        }
        state.list.appendChild(row);
      }
    });
    let more = state.list.querySelector(".scr-wb-more");
    if (rest > 0) {
      if (!more) {
        more = document.createElement("div");
        more.className = "scr-wb-more";
      }
      more.textContent = `et ${rest}${NB}autre${rest > 1 ? "s" : ""}`;
      state.list.appendChild(more);
    } else if (more) more.remove();

    for (const budget of shown) {
      const row = state.rows.get(budget.app);
      row.classList.remove("ok", "soon", "over");
      row.classList.add(budget.state);
      const sub = budget.state === "over"
        ? `dépassé de ${T.duration(budget.used - budget.limit)}`
        : budget.state === "soon"
          ? `reste ${T.duration(budget.limit - budget.used)}`
          : `${T.duration(budget.used)} sur ${T.duration(budget.limit)}`;
      const subNode = row.querySelector(".scr-wb-sub");
      subNode.textContent = sub;
      subNode.title = `${T.duration(budget.used)} sur ${T.duration(budget.limit)}, ${{ ok: "dans le budget", soon: "bientôt atteint", over: "dépassé" }[budget.state]}`;
      row.querySelector(".fg").dataset.ratio = Math.min(1, budget.used / Math.max(1, budget.limit));
    }
    // Les anneaux se remplissent l'un après l'autre à la première entrée.
    const fill = (stagger) => [...state.rows.values()].forEach((row, index) => {
      const ring = row.querySelector(".fg");
      const go = () => { ring.style.strokeDashoffset = C * (1 - Number(ring.dataset.ratio)); };
      if (stagger && !M.still()) setTimeout(go, index * 120); else go();
    });
    if (state.ready) {
      fill(false);
      M.stagger(entering, { step: 40 });
    } else {
      state.ready = true;
      M.onEnter(el, () => requestAnimationFrame(() => fill(true)));
    }
  },
});
