/* --- Widget : le titre en cours ---------------------------------------------
   Pochette, titre, qui l'a demandé, l'avancement, et les commandes pause et
   suivant : une télécommande à épingler à côté d'OBS. En petit, la pochette,
   le titre et la pause seulement. */

T.widget({
  id: "stream.now-playing",
  module: MODULE,
  title: "Titre en cours",
  description: "Le titre joué dans OBS, qui l’a demandé, et les boutons pause et suivant.",
  icon: "music",
  sizes: ["m", "s"],
  refresh: 2,
  events: ["stream.live"],
  async render(el, ctx) {
    const live = await ctx.request("live");
    const now = live.nowPlaying;
    const player = live.player;
    if (!now) {
      const idle = player.connected ? "File et playlist vides" : "Lecteur absent d’OBS";
      el.innerHTML = `
        <div class="tw-w-now idle">
          ${coverHtml(null, ctx.size === "s" ? 40 : 56)}
          <div class="tw-w-text"><span class="tw-row-title" title="Rien ne joue">Rien ne joue</span><span class="w-sub" title="${idle}">${idle}</span></div>
        </div>`;
      return;
    }
    const track = now.track;
    const playing = player.state === "playing" || player.state === "loading";
    const duration = player.durationMs || track.durationMs || 0;
    const position = playerPosition(player);
    const who = now.from === "request" && now.request ? `Demandé par ${requesterName(now.request.requester)}` : trackByline(track) || "Playlist";
    const small = ctx.size === "s";
    el.innerHTML = `
      <div class="tw-w-now${small ? " small" : ""}">
        ${coverHtml(track, small ? 40 : 56)}
        <div class="tw-w-text">
          <span class="tw-row-title" title="${T.escape(track.title)}">${T.escape(track.title)}</span>
          <span class="w-sub" title="${T.escape(who)}">${T.escape(who)}</span>
        </div>
        <div class="tw-w-controls">
          <button class="btn-icon" type="button" data-player="${playing ? "pause" : "play"}" aria-label="${playing ? "Pause" : "Lecture"}" title="${playing ? "Pause" : "Lecture"}" ${player.connected ? "" : "disabled"}>${T.icon(playing ? "pause" : "play", 18)}</button>
          ${small ? "" : `<button class="btn-icon" type="button" data-player="skip" aria-label="Titre suivant" title="Titre suivant" ${player.connected ? "" : "disabled"}>${T.icon("next", 18)}</button>`}
        </div>
        ${small ? "" : `<span class="tw-progress"><span style="width: ${duration ? Math.min(100, (position / duration) * 100) : 0}%"></span></span>
        <span class="tw-w-times"><span>${trackTime(position)}</span><span>${trackTime(duration)}</span></span>`}
      </div>`;
    el.querySelectorAll("[data-player]").forEach((button) => button.addEventListener("click", async (event) => {
      event.stopPropagation();
      button.disabled = true;
      try {
        await ctx.request(`player.${button.dataset.player}`);
      } catch (error) {
        streamFail(error);
      }
    }));
  },
});
