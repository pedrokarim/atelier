/* --- Page En direct : le titre en cours et la file des demandes ----------
   De haut en bas : ce qui manque pour que la musique arrive (chaîne non
   connectée, lecteur absent d'OBS), le titre en cours avec ses commandes,
   le champ pour ajouter un titre, puis la file, réordonnable au glisser.
   La moitié Rust diffuse `stream.live` à chaque changement ; la position du
   titre s'interpole entre deux nouvelles. */

function liveLede(live) {
  return live.open
    ? `Demandes ouvertes${NB}: le chat ajoute des titres avec la commande !sr.`
    : `Demandes fermées${NB}: la musique continue, mais !sr ne prend plus rien.`;
}

function openSwitch(live) {
  return `
    <label class="toggle tw-open">
      <span class="toggle-title">Demandes ouvertes</span>
      <input type="checkbox" data-open ${live.open ? "checked" : ""}><span class="track"><span class="thumb"></span></span>
    </label>`;
}

/* Ce qui manque avant que la musique arrive. */
function setupNotices(live, status) {
  const notices = [];
  if (status && !status.account) {
    notices.push(`
      <div class="tw-notice">
        ${T.brand("twitch", 20)}
        <p>Votre chaîne n’est pas connectée${NB}: les demandes du chat n’arrivent pas. Vous pouvez quand même ajouter des titres ici.</p>
        <button class="btn btn-small" type="button" data-go="live">Connecter la chaîne</button>
      </div>`);
  }
  if (!live.player.connected) {
    const url = live.overlay.playerUrl;
    notices.push(`
      <section class="tw-setup">
        <div class="tw-setup-text">
          <h2>Ajouter le lecteur dans OBS</h2>
          <ol>
            <li>Dans OBS, ajoutez une source <b>Navigateur</b> à votre scène.</li>
            <li>Collez cette adresse dans son champ URL. La taille n’a pas d’importance, le lecteur ne montre rien.</li>
            <li>Cochez <b>Contrôler l’audio via OBS</b>${NB}: la musique a alors son propre curseur de volume dans OBS.</li>
          </ol>
          <div class="tw-url">
            <code title="${T.escape(url)}">${T.escape(url)}</code>
            <button class="btn btn-small" type="button" data-copy="${T.escape(url)}">${T.icon("clipboard", 15)}Copier</button>
          </div>
          <p class="tw-note">La page se met à jour seule dès qu’OBS ouvre le lecteur. Pour garder la musique hors des VOD, sortez cette source de la piste audio VOD dans les réglages audio avancés d’OBS.</p>
        </div>
        ${T.brand("obs", 40)}
      </section>`);
  }
  return notices.join("");
}

function originLine(now, playlists) {
  if (now.from === "request" && now.request) {
    const request = now.request;
    if (request.channel === "streamer") return "Ajouté par vous";
    const points = request.channel === "channel-points" ? " avec des points de chaîne" : "";
    return `Demandé par <b>${T.escape(requesterName(request.requester))}</b>${points}`;
  }
  const playlist = playlists.find((item) => item.id === now.playlistId);
  return playlist ? `Playlist «${NB}${T.escape(playlist.name)}${NB}»` : "Playlist";
}

function stageView(live, playlists) {
  const now = live.nowPlaying;
  const player = live.player;
  if (!now) {
    const hint = live.upNext
      ? `Le lecteur reprend avec «${NB}${T.escape(live.upNext.title)}${NB}» dès qu’OBS l’ouvre.`
      : "Ajoutez un titre ci-dessous, ou activez une playlist pour que la musique ne s’arrête jamais.";
    return `
      <section class="tw-stage idle">
        ${coverHtml(null, 112)}
        <div class="tw-stage-text">
          <h2>Rien ne joue</h2>
          <p class="tw-stage-sub">${hint}</p>
          <div class="tw-actions"><button class="btn btn-small" type="button" data-go="playlists">${T.icon("layers", 15)}Voir les playlists</button></div>
        </div>
      </section>`;
  }
  const track = now.track;
  const playing = player.state === "playing" || player.state === "loading";
  const volume = player.volume ?? 100;
  const title = T.escape(track.title);
  return `
    <section class="tw-stage">
      ${coverHtml(track, 112)}
      <div class="tw-stage-text">
        <p class="tw-origin">${originLine(now, playlists)}</p>
        <h2 title="${title}">${title}</h2>
        <p class="tw-stage-sub" title="${T.escape(trackByline(track))}">${T.escape(trackByline(track))}</p>
        <div class="tw-progress" aria-hidden="true"><span data-progress></span></div>
        <div class="tw-times"><span data-elapsed></span><span>${trackTime(player.durationMs || track.durationMs)}</span></div>
      </div>
      <div class="tw-controls">
        <button class="tw-play" type="button" data-player="${playing ? "pause" : "play"}" aria-label="${playing ? "Pause" : "Lecture"}" title="${playing ? "Pause" : "Lecture"}" ${player.connected ? "" : "disabled"}>${T.icon(playing ? "pause" : "play", 22)}</button>
        <button class="btn-icon" type="button" data-player="skip" aria-label="Titre suivant" title="Titre suivant" ${player.connected ? "" : "disabled"}>${T.icon("next", 20)}</button>
        <label class="tw-volume" title="Volume du lecteur">${T.icon("speaker", 16)}<input class="range" type="range" min="0" max="100" step="1" value="${volume}" style="--p: ${volume}%" aria-label="Volume du lecteur" data-volume></label>
      </div>
    </section>
    ${player.lastError ? `<p class="tw-note tw-last-error">${T.icon("alert", 15)}<span>À ${streamTime(player.lastError.at)}${NB}: ${T.escape(player.lastError.message)}</span></p>` : ""}`;
}

function queueView(live) {
  const requests = live.requests || [];
  const total = requests.reduce((sum, request) => sum + (request.track.durationMs || 0), 0);
  const head = `
    <div class="tw-section-head">
      <h2>File d’attente</h2>
      ${requests.length ? `<span class="tw-count">${listSummary(requests.length, total)}</span>` : ""}
      ${requests.length ? `<button class="btn btn-ghost btn-small" type="button" data-clear>Vider la file</button>` : ""}
    </div>`;
  if (!requests.length) {
    const next = live.upNext
      ? `<p class="tw-empty">Aucune demande. Ensuite, depuis la playlist${NB}:</p><ol class="tw-list">${trackRow(live.upNext)}</ol>`
      : `<p class="tw-empty">Aucune demande, et aucune playlist active${NB}: la musique s’arrête après le titre en cours.</p>`;
    return `<section class="tw-queue">${head}${next}</section>`;
  }
  const rows = requests.map((request) => {
    const who = request.channel === "streamer" ? "ajouté par vous" : `demandé par ${requesterName(request.requester)}`;
    const detail = [request.priority ? "En tête" : "", who].filter(Boolean).join(" · ");
    return trackRow(request.track, {
      key: request.id,
      detail,
      lead: `${dragHandle("Glisser pour déplacer")}<span class="tw-pos">${request.position}</span>`,
      tail: moreButton(request.id, "Actions sur cette demande"),
    });
  }).join("");
  return `<section class="tw-queue">${head}<ol class="tw-list sortable" data-queue>${rows}</ol></section>`;
}

async function renderNow(root, ctx) {
  const [first, status, lists] = await Promise.all([
    ctx.request("live"),
    ctx.request("status").catch(() => null),
    ctx.request("playlists").catch(() => []),
  ]);
  let live = first;
  let account = status;
  let playlists = lists;

  root.innerHTML = pageHead("En direct", liveLede(live), openSwitch(live));
  const lede = root.querySelector(".page-lede");
  const body = document.createElement("div");
  body.className = "tw-page tw-now";
  root.append(body);

  // Trois parties redessinées à chaque nouvelle ; le champ d'ajout reste,
  // avec ce qui y est tapé.
  body.innerHTML = `
    <div data-part="notices"></div>
    <div data-part="stage"></div>
    ${addBarHtml("queue", "Lien YouTube, lien Spotify ou titre à chercher", "Ajouter à la file")}
    <div data-part="queue"></div>`;
  const part = (name) => body.querySelector(`[data-part="${name}"]`);
  bindAddBar(body.querySelector("[data-add]"), async (text) => {
    live = await ctx.request("queue.add", { text });
    draw();
  });

  const draw = () => {
    if (!root.isConnected) return;
    lede.textContent = liveLede(live);
    root.querySelector("[data-open]").checked = live.open;
    part("notices").innerHTML = setupNotices(live, account);
    // Le curseur de volume tenu, ou une ligne en cours de glisser, gardent
    // leur place : la partie se redessine à la nouvelle suivante.
    if (!part("stage").querySelector("[data-volume]:active")) part("stage").innerHTML = stageView(live, playlists);
    if (!part("queue").querySelector(".dragging")) {
      part("queue").innerHTML = queueView(live);
      const list = part("queue").querySelector("[data-queue]");
      if (list) sortable(list, (id, to) => send("queue.move", { id: Number(id), to }));
    }
    tick();
  };

  // La barre et le temps écoulé avancent entre deux nouvelles du lecteur.
  const tick = () => {
    const bar = body.querySelector("[data-progress]");
    if (!bar || !live.nowPlaying) return;
    const duration = live.player.durationMs || live.nowPlaying.track.durationMs || 0;
    const position = playerPosition(live.player);
    bar.style.width = duration ? `${Math.min(100, (position / duration) * 100)}%` : "0%";
    body.querySelector("[data-elapsed]").textContent = trackTime(position);
  };

  const send = async (method, params) => {
    try {
      live = await ctx.request(method, params);
    } catch (error) {
      streamFail(error);
    }
    draw();
  };

  root.querySelector("[data-open]").addEventListener("change", (event) => send("queue.setOpen", { open: event.target.checked }));

  body.addEventListener("click", async (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.go) return ctx.navigate(target.dataset.go);
    if (target.dataset.copy) {
      await T.copyText(target.dataset.copy);
      return T.toast("Adresse copiée");
    }
    if (target.dataset.player) return send(`player.${target.dataset.player}`);
    if (target.hasAttribute("data-clear")) {
      if (await T.confirm(`Vider la file${NB}?`, "Toutes les demandes en attente sont retirées. Le titre en cours continue.", "Vider la file")) send("queue.clear");
      return;
    }
    if (target.dataset.more) {
      const id = Number(target.dataset.more);
      const request = live.requests.find((item) => item.id === id);
      if (!request) return;
      T.popover(target, [
        { label: "Jouer ensuite", icon: "arrowUp", action: () => send("queue.move", { id, to: 1 }) },
        ...(request.priority ? [] : [{ label: "Placer en tête", icon: "star", action: () => send("queue.promote", { id }) }]),
        "separator",
        { label: "Retirer de la file", icon: "trash", danger: true, action: () => send("queue.remove", { id }) },
      ]);
    }
  });

  // Le volume part au lâcher ; pendant le glisser, seul le remplissage suit.
  body.addEventListener("input", (event) => {
    if (event.target.matches("[data-volume]")) event.target.style.setProperty("--p", `${event.target.value}%`);
  });
  body.addEventListener("change", (event) => {
    if (event.target.matches("[data-volume]")) send("player.volume", { volume: Number(event.target.value) });
  });

  draw();
  ctx.on("stream.live", (next) => { live = next; draw(); });
  ctx.on("stream.status", (next) => { account = next; draw(); });
  ctx.on("stream.playlists", (next) => { playlists = next; draw(); });
  ctx.every(1, tick);
}
