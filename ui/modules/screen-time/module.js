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

