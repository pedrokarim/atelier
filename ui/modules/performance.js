/*
  Module « Performances », moitié page : ce qui freine l'ordinateur pendant
  un jeu, mesuré chaque seconde. Les relevés viennent de la moitié Rust
  (`src/modules/performance`).

  Les pages posent leur gabarit une fois, puis ne changent que les valeurs :
  les courbes défilent d'un cran par seconde, les chiffres roulent, la
  jauge de puissance suit la carte. Les widgets font de même avec
  `ctx.state`. Maquettes validées : atelier-dev/prototypes, en-direct.html,
  materiel.html et accueil.html.
*/

const MODULE = "performance";
const T = Atelier;
const NB = T.NBSP;
const motion = T.motion;
const { bytes, percent, pageHead } = T;

/* --- Styles propres au module ------------------------------------------ */

const style = document.createElement("style");
style.textContent = `
/* Les cartes s'adaptent à leur propre largeur, pas à celle de la fenêtre. */
.perf-page { container: perf-page / inline-size; }
.perf-page .card { container: perf-card / inline-size; }
.perf-page .card-head .card-sub { min-width: 0; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-page .page-actions .btn svg { color: var(--mod); }
.perf-num { display: inline-flex; align-items: baseline; }
.is-warn { color: var(--warning-text); }
.is-bad { color: var(--critical-text); }
.is-ok { color: var(--good-text); }
.is-info { color: var(--text-2); }

.perf-demo { display: flex; align-items: center; gap: 12px; padding-block: 16px; color: var(--text-2); }
.perf-demo svg { color: var(--mod); }
.perf-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px 0; color: var(--text-2); text-align: center; }
.perf-empty svg { color: var(--good-text); }
.perf-empty.sleep svg { color: var(--muted); }
.perf-empty p { margin: 0; max-width: 420px; }

/* Ce qui freine : deux colonnes quand la carte est large. */
.perf-brakes { display: grid; grid-template-columns: minmax(0, 1fr); column-gap: 32px; margin-bottom: -12px; }
.perf-brake { display: grid; grid-template-columns: 20px minmax(0, 1fr); column-gap: 12px; padding: 12px 0; border-top: 1px solid var(--border); }
.perf-brake:first-child { border-top: 0; padding-top: 0; }
.perf-b-icon svg { margin-top: 1px; }
.perf-b-title { font-weight: 600; line-height: 20px; overflow-wrap: anywhere; }
.perf-b-detail { margin-top: 4px; color: var(--muted); font-size: 12.5px; line-height: 18px; overflow-wrap: anywhere; }
@container perf-card (min-width: 640px) {
  .perf-brakes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .perf-brake:nth-child(2) { border-top: 0; padding-top: 0; }
}

/* Grands chiffres et indicateurs. */
.perf-big { font-family: var(--font-display); font-size: 40px; line-height: 44px; font-weight: 300; letter-spacing: -0.035em; white-space: nowrap; transition: color 300ms ease; }
.perf-big small, .perf-m-value small { font-size: 15px; font-weight: 400; letter-spacing: 0; color: var(--muted); margin-left: 4px; }
.perf-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 32px; min-width: 0; }
.perf-metric { min-width: 0; }
.perf-m-label, .perf-m-sub { overflow: hidden; color: var(--muted); font-size: 12.5px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.perf-m-value { margin-top: 8px; font-family: var(--font-display); font-size: 28px; line-height: 32px; font-weight: 300; letter-spacing: -0.03em; white-space: nowrap; transition: color 300ms ease; }
.perf-m-sub { margin-top: 8px; }
.perf-m-sub:empty { display: none; }
.perf-m-track { position: relative; height: 6px; margin-top: 12px; border-radius: 3px; background: var(--surface-2); }
.perf-m-track > i { display: block; width: 0; height: 100%; border-radius: 3px; background: var(--mod); transition: width 700ms var(--ease-out), background 300ms ease; }
.perf-mark { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--axis); --audit-bleed: 1; }
.perf-metric.is-warn .perf-m-value { color: var(--warning-text); }
.perf-metric.is-warn .perf-m-track > i { background: var(--warning-text); }
.perf-metric.is-bad .perf-m-value { color: var(--critical-text); }
.perf-metric.is-bad .perf-m-track > i { background: var(--critical-text); }

/* Carte graphique : la jauge de puissance, les chiffres à côté. */
.perf-gpu-top { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; align-items: center; }
.perf-power { display: flex; flex-direction: column; align-items: center; min-width: 0; }
.perf-gauge { width: min(100%, 300px); height: auto; overflow: visible; }
.perf-pg-tick { stroke: var(--surface-3); stroke-width: 3; stroke-linecap: round; transition: stroke 160ms ease, opacity 200ms ease; }
.perf-pg-tick.on { stroke: var(--mod); }
.perf-pg-tick.locked { opacity: 0.4; }
.perf-pg-band { fill: none; stroke: var(--critical-text); stroke-width: 3; stroke-linecap: round; stroke-dasharray: 1 5; opacity: 0.8; }
.perf-pg-needle { stroke: var(--ink); stroke-width: 2; stroke-linecap: round; }
.perf-pg-hub { fill: var(--ink); }
.perf-pg-limit { stroke: var(--ink); stroke-width: 2.5; stroke-linecap: round; }
.perf-pg-normal { stroke: var(--text-2); stroke-width: 1.5; stroke-dasharray: 3 3; transition: opacity 300ms ease; }
.perf-pg-label { font-size: 12px; font-weight: 600; fill: var(--text); transition: opacity 300ms ease; }
.perf-pg-label .sub { font-weight: 400; fill: var(--muted); }
.perf-pg-end { font-size: 11px; fill: var(--muted); }
.perf-power-read { margin-top: 8px; text-align: center; }
.perf-power-sub { margin-top: 4px; color: var(--muted); font-size: 12.5px; line-height: 16px; }
.perf-hold { display: flex; align-items: flex-start; gap: 8px; margin: 24px 0 0; padding-top: 16px; border-top: 1px solid var(--border); color: var(--text-2); }
.perf-hold > span:first-child { display: flex; flex: none; margin-top: 2px; }
.perf-hold span { min-width: 0; }

/* Processeur et réseau : les chiffres à gauche, les courbes à droite. */
.perf-split { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; align-items: start; }
@container perf-card (min-width: 760px) {
  .perf-gpu-top { grid-template-columns: 300px minmax(0, 1fr); gap: 32px; }
  .perf-split { grid-template-columns: 300px minmax(0, 1fr); gap: 32px; }
  .perf-split > .perf-charts-wrap { margin-top: 0; }
  .perf-metrics.one { grid-template-columns: minmax(0, 1fr); }
}

/* Courbes : la grille se règle sur la place qu'on lui laisse. */
.perf-charts-wrap { container: perf-charts / inline-size; min-width: 0; margin-top: 24px; }
.perf-split > .perf-charts-wrap { margin-top: 0; }
.perf-charts { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; }
@container perf-charts (min-width: 520px) { .perf-charts.two { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container perf-charts (min-width: 720px) { .perf-charts.three { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.perf-chart { min-width: 0; }
.perf-chart-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; color: var(--text-2); font-size: 12.5px; line-height: 16px; }
.perf-chart-head span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-chart-head b { color: var(--text); font-weight: 600; white-space: nowrap; }
.perf-plot { position: relative; height: 120px; color: var(--mod); }
.perf-lc { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.perf-lc-grid { stroke: var(--grid); stroke-dasharray: 3 3; }
.perf-lc-base { stroke: var(--axis); }
.perf-lc-tick { fill: var(--muted); font-size: 11px; }
.perf-lc-line { fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.perf-lc-limit { fill: none; stroke: var(--text-2); stroke-width: 1.5; stroke-dasharray: 4 3; }
.perf-lc-head, .perf-lc-dot { fill: currentColor; stroke: var(--surface); stroke-width: 2; }
.perf-lc-cross { stroke: var(--axis); }
.perf-lc-bar { fill: currentColor; opacity: 0.85; }
.perf-lc-bar.lost { fill: var(--warning-text); opacity: 1; }
.perf-legend { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 8px; color: var(--muted); font-size: 12px; line-height: 16px; }
.perf-legend span { display: inline-flex; align-items: center; gap: 8px; }
.perf-legend i { width: 14px; height: 0; border-top: 2px solid var(--mod); }
.perf-legend i.dashed { border-top: 1.5px dashed var(--text-2); }

/* Disques : une bande d'activité par disque. */
.perf-disk-rows { margin-bottom: -12px; }
.perf-disk-row { display: grid; grid-template-columns: 88px minmax(0, 1fr) 48px 76px 76px; gap: 12px; align-items: center; min-height: 52px; border-top: 1px solid var(--border); }
.perf-disk-row.head { min-height: 0; padding-bottom: 8px; border-top: 0; color: var(--muted); font-size: 12px; line-height: 16px; }
.perf-disk-row.head span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-disk-row .name { font-weight: 500; }
.perf-disk-row .n { min-width: 0; overflow: hidden; color: var(--text-2); text-align: right; text-overflow: ellipsis; white-space: nowrap; }
.perf-disk-row .busy { justify-self: end; font-weight: 600; white-space: nowrap; }
.perf-strip { position: relative; height: 28px; min-width: 0; color: var(--mod); }
@container perf-card (min-width: 760px) {
  .perf-disk-row { grid-template-columns: 120px minmax(0, 1fr) 56px 96px 96px; gap: 16px; }
}

/* Matériel : une colonne par puce graphique. */
.perf-adapters { display: grid; grid-template-columns: minmax(0, 1fr); row-gap: 24px; }
.perf-adapter { min-width: 0; }
.perf-adapter + .perf-adapter { padding-top: 24px; border-top: 1px solid var(--border); }
@container perf-card (min-width: 640px) {
  .perf-adapters { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 32px; }
  .perf-adapter + .perf-adapter { padding-top: 0; border-top: 0; }
  .perf-adapter:nth-child(odd) { padding-right: 24px; }
  .perf-adapter:nth-child(even) { padding-left: 24px; border-left: 1px solid var(--border); }
}
.perf-ad-name { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 15px; line-height: 20px; font-weight: 600; }
.perf-ad-name > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-ad-meta { min-height: 36px; margin-top: 4px; color: var(--muted); font-size: 12.5px; line-height: 18px; overflow-wrap: anywhere; }
.perf-ad-gauge { display: grid; grid-template-columns: 88px minmax(0, 1fr); align-items: center; gap: 16px; min-height: 88px; margin-top: 16px; }
.perf-ring { width: 88px; height: 88px; }
.perf-rt { stroke: var(--surface-3); stroke-width: 3; stroke-linecap: round; transition: stroke 200ms ease; }
.perf-rt.on { stroke: var(--mod); }
.perf-ad-gauge.is-warn .perf-rt.on { stroke: var(--warning-text); }
.perf-ad-gauge.is-bad .perf-rt.on { stroke: var(--critical-text); }
.perf-ad-gauge.is-warn .perf-big { color: var(--warning-text); }
.perf-ad-gauge.is-bad .perf-big { color: var(--critical-text); }
.perf-ad-gauge > div { min-width: 0; }
.perf-ad-sub { margin-top: 4px; overflow: hidden; color: var(--muted); font-size: 12.5px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.perf-procs-title { margin-top: 24px; padding-bottom: 8px; color: var(--muted); font-size: 12px; line-height: 16px; }
.perf-procs { display: flex; flex-direction: column; gap: 12px; }
.perf-proc { display: grid; grid-template-columns: 24px minmax(0, 1fr) 52px; align-items: center; gap: 12px; }
.perf-proc .app-icon { width: 24px; height: 24px; border-radius: 7px; }
.perf-proc-main { min-width: 0; }
.perf-proc-name { display: flex; align-items: baseline; gap: 8px; min-width: 0; line-height: 18px; }
.perf-proc-name b { flex: 0 1 auto; max-width: 60%; min-width: 0; overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.perf-proc-name span { flex: 1 1 0; min-width: 0; overflow: hidden; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.perf-proc-bar { height: 4px; margin-top: 8px; overflow: hidden; border-radius: 2px; background: var(--surface-2); }
.perf-proc-bar i { display: block; width: 0; height: 100%; border-radius: 2px; background: var(--mod); transition: width 800ms var(--ease-out); }
.perf-proc-value { justify-self: end; color: var(--text-2); white-space: nowrap; }
.perf-procs-empty { color: var(--muted); font-size: 12.5px; line-height: 18px; }

/* Écrans et alimentation, côte à côte quand la page est large. */
.perf-duo { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-section); }
@container perf-page (min-width: 900px) { .perf-duo { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.perf-duo > .card { display: flex; flex-direction: column; margin: 0; }
.perf-duo > .card > .perf-body { display: flex; flex-direction: column; flex: 1; }
.perf-screens { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
.perf-screen { display: flex; flex-direction: column; min-width: 0; }
.perf-desk { display: flex; align-items: flex-end; justify-content: center; height: 136px; }
.perf-device { display: flex; flex-direction: column; align-items: center; }
.perf-panel { position: relative; overflow: hidden; border-radius: 8px; background: var(--surface-2); box-shadow: inset 0 0 0 2px var(--border-strong); }
.perf-runner { position: absolute; top: 50%; left: 0; width: 14px; height: 14px; margin-top: -7px; border-radius: 4px; background: var(--mod); }
.perf-lines { position: absolute; top: 12px; left: 12px; right: 12px; display: grid; gap: 4px; }
.perf-lines i { height: 4px; border-radius: 2px; background: var(--surface-3); }
.perf-neck { width: 8px; height: 12px; background: var(--border-strong); }
.perf-foot { width: 48px; height: 4px; border-radius: 2px; background: var(--border-strong); }
.perf-base { width: calc(100% + 24px); height: 8px; border-radius: 0 0 6px 6px; background: var(--border-strong); --audit-bleed: 1; }
.perf-screen-name { display: flex; align-items: center; gap: 8px; min-width: 0; margin-top: 16px; font-weight: 600; line-height: 20px; }
.perf-screen-name > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Logo du fabricant : sa place est gardée même sans logo connu, le texte ne bouge pas. */
.perf-logo { display: inline-flex; flex: none; align-items: center; justify-content: center; width: var(--perf-logo, 18px); height: var(--perf-logo, 18px); }
.perf-head-brand { display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 60%; }
.perf-page .card-head .perf-head-brand .card-sub { max-width: none; }
.perf-screen-sub { overflow: hidden; color: var(--muted); font-size: 12.5px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.perf-screen-state { display: inline-flex; align-items: center; gap: 8px; min-width: 0; margin-top: 8px; font-size: 12.5px; line-height: 16px; }
.perf-screen-state svg { flex: none; }
.perf-screen-state span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-facts { display: flex; flex-direction: column; flex: 1; justify-content: space-between; }
.perf-fact { display: grid; grid-template-columns: minmax(min(160px, 50%), 1fr) minmax(0, max-content); align-items: center; gap: 16px; min-height: 52px; padding: 8px 0; border-top: 1px solid var(--border); }
.perf-fact:first-child { padding-top: 0; border-top: 0; }
.perf-fact:last-child { padding-bottom: 0; }
.perf-fact > div { min-width: 0; }
.perf-f-name { overflow: hidden; font-weight: 500; line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }
.perf-f-sub { overflow: hidden; color: var(--muted); font-size: 12.5px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.perf-f-sub:empty { display: none; }
.perf-f-value { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; white-space: nowrap; }
.perf-f-value svg { flex: none; }
.perf-f-value span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.perf-battery { flex: none; width: 28px; height: 14px; }
.perf-battery .shell { fill: none; stroke: var(--text-2); stroke-width: 1.5; }
.perf-battery .cap { fill: var(--text-2); }
.perf-battery .level { fill: var(--good-text); transition: width 900ms var(--ease-out), fill 300ms ease; }
.perf-battery.low .level { fill: var(--warning-text); }
.perf-battery.off .level { fill: var(--text-2); }
.perf-battery .bolt { fill: var(--surface); stroke: var(--surface); stroke-width: 0.6; transition: opacity 200ms ease; }

/* Surveillance : chaque réglage s'enregistre seul. */
.perf-settings .toggle { padding-top: 0; }
.perf-host-row { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 16px; padding-top: 12px; }
.perf-host-text { flex: 1 1 280px; min-width: 0; }
.perf-host-row .input { flex: 1 1 200px; max-width: 320px; }
.perf-host-state { display: flex; align-items: center; gap: 8px; min-width: 0; margin-top: 8px; color: var(--text-2); font-size: 12.5px; line-height: 16px; }
.perf-host-state svg { flex: none; color: var(--good-text); }
.perf-host-state span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Widgets. */
.perf-w { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; }
.perf-w-big { font-family: var(--font-display); font-size: 40px; line-height: 44px; font-weight: 300; letter-spacing: -0.035em; white-space: nowrap; transition: color 300ms ease; }
.perf-w-big small { margin-left: 4px; color: var(--muted); font-size: 16px; font-weight: 400; letter-spacing: 0; }
.perf-w-sub { min-width: 0; margin-top: 4px; overflow: hidden; color: var(--muted); font-size: 12.5px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.perf-w-spark { position: relative; flex: 1 1 0; min-height: 40px; margin: 8px calc(-1 * var(--perf-bx, 20px)) calc(-1 * var(--perf-bb, 20px)); color: var(--mod); --audit-bleed: 1; }
.perf-w-chart { position: relative; flex: 1 1 0; min-height: 40px; margin-top: 12px; color: var(--mod); }
.perf-w-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.perf-w-stat { min-width: 0; }
.perf-w-label { overflow: hidden; color: var(--muted); font-size: 12px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.perf-w-value { margin-top: 4px; font-family: var(--font-display); font-size: 24px; line-height: 28px; font-weight: 300; letter-spacing: -0.03em; white-space: nowrap; transition: color 300ms ease; }
.perf-w-value small { margin-left: 4px; color: var(--muted); font-size: 13px; font-weight: 400; letter-spacing: 0; }
.perf-w-top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); gap: 16px; align-items: end; }
.perf-w-top > div { min-width: 0; }
.perf-w .perf-m-track { margin-top: 12px; }
.perf-w-line { display: flex; align-items: center; gap: 8px; min-width: 0; margin-top: auto; padding-top: 8px; font-size: 12px; line-height: 16px; }
.perf-w-line svg { flex: none; }
.perf-w-line span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-w-line.is-ok { color: var(--muted); }
.perf-w-fit { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; overflow: hidden; }
.perf-w-brake { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 8px; align-items: center; font-size: 12.5px; line-height: 18px; cursor: pointer; }
.perf-w-brake .text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perf-w-brake .detail { display: block; overflow: hidden; color: var(--muted); font-size: 12px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.perf-w-brake svg { display: block; }

/* Ping : une impulsion par seconde, la rangée glisse vers la gauche. */
.perf-w-pulses { position: relative; flex: 1 1 0; min-height: 32px; margin-top: 12px; overflow: hidden; }
.perf-pulse-row { position: absolute; inset: 0; display: flex; align-items: flex-end; justify-content: flex-end; gap: 4px; }
.perf-pulse { flex: none; width: 4px; min-height: 4px; border-radius: 2px; background: var(--mod); opacity: 0.85; transform-origin: bottom; transition: height 300ms var(--ease-out); }
.perf-pulse.lost { height: 4px !important; background: var(--warning-text); opacity: 1; }
.perf-ping-line { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--axis); transition: bottom 600ms var(--ease-out); }

/* Ligne « En jeu » : cinq chiffres, la taille suit la largeur. */
.perf-ov { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; container: perf-ov / inline-size; }
.perf-ov-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 16px; }
.perf-ov-stats > div { min-width: 0; }
.perf-ov-label { overflow: hidden; color: var(--muted); font-size: 12px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.perf-ov-value { margin-top: 4px; font-family: var(--font-display); font-size: clamp(16px, 3.6cqi, 28px); line-height: 1.25; font-weight: 300; letter-spacing: -0.02em; white-space: nowrap; transition: color 300ms ease; }
.perf-ov-value small { margin-left: 4px; color: var(--muted); font-size: 12px; font-weight: 400; letter-spacing: 0; }
`;
document.head.appendChild(style);

/* --- Mise en forme ----------------------------------------------------- */

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const decimal1 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

const watts = (value) => `${integer.format(value)}${NB}W`;
const celsius = (value) => `${integer.format(value)}${NB}°C`;
const megahertz = (value) => `${integer.format(value)}${NB}MHz`;
const gigahertz = (mhz) => `${decimal.format(mhz / 1000)}${NB}GHz`;
const hertz = (value) => `${integer.format(value)}${NB}Hz`;
const millis = (value) => `${value < 10 ? decimal.format(value) : integer.format(value)}${NB}ms`;
const rate = (value) => `${bytes(value)}/s`;
/* Un ping, sans son unité : une décimale sous 10 ms. */
const pingNumber = (value) => (value < 10 ? decimal1.format(value) : integer.format(value));

/* « 5,6 Go » en deux morceaux : le nombre qui roule, l'unité en retrait. */
function byteParts(value) {
  const [text, unit] = bytes(value).split(NB);
  return { text, unit };
}

/* Graduation d'un débit : « 2,5 Mo », « 500 ko ». */
function rateTick(value) {
  const units = [["To", 1024 ** 4], ["Go", 1024 ** 3], ["Mo", 1024 ** 2], ["ko", 1024]];
  const [unit, size] = units.find(([, step]) => value >= step) || units[units.length - 1];
  return `${decimal.format(value / size)}${NB}${unit}`;
}

function toneName(tone) {
  return { critical: "is-bad", warning: "is-warn" }[tone] || "is-info";
}

function toneIcon(tone) {
  return tone === "info" ? "info" : "alert";
}

/* « Intel(R) UHD Graphics » → « Intel UHD Graphics ». */
function chipName(name) {
  return String(name || "").replace(/\((R|TM|C)\)/gi, "").replace(/\s+/g, " ").trim();
}

/* « Intel » pour la puce intégrée, « NVIDIA » pour la carte : de quoi s'y retrouver. */
function vendorName(vendor) {
  return { 0x10de: "NVIDIA", 0x8086: "Intel", 0x1002: "AMD" }[vendor] || "graphique";
}

/* Le logo du fabricant d'un matériel, dans une case de taille fixe. */
function logoSlot(name, size = 18) {
  return `<span class="perf-logo" style="--perf-logo:${size}px">${T.vendor(name, size)}</span>`;
}

function displayLabel(display) {
  return display.name || (display.internal ? "L’écran du portable" : "Écran sans nom");
}

/* « le 11 décembre à 13 h 03 ». */
function installedOn(ms) {
  const date = new Date(ms);
  const time = `${date.getHours()}${NB}h${NB}${String(date.getMinutes()).padStart(2, "0")}`;
  return `le ${dayFormat.format(date)} à ${time}`;
}

function since(ms) {
  return T.duration((Date.now() - ms) / 1000);
}

/* Raisons de ralentissement données par le pilote NVIDIA (masque de bits). */
const REASONS = [
  [0x1, "au repos"],
  [0x2, "fréquences imposées par une application"],
  [0x4, "limite de puissance"],
  [0x8, "ralentissement imposé par le matériel"],
  [0x10, "synchronisation avec une autre carte"],
  [0x20, "chaleur"],
  [0x40, "chaleur, protection matérielle"],
  [0x80, "alimentation insuffisante"],
  [0x100, "réglage de l’affichage"],
];

function reasonList(mask) {
  if (!mask) return [];
  const known = REASONS.filter(([bit]) => mask & bit).map(([, label]) => label);
  const rest = REASONS.reduce((left, [bit]) => left & ~bit, mask);
  if (rest) known.push("autre limite du pilote");
  return known;
}

function levelTone(value, warn, alert) {
  if (value >= alert) return "bad";
  if (value >= warn) return "warn";
  return "";
}

function niceMax(value, steps = [1, 2, 2.5, 5, 10]) {
  if (!(value > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return steps.find((step) => step * magnitude >= value) * magnitude;
}

/* « il y a 1 min », pour l'infobulle des courbes. */
function agoLabel(at, now) {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  return seconds < 2 ? "maintenant" : `il y a ${T.duration(seconds)}`;
}

/* --- Ce qui freine ----------------------------------------------------- */

function pingTarget(data) {
  return data.gateway ? "la box" : data.target;
}

function brakeInfo(brake) {
  const d = brake.data;
  switch (brake.kind) {
    case "power-cap":
      return {
        title: `La carte graphique est bridée à ${watts(d.limit)}`,
        short: `Carte bridée à ${watts(d.limit)}`,
        detail: `Sa puissance normale est de ${watts(d.default)}. ${d.driverSinceBoot
          ? `Le pilote graphique a été mis à jour depuis le démarrage${NB}: redémarrez l’ordinateur.`
          : "Vérifiez le mode de performances du logiciel du constructeur, et que le chargeur d’origine est branché."}`,
      };
    case "driver":
      return {
        title: `Le pilote ${vendorName(d.vendor)} attend un redémarrage`,
        short: `Pilote installé${NB}: redémarrer`,
        detail: `Installé ${installedOn(d.installed)}, après le démarrage de Windows. Tant que l’ordinateur n’a pas redémarré, la carte peut rester bridée.`,
      };
    case "power-brake":
      return {
        title: "L’alimentation freine la carte graphique",
        short: "Alimentation insuffisante",
        detail: "La carte demande plus que ce que le chargeur fournit. Branchez le chargeur d’origine plutôt qu’un chargeur USB-C.",
      };
    case "thermal":
      return {
        title: `La carte graphique ralentit à cause de la chaleur${d.temperature ? ` (${celsius(d.temperature)})` : ""}`,
        short: `Carte trop chaude${d.temperature ? ` (${celsius(d.temperature)})` : ""}`,
        detail: "Poussez les ventilateurs dans le logiciel du constructeur et surélevez l’arrière du portable. Si rien n’y fait, il a besoin d’être dépoussiéré.",
      };
    case "hw-slowdown":
      return {
        title: "La carte graphique est ralentie par le matériel",
        short: "Carte ralentie",
        detail: "Le pilote signale que la carte se ralentit d’elle-même, le plus souvent parce qu’elle chauffe.",
      };
    case "integrated-busy": {
      const users = (d.processes || []).map((process) => `${process.name} (${percent(process.load)})`);
      return {
        title: `La puce ${chipName(d.name)} est saturée à ${percent(d.load)}`,
        short: "Puce intégrée saturée",
        detail: `Les images d’un jeu affiché sur l’écran du portable passent par elle avant d’apparaître.${users.length ? ` Elle sert surtout ${users.join(", ")}.` : ""} Réduire ces fenêtres pendant la partie la soulage.`,
      };
    }
    case "cpu-slow":
      return {
        title: `Le processeur tourne à ${percent(d.performance)} de sa fréquence de base`,
        short: "Processeur freiné",
        detail: `Il est occupé à ${percent(d.usage)} sans accélérer, souvent parce qu’il chauffe ou qu’un mode d’économie d’énergie le retient.`,
      };
    case "battery":
      return {
        title: `L’ordinateur est sur batterie${d.battery != null ? ` (${d.battery}${NB}%)` : ""}`,
        short: "Sur batterie",
        detail: "Sur batterie, la carte graphique et le processeur sont bridés exprès. Branchez le chargeur pour jouer.",
      };
    case "battery-saver":
      return {
        title: "L’économiseur de batterie est actif",
        short: "Économiseur de batterie",
        detail: "Windows réduit les performances pour tenir plus longtemps.",
      };
    case "power-scheme":
      return {
        title: `Le mode d’alimentation${d.scheme ? ` «${NB}${d.scheme}${NB}»` : ""} économise l’énergie`,
        short: "Mode économie d’énergie",
        detail: "Choisissez un mode équilibré ou performant dans les options d’alimentation de Windows.",
      };
    case "ping": {
      const target = pingTarget(d);
      let title;
      let short;
      if (d.loss >= 0.05) {
        title = `${percent(d.loss * 100)} des pings vers ${target} restent sans réponse`;
        short = `Ping${NB}: ${percent(d.loss * 100)} perdus`;
      } else if (d.slow) {
        title = `Ping élevé vers ${target}${NB}: ${millis(d.average)} en moyenne`;
        short = `Ping${NB}: ${millis(d.average)}`;
      } else {
        title = `Le ping vers ${target} varie de ${millis(d.jitter)} d’une seconde à l’autre`;
        short = `Ping instable${NB}: ${millis(d.jitter)}`;
      }
      return {
        title,
        short,
        detail: d.gateway
          ? `La box est sur votre réseau${NB}: un ping lent ou des pertes viennent du Wi-Fi ou du câble, pas d’Internet.`
          : "Mesuré sur les 30 dernières secondes.",
      };
    }
    case "disk":
      return {
        title: `${d.name ? `Le disque ${d.name}` : "Un disque"} travaille sans relâche (${percent(d.active)})`,
        short: "Disque occupé",
        detail: "Un chargement, une mise à jour ou une analyse antivirus : les jeux saccadent tant qu’il est occupé.",
      };
    case "refresh":
      return {
        title: `${displayLabel(d)} est réglé à ${hertz(d.refresh)} sur ${hertz(d.max)} possibles`,
        short: `${displayLabel(d)} à ${hertz(d.refresh)}`,
        detail: `À changer dans Paramètres, Système, Écran, Affichage avancé${NB}: «${NB}Choisir une fréquence d’actualisation${NB}».`,
      };
    default:
      return { title: brake.kind, short: brake.kind, detail: "" };
  }
}

/* Clé stable d'un point qui freine : deux écrans mal réglés font deux lignes. */
function brakeKeys(brakes) {
  const seen = new Map();
  return brakes.map((brake) => {
    const base = `${brake.kind}:${brake.data.name ?? brake.data.target ?? ""}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count ? `${base}#${count}` : base;
  });
}

/* --- Petits mouvements -------------------------------------------------- */

const digit = (c) => /\d/.test(c);

/*
  Chiffres qui roulent (motion.roll). Une valeur d'une forme nouvelle part de
  zéros et roule jusqu'à elle, comme dans les maquettes. `null` affiche le
  tiret des valeurs absentes.
*/
function rollTo(el, text) {
  if (!el) return;
  if (text == null) {
    el._roll = null;
    el._target = null;
    el.classList.remove("rolling");
    el.removeAttribute("role");
    el.removeAttribute("aria-label");
    el.innerHTML = T.none;
    return;
  }
  const value = String(text);
  const chars = [...value];
  const old = el._roll;
  const fits = old && old.length === chars.length
    && old.every((c, i) => digit(c) === digit(chars[i]) && (digit(c) || c === chars[i]));
  el._target = value;
  if (fits || motion.still()) {
    motion.roll(el, value);
    return;
  }
  // Le gabarit se pose sur des zéros, sans glisser ; la vraie valeur roule
  // à l'image suivante, une fois la transition rétablie par motion.roll.
  motion.roll(el, value.replace(/\d/g, "0"));
  void el.offsetWidth;
  requestAnimationFrame(() => {
    if (el._target === value) motion.roll(el, value);
  });
}

/* Coche tracée quand une liste se vide. */
function drawCheck(scope) {
  const path = scope.querySelector("svg path, svg polyline");
  if (path && path.getTotalLength) motion.draw(path, 500);
}

function setTone(el, tone) {
  el.classList.toggle("is-warn", tone === "warn");
  el.classList.toggle("is-bad", tone === "bad");
}

/* --- Courbes qui défilent ----------------------------------------------

  Une courbe en direct : un point par seconde. Le dernier se trace au bord
  droit pendant la seconde, puis tout glisse d'un cran. Le tracé n'est refait
  qu'à l'arrivée d'un point ou quand l'échelle change ; entre les deux, seul
  le groupe glisse (une transformation par image). L'échelle s'ajuste en
  douceur ; la visée et l'infobulle suivent la valeur sous la souris.

  `series` : [{ value: (point) => nombre | null, label }], la première est
  la mesure (trait plein et aplat, ou barres avec `bars`), les suivantes des
  plafonds dans la même unité (pointillés).
*/
const WINDOW = 120;
let chartCount = 0;

const field = (name) => (point) => point[name] ?? null;

class LiveChart {
  constructor(host, options) {
    this.host = host;
    this.o = { axis: true, window: WINDOW, bars: false, smooth: false, format: (value) => integer.format(value), ...options };
    this.points = [];
    this.lastAt = null;
    this.pushedAt = -Infinity;
    this.target = 1;
    this.maxNow = null;
    this.geom = null;
    this.stale = true;
    this.hover = null;
    this.tipKey = "";
    this.drawn = null;
    this.size = { w: 0, h: 0 };
    const id = `perf-lc-${++chartCount}`;
    const { axis, bars, series } = this.o;
    host.innerHTML = `<svg class="perf-lc" role="img" aria-label="${T.escape(this.o.label || "")}">
      <defs>
        <clipPath id="${id}-clip"><rect /></clipPath>
        ${bars ? "" : `<linearGradient id="${id}-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity="0.24" /><stop offset="1" stop-color="currentColor" stop-opacity="0" /></linearGradient>`}
      </defs>
      ${axis ? `<line class="perf-lc-grid g1" /><line class="perf-lc-grid g2" />
        <text class="perf-lc-tick t1" text-anchor="end"></text><text class="perf-lc-tick t2" text-anchor="end"></text>
        <text class="perf-lc-tick x0">il y a ${T.duration(this.o.window)}</text><text class="perf-lc-tick x1" text-anchor="end">maintenant</text>
        <line class="perf-lc-base" />` : ""}
      <g clip-path="url(#${id}-clip)"><g class="perf-lc-move">
        ${bars ? "" : `<path class="perf-lc-area" fill="url(#${id}-fill)" />${series.slice(1).map(() => '<path class="perf-lc-limit" />').join("")}<path class="perf-lc-line" />`}
      </g></g>
      ${bars ? "" : '<circle class="perf-lc-head" r="3.5" visibility="hidden" />'}
      <line class="perf-lc-cross" visibility="hidden" /><circle class="perf-lc-dot" r="4" visibility="hidden" />
    </svg>`;
    this.svg = host.firstElementChild;
    this.move = this.svg.querySelector(".perf-lc-move");
    this.resize = new ResizeObserver(() => {
      this.size = { w: host.clientWidth, h: host.clientHeight };
      this.geom = null;
      this.stale = true;
    });
    this.resize.observe(host);
    this.svg.addEventListener("pointermove", (event) => {
      const box = this.svg.getBoundingClientRect();
      this.hover = { x: event.clientX - box.left, cx: event.clientX, cy: event.clientY };
    });
    this.svg.addEventListener("pointerleave", () => {
      this.hover = null;
      this.tipKey = "";
      this.svg.querySelector(".perf-lc-cross").setAttribute("visibility", "hidden");
      this.svg.querySelector(".perf-lc-dot").setAttribute("visibility", "hidden");
      T.hideTooltip();
    });
  }

  dispose() {
    this.resize.disconnect();
  }

  /* Nouveau relevé : l'historique entier, du plus ancien au plus récent. */
  set(points) {
    const last = points.length ? points[points.length - 1].at : null;
    if (last !== this.lastAt) {
      const fresh = this.lastAt != null && last > this.lastAt && !motion.still();
      this.pushedAt = fresh ? performance.now() : -Infinity;
      this.lastAt = last;
    }
    this.points = points;
    this.stale = true;
    const values = [];
    for (const serie of this.o.series) {
      for (const point of points) {
        const value = serie.value(point);
        if (value != null) values.push(value);
      }
    }
    const peak = values.length ? Math.max(...values) : 0;
    this.target = this.o.max || (this.o.scale ? this.o.scale(peak) : niceMax(Math.max(this.o.floor || 1, peak)));
    if (this.maxNow == null) this.maxNow = this.target;
  }

  /* Repères fixes : marges, axe, zone de découpe. */
  layout() {
    const { w, h } = this.size;
    const { axis, bars } = this.o;
    const svg = this.svg;
    let padL = 0;
    if (axis) {
      const tick = this.o.tick || this.o.format;
      svg.querySelector(".t1").textContent = tick(this.target / 2);
      svg.querySelector(".t2").textContent = tick(this.target);
      const widest = Math.max(svg.querySelector(".t1").getComputedTextLength(), svg.querySelector(".t2").getComputedTextLength());
      padL = Math.max(28, Math.ceil(widest) + 8);
    }
    const padT = axis ? 8 : 6;
    const padB = axis ? 20 : (bars ? 0 : 6);
    const padR = bars ? 0 : 6;
    const pw = Math.max(1, w - padL - padR);
    const ph = Math.max(1, h - padT - padB);
    const geom = { padL, padT, padB, padR, pw, ph, right: padL + pw, base: padT + ph, dx: pw / this.o.window, tickTarget: this.target };
    const clip = svg.querySelector("clipPath rect");
    clip.setAttribute("x", padL);
    clip.setAttribute("y", 0);
    clip.setAttribute("width", pw + padR);
    clip.setAttribute("height", h);
    if (axis) {
      const set = (selector, attributes) => {
        const node = svg.querySelector(selector);
        for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
      };
      set(".perf-lc-base", { x1: padL, x2: w, y1: geom.base + 0.5, y2: geom.base + 0.5 });
      set(".g1", { x1: padL, x2: w, y1: geom.base - ph / 2, y2: geom.base - ph / 2 });
      set(".g2", { x1: padL, x2: w, y1: padT, y2: padT });
      set(".t1", { x: padL - 8, y: geom.base - ph / 2 + 3.5 });
      set(".t2", { x: padL - 8, y: padT + 3.5 });
      set(".x0", { x: padL, y: h - 3 });
      set(".x1", { x: w, y: h - 3 });
    }
    this.geom = geom;
  }

  /* Abscisse d'un instant, le groupe étant à sa place de départ (cran 0). */
  baseX(at) {
    return this.geom.right + this.geom.dx * ((at - this.lastAt) / 1000 + 1);
  }

  y(value) {
    const { base, ph } = this.geom;
    return base - (Math.min(Math.max(value, 0), this.maxNow) / this.maxNow) * ph;
  }

  /* Tracé d'une série, en morceaux séparés par les mesures absentes. */
  paths(serie) {
    const runs = [];
    let run = [];
    for (const point of this.points) {
      const value = serie.value(point);
      if (value == null) {
        if (run.length) runs.push(run);
        run = [];
      } else {
        run.push([this.baseX(point.at), this.y(value)]);
      }
    }
    if (run.length) runs.push(run);
    const f = (n) => n.toFixed(1);
    let line = "";
    let area = "";
    const floor = this.o.axis ? this.geom.base : this.size.h;
    for (const pts of runs) {
      let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const p1 = pts[i];
        const p2 = pts[i + 1];
        if (this.o.smooth) {
          // Courbe lissée : Catmull-Rom converti en Bézier.
          const p0 = pts[i - 1] || p1;
          const p3 = pts[i + 2] || p2;
          d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
        } else {
          d += `L${f(p2[0])} ${f(p2[1])}`;
        }
      }
      line += d;
      area += `${d}L${f(pts[pts.length - 1][0])} ${f(floor)}L${f(pts[0][0])} ${f(floor)}Z`;
    }
    return { line, area };
  }

  rebuild() {
    const svg = this.svg;
    const [main, ...limits] = this.o.series;
    if (this.o.bars) {
      const { dx, base, ph } = this.geom;
      const width = Math.max(1.5, dx * 0.55);
      while (this.move.childElementCount < this.points.length) {
        this.move.insertAdjacentHTML("beforeend", '<rect class="perf-lc-bar" rx="1" />');
      }
      while (this.move.childElementCount > this.points.length) this.move.lastElementChild.remove();
      this.points.forEach((point, index) => {
        const rect = this.move.children[index];
        const value = main.value(point);
        const height = value == null ? 3 : Math.max(1.5, (Math.min(value, this.maxNow) / this.maxNow) * ph);
        rect.setAttribute("x", (this.baseX(point.at) - dx / 2 - width / 2).toFixed(1));
        rect.setAttribute("width", width.toFixed(1));
        rect.setAttribute("y", (base - height).toFixed(1));
        rect.setAttribute("height", height.toFixed(1));
        rect.dataset.height = height;
        rect.classList.toggle("lost", value == null);
      });
    } else {
      const mainPaths = this.paths(main);
      svg.querySelector(".perf-lc-line").setAttribute("d", mainPaths.line);
      svg.querySelector(".perf-lc-area").setAttribute("d", mainPaths.area);
      svg.querySelectorAll(".perf-lc-limit").forEach((node, index) => node.setAttribute("d", this.paths(limits[index]).line));
    }
  }

  /* Une image : glissement, tête de la courbe, visée. */
  frame(now) {
    const { w, h } = this.size;
    if (w < 40 || h < 20) return;
    // Sans mesure, l'axe se pose quand même : la courbe vide reste lisible.
    if (!this.points.length) {
      if (!this.geom) this.layout();
      return;
    }
    const still = motion.still();
    const frac = still ? 1 : Math.min(1, Math.max(0, (now - this.pushedAt) / 1000));
    let scaling = false;
    if (this.maxNow !== this.target) {
      const next = still ? this.target : this.maxNow + (this.target - this.maxNow) * 0.18;
      this.maxNow = Math.abs(next - this.target) < this.target * 0.004 ? this.target : next;
      scaling = true;
    }
    if (!this.geom || (this.o.axis && this.geom.tickTarget !== this.target)) {
      this.layout();
      this.stale = true;
    }
    if (!this.stale && !scaling && frac === this.drawn && !this.hover) return;
    if (this.stale || scaling) {
      this.rebuild();
      this.stale = false;
    }
    const { dx, right, padL, padT, base } = this.geom;
    this.move.setAttribute("transform", `translate(${(-frac * dx).toFixed(2)} 0)`);
    this.drawn = frac;

    const main = this.o.series[0];
    const n = this.points.length;
    if (this.o.bars) {
      // La dernière barre pousse pendant le premier tiers de la seconde.
      const rect = this.move.children[n - 1];
      if (rect) {
        const grow = 1 - Math.pow(1 - Math.min(1, frac * 3), 3);
        const height = Number(rect.dataset.height) * grow;
        rect.setAttribute("y", (base - height).toFixed(1));
        rect.setAttribute("height", height.toFixed(1));
      }
    } else {
      // La tête suit la valeur au bord droit, entre l'avant-dernier et le dernier point.
      const head = this.svg.querySelector(".perf-lc-head");
      const b = this.points[n - 1];
      const a = this.points[n - 2];
      const xb = this.baseX(b.at) - frac * dx;
      const vb = main.value(b);
      let spot = null;
      if (xb <= right + 0.5) {
        if (vb != null) spot = [xb, vb];
      } else if (a) {
        const xa = this.baseX(a.at) - frac * dx;
        const va = main.value(a);
        if (va != null && vb != null && xb > xa) spot = [right, va + (vb - va) * ((right - xa) / (xb - xa))];
      }
      head.setAttribute("visibility", spot ? "visible" : "hidden");
      if (spot) {
        head.setAttribute("cx", spot[0].toFixed(1));
        head.setAttribute("cy", this.y(spot[1]).toFixed(1));
      }
    }

    const cross = this.svg.querySelector(".perf-lc-cross");
    const dot = this.svg.querySelector(".perf-lc-dot");
    if (!this.hover || this.hover.x < padL) {
      cross.setAttribute("visibility", "hidden");
      dot.setAttribute("visibility", "hidden");
      if (this.tipKey) {
        this.tipKey = "";
        T.hideTooltip();
      }
      return;
    }
    // Le point le plus proche de la souris, à sa place du moment.
    let index = 0;
    let best = Infinity;
    const offset = this.o.bars ? dx / 2 : 0;
    this.points.forEach((point, i) => {
      const distance = Math.abs(this.baseX(point.at) - offset - frac * dx - this.hover.x);
      if (distance < best) {
        best = distance;
        index = i;
      }
    });
    const point = this.points[index];
    const px = Math.min(right, this.baseX(point.at) - offset - frac * dx);
    const value = main.value(point);
    cross.setAttribute("x1", px.toFixed(1));
    cross.setAttribute("x2", px.toFixed(1));
    cross.setAttribute("y1", padT);
    cross.setAttribute("y2", base);
    cross.setAttribute("visibility", "visible");
    dot.setAttribute("visibility", value == null || this.o.bars ? "hidden" : "visible");
    if (value != null && !this.o.bars) {
      dot.setAttribute("cx", px.toFixed(1));
      dot.setAttribute("cy", this.y(value).toFixed(1));
    }
    const key = `${point.at}|${this.hover.cx}|${this.hover.cy}`;
    if (key === this.tipKey) return;
    this.tipKey = key;
    const missing = this.o.bars ? "perdu" : "aucune mesure";
    const rows = this.o.series.map((serie) => {
      const v = serie.value(point);
      return `<div class="tooltip-row"><span class="grow">${T.escape(serie.label)}</span><b>${v == null ? missing : T.escape(this.o.format(v))}</b></div>`;
    }).join("");
    T.showTooltip(`<div class="tooltip-title">${T.escape(T.capitalize(agoLabel(point.at, this.lastAt)))}</div>${rows}`, this.hover.cx, this.hover.cy);
  }
}

/* --- Jauge de puissance ------------------------------------------------

  Graduations sur un demi-cercle, une aiguille pour la puissance consommée,
  deux repères : la limite accordée (trait plein) et la puissance normale
  (pointillé). Entre les deux, ce que la limite retire. Le chiffre est sous
  la jauge, jamais traversé par l'aiguille.
*/
const GAUGE = { cx: 150, cy: 132, ticks: 43 };
const springEase = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
const smoothEase = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

class PowerGauge {
  constructor(svg) {
    this.svg = svg;
    this.max = null;
    this.shown = { power: 0, limit: 0, normal: 0 };
    this.has = { limit: false, normal: false };
    this.anims = {};
  }

  angle(value) {
    return ((-90 + (180 * Math.min(Math.max(value, 0), this.max)) / this.max) * Math.PI) / 180;
  }

  point(angle, radius) {
    return [GAUGE.cx + radius * Math.sin(angle), GAUGE.cy - radius * Math.cos(angle)];
  }

  build() {
    const { cx, cy, ticks } = GAUGE;
    let html = "";
    for (let i = 0; i < ticks; i += 1) {
      const value = (this.max * i) / (ticks - 1);
      const a = this.angle(value);
      const [x1, y1] = this.point(a, 92);
      const [x2, y2] = this.point(a, i % 10 === 0 ? 110 : 106);
      html += `<line class="perf-pg-tick" data-v="${value}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" />`;
    }
    html += `<path class="perf-pg-band" />
      <line class="perf-pg-normal" /><line class="perf-pg-limit" />
      <text class="perf-pg-label limit"><tspan class="v"></tspan><tspan class="sub" dy="14">accordés</tspan></text>
      <text class="perf-pg-label normal"><tspan class="v"></tspan><tspan class="sub" dy="14">normale</tspan></text>
      <line class="perf-pg-needle" x1="${cx}" y1="${cy}" /><circle class="perf-pg-hub" cx="${cx}" cy="${cy}" r="4.5" />
      <text class="perf-pg-end" x="${cx - 101}" y="${cy + 20}" text-anchor="middle">0</text>
      <text class="perf-pg-end" x="${cx + 101}" y="${cy + 20}" text-anchor="middle">${watts(this.max)}</text>`;
    this.svg.innerHTML = html;
    this.ticks = [...this.svg.querySelectorAll(".perf-pg-tick")];
  }

  /* Étiquette d'un repère : son angle est borné pour qu'elle reste dans la jauge. */
  label(node, value) {
    const a = Math.max(-0.84, Math.min(0.84, this.angle(value)));
    const [x, y] = this.point(a, 126);
    node.setAttribute("text-anchor", Math.abs(a) < 0.2 ? "middle" : a < 0 ? "end" : "start");
    node.querySelectorAll("tspan").forEach((tspan) => tspan.setAttribute("x", x.toFixed(1)));
    node.querySelector(".v").setAttribute("y", (y - 4).toFixed(1));
    return a;
  }

  marker(node, value) {
    const a = this.angle(value);
    const [x1, y1] = this.point(a, 86);
    const [x2, y2] = this.point(a, 116);
    node.setAttribute("x1", x1.toFixed(1));
    node.setAttribute("y1", y1.toFixed(1));
    node.setAttribute("x2", x2.toFixed(1));
    node.setAttribute("y2", y2.toFixed(1));
  }

  draw() {
    const svg = this.svg;
    const { shown, has } = this;
    const [nx, ny] = this.point(this.angle(shown.power), 80);
    const needle = svg.querySelector(".perf-pg-needle");
    needle.setAttribute("x2", nx.toFixed(1));
    needle.setAttribute("y2", ny.toFixed(1));
    const limitLine = svg.querySelector(".perf-pg-limit");
    const limitLabel = svg.querySelector(".perf-pg-label.limit");
    const normalLine = svg.querySelector(".perf-pg-normal");
    const normalLabel = svg.querySelector(".perf-pg-label.normal");
    limitLine.style.opacity = has.limit ? 1 : 0;
    limitLabel.style.opacity = has.limit ? 1 : 0;
    this.marker(limitLine, shown.limit);
    this.marker(normalLine, shown.normal);
    const limitAngle = this.label(limitLabel, shown.limit);
    const normalAngle = this.label(normalLabel, shown.normal);
    limitLabel.querySelector(".v").textContent = watts(shown.limit);
    normalLabel.querySelector(".v").textContent = watts(shown.normal);
    // Repères trop proches : la limite seule, son étiquette suffit.
    const together = has.limit && Math.abs(normalAngle - limitAngle) < 0.45;
    normalLine.style.opacity = has.normal && !(has.limit && Math.abs(shown.normal - shown.limit) < this.max * 0.04) ? 1 : 0;
    normalLabel.style.opacity = has.normal && !together ? 1 : 0;
    // Ce que la limite retire : un pointillé de la limite accordée à la normale.
    const band = svg.querySelector(".perf-pg-band");
    if (has.limit && has.normal && shown.normal - shown.limit > this.max * 0.01) {
      const [bx0, by0] = this.point(this.angle(shown.limit), 86);
      const [bx1, by1] = this.point(this.angle(shown.normal), 86);
      band.setAttribute("d", `M${bx0.toFixed(1)} ${by0.toFixed(1)}A86 86 0 0 1 ${bx1.toFixed(1)} ${by1.toFixed(1)}`);
    } else {
      band.setAttribute("d", "");
    }
    for (const tick of this.ticks) {
      const value = Number(tick.dataset.v);
      tick.classList.toggle("on", value <= shown.power + 0.01 && shown.power > 0);
      tick.classList.toggle("locked", has.limit && value > shown.limit + 0.01);
    }
  }

  to(key, value, duration, ease) {
    if (Math.abs(this.shown[key] - value) < 0.01) return;
    cancelAnimationFrame(this.anims[key]);
    if (motion.still()) {
      this.shown[key] = value;
      this.draw();
      return;
    }
    const from = this.shown[key];
    const t0 = performance.now();
    const step = (now) => {
      if (!this.svg.isConnected) return;
      const t = Math.min(1, (now - t0) / duration);
      this.shown[key] = from + (value - from) * ease(t);
      this.draw();
      if (t < 1) this.anims[key] = requestAnimationFrame(step);
    };
    this.anims[key] = requestAnimationFrame(step);
  }

  set({ power, limit, normal, max }) {
    if (max !== this.max) {
      const first = this.max == null;
      this.max = max;
      this.build();
      if (first) {
        this.shown.limit = limit ?? max;
        this.shown.normal = normal ?? max;
      }
    }
    this.has = { limit: limit != null, normal: normal != null };
    this.draw();
    // Ressort pour l'aiguille, glissement doux pour les repères.
    this.to("power", power ?? 0, 900, springEase);
    this.to("limit", limit ?? max, 1400, smoothEase);
    this.to("normal", normal ?? max, 1400, smoothEase);
  }
}

/* --- Anneau de charge (Matériel) -----------------------------------------
   270° de graduations qui s'allument une à une jusqu'à la valeur. */
function ringSvg() {
  const count = 37;
  let html = "";
  for (let i = 0; i < count; i += 1) {
    const a = ((-135 + (270 * i) / (count - 1)) * Math.PI) / 180;
    html += `<line class="perf-rt" x1="${(44 + 33 * Math.sin(a)).toFixed(1)}" y1="${(44 - 33 * Math.cos(a)).toFixed(1)}" x2="${(44 + 42 * Math.sin(a)).toFixed(1)}" y2="${(44 - 42 * Math.cos(a)).toFixed(1)}" />`;
  }
  return `<svg class="perf-ring" viewBox="0 0 88 88" aria-hidden="true">${html}</svg>`;
}

function setRing(svg, value) {
  const ticks = [...svg.querySelectorAll(".perf-rt")];
  const lit = Math.round((Math.min(100, Math.max(0, value)) / 100) * (ticks.length - 1));
  const was = Number(svg.dataset.lit ?? -1);
  svg.dataset.lit = lit;
  ticks.forEach((tick, index) => {
    const on = index <= lit && value > 0;
    if (tick.classList.contains("on") === on) return;
    // Les graduations s'allument ou s'éteignent dans le sens de la valeur.
    const delay = motion.still() ? 0 : Math.abs(index - (on ? Math.max(was, 0) : lit)) * 14;
    setTimeout(() => tick.classList.toggle("on", on), delay);
  });
}

/* --- Gabarits partagés --------------------------------------------------- */

function metricHtml(key, label, unitText = "", { track = true, marks = [], trackTitle = "" } = {}) {
  return `<div class="perf-metric" data-metric="${key}">
    <div class="perf-m-label" title="${T.escape(label)}">${T.escape(label)}</div>
    <div class="perf-m-value"><span class="perf-num"></span><small>${unitText}</small></div>
    ${track ? `<div class="perf-m-track"${trackTitle ? ` title="${T.escape(trackTitle)}"` : ""}><i></i>${marks.map((mark) => `<span class="perf-mark" style="left:${mark}%"></span>`).join("")}</div>` : ""}
    <div class="perf-m-sub"></div>
  </div>`;
}

/* Met à jour un indicateur. `value` : texte du nombre, ou null. */
function setMetric(scope, key, { value, unit, track, sub, tone = "" }) {
  const box = scope.querySelector(`[data-metric="${key}"]`);
  if (!box) return;
  rollTo(box.querySelector(".perf-num"), value);
  const unitNode = box.querySelector(".perf-m-value small");
  if (unit != null) unitNode.textContent = unit;
  unitNode.hidden = value == null;
  const bar = box.querySelector(".perf-m-track > i");
  if (bar) bar.style.width = `${track == null ? 0 : Math.max(0, Math.min(100, track))}%`;
  if (sub !== undefined) {
    const node = box.querySelector(".perf-m-sub");
    if (node.textContent !== (sub || "")) {
      node.textContent = sub || "";
      node.title = sub || "";
    }
  }
  setTone(box, tone);
}

function chartHtml(key, title, { legend = "", plot = "perf-plot" } = {}) {
  return `<div class="perf-chart">
    <div class="perf-chart-head"><span title="${T.escape(title)}">${T.escape(title)}</span><b data-head="${key}"></b></div>
    <div class="${plot}" data-chart="${key}"></div>
    ${legend}
  </div>`;
}

function legendHtml(main, limit) {
  return `<div class="perf-legend"><span><i></i>${T.escape(main)}</span><span><i class="dashed"></i>${T.escape(limit)}</span></div>`;
}

function emptyHtml(iconName, text, extra = "") {
  return `<div class="perf-empty ${extra}">${T.icon(iconName, 28)}<p>${text}</p></div>`;
}

function demoHtml() {
  return `<section class="card perf-demo" hidden>${T.icon("info", 16)}<span>Mode démonstration${NB}: les mesures sont fictives.</span></section>`;
}

/* Une page : ses courbes, sa boucle d'animation (arrêtée avec la page). */
function createView(root, ctx) {
  const view = {
    root,
    charts: [],
    part: (name) => root.querySelector(`[data-part="${name}"]`),
  };
  ctx.onCleanup(motion.loop((now) => {
    for (const chart of view.charts) chart.frame(now);
  }, 33));
  ctx.onCleanup(() => {
    view.charts.forEach((chart) => chart.dispose());
    T.hideTooltip();
  });
  return view;
}

function addChart(view, scope, key, options) {
  const chart = new LiveChart(scope.querySelector(`[data-chart="${key}"]`), options);
  view.charts.push(chart);
  return chart;
}

/*
  Contenu d'une carte selon son état (carte présente, endormie, absente…) :
  réécrit seulement quand l'état change, puis mis à jour sur place.
*/
function setMode(view, card, mode, html, setup) {
  const body = card.querySelector(".perf-body");
  if (body.dataset.mode === mode) return body;
  const before = body.dataset.mode;
  view.charts = view.charts.filter((chart) => {
    if (!body.contains(chart.host)) return true;
    chart.dispose();
    return false;
  });
  body.innerHTML = html;
  body.dataset.mode = mode;
  if (setup) setup(body);
  if (before) motion.enter(body, "fade");
  return body;
}

/* Première mesure : la page attend, puis ses cartes montent l'une après l'autre. */
function reveal(view) {
  const wait = view.root.querySelector(".perf-wait");
  const content = view.root.querySelector(".perf-content");
  if (!content.hidden) return;
  wait.hidden = true;
  content.hidden = false;
  motion.stagger([...content.querySelectorAll(":scope > .card:not([hidden]), :scope > .perf-duo > .card")], { step: 50 });
}

/* --- Page : en direct -------------------------------------------------- */

const GPU_HTML = {
  nvidia: () => `
    <div class="perf-gpu-top">
      <div class="perf-power">
        <svg class="perf-gauge" viewBox="0 0 300 160" role="img" aria-label="Puissance consommée, limite accordée et puissance normale"></svg>
        <div class="perf-power-read">
          <div class="perf-big"><span class="perf-num" data-value="power"></span><small>W</small></div>
          <div class="perf-power-sub"></div>
        </div>
      </div>
      <div class="perf-metrics">
        ${metricHtml("limit", "Limite accordée", "W")}
        ${metricHtml("clock", "Fréquence", "MHz")}
        ${metricHtml("temp", "Température", "°C", { marks: [75.7, 85.7], trackTitle: `Seuils${NB}: 83${NB}°C, puis 90${NB}°C` })}
        ${metricHtml("vram", "Mémoire vidéo", "Go")}
      </div>
    </div>
    <p class="perf-hold"></p>
    <div class="perf-charts-wrap"><div class="perf-charts three">
      ${chartHtml("power", "Puissance", { legend: legendHtml("Consommée", "Autorisée") })}
      ${chartHtml("clock", "Fréquence")}
      ${chartHtml("temp", "Température")}
    </div></div>`,
  discrete: () => `
    <div class="perf-metrics">
      ${metricHtml("load", "Charge", "%")}
      ${metricHtml("vram", "Mémoire vidéo", "Go")}
    </div>
    <div class="perf-charts-wrap"><div class="perf-charts">${chartHtml("load", "Charge")}</div></div>`,
  resting: () => emptyHtml("power", `La carte NVIDIA dort${NB}: aucun programme ne s’en sert. La lancer pour la mesurer viderait la batterie.`, "sleep"),
  none: () => emptyHtml("monitor", "Aucune carte graphique dédiée sur cet ordinateur.", "sleep"),
};

function updateGpu(view, snapshot, history) {
  const card = view.part("gpu");
  const nvidia = snapshot.nvidia;
  const discrete = (snapshot.adapters || []).find((adapter) => !adapter.integrated);
  const mode = nvidia ? "nvidia" : snapshot.nvidiaResting ? "resting" : discrete ? "discrete" : "none";
  const sub = card.querySelector(".card-sub");
  const name = nvidia ? nvidia.name : discrete ? discrete.name : "";
  sub.textContent = chipName(name);
  const logo = card.querySelector(".perf-logo");
  if (logo.dataset.name !== name) {
    logo.dataset.name = name;
    logo.innerHTML = T.vendor(name, 18);
  }
  logo.hidden = !name;
  sub.title = nvidia ? `${nvidia.name}, pilote ${nvidia.driver}` : name;

  const body = setMode(view, card, mode, GPU_HTML[mode](), (scope) => {
    if (mode === "nvidia") {
      view.gauge = new PowerGauge(scope.querySelector(".perf-gauge"));
      view.gpuCharts = {
        power: addChart(view, scope, "power", { label: "Puissance de la carte graphique", series: [{ value: field("gpuPower"), label: "Consommée" }, { value: field("gpuLimit"), label: "Autorisée" }], format: (value) => `${decimal1.format(value)}${NB}W`, tick: (value) => integer.format(value) }),
        clock: addChart(view, scope, "clock", { label: "Fréquence de la carte graphique", series: [{ value: field("gpuClock"), label: "Fréquence" }], format: megahertz, tick: (value) => integer.format(value) }),
        temp: addChart(view, scope, "temp", { label: "Température de la carte graphique", series: [{ value: field("gpuTemp"), label: "Température" }], format: celsius, max: 100 }),
      };
    } else if (mode === "discrete") {
      view.gpuCharts = { load: addChart(view, scope, "load", { label: "Charge de la carte graphique", series: [{ value: field("gpuLoad"), label: "Charge" }], format: percent, max: 100 }) };
    }
  });

  if (mode === "discrete") {
    const vram = byteParts(discrete.memoryUsed);
    setMetric(body, "load", { value: integer.format(discrete.load), track: discrete.load, tone: levelTone(discrete.load, 75, 90) });
    setMetric(body, "vram", { value: vram.text, unit: vram.unit, track: discrete.dedicated ? (discrete.memoryUsed / discrete.dedicated) * 100 : 0, sub: discrete.dedicated ? `sur ${bytes(discrete.dedicated)}` : "" });
    body.querySelector('[data-head="load"]').textContent = percent(discrete.load);
    view.gpuCharts.load.set(history);
  }
  if (mode !== "nvidia") return;

  const { power, limit, defaultLimit: normal, temperature, clock, maxClock } = nvidia;
  const gaugeMax = nvidia.maxLimit || niceMax(Math.max(normal || 0, limit || 0, power || 0, 1) * 1.05);
  view.gauge.set({ power, limit, normal, max: gaugeMax });
  rollTo(body.querySelector('[data-value="power"]'), power != null ? decimal1.format(power) : null);
  body.querySelector(".perf-big small").hidden = power == null;
  body.querySelector(".perf-power-sub").textContent = limit && power != null
    ? `${percent((power / limit) * 100)} de la limite accordée`
    : "limite inconnue";

  const share = limit && normal ? limit / normal : 1;
  setMetric(body, "limit", { value: limit != null ? integer.format(limit) : null, track: normal ? share * 100 : 100, sub: normal != null ? `normale${NB}: ${watts(normal)}` : "", tone: share < 0.5 ? "bad" : "" });
  setMetric(body, "clock", { value: clock != null ? integer.format(clock) : null, track: maxClock ? (clock / maxClock) * 100 : 0, sub: maxClock ? `jusqu’à ${megahertz(maxClock)}` : "" });
  setMetric(body, "temp", { value: temperature != null ? integer.format(temperature) : null, track: temperature != null ? ((temperature - 30) / 70) * 100 : 0, sub: nvidia.load != null ? `charge${NB}: ${percent(nvidia.load)}` : "", tone: levelTone(temperature || 0, 83, 90) });
  const vram = nvidia.memoryUsed != null ? byteParts(nvidia.memoryUsed) : null;
  setMetric(body, "vram", { value: vram ? vram.text : null, unit: vram ? vram.unit : "", track: nvidia.memoryTotal ? (nvidia.memoryUsed / nvidia.memoryTotal) * 100 : 0, sub: nvidia.memoryTotal ? `sur ${bytes(nvidia.memoryTotal)}` : "" });

  const reasons = reasonList(nvidia.reasons);
  const busy = reasons.filter((reason) => reason !== "au repos");
  const [tone, iconName, text] = busy.length
    ? ["is-warn", "alert", `Ce qui la retient${NB}: ${busy.join(", ")}.`]
    : reasons.length
      ? ["is-ok", "check", `Au repos${NB}: aucun jeu ne la sollicite.`]
      : ["is-ok", "check", `Rien ne la retient${NB}: elle monte aussi haut que le jeu le demande.`];
  const hold = body.querySelector(".perf-hold");
  if (hold.dataset.text !== text) {
    hold.dataset.text = text;
    hold.innerHTML = `<span class="${tone}">${T.icon(iconName, 16)}</span><span>${T.escape(text)}</span>`;
  }

  body.querySelector('[data-head="power"]').textContent = power != null ? watts(power) : "";
  body.querySelector('[data-head="clock"]').textContent = clock != null ? megahertz(clock) : "";
  body.querySelector('[data-head="temp"]').textContent = temperature != null ? celsius(temperature) : "";
  view.gpuCharts.clock.o.max = maxClock ? niceMax(maxClock) : undefined;
  Object.values(view.gpuCharts).forEach((chart) => chart.set(history));
}

const CPU_HTML = () => `
  <div class="perf-split">
    <div class="perf-metrics one">
      ${metricHtml("usage", "Occupation", "%")}
      ${metricHtml("speed", "Fréquence réelle", "GHz", { track: false })}
    </div>
    <div class="perf-charts-wrap"><div class="perf-charts two">
      ${chartHtml("usage", "Occupation")}
      ${chartHtml("perf", "Fréquence, en % de la fréquence de base")}
    </div></div>
  </div>`;

function updateCpu(view, snapshot, history) {
  const card = view.part("cpu");
  const cpu = snapshot.cpu;
  card.querySelector(".card-sub").textContent = cpu && cpu.baseMhz ? `Fréquence de base ${gigahertz(cpu.baseMhz)}` : "";
  if (!cpu) {
    setMode(view, card, "wait", '<div class="skeleton" style="height:120px"></div>');
    return;
  }
  const body = setMode(view, card, "ready", CPU_HTML(), (scope) => {
    view.cpuCharts = [
      addChart(view, scope, "usage", { label: "Occupation du processeur", series: [{ value: field("cpuUsage"), label: "Occupation" }], format: percent, max: 100 }),
      addChart(view, scope, "perf", { label: "Fréquence du processeur", series: [{ value: field("cpuPerformance"), label: "Fréquence" }], format: percent, floor: 100 }),
    ];
  });
  const speed = (cpu.baseMhz * cpu.performance) / 100;
  setMetric(body, "usage", { value: integer.format(cpu.usage), track: cpu.usage });
  setMetric(body, "speed", {
    value: speed ? decimal1.format(speed / 1000) : null,
    sub: cpu.baseMhz ? `${percent(cpu.performance)} de sa fréquence de base` : "",
    tone: cpu.performance < 70 && cpu.usage >= 50 ? "warn" : "",
  });
  body.querySelector('[data-head="usage"]').textContent = percent(cpu.usage);
  body.querySelector('[data-head="perf"]').textContent = percent(cpu.performance);
  view.cpuCharts.forEach((chart) => chart.set(history));
}

const NET_HTML = {
  ping: () => `
    <div class="perf-split">
      <div class="perf-metrics">
        ${metricHtml("ping", "Ping", "ms", { track: false })}
        ${metricHtml("loss", "Pertes", "%", { track: false })}
        ${metricHtml("jitter", "Variation", "ms", { track: false })}
        ${metricHtml("received", "Reçu", "", { track: false })}
      </div>
      <div class="perf-charts-wrap"><div class="perf-charts two">
        ${chartHtml("ping", "Ping, une impulsion par seconde")}
        ${chartHtml("received", "Débit reçu")}
      </div></div>
    </div>`,
  none: () => `
    <div class="perf-split">
      <div class="perf-metrics">
        ${metricHtml("ping", "Ping", "ms", { track: false })}
        ${metricHtml("received", "Reçu", "", { track: false })}
      </div>
      <div class="perf-charts-wrap"><div class="perf-charts">${chartHtml("received", "Débit reçu")}</div></div>
    </div>`,
};

function updateNetwork(view, snapshot, history) {
  const card = view.part("net");
  const ping = snapshot.ping;
  const traffic = snapshot.network;
  const target = ping ? (ping.gateway ? `la box (${ping.target})` : ping.target) : "";
  const sub = card.querySelector(".card-sub");
  sub.textContent = ping ? `ping vers ${target}` : "";
  sub.title = sub.textContent;
  const mode = ping ? "ping" : "none";
  const body = setMode(view, card, mode, NET_HTML[mode](), (scope) => {
    view.netCharts = [addChart(view, scope, "received", {
      label: "Débit reçu",
      series: [{ value: field("received"), label: "Reçu" }],
      format: rate,
      tick: rateTick,
      scale: (peak) => {
        const unit = peak >= 1024 ** 2 ? 1024 ** 2 : 1024;
        return niceMax(Math.max(1, peak / unit), [1, 2, 5, 10]) * unit;
      },
    })];
    if (mode === "ping") {
      view.netCharts.push(addChart(view, scope, "ping", { label: "Ping", series: [{ value: field("ping"), label: "Ping" }], format: millis, floor: 20, bars: true }));
    }
  });

  if (ping) {
    setMetric(body, "ping", { value: ping.last != null ? pingNumber(ping.last) : null, sub: ping.average != null ? `moyenne${NB}: ${millis(ping.average)}` : "aucune réponse" });
    setMetric(body, "loss", { value: integer.format(ping.loss * 100), sub: `sur ${ping.samples}${NB}essai${ping.samples > 1 ? "s" : ""}`, tone: ping.loss >= 0.05 ? "bad" : ping.loss > 0 ? "warn" : "" });
    setMetric(body, "jitter", { value: ping.jitter != null ? decimal1.format(ping.jitter) : null, sub: "d’une seconde à l’autre" });
    const last = history.length ? history[history.length - 1].ping : ping.last;
    body.querySelector('[data-head="ping"]').textContent = last == null ? "perdu" : millis(last);
  } else {
    setMetric(body, "ping", { value: null, sub: "aucune adresse à viser" });
  }
  const received = traffic ? byteParts(traffic.received) : null;
  setMetric(body, "received", { value: received ? received.text : null, unit: received ? `${received.unit}/s` : "", sub: traffic ? `envoyé${NB}: ${rate(traffic.sent)}` : "" });
  body.querySelector('[data-head="received"]').textContent = traffic ? rate(traffic.received) : "";
  view.netCharts.forEach((chart) => chart.set(history));
}

function updateDisks(view, snapshot, history) {
  const card = view.part("disks");
  const disks = snapshot.disks || [];
  card.hidden = !disks.length;
  const box = card.querySelector(".perf-disk-rows");
  const names = disks.map((disk) => disk.name).join("|");
  if (box.dataset.names !== names) {
    view.charts = view.charts.filter((chart) => {
      if (!box.contains(chart.host)) return true;
      chart.dispose();
      return false;
    });
    box.dataset.names = names;
    box.innerHTML = `<div class="perf-disk-row head"><span>Disque</span><span title="Activité, deux dernières minutes">Activité, deux dernières minutes</span><span class="n">Occupé</span><span class="n">Lecture</span><span class="n">Écriture</span></div>
      ${disks.map((disk, index) => `<div class="perf-disk-row" data-disk="${index}">
        <span class="name" title="Disque ${T.escape(disk.name)}">Disque ${T.escape(disk.name)}</span>
        <div class="perf-strip" data-chart="disk-${index}"></div>
        <span class="busy"></span><span class="n r"></span><span class="n w"></span>
      </div>`).join("")}`;
    view.diskCharts = disks.map((disk, index) => addChart(view, box, `disk-${index}`, {
      label: `Activité du disque ${disk.name}`,
      series: [{
        label: "Occupé",
        // Un relevé ancien n'a que le disque le plus occupé : il ne vaut que s'il n'y en a qu'un.
        value: (point) => (point.disks ? point.disks[disk.name] ?? null : disks.length === 1 ? point.disk ?? null : null),
      }],
      format: percent,
      max: 100,
      bars: true,
      axis: false,
    }));
  }
  disks.forEach((disk, index) => {
    const row = box.querySelector(`[data-disk="${index}"]`);
    const busy = row.querySelector(".busy");
    rollTo(busy, percent(disk.active));
    setTone(busy, levelTone(disk.active, 60, 90));
    const read = row.querySelector(".r");
    const write = row.querySelector(".w");
    read.textContent = rate(disk.read);
    read.title = `Lecture${NB}: ${rate(disk.read)}`;
    write.textContent = rate(disk.write);
    write.title = `Écriture${NB}: ${rate(disk.write)}`;
    view.diskCharts[index].set(history);
  });
}

function brakeHtml(key) {
  return `<div class="perf-brake" data-key="${T.escape(key)}"><span class="perf-b-icon"></span><div style="min-width:0"><div class="perf-b-title"></div><div class="perf-b-detail"></div></div></div>`;
}

function updateBrakes(view, brakes) {
  const card = view.part("brakes");
  const box = card.querySelector(".perf-brakes");
  const empty = card.querySelector(".perf-empty");
  const count = card.querySelector(".card-sub");
  if (brakes.length) rollTo(count, `${brakes.length}${NB}point${brakes.length > 1 ? "s" : ""}`);
  else if (count.textContent !== "Vérifié chaque seconde") {
    count._roll = null;
    count.removeAttribute("role");
    count.removeAttribute("aria-label");
    count.textContent = "Vérifié chaque seconde";
  }

  const keys = brakeKeys(brakes);
  const signature = keys.join("|");
  const fill = () => brakes.forEach((brake, index) => {
    const row = [...box.children].find((node) => node.dataset.key === keys[index]);
    if (!row) return;
    const info = brakeInfo(brake);
    const icon = row.querySelector(".perf-b-icon");
    const tone = toneName(brake.tone);
    if (icon.dataset.tone !== tone) {
      icon.dataset.tone = tone;
      icon.className = `perf-b-icon ${tone}`;
      icon.innerHTML = T.icon(toneIcon(brake.tone), 18);
    }
    const title = row.querySelector(".perf-b-title");
    const detail = row.querySelector(".perf-b-detail");
    if (title.textContent !== info.title) title.textContent = info.title;
    if (detail.textContent !== info.detail) detail.textContent = info.detail;
  });
  if (signature === box.dataset.signature) {
    fill();
    return;
  }
  if (view.brakesLeaving) return;

  const first = box.dataset.signature == null;
  const old = new Map([...box.children].map((node) => [node.dataset.key, node]));
  const leaving = [...old.keys()].filter((key) => !keys.includes(key));
  // Les cartes du dessous glissent quand la liste change de hauteur.
  const content = view.root.querySelector(".perf-content");
  const below = [...content.children].filter((node) => !node.hidden && node !== card);
  const apply = () => {
    const fresh = [];
    const staying = [...old.values()].filter((node) => !leaving.includes(node.dataset.key));
    motion.reorder(staying.concat(below), () => {
      leaving.forEach((key) => old.get(key).remove());
      keys.forEach((key) => {
        let row = old.get(key);
        if (!row) {
          box.insertAdjacentHTML("beforeend", brakeHtml(key));
          row = box.lastElementChild;
          fresh.push(row);
        }
        box.append(row);
      });
      box.dataset.signature = signature;
      box.hidden = !keys.length;
      const wasHidden = empty.hidden;
      empty.hidden = keys.length > 0;
      if (!keys.length && wasHidden && !first) drawCheck(empty);
      fill();
    });
    if (!first) motion.stagger(fresh, { step: 60 });
  };
  if (leaving.length && !motion.still()) {
    view.brakesLeaving = true;
    leaving.forEach((key) => old.get(key).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }));
    setTimeout(() => {
      view.brakesLeaving = false;
      if (card.isConnected) apply();
    }, 180);
  } else {
    apply();
  }
}

async function renderLive(root, ctx) {
  root.innerHTML = `<div class="perf-page">
    ${pageHead("En direct",
      "Ce qui freine l’ordinateur en ce moment, mesuré chaque seconde. Les courbes couvrent les deux dernières minutes.",
      `<button class="btn" data-go="hardware" type="button">${T.icon("monitor", 16)}Matériel</button>`)}
    <div class="stack perf-wait"><section class="card">${T.loading("Première mesure en cours…", "listening")}</section></div>
    <div class="stack perf-content" hidden>
      ${demoHtml()}
      <section class="card" data-part="brakes">
        <div class="card-head"><div class="card-title">Ce qui freine</div><div class="spacer"></div><div class="card-sub"></div></div>
        <div class="perf-brakes"></div>
        <div class="perf-empty" hidden>${T.icon("check", 28)}<p>Rien ne freine pour l’instant.</p></div>
      </section>
      <section class="card" data-part="gpu">
        <div class="card-head"><div class="card-title">Carte graphique</div><div class="spacer"></div><div class="perf-head-brand"><span class="perf-logo" style="--perf-logo:18px"></span><div class="card-sub"></div></div></div>
        <div class="perf-body"></div>
      </section>
      <section class="card" data-part="cpu">
        <div class="card-head"><div class="card-title">Processeur</div><div class="spacer"></div><div class="card-sub"></div></div>
        <div class="perf-body"></div>
      </section>
      <section class="card" data-part="net">
        <div class="card-head"><div class="card-title">Réseau</div><div class="spacer"></div><div class="card-sub"></div></div>
        <div class="perf-body"></div>
      </section>
      <section class="card" data-part="disks" hidden>
        <div class="card-head"><div class="card-title">Disques</div><div class="spacer"></div><div class="card-sub">Part du temps occupé, lecture et écriture</div></div>
        <div class="perf-disk-rows"></div>
      </section>
    </div>
  </div>`;
  root.querySelector('[data-go="hardware"]').addEventListener("click", () => ctx.navigate("hardware"));
  const view = createView(root, ctx);
  let busy = false;

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const data = await ctx.request("live", { page: true });
      if (!root.isConnected || !data.snapshot) return;
      const { snapshot, history, brakes } = data;
      root.querySelector(".perf-demo").hidden = !data.demo;
      // Les cartes reçoivent leurs valeurs avant d'apparaître : la montée se fait sur le vrai contenu.
      updateBrakes(view, brakes);
      updateGpu(view, snapshot, history);
      updateCpu(view, snapshot, history);
      updateNetwork(view, snapshot, history);
      updateDisks(view, snapshot, history);
      reveal(view);
    } finally {
      busy = false;
    }
  }

  await tick();
  ctx.every(1, () => tick().catch((error) => console.error(error)));
}

/* --- Page : le matériel ------------------------------------------------ */

function procRow(process) {
  const name = T.appName(process);
  const exe = `${process.name}, PID ${process.pid}`;
  return `<div class="perf-proc" data-pid="${process.pid}" title="${T.escape(process.key || process.name)}">
    ${T.appIcon(process)}
    <div class="perf-proc-main">
      <div class="perf-proc-name"><b title="${T.escape(name)}">${T.escape(name)}</b><span title="${T.escape(exe)}">${T.escape(exe)}</span></div>
      <div class="perf-proc-bar"><i></i></div>
    </div>
    <span class="perf-proc-value"></span>
  </div>`;
}

function adapterMeta(adapter, displays) {
  const linked = displays.filter((display) => display.adapter === adapter.luid)
    .map((display) => (display.name ? display.name : displayLabel(display).replace(/^L’/, "l’")));
  return T.capitalize([
    adapter.integrated ? "Puce intégrée" : `Carte dédiée, ${bytes(adapter.dedicated)} de mémoire vidéo`,
    adapter.driverInstalled ? `pilote installé ${installedOn(adapter.driverInstalled)}` : "",
    linked.length ? `relié à ${linked.join(", ")}` : "",
  ].filter(Boolean).join(", "));
}

function updateProcesses(column, processes) {
  const list = [...processes].sort((a, b) => b.load - a.load).slice(0, 8);
  const holder = column.querySelector(".perf-procs-holder");
  const set = list.map((process) => process.pid).sort((a, b) => a - b).join();
  if (holder.dataset.set !== set) {
    const first = holder.dataset.set == null;
    const before = new Set([...holder.querySelectorAll("[data-pid]")].map((row) => row.dataset.pid));
    holder.dataset.set = set;
    holder.innerHTML = list.length
      ? `<div class="perf-procs">${list.map(procRow).join("")}</div>`
      : '<div class="perf-procs-empty">Aucun programme ne s’en sert en ce moment.</div>';
    if (!first) motion.stagger([...holder.querySelectorAll("[data-pid]")].filter((row) => !before.has(row.dataset.pid)), { step: 40 });
  }
  const rows = holder.querySelector(".perf-procs");
  if (!rows) return;
  // Le classement se réordonne en glissant quand un programme en dépasse un autre.
  motion.reorder([...rows.children], () => list.forEach((process) => {
    const row = rows.querySelector(`[data-pid="${process.pid}"]`);
    row.querySelector(".perf-proc-bar i").style.width = `${Math.min(100, process.load)}%`;
    rollTo(row.querySelector(".perf-proc-value"), percent(process.load));
    rows.append(row);
  }));
}

function updateAdapters(view, adapters, displays) {
  const card = view.part("adapters");
  const box = card.querySelector(".perf-adapters");
  const empty = card.querySelector(".perf-empty");
  box.hidden = !adapters.length;
  empty.hidden = adapters.length > 0;
  const set = adapters.map((adapter) => adapter.luid).join();
  if (box.dataset.set !== set) {
    box.dataset.set = set;
    box.innerHTML = adapters.map((adapter, index) => `<div class="perf-adapter" data-adapter="${index}">
      <div class="perf-ad-name">${logoSlot(adapter.name, 20)}<span title="${T.escape(adapter.name)}">${T.escape(chipName(adapter.name))}</span></div>
      <div class="perf-ad-meta"></div>
      <div class="perf-ad-gauge">
        ${ringSvg()}
        <div>
          <div class="perf-big"><span class="perf-num"></span><small>%</small></div>
          <div class="perf-ad-sub">de charge</div>
          ${adapter.integrated ? "" : '<div class="perf-ad-sub perf-vram"></div>'}
        </div>
      </div>
      <div class="perf-procs-title">Ce qui s’en sert</div>
      <div class="perf-procs-holder"></div>
    </div>`).join("");
  }
  adapters.forEach((adapter, index) => {
    const column = box.querySelector(`[data-adapter="${index}"]`);
    const meta = adapterMeta(adapter, displays);
    const metaNode = column.querySelector(".perf-ad-meta");
    if (metaNode.textContent !== meta) metaNode.textContent = meta;
    const gauge = column.querySelector(".perf-ad-gauge");
    setTone(gauge, levelTone(adapter.load, 75, 90));
    setRing(column.querySelector(".perf-ring"), adapter.load);
    rollTo(column.querySelector(".perf-num"), integer.format(adapter.load));
    const vram = column.querySelector(".perf-vram");
    if (vram) {
      const text = `${bytes(adapter.memoryUsed)} de mémoire vidéo sur ${bytes(adapter.dedicated)}`;
      vram.textContent = text;
      vram.title = text;
    }
    updateProcesses(column, adapter.processes || []);
  });
}

/* Écrans dessinés à l'échelle de leur définition, posés sur la même ligne. */
function updateScreens(view, displays, adapters) {
  const card = view.part("screens");
  const box = card.querySelector(".perf-screens");
  const empty = card.querySelector(".perf-empty");
  box.hidden = !displays.length;
  empty.hidden = displays.length > 0;
  const signature = JSON.stringify(displays.map((d) => [d.name, d.internal, d.width, d.height, d.refresh, d.maxRefresh, d.adapter]));
  if (box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  box.innerHTML = displays.map((display, index) => {
    const below = display.maxRefresh >= display.refresh + 2;
    const adapter = adapters.find((candidate) => candidate.luid === display.adapter);
    const sub = `${integer.format(display.width)} × ${integer.format(display.height)}${adapter ? `, relié à ${chipName(adapter.name)}` : ""}`;
    const label = displayLabel(display);
    const state = below ? `${hertz(display.refresh)} sur ${hertz(display.maxRefresh)}` : hertz(display.refresh);
    return `<div class="perf-screen" data-screen="${index}" data-refresh="${display.refresh}">
      <div class="perf-desk"><div class="perf-device">
        <div class="perf-panel" data-w="${display.width}" data-h="${display.height}" title="${T.escape(hertz(display.refresh))}"><div class="perf-lines"><i style="width:60%"></i><i style="width:40%"></i></div><span class="perf-runner"></span></div>
        ${display.internal ? '<div class="perf-base"></div>' : '<div class="perf-neck"></div><div class="perf-foot"></div>'}
      </div></div>
      <div class="perf-screen-name">${logoSlot(display.name, 18)}<span title="${T.escape(label)}">${T.escape(label)}</span></div>
      <div class="perf-screen-sub" title="${T.escape(sub)}">${T.escape(sub)}</div>
      <span class="perf-screen-state ${below ? "is-warn" : "is-ok"}"${below ? ` title="À changer dans Paramètres, Système, Écran, Affichage avancé"` : ""}>${T.icon(below ? "alert" : "check", 14)}<span>${T.escape(state)}</span></span>
    </div>`;
  }).join("");
  layoutScreens(box);
}

function layoutScreens(box) {
  const panels = [...box.querySelectorAll(".perf-panel")];
  if (!panels.length) return;
  const column = box.querySelector(".perf-screen").clientWidth;
  if (!column) return;
  const widest = Math.max(...panels.map((panel) => Number(panel.dataset.w)));
  const tallest = Math.max(...panels.map((panel) => Number(panel.dataset.h)));
  // Même échelle pour tous les écrans : une définition plus grande se voit plus grande.
  const scale = Math.min(200 / 2560, (column - 24) / widest, 116 / tallest);
  for (const panel of panels) {
    const width = Math.round(Number(panel.dataset.w) * scale);
    panel.style.width = `${width}px`;
    panel.style.height = `${Math.round(Number(panel.dataset.h) * scale)}px`;
    panel.dataset.span = Math.max(0, width - 30);
  }
}

function updatePower(view, snapshot) {
  const card = view.part("power");
  const power = snapshot.power || {};
  const battery = card.querySelector(".perf-battery");
  const level = power.battery;
  battery.style.display = level == null ? "none" : "";
  if (level != null) {
    battery.querySelector(".level").setAttribute("width", ((20 * level) / 100).toFixed(1));
    battery.querySelector(".bolt").style.opacity = power.onAc === false ? 0 : 1;
    battery.classList.toggle("low", power.onAc === false && level <= 20);
    battery.classList.toggle("off", power.onAc === false && level > 20);
  }
  const batteryText = level != null ? `Batterie à ${level}${NB}%` : "";
  const batteryNode = card.querySelector('[data-fact="battery"]');
  batteryNode.textContent = batteryText;
  batteryNode.title = batteryText;
  const source = card.querySelector('[data-fact="source"]');
  source.textContent = power.onAc === false ? "Sur batterie" : power.onAc ? "Sur secteur" : "Inconnue";
  source.className = power.onAc === false ? "is-warn" : power.onAc ? "is-ok" : "is-info";

  const factValue = (key, tone, text) => {
    const node = card.querySelector(`[data-fact="${key}"]`);
    if (node.dataset.text === `${tone}|${text}`) return;
    node.dataset.text = `${tone}|${text}`;
    node.className = `perf-f-value ${tone === "warn" ? "is-warn" : "is-ok"}`;
    node.innerHTML = `${T.icon(tone === "warn" ? "alert" : "check", 14)}<span title="${T.escape(text)}">${T.escape(text)}</span>`;
  };
  factValue("scheme", power.schemeKind === "saver" ? "warn" : "ok", power.scheme || "inconnu");
  factValue("saver", power.saver ? "warn" : "ok", power.saver ? "actif" : "inactif");
  card.querySelector('[data-fact="boot"]').textContent = snapshot.boot ? installedOn(snapshot.boot).replace(/^le /, "") : "";
  const bootSince = card.querySelector('[data-fact="bootSince"]');
  bootSince.textContent = snapshot.boot ? `il y a ${since(snapshot.boot)}` : "";
  bootSince.title = bootSince.textContent;
}

/* La cible du ping, telle que le module la mesure. */
function hostLine(view, settings, snapshot, fresh) {
  const node = view.part("settings").querySelector(".perf-host-state");
  const ping = snapshot && snapshot.ping;
  let text;
  if (settings.pingHost) text = `Le ping vise ${fresh ? "maintenant " : ""}${settings.pingHost}.`;
  else if (ping && ping.gateway) text = `Le ping vise ${fresh ? "de nouveau " : ""}la box (${ping.target}).`;
  else if (ping) text = `Le ping vise ${ping.target}.`;
  else text = `Le ping vise ${fresh ? "de nouveau " : ""}la box.`;
  if (node.dataset.text === text) return;
  node.dataset.text = text;
  node.innerHTML = `${T.icon("check", 14)}<span title="${T.escape(text)}">${T.escape(text)}</span>`;
}

async function renderHardware(root, ctx) {
  root.innerHTML = `<div class="perf-page">
    ${pageHead("Matériel", "Les puces graphiques et ce qui les occupe, les écrans, l’alimentation.",
      `${T.saveState()}<button class="btn" data-go="live" type="button">${T.icon("activity", 16)}En direct</button>`)}
    <div class="stack perf-wait"><section class="card">${T.loading("Première mesure en cours…", "listening")}</section></div>
    <div class="stack perf-content" hidden>
      ${demoHtml()}
      <section class="card" data-part="adapters">
        <div class="card-head"><div class="card-title">Puces graphiques</div><div class="spacer"></div><div class="card-sub">Charge du moteur le plus occupé</div></div>
        <div class="perf-adapters"></div>
        <div class="perf-empty sleep" hidden>${T.icon("monitor", 28)}<p>Aucune puce graphique trouvée.</p></div>
      </section>
      <div class="perf-duo">
        <section class="card" data-part="screens">
          <div class="card-head"><div class="card-title">Écrans</div><div class="spacer"></div><div class="card-sub" title="Chaque carré avance au rythme de son écran, ralenti six fois">Chaque carré avance au rythme de son écran</div></div>
          <div class="perf-body"><div class="perf-screens"></div><div class="perf-empty sleep" hidden>${T.icon("monitor", 28)}<p>Aucun écran trouvé.</p></div></div>
        </section>
        <section class="card" data-part="power">
          <div class="card-head"><div class="card-title">Alimentation</div></div>
          <div class="perf-body"><div class="perf-facts">
            <div class="perf-fact">
              <div><div class="perf-f-name">Source</div><div class="perf-f-sub" data-fact="battery"></div></div>
              <div class="perf-f-value">
                <svg class="perf-battery" viewBox="0 0 28 14" aria-hidden="true">
                  <rect class="shell" x="0.75" y="0.75" width="23.5" height="12.5" rx="3" />
                  <rect class="cap" x="25.5" y="4.5" width="2" height="5" rx="1" />
                  <rect class="level" x="2.5" y="2.5" width="0" height="9" rx="1.5" />
                  <path class="bolt" d="M13.8 2.6 9.6 7.6h3.2l-1.2 3.8 4.4-5.2h-3.3z" />
                </svg>
                <span data-fact="source"></span>
              </div>
            </div>
            <div class="perf-fact">
              <div><div class="perf-f-name" title="Mode d’alimentation">Mode d’alimentation</div><div class="perf-f-sub" title="Options d’alimentation de Windows">Options d’alimentation de Windows</div></div>
              <div class="perf-f-value" data-fact="scheme"></div>
            </div>
            <div class="perf-fact">
              <div><div class="perf-f-name" title="Économiseur de batterie">Économiseur de batterie</div></div>
              <div class="perf-f-value" data-fact="saver"></div>
            </div>
            <div class="perf-fact">
              <div><div class="perf-f-name" title="Démarrage de Windows">Démarrage de Windows</div><div class="perf-f-sub" data-fact="bootSince"></div></div>
              <div class="perf-f-value"><span data-fact="boot"></span></div>
            </div>
          </div></div>
        </section>
      </div>
      <section class="card perf-settings" data-part="settings">
        <div class="card-head"><div class="card-title">Surveillance</div></div>
        <label class="toggle">
          <span class="toggle-text">
            <span class="toggle-title">Prévenir quand la carte graphique est bridée</span>
            <span class="toggle-desc">Vérifié toutes les 30 secondes pendant qu’un programme se sert de la carte, et après l’installation d’un pilote graphique qui attend un redémarrage.</span>
          </span>
          <input type="checkbox" data-setting="notify" />
          <span class="track"><span class="thumb"></span></span>
        </label>
        <div class="perf-host-row">
          <div class="perf-host-text">
            <label class="toggle-title" for="perf-host">Serveur visé par le ping</label>
            <span class="toggle-desc">Vide, le ping vise la box et rien ne sort du réseau local. Une adresse comme 1.1.1.1, ou celle du serveur d’un jeu, mesure le trajet jusqu’à Internet.</span>
            <div class="perf-host-state"></div>
          </div>
          <input class="input" id="perf-host" data-setting="host" placeholder="La box (par défaut)" maxlength="253" spellcheck="false" autocomplete="off" />
        </div>
      </section>
    </div>
  </div>`;
  root.querySelector('[data-go="live"]').addEventListener("click", () => ctx.navigate("live"));
  const view = createView(root, ctx);
  const notify = root.querySelector('[data-setting="notify"]');
  const host = root.querySelector('[data-setting="host"]');
  let saved = null;
  let latest = null;

  // Chaque réglage s'enregistre seul ; une adresse refusée reste dans le champ, marquée.
  T.autosave(root.querySelector(".perf-page"), async () => {
    const changes = {};
    if (notify.checked !== saved.notify) changes.notify = notify.checked;
    if (host.value.trim() !== (saved.pingHost || "")) changes.pingHost = host.value;
    if (!Object.keys(changes).length) return;
    let result;
    try {
      result = await ctx.request("settings.save", changes);
    } catch (error) {
      if ("pingHost" in changes) {
        host.classList.add("invalid");
        throw T.invalidInput(error.message || String(error));
      }
      throw error;
    }
    host.classList.remove("invalid");
    saved = result;
    if ("pingHost" in changes) hostLine(view, saved, latest, true);
  });
  host.addEventListener("keydown", (event) => { if (event.key === "Enter") event.target.blur(); });

  // Les carrés des écrans avancent au rythme de leur rafraîchissement, ralenti six fois.
  ctx.onCleanup(motion.loop((now) => {
    if (motion.still()) return;
    root.querySelectorAll(".perf-screen").forEach((screen) => {
      const runner = screen.querySelector(".perf-runner");
      const span = Number(screen.querySelector(".perf-panel").dataset.span || 0);
      const steps = Number(screen.dataset.refresh) / 6;
      if (!steps) return;
      const t = Math.floor((now / 1000) * steps) / steps;
      const phase = (t % 2) / 2;
      const k = phase < 0.5 ? phase * 2 : 2 - phase * 2;
      runner.style.transform = `translateX(${(8 + smoothEase(k) * span).toFixed(1)}px)`;
    });
  }));
  const screensObserver = new ResizeObserver(() => layoutScreens(view.part("screens").querySelector(".perf-screens")));
  screensObserver.observe(view.part("screens"));
  ctx.onCleanup(() => screensObserver.disconnect());

  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const data = await ctx.request("live", { page: true });
      if (!root.isConnected || !data.snapshot) return;
      const { snapshot, settings } = data;
      latest = snapshot;
      await T.ensureApps();
      if (!saved) {
        saved = settings;
        notify.checked = Boolean(settings.notify);
        host.value = settings.pingHost || "";
      }
      root.querySelector(".perf-demo").hidden = !data.demo;
      const adapters = snapshot.adapters || [];
      const displays = snapshot.displays || [];
      updateAdapters(view, adapters, displays);
      updateScreens(view, displays, adapters);
      updatePower(view, snapshot);
      if (document.activeElement !== host) hostLine(view, saved, snapshot, false);
      reveal(view);
    } finally {
      busy = false;
    }
  }

  await tick();
  ctx.every(2, () => tick().catch((error) => console.error(error)));
}

/* --- Déclaration du module --------------------------------------------- */

T.module({
  id: MODULE,
  name: "Performances",
  icon: "activity",
  color: "green",
  // Demandes proposées par le panneau de l’assistant sur ses pages.
  assist: {
    suggestions: [
      "Qu’est-ce qui ralentit l’ordinateur en ce moment ?",
      "Le processeur est-il très chargé ?",
    ],
  },
  description: "Ce qui freine l’ordinateur pendant un jeu : carte graphique, processeur, réseau, disques, écrans.",
  pages: [
    { id: "live", title: "En direct", icon: "activity", render: renderLive },
    { id: "hardware", title: "Matériel", icon: "monitor", render: renderHardware },
  ],
});

/* --- Widgets ------------------------------------------------------------

  Rendus une fois, puis seules les valeurs changent : `ctx.state` garde le
  gabarit d'un rafraîchissement à l'autre. Un gabarit est refait quand son
  état change (mesure en attente, carte absente…). Les courbes ont leur
  boucle d'animation, arrêtée dès que le widget quitte la page.
*/

function mount(el, ctx, key, html, setup) {
  const state = ctx.state;
  if (state.key === key && state.root && state.root.isConnected) return state;
  if (state.stop) state.stop();
  (state.charts || []).forEach((chart) => chart.dispose());
  if (state.pulses) state.pulses.resize.disconnect();
  for (const name of Object.keys(state)) delete state[name];
  el.innerHTML = html;
  state.key = key;
  state.root = el.firstElementChild;
  if (setup) setup(state);
  return state;
}

/* Une courbe bord à bord : elle déborde dans la marge du widget. */
function bleed(el, root) {
  const frame = el.closest(".widget");
  if (!frame) return;
  const box = getComputedStyle(frame);
  root.style.setProperty("--perf-bx", box.paddingRight);
  root.style.setProperty("--perf-bb", box.paddingBottom);
}

function chartLoop(state) {
  const stop = motion.loop((now) => {
    if (!state.root.isConnected) {
      stop();
      return;
    }
    state.charts.forEach((chart) => chart.frame(now));
  }, 33);
  return stop;
}

/* Le relevé n'existe pas encore : les mesures démarrent à la première demande. */
function waiting(el, ctx) {
  mount(el, ctx, "waiting", `<div class="perf-empty">${T.orb("listening", 20)}<p>Première mesure en cours…</p></div>`);
}

function emptyWidget(el, ctx, iconName, text) {
  mount(el, ctx, `empty:${text}`, `<div class="perf-empty sleep">${T.icon(iconName, 24)}<p>${T.escape(text)}</p></div>`);
}

/* Ligne du bas : le premier point qui freine, ou « Rien ne freine ». */
function brakeLine(node, brakes) {
  const info = brakes.length ? brakeInfo(brakes[0]) : null;
  const text = info ? info.short + (brakes.length > 1 ? ` (+${brakes.length - 1})` : "") : "Rien ne freine";
  const tone = info ? toneName(brakes[0].tone) : "is-ok";
  if (node.dataset.text === `${tone}|${text}`) return;
  const changed = node.dataset.text != null;
  node.dataset.text = `${tone}|${text}`;
  node.className = `perf-w-line ${tone}`;
  node.title = info ? info.title : "";
  node.innerHTML = `${T.icon(info ? toneIcon(brakes[0].tone) : "check", 14)}<span>${T.escape(text)}</span>`;
  if (changed) motion.enter(node, "rise");
}

const GPU_BRAKES = ["power-cap", "thermal", "power-brake", "hw-slowdown", "driver"];

T.widget({
  id: "performance.brakes",
  module: MODULE,
  title: "Ce qui freine",
  description: "Ce qui ralentit l’ordinateur en ce moment : carte bridée, chaleur, ping, écran mal réglé.",
  icon: "activity",
  sizes: ["m", "l"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    if (!data.snapshot) return waiting(el, ctx);
    if (!data.brakes.length) {
      const fresh = ctx.state.key !== "calm";
      const state = mount(el, ctx, "calm", `<div class="perf-empty">${T.icon("check", 24)}<p>Rien ne freine pour l’instant.</p></div>`);
      if (fresh) drawCheck(state.root);
      return;
    }
    const state = mount(el, ctx, "list", '<div class="perf-w-fit"></div>', (s) => {
      s.root.addEventListener("click", (event) => {
        if (event.target.closest(".perf-w-brake")) ctx.open("performance/live");
      });
    });
    const keys = brakeKeys(data.brakes);
    const large = ctx.size === "l";
    const signature = data.brakes.map((brake, index) => `${keys[index]}|${brake.tone}|${brakeInfo(brake).title}`).join("\n");
    if (state.signature === signature) return;
    state.signature = signature;
    // Les lignes qui restent glissent, les nouvelles apparaissent.
    motion.swap(state.root, () => T.fitRows(state.root, data.brakes.map((brake, index) => ({ brake, key: keys[index] })), ({ brake, key }) => {
      const info = brakeInfo(brake);
      return `<div class="perf-w-brake" data-key="${T.escape(key)}" title="${T.escape(`${info.title}. ${info.detail}`)}">
        <span class="${toneName(brake.tone)}">${T.icon(toneIcon(brake.tone), 16)}</span>
        <span class="text">${T.escape(large ? info.title : info.short)}${large ? `<span class="detail">${T.escape(info.detail)}</span>` : ""}</span>
      </div>`;
    }, { gap: large ? 16 : 12 }));
  },
});

T.widget({
  id: "performance.gpu",
  module: MODULE,
  title: "Carte graphique",
  description: "La température de la carte NVIDIA, et sa puissance comparée à celle que le pilote lui accorde.",
  icon: "monitor",
  sizes: ["m", "s", "l"],
  refresh: 1,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el, ctx);
    const nvidia = snapshot.nvidia;
    if (!nvidia) return emptyWidget(el, ctx, "power", snapshot.nvidiaResting ? "La carte dort" : "Pas de carte NVIDIA");
    const { power, limit, defaultLimit, temperature, clock } = nvidia;
    const capped = limit && defaultLimit && limit < defaultLimit / 2;
    const tempTone = levelTone(temperature || 0, 83, 90);

    if (ctx.size === "s") {
      const state = mount(el, ctx, "s", `<div class="perf-w">
        <div class="perf-w-big"><span class="perf-num"></span><small>°C</small></div>
        <div class="perf-w-sub"></div>
        <div class="perf-m-track" title="Puissance consommée sur la limite accordée"><i></i></div>
        <div class="perf-w-line"></div>
      </div>`);
      const root = state.root;
      rollTo(root.querySelector(".perf-num"), temperature != null ? integer.format(temperature) : null);
      root.querySelector(".perf-w-big small").hidden = temperature == null;
      setTone(root.querySelector(".perf-w-big"), tempTone);
      const sub = `${power != null ? watts(power) : ""}${limit != null ? ` sur ${watts(limit)}` : ""}`;
      const subNode = root.querySelector(".perf-w-sub");
      subNode.textContent = sub;
      subNode.title = sub;
      setTone(subNode, capped ? "bad" : "");
      root.querySelector(".perf-m-track > i").style.width = `${limit && power != null ? Math.min(100, (power / limit) * 100) : 0}%`;
      brakeLine(root.querySelector(".perf-w-line"), data.brakes.filter((brake) => GPU_BRAKES.includes(brake.kind)));
      return;
    }

    const large = ctx.size === "l";
    const state = mount(el, ctx, ctx.size, `<div class="perf-w">
      <div class="perf-w-stats">
        <div class="perf-w-stat"><div class="perf-w-label">Température</div><div class="perf-w-value" data-stat="temp"><span class="perf-num"></span><small>°C</small></div></div>
        <div class="perf-w-stat"><div class="perf-w-label" title="Consommée sur autorisée">Puissance</div><div class="perf-w-value" data-stat="power"><span class="perf-num"></span><small></small></div></div>
        <div class="perf-w-stat"><div class="perf-w-label">Fréquence</div><div class="perf-w-value" data-stat="clock"><span class="perf-num"></span><small>MHz</small></div></div>
      </div>
      <div class="${large ? "perf-w-chart" : "perf-w-spark"}"></div>
      ${large ? '<div class="perf-w-line"></div>' : ""}
    </div>`, (s) => {
      if (!large) bleed(el, s.root);
      s.charts = [new LiveChart(s.root.querySelector(large ? ".perf-w-chart" : ".perf-w-spark"), {
        label: "Puissance de la carte graphique",
        series: [{ value: field("gpuPower"), label: "Consommée" }, { value: field("gpuLimit"), label: "Autorisée" }],
        format: watts,
        axis: large,
        window: large ? WINDOW : 60,
      })];
      s.stop = chartLoop(s);
    });
    const root = state.root;
    const stat = (key, value, tone = "", unitText) => {
      const node = root.querySelector(`[data-stat="${key}"]`);
      rollTo(node.querySelector(".perf-num"), value);
      const unitNode = node.querySelector("small");
      if (unitText != null) unitNode.textContent = unitText;
      unitNode.hidden = value == null;
      setTone(node, tone);
    };
    stat("temp", temperature != null ? integer.format(temperature) : null, tempTone);
    stat("power", power != null ? integer.format(power) : null, capped ? "bad" : "", limit != null ? `/${NB}${integer.format(limit)}${NB}W` : "W");
    root.querySelector('[data-stat="power"]').title = limit != null ? `sur ${watts(limit)} autorisés` : "";
    stat("clock", clock != null ? integer.format(clock) : null);
    state.charts[0].set(data.history);
    if (large) brakeLine(root.querySelector(".perf-w-line"), data.brakes);
  },
});

T.widget({
  id: "performance.cpu",
  module: MODULE,
  title: "Processeur",
  description: "Occupation et fréquence réelle du processeur, avec sa courbe.",
  icon: "cpu",
  sizes: ["s", "m"],
  refresh: 1,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const cpu = data.snapshot && data.snapshot.cpu;
    if (!cpu) return waiting(el, ctx);
    const state = mount(el, ctx, "cpu", `<div class="perf-w">
      <div class="perf-w-big"><span class="perf-num"></span><small>%</small></div>
      <div class="perf-w-sub"></div>
      <div class="perf-w-spark"></div>
    </div>`, (s) => {
      bleed(el, s.root);
      // Courbe qui défile : 40 secondes dans un petit widget, une minute dans un large.
      s.charts = [new LiveChart(s.root.querySelector(".perf-w-spark"), {
        label: "Occupation du processeur",
        series: [{ value: field("cpuUsage"), label: "Occupation" }],
        format: percent,
        max: 100,
        axis: false,
        smooth: true,
        window: ctx.size === "s" ? 40 : 60,
      })];
      s.stop = chartLoop(s);
    });
    const root = state.root;
    rollTo(root.querySelector(".perf-num"), integer.format(cpu.usage));
    const speed = (cpu.baseMhz * cpu.performance) / 100;
    const sub = speed ? `${gigahertz(speed)}, ${percent(cpu.performance)} de la base` : "";
    const subNode = root.querySelector(".perf-w-sub");
    subNode.textContent = sub;
    subNode.title = sub;
    setTone(subNode, cpu.performance < 70 && cpu.usage >= 50 ? "warn" : "");
    state.charts[0].set(data.history);
  },
});

/*
  Impulsions du ping : une barre par seconde, la plus récente à droite. À
  chaque mesure, la nouvelle barre pousse et la rangée glisse d'un cran
  vers la gauche. Une réponse perdue est une barre basse, couleur d'alerte.
*/
class Pulses {
  constructor(host) {
    host.innerHTML = '<span class="perf-ping-line" aria-hidden="true" hidden></span><div class="perf-pulse-row"></div>';
    this.host = host;
    this.row = host.lastElementChild;
    this.line = host.firstElementChild;
    this.lastAt = null;
    // Le widget change de taille : la rangée se recoupe tout de suite.
    this.resize = new ResizeObserver(() => { if (this.points) this.set(this.points, this.average, true); });
    this.resize.observe(host);
  }

  set(points, average, quiet = false) {
    this.points = points;
    this.average = average;
    const capacity = Math.max(1, Math.floor((this.host.clientWidth + 4) / 8));
    const list = points.slice(-capacity);
    // Échelle tirée du ping moyen : un pic isolé touche le haut sans écraser les autres barres.
    const max = niceMax(Math.max(20, (average || 0) * 2.5));
    const bars = new Map([...this.row.children].map((bar) => [Number(bar.dataset.at), bar]));
    const keep = new Set(list.map((point) => point.at));
    bars.forEach((bar, at) => { if (!keep.has(at)) bar.remove(); });
    let added = 0;
    const animate = !quiet && this.lastAt != null && !motion.still();
    list.forEach((point, index) => {
      let bar = bars.get(point.at);
      if (!bar) {
        bar = document.createElement("i");
        bar.dataset.at = point.at;
        if (animate && point.at > this.lastAt) {
          added += 1;
          bar.animate([{ transform: "scaleY(0)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(0.34, 1.5, 0.64, 1)" });
        }
      }
      if (this.row.children[index] !== bar) this.row.insertBefore(bar, this.row.children[index] || null);
      bar.className = `perf-pulse${point.ping == null ? " lost" : ""}`;
      bar.style.height = point.ping == null ? "" : `${Math.min(100, (point.ping / max) * 100)}%`;
      bar.title = point.ping == null ? "Réponse perdue" : millis(point.ping);
    });
    if (added) this.row.animate([{ transform: `translateX(${8 * Math.min(added, 2)}px)` }, { transform: "none" }], { duration: 600, easing: "linear" });
    this.lastAt = list.length ? list[list.length - 1].at : this.lastAt;
    // Trait pointillé : le ping moyen.
    this.line.hidden = average == null;
    if (average != null) this.line.style.bottom = `${Math.min(100, (average / max) * 100)}%`;
  }
}

T.widget({
  id: "performance.ping",
  module: MODULE,
  title: "Ping",
  description: "Le ping vers la box ou vers un serveur choisi, et la part des réponses perdues.",
  icon: "activity",
  sizes: ["s", "m"],
  refresh: 1,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el, ctx);
    const ping = snapshot.ping;
    if (!ping) return emptyWidget(el, ctx, "activity", "Aucune adresse à viser");
    const target = ping.gateway ? "la box" : ping.target;
    const lossTone = ping.loss >= 0.05 ? "bad" : ping.loss > 0 ? "warn" : "";
    const small = ctx.size === "s";

    const state = mount(el, ctx, ctx.size, small
      ? `<div class="perf-w">
          <div class="perf-w-big"><span class="perf-num"></span><small>ms</small></div>
          <div class="perf-w-sub"></div>
          <div class="perf-w-pulses"></div>
        </div>`
      : `<div class="perf-w">
          <div class="perf-w-top">
            <div><div class="perf-w-big"><span class="perf-num"></span><small>ms</small></div></div>
            <div class="perf-w-stats">
              <div class="perf-w-stat"><div class="perf-w-label">Moyenne</div><div class="perf-w-value" data-stat="average"><span class="perf-num"></span><small>ms</small></div></div>
              <div class="perf-w-stat"><div class="perf-w-label">Variation</div><div class="perf-w-value" data-stat="jitter"><span class="perf-num"></span><small>ms</small></div></div>
              <div class="perf-w-stat"><div class="perf-w-label">Pertes</div><div class="perf-w-value" data-stat="loss"><span class="perf-num"></span><small>%</small></div></div>
            </div>
          </div>
          <div class="perf-w-sub"></div>
          <div class="perf-w-pulses"></div>
        </div>`, (s) => {
      s.pulses = new Pulses(s.root.querySelector(".perf-w-pulses"));
    });
    const root = state.root;
    rollTo(root.querySelector(".perf-w-big .perf-num"), ping.last != null ? pingNumber(ping.last) : null);
    root.querySelector(".perf-w-big small").hidden = ping.last == null;
    const subNode = root.querySelector(".perf-w-sub");
    const sub = small ? `vers ${target}, ${integer.format(ping.loss * 100)}${NB}% perdus` : `vers ${target}`;
    if (subNode.textContent !== sub) {
      subNode.textContent = sub;
      subNode.title = `vers ${ping.target}`;
    }
    if (small) setTone(subNode, lossTone);
    else {
      const stat = (key, value, tone = "") => {
        const node = root.querySelector(`[data-stat="${key}"]`);
        rollTo(node.querySelector(".perf-num"), value);
        node.querySelector("small").hidden = value == null;
        setTone(node, tone);
      };
      stat("average", ping.average != null ? pingNumber(ping.average) : null);
      stat("jitter", ping.jitter != null ? pingNumber(ping.jitter) : null);
      stat("loss", integer.format(ping.loss * 100), lossTone);
    }
    state.pulses.set(data.history, ping.average);
  },
});

T.widget({
  id: "performance.disks",
  module: MODULE,
  title: "Disques",
  description: "La part du temps où chaque disque travaille, et ce qu’il lit ou écrit.",
  icon: "hardDrive",
  sizes: ["m", "s"],
  refresh: 2,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot || !snapshot.cpu) return waiting(el, ctx);
    const disks = [...(snapshot.disks || [])].sort((a, b) => b.active - a.active);
    if (!disks.length) return emptyWidget(el, ctx, "hardDrive", "Aucun disque mesuré");

    if (ctx.size === "s") {
      const busiest = disks[0];
      const state = mount(el, ctx, "s", `<div class="perf-w">
        <div class="perf-w-big"><span class="perf-num"></span><small>%</small></div>
        <div class="perf-w-sub"></div>
        <div class="perf-m-track"><i></i></div>
      </div>`);
      const root = state.root;
      rollTo(root.querySelector(".perf-num"), integer.format(busiest.active));
      setTone(root.querySelector(".perf-w-big"), levelTone(busiest.active, 60, 90));
      const sub = `Disque ${busiest.name}`;
      const subNode = root.querySelector(".perf-w-sub");
      subNode.textContent = sub;
      subNode.title = `${sub}${NB}: lecture ${rate(busiest.read)}, écriture ${rate(busiest.write)}`;
      root.querySelector(".perf-m-track > i").style.width = `${Math.min(100, busiest.active)}%`;
      return;
    }

    const state = mount(el, ctx, "m", '<div class="perf-w-fit"></div>');
    const names = disks.map((disk) => disk.name).sort().join("|");
    const height = el.clientHeight;
    if (state.names !== names || state.height !== height) {
      state.names = names;
      state.height = height;
      T.fitRows(state.root, disks, (disk) => `
        <div class="w-row" data-disk="${T.escape(disk.name)}">
          <span class="state ok">${T.icon("hardDrive", 16)}</span>
          <span class="name">Disque ${T.escape(disk.name)}</span>
          <span class="value"></span>
          <span></span><div class="bar" style="width:0"></div>
        </div>`, { gap: 12, more: false });
    }
    const list = state.root.querySelector(".w-list");
    const rows = [...list.children];
    // Le disque le plus occupé remonte en tête en glissant.
    motion.reorder(rows, () => disks.forEach((disk) => {
      const row = rows.find((node) => node.dataset.disk === disk.name);
      if (!row) return;
      row.title = `Disque ${disk.name}${NB}: lecture ${rate(disk.read)}, écriture ${rate(disk.write)}`;
      rollTo(row.querySelector(".value"), percent(disk.active));
      row.querySelector(".bar").style.width = `${Math.min(100, disk.active)}%`;
      list.append(row);
    }));
  },
});

/* Une ligne de chiffres, faite pour rester au premier plan par-dessus un jeu
   en fenêtre sans bordure. Pas de courbe ici : rien qui tourne à chaque image
   au-dessus du jeu, seuls les chiffres roulent. */
T.widget({
  id: "performance.overlay",
  module: MODULE,
  title: "En jeu",
  description: "Carte graphique, processeur et ping sur une ligne, à garder par-dessus un jeu en fenêtre sans bordure.",
  icon: "gauge",
  sizes: ["w"],
  refresh: 1,
  async render(el, ctx) {
    const data = await ctx.request("live");
    const snapshot = data.snapshot;
    if (!snapshot) return waiting(el, ctx);
    const state = mount(el, ctx, "overlay", `<div class="perf-ov">
      <div class="perf-ov-stats">
        <div><div class="perf-ov-label">Carte</div><div class="perf-ov-value" data-stat="temp"><span class="perf-num"></span><small>°C</small></div></div>
        <div><div class="perf-ov-label" title="Consommée sur autorisée">Puissance</div><div class="perf-ov-value" data-stat="power"><span class="perf-num"></span><small></small></div></div>
        <div><div class="perf-ov-label">Fréquence</div><div class="perf-ov-value" data-stat="clock"><span class="perf-num"></span><small>MHz</small></div></div>
        <div><div class="perf-ov-label">Processeur</div><div class="perf-ov-value" data-stat="cpu"><span class="perf-num"></span><small>%</small></div></div>
        <div><div class="perf-ov-label">Ping</div><div class="perf-ov-value" data-stat="ping"><span class="perf-num"></span><small>ms</small></div></div>
      </div>
      <div class="perf-w-line"></div>
    </div>`);
    const root = state.root;
    const { nvidia, cpu, ping } = snapshot;
    const capped = nvidia && nvidia.limit && nvidia.defaultLimit && nvidia.limit < nvidia.defaultLimit / 2;
    const stat = (key, value, tone = "", unitText) => {
      const node = root.querySelector(`[data-stat="${key}"]`);
      rollTo(node.querySelector(".perf-num"), value);
      const unitNode = node.querySelector("small");
      if (unitText != null) unitNode.textContent = unitText;
      unitNode.hidden = value == null;
      setTone(node, tone);
    };
    stat("temp", nvidia && nvidia.temperature != null ? integer.format(nvidia.temperature) : null, levelTone(nvidia ? nvidia.temperature || 0 : 0, 83, 90));
    stat("power", nvidia && nvidia.power != null ? integer.format(nvidia.power) : null, capped ? "bad" : "", nvidia && nvidia.limit != null ? `/${NB}${integer.format(nvidia.limit)}${NB}W` : "W");
    stat("clock", nvidia && nvidia.clock != null ? integer.format(nvidia.clock) : null);
    stat("cpu", cpu ? integer.format(cpu.usage) : null);
    stat("ping", ping && ping.last != null ? integer.format(ping.last) : null, ping && ping.loss >= 0.05 ? "bad" : "");
    brakeLine(root.querySelector(".perf-w-line"), data.brakes);
  },
});
