/* --- Widget : la file d'attente ---------------------------------------------
   Les prochains titres, autant que la hauteur en accueille, avec qui les a
   demandés. File vide : le prochain titre de la playlist. */

T.widget({
  id: "stream.queue",
  module: MODULE,
  title: "File d’attente",
  description: "Les prochains titres demandés par le chat, et qui les a demandés.",
  icon: "layers",
  sizes: ["m", "l"],
  refresh: 0,
  events: ["stream.live"],
  async render(el, ctx) {
    const live = await ctx.request("live");
    const requests = live.requests || [];
    const row = (track, detail) => `
      <div class="tw-w-row">
        ${coverHtml(track, 32)}
        <span class="tw-w-text"><span class="tw-row-title" title="${T.escape(track.title)}">${T.escape(track.title)}</span><span class="tw-row-sub">${T.escape(detail)}</span></span>
        <span class="tw-row-time">${trackTime(track.durationMs)}</span>
      </div>`;
    if (!requests.length) {
      el.innerHTML = `
        <div class="tw-w-queue">
          <p class="w-sub">${live.open ? "Aucune demande." : "Demandes fermées."}${live.upNext ? " Ensuite, depuis la playlist" + NB + ":" : ""}</p>
          ${live.upNext ? row(live.upNext, trackByline(live.upNext)) : ""}
        </div>`;
      return;
    }
    T.fitRows(el, requests, (request) => row(request.track, `${request.position}. ${requesterName(request.requester)}`), { gap: 8, listClass: "tw-w-queue" });
  },
});
