/* --- Page Playlists ---------------------------------------------------------
   La playlist active joue quand la file des demandes est vide, en boucle :
   elle ne s'épuise jamais. Deux vues sur la même page :
   - la liste des playlists, avec l'import d'une playlist YouTube ou Spotify ;
   - une playlist ouverte (`params.id`) : ses titres, réordonnables au
     glisser, la lecture aléatoire, l'ajout d'un titre et l'import.
   L'import avance par `stream.import` ; la liste suit `stream.playlists`. */

const PLAYLIST_SOURCES = {
  streamer: "",
  "youtube-import": "importé de YouTube",
  "spotify-import": "importé de Spotify",
};

function itemSource(source) {
  if (!source) return "";
  if (source.kind === "request") return `demande de ${requesterName(source.requester)}`;
  return PLAYLIST_SOURCES[source.kind] || "";
}

/* Les imports en cours, par playlist, pour les deux vues. */
const playlistImports = new Map();

function importLine(progress) {
  if (!progress) return "";
  if (progress.error) {
    return `<p class="tw-import failed">${T.icon("alert", 15)}<span>Import de «${NB}${T.escape(progress.name || "la playlist")}${NB}» interrompu${NB}: ${T.escape(progress.error)}</span></p>`;
  }
  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const text = progress.finished
    ? `«${NB}${T.escape(progress.name)}${NB}» importée${NB}: ${progress.added}${NB}titre${progress.added > 1 ? "s" : ""} ajouté${progress.added > 1 ? "s" : ""}${progress.failed ? `, ${progress.failed} introuvable${progress.failed > 1 ? "s" : ""}` : ""}${progress.total > progress.done ? ` sur ${progress.total} annoncés` : ""}.`
    : `Import de «${NB}${T.escape(progress.name || "la playlist")}${NB}»${NB}: ${progress.done} sur ${progress.total || "…"}`;
  return `
    <div class="tw-import${progress.finished ? " done" : ""}">
      <span>${progress.finished ? T.icon("check", 15) : T.icon("download", 15)}${text}</span>
      ${progress.finished ? "" : `<span class="tw-progress"><span style="width: ${percent}%"></span></span>`}
    </div>`;
}

/* Nom d'une playlist, demandé dans une boîte de dialogue. */
function askName(title, value, label) {
  return new Promise((done) => {
    const submit = (close, input) => {
      const name = input.value.trim();
      if (!name) return input.focus();
      close();
      done(name);
    };
    let field;
    T.dialog({
      title,
      build(body, close) {
        body.innerHTML = `<label class="field"><span class="field-label">Nom</span><input class="input" type="text" maxlength="80" value="${T.escape(value || "")}"></label>`;
        field = body.querySelector("input");
        field.addEventListener("keydown", (event) => { if (event.key === "Enter") submit(close, field); });
      },
      actions: [
        { label: "Annuler", ghost: true, run: (close) => { close(); done(null); } },
        { label, primary: true, run: (close) => submit(close, field) },
      ],
    });
  });
}

function playlistRows(playlists) {
  if (!playlists.length) {
    return `<p class="tw-empty">Aucune playlist. Importez une playlist YouTube ou Spotify ci-dessus, ou créez-en une vide.</p>`;
  }
  return `<ul class="tw-playlists">${playlists.map((playlist) => {
    const name = T.escape(playlist.name);
    const pending = playlist.pending ? `${T.sep}${playlist.pending} à chercher` : "";
    return `
      <li class="tw-playlist${playlist.active ? " active" : ""}" data-key="${playlist.id}">
        ${coverHtml(playlist, 56)}
        <button class="tw-playlist-open" type="button" data-open-list="${playlist.id}">
          <span class="tw-row-title" title="${name}">${name}</span>
          <span class="tw-row-sub">${listSummary(playlist.count, playlist.durationMs)}${playlist.shuffle ? `${T.sep}aléatoire` : ""}${pending}</span>
        </button>
        ${playlist.active
          ? `<span class="tw-active">${T.icon("music", 15)}Active</span>`
          : `<button class="btn btn-small" type="button" data-activate="${playlist.id}">Activer</button>`}
        ${T.icon("chevronRight", 16, 'class="tw-chevron"')}
      </li>`;
  }).join("")}</ul>`;
}

async function renderPlaylistIndex(root, ctx) {
  let playlists = await ctx.request("playlists");
  root.innerHTML = pageHead("Playlists",
    "La playlist active joue quand personne ne demande rien, et reprend au début une fois finie. Les demandes du chat passent toujours avant elle.",
    `<button class="btn" type="button" data-create>${T.icon("plus", 15)}Nouvelle playlist</button>`);
  const body = document.createElement("div");
  body.className = "tw-page";
  body.innerHTML = `
    ${addBarHtml("import", "Lien d’une playlist YouTube, ou d’une playlist ou d’un album Spotify", "Importer")}
    <div data-part="imports"></div>
    <div data-part="lists"></div>`;
  root.append(body);
  const part = (name) => body.querySelector(`[data-part="${name}"]`);

  const draw = () => {
    if (!root.isConnected) return;
    part("imports").innerHTML = [...playlistImports.values()].map(importLine).join("");
    part("lists").innerHTML = playlistRows(playlists);
  };
  const send = async (method, params) => {
    try {
      playlists = await ctx.request(method, params);
    } catch (error) {
      streamFail(error);
    }
    draw();
  };

  bindAddBar(body.querySelector("[data-add]"), async (text) => {
    const { playlistId } = await ctx.request("playlist.import", { id: null, text });
    playlistImports.set(playlistId, { playlistId, name: "", done: 0, total: 0, added: 0, failed: 0, finished: false, error: null });
    draw();
  });
  root.querySelector("[data-create]").addEventListener("click", async () => {
    const name = await askName("Nouvelle playlist", "", "Créer");
    if (!name) return;
    try {
      const created = await ctx.request("playlist.create", { name });
      ctx.navigate("playlists", { id: created.id });
    } catch (error) {
      streamFail(error);
    }
  });
  body.addEventListener("click", (event) => {
    const activate = event.target.closest("[data-activate]");
    if (activate) return send("playlist.activate", { id: Number(activate.dataset.activate) });
    const row = event.target.closest("[data-key]");
    if (row) ctx.navigate("playlists", { id: Number(row.dataset.key) });
  });

  draw();
  ctx.on("stream.playlists", (next) => { playlists = next; draw(); });
  ctx.on("stream.import", (progress) => { playlistImports.set(progress.playlistId, progress); draw(); });
}

function playlistItems(playlist) {
  if (!playlist.items.length) {
    return `<p class="tw-empty">Cette playlist est vide. Ajoutez un titre ou importez une playlist ci-dessus.</p>`;
  }
  // shortcut: toutes les lignes sont dessinées d'un coup, virtualiser la liste si une playlist dépasse 2 000 titres
  return `<ol class="tw-list sortable" data-items>${playlist.items.map((item, index) => trackRow(item.track, {
    key: item.id,
    detail: [index === playlist.cursor && playlist.active ? "Prochain" : "", itemSource(item.source)].filter(Boolean).join(" · "),
    lead: dragHandle("Glisser pour déplacer"),
    tail: moreButton(item.id, "Actions sur ce titre"),
  })).join("")}</ol>`;
}

async function renderPlaylist(root, ctx, id) {
  let playlist = await ctx.request("playlist", { id });
  const pending = () => playlist.items.filter((item) => item.track.lookup && item.track.lookup.kind === "pending").length;
  const total = () => playlist.items.reduce((sum, item) => sum + (item.track.durationMs || 0), 0);

  root.innerHTML = `
    <button class="btn btn-ghost btn-small tw-back" type="button" data-back>${T.icon("chevronLeft", 15)}Toutes les playlists</button>
    <div data-part="head"></div>`;
  const body = document.createElement("div");
  body.className = "tw-page";
  body.innerHTML = `
    <div class="tw-tools">
      <label class="toggle tw-open"><span class="toggle-title">Lecture aléatoire</span><input type="checkbox" data-shuffle><span class="track"><span class="thumb"></span></span></label>
    </div>
    ${addBarHtml("add", "Lien YouTube, lien Spotify ou titre à chercher", "Ajouter")}
    ${addBarHtml("import", "Importer une playlist YouTube ou Spotify dans celle-ci", "Importer")}
    <div data-part="imports"></div>
    <p class="tw-note" data-part="pending"></p>
    <div data-part="items"></div>`;
  root.append(body);
  const part = (name) => root.querySelector(`[data-part="${name}"]`);

  const draw = () => {
    if (!root.isConnected) return;
    const actions = `
      ${playlist.active
        ? `<button class="btn" type="button" data-activate="off">Désactiver</button>`
        : `<button class="btn btn-primary" type="button" data-activate="on">${T.icon("music", 15)}Activer</button>`}
      <button class="btn-icon" type="button" data-menu aria-label="Plus d’actions" title="Plus d’actions" aria-haspopup="menu">${T.icon("more", 18)}</button>`;
    part("head").innerHTML = pageHead(T.escape(playlist.name),
      `${listSummary(playlist.items.length, total())}${T.sep}${playlist.active ? "joue quand la file est vide" : "inactive"}`, actions);
    body.querySelector("[data-shuffle]").checked = playlist.shuffle;
    part("imports").innerHTML = importLine(playlistImports.get(playlist.id));
    const waiting = pending();
    part("pending").hidden = !waiting;
    part("pending").textContent = waiting
      ? `${waiting}${NB}titre${waiting > 1 ? "s" : ""} Spotify pas encore cherché${waiting > 1 ? "s" : ""} sur YouTube${NB}: Atelier les cherche un peu avant leur tour.`
      : "";
    if (!part("items").querySelector(".dragging")) {
      part("items").innerHTML = playlistItems(playlist);
      const list = part("items").querySelector("[data-items]");
      if (list) sortable(list, (itemId, to) => send("playlist.move", { id, itemId: Number(itemId), to }));
    }
  };
  const send = async (method, params) => {
    try {
      const next = await ctx.request(method, params);
      if (next && next.items) playlist = next;
      else playlist = await ctx.request("playlist", { id });
    } catch (error) {
      streamFail(error);
    }
    draw();
  };

  bindAddBar(body.querySelector('[data-add="add"]'), async (text) => {
    playlist = await ctx.request("playlist.add", { id, text });
    draw();
  });
  bindAddBar(body.querySelector('[data-add="import"]'), async (text) => {
    await ctx.request("playlist.import", { id, text });
    playlistImports.set(id, { playlistId: id, name: playlist.name, done: 0, total: 0, added: 0, failed: 0, finished: false, error: null });
    draw();
  });
  body.querySelector("[data-shuffle]").addEventListener("change", (event) => send("playlist.shuffle", { id, shuffle: event.target.checked }));

  root.addEventListener("click", async (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.hasAttribute("data-back")) return ctx.navigate("playlists");
    if (target.dataset.activate) return send("playlist.activate", { id: target.dataset.activate === "on" ? id : null });
    if (target.hasAttribute("data-menu")) {
      return T.popover(target, [
        { label: "Renommer", icon: "edit", action: async () => {
          const name = await askName("Renommer la playlist", playlist.name, "Renommer");
          if (name) send("playlist.rename", { id, name });
        } },
        "separator",
        { label: "Supprimer la playlist", icon: "trash", danger: true, action: async () => {
          if (!(await T.confirm(`Supprimer «${NB}${playlist.name}${NB}»${NB}?`, `Ses ${playlist.items.length}${NB}titres sont retirés. Les demandes en attente ne changent pas.`, "Supprimer"))) return;
          try {
            await ctx.request("playlist.delete", { id });
            ctx.navigate("playlists");
          } catch (error) {
            streamFail(error);
          }
        } },
      ]);
    }
    if (target.dataset.more) {
      const itemId = Number(target.dataset.more);
      return T.popover(target, [
        { label: "Placer en premier", icon: "arrowUp", action: () => send("playlist.move", { id, itemId, to: 1 }) },
        "separator",
        { label: "Retirer de la playlist", icon: "trash", danger: true, action: () => send("playlist.remove", { id, itemId }) },
      ]);
    }
  });

  draw();
  ctx.on("stream.playlists", async (summaries) => {
    const summary = summaries.find((item) => item.id === id);
    if (!summary) return ctx.navigate("playlists");
    playlist = await ctx.request("playlist", { id });
    draw();
  });
  ctx.on("stream.import", (progress) => {
    playlistImports.set(progress.playlistId, progress);
    if (progress.playlistId === id) draw();
  });
}

function renderPlaylists(root, ctx) {
  const id = ctx.params && ctx.params.id != null ? Number(ctx.params.id) : null;
  return id == null ? renderPlaylistIndex(root, ctx) : renderPlaylist(root, ctx, id);
}
