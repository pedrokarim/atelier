/* --- Page Historique ---------------------------------------------------------
   Ce qui a joué, live par live, le plus récent en haut. Une ligne dit qui a
   demandé le titre et comment il s'est fini (joué, passé, refusé par le
   lecteur, retiré). Son menu le remet dans la file, le garde dans une
   playlist ou le bannit. Les nouvelles lignes arrivent par `stream.history`. */

const HISTORY_PAGE = 50;

function outcomeHtml(outcome) {
  const by = outcome.by && outcome.by.kind === "chatter" ? outcome.by.login : "vous";
  switch (outcome.kind) {
    case "completed": return `<span class="tw-outcome">Joué</span>`;
    // Sans auteur, ce sont les règles qui l'ont passé (durée réelle trop longue).
    case "skipped": return outcome.by
      ? `<span class="tw-outcome" title="Passé par ${T.escape(by)}">Passé</span>`
      : `<span class="tw-outcome" title="Plus long que la durée maximale des règles">Trop long</span>`;
    case "vote-skipped": return `<span class="tw-outcome">Passé au vote</span>`;
    case "removed": return `<span class="tw-outcome" title="Retiré par ${T.escape(by)}">Retiré</span>`;
    case "failed": return `<span class="tw-outcome failed" title="Le lecteur YouTube a refusé ce titre">Erreur ${T.escape(String(outcome.playerError ?? ""))}</span>`;
    default: return "";
  }
}

function sessionLabel(session) {
  const start = new Date(session.startedAt);
  const day = start.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
  const hour = start.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", `${NB}h${NB}`);
  return `${day} à ${hour}${session.endedAt ? "" : " (en cours)"}${NB}· ${session.count}${NB}titre${session.count > 1 ? "s" : ""}`;
}

function historyRow(entry) {
  const origin = entry.from === "playlist" ? "playlist"
    : entry.channel === "streamer" ? "ajouté par vous" : `demandé par ${requesterName(entry.requester)}`;
  return trackRow(entry.track, {
    key: entry.id,
    detail: origin,
    lead: `<time class="tw-when">${streamTime(entry.startedAt)}</time>`,
    tail: `${outcomeHtml(entry.outcome)}${moreButton(entry.id, "Actions sur ce titre")}`,
  });
}

/* Le résumé d'un live : durée jouée, demandes, viewers. */
function sessionSummary(entries) {
  const played = entries.reduce((sum, entry) => sum + (entry.playedMs || 0), 0);
  const requests = entries.filter((entry) => entry.from === "request");
  const viewers = new Set(requests.map((entry) => entry.requester && entry.requester.userId)).size;
  const parts = [listSummary(entries.length, played)];
  if (requests.length) parts.push(`${requests.length}${NB}demande${requests.length > 1 ? "s" : ""} de ${viewers}${NB}viewer${viewers > 1 ? "s" : ""}`);
  return parts.join(T.sep);
}

async function renderHistory(root, ctx) {
  let page = await ctx.request("history", { limit: HISTORY_PAGE });
  let sessions = page.sessions;
  let sessionId = sessions.length ? sessions[0].id : null;
  let entries = page.entries;
  let more = page.more;

  root.innerHTML = pageHead("Historique",
    "Ce qui a joué, live par live. Depuis une ligne, remettez le titre dans la file, gardez-le dans une playlist ou bannissez-le.");
  const body = document.createElement("div");
  body.className = "tw-page";
  root.append(body);

  const draw = () => {
    if (!root.isConnected) return;
    if (!sessions.length) {
      body.innerHTML = `<p class="tw-empty">Rien n’a encore joué. Chaque titre lancé par le lecteur d’OBS s’inscrit ici, avec qui l’a demandé.</p>`;
      return;
    }
    body.innerHTML = `
      <div class="tw-section-head">
        <select class="input tw-session" aria-label="Live affiché" data-session>
          ${sessions.map((session) => `<option value="${session.id}" ${session.id === sessionId ? "selected" : ""}>${T.escape(sessionLabel(session))}</option>`).join("")}
        </select>
        <span class="tw-count">${sessionSummary(entries)}${more ? " (début du live non chargé)" : ""}</span>
      </div>
      ${entries.length ? `<ol class="tw-list">${entries.map(historyRow).join("")}</ol>` : `<p class="tw-empty">Aucun titre dans ce live.</p>`}
      ${more ? `<button class="btn tw-more-rows" type="button" data-older>Afficher les titres précédents</button>` : ""}`;
  };

  const load = async (append) => {
    const before = append && entries.length ? entries[entries.length - 1].id : undefined;
    try {
      const next = await ctx.request("history", { sessionId, before, limit: HISTORY_PAGE });
      sessions = next.sessions;
      entries = append ? [...entries, ...next.entries] : next.entries;
      more = next.more;
    } catch (error) {
      streamFail(error);
    }
    draw();
  };

  const act = async (method, params, done) => {
    try {
      await ctx.request(method, params);
      T.toast(done);
    } catch (error) {
      streamFail(error);
    }
  };

  const menu = async (button, entry) => {
    const playlists = await ctx.request("playlists").catch(() => []);
    const keep = playlists.map((playlist) => ({
      label: playlist.name,
      icon: playlist.active ? "music" : "layers",
      action: () => act("history.keep", { entryId: entry.id, playlistId: playlist.id }, `Ajouté à «${NB}${playlist.name}${NB}»`),
    }));
    const bans = [
      entry.track.videoId && { label: "Bannir cette vidéo", icon: "ban", danger: true, action: () => act("history.ban", { entryId: entry.id, what: "video" }, "Vidéo bannie du song request") },
      entry.track.channelId && { label: `Bannir la chaîne ${entry.track.channelName || ""}`.trim(), icon: "ban", danger: true, action: () => act("history.ban", { entryId: entry.id, what: "channel" }, "Chaîne bannie du song request") },
      entry.requester && { label: `Bannir ${requesterName(entry.requester)} du song request`, icon: "ban", danger: true, action: () => act("history.ban", { entryId: entry.id, what: "viewer" }, `${requesterName(entry.requester)} ne peut plus demander de titre`) },
    ].filter(Boolean);
    T.popover(button, [
      { label: "Remettre dans la file", icon: "plus", action: () => act("history.requeue", { entryId: entry.id }, "Remis dans la file") },
      ...(keep.length ? ["separator", { label: "Ajouter à une playlist", heading: true }, ...keep] : []),
      ...(bans.length ? ["separator", ...bans] : []),
    ]);
  };

  body.addEventListener("change", (event) => {
    if (!event.target.matches("[data-session]")) return;
    sessionId = Number(event.target.value);
    load(false);
  });
  body.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.hasAttribute("data-older")) return load(true);
    if (target.dataset.more) {
      const entry = entries.find((item) => String(item.id) === target.dataset.more);
      if (entry) menu(target, entry);
    }
  });

  draw();
  ctx.on("stream.history", (entry) => {
    // Un live qui commence, ou une ligne du live affiché.
    if (!sessions.some((session) => session.id === entry.sessionId)) {
      // Qui regardait le dernier live passe au nouveau.
      if (!sessions.length || sessionId === sessions[0].id) sessionId = entry.sessionId;
      return load(false);
    }
    if (entry.sessionId !== sessionId) return;
    entries = [entry, ...entries.filter((item) => item.id !== entry.id)];
    const session = sessions.find((item) => item.id === entry.sessionId);
    session.count += 1;
    draw();
  });
}
