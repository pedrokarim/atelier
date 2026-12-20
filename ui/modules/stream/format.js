/* --- Twitch : mise en forme commune aux pages et aux widgets --------------
   Un titre se dessine partout de la même façon : pochette, titre, ligne de
   détail (artiste ou chaîne, qui l'a demandé), durée. Les listes de la file
   et des playlists se réordonnent au glisser par la poignée. */

const M = T.motion;

const RANKS = {
  viewer: "Viewer",
  subscriber: "Abonné",
  vip: "VIP",
  moderator: "Modérateur",
  broadcaster: "Diffuseur",
};

/* Heure d'un événement : 21:04. */
function streamTime(ms) {
  return new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/* 3:42, ou 1:02:07 au-delà d'une heure. */
function trackTime(ms) {
  if (ms == null || !Number.isFinite(ms)) return "";
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/* « 12 titres · 47 min » pour une liste. */
function listSummary(count, ms) {
  const titles = `${count}${NB}titre${count > 1 ? "s" : ""}`;
  if (!count || !ms) return titles;
  const minutes = Math.round(ms / 60000);
  const length = minutes >= 60 ? `${Math.floor(minutes / 60)}${NB}h${NB}${String(minutes % 60).padStart(2, "0")}` : `${minutes}${NB}min`;
  return `${titles}${T.sep}${length}`;
}

/* Position du lecteur maintenant, d'après la dernière nouvelle. */
function playerPosition(player) {
  if (!player) return 0;
  const elapsed = player.state === "playing" ? Date.now() - (player.updatedAt || Date.now()) : 0;
  return Math.min(player.durationMs || Infinity, (player.positionMs || 0) + elapsed);
}

/* Artiste (Spotify, YouTube Music) ou chaîne YouTube. */
function trackByline(track) {
  if (track.artists && track.artists.length) return track.artists.join(", ");
  return track.channelName || "";
}

function requesterName(requester) {
  return requester ? requester.displayName || requester.login : "";
}

/* La pochette, ou une case à la couleur du module avec une note. */
function coverHtml(track, size = 40) {
  const cover = track && track.cover;
  const style = `style="--cover: ${size}px"`;
  if (cover && cover.url) {
    return `<img class="tw-cover" ${style} src="${T.escape(cover.url)}" alt="" loading="lazy" decoding="async" />`;
  }
  return `<span class="tw-cover empty" ${style}>${T.icon("music", Math.round(size * 0.42))}</span>`;
}

/* Ce qui empêche un titre de jouer, en une phrase courte. */
function lookupNote(track) {
  const lookup = track.lookup || {};
  if (lookup.kind === "pending") return "Pas encore cherché sur YouTube";
  if (lookup.kind === "not-found") return "Introuvable sur YouTube";
  if (lookup.kind === "unplayable") return `Refusé par le lecteur (erreur ${lookup.playerError})`;
  return "";
}

/* Une ligne de titre. `detail` complète la ligne de l'artiste ; `lead`
   (poignée, position) passe avant la pochette, `tail` après la durée. */
function trackRow(track, { key, detail = "", lead = "", tail = "", size = 40, attrs = "" } = {}) {
  const parts = [trackByline(track), detail].filter(Boolean);
  const note = lookupNote(track);
  const sub = note ? T.escape(note) : parts.map(T.escape).join(T.sep);
  const subTitle = T.escape(note || parts.join(" · "));
  const title = T.escape(track.title);
  return `
    <li class="tw-row${note ? " off" : ""}" ${key != null ? `data-key="${T.escape(String(key))}"` : ""} ${attrs}>
      ${lead}
      ${coverHtml(track, size)}
      <span class="tw-row-text">
        <span class="tw-row-title" title="${title}">${title}</span>
        <span class="tw-row-sub" title="${subTitle}">${sub}</span>
      </span>
      <span class="tw-row-time">${trackTime(track.durationMs)}</span>
      ${tail}
    </li>`;
}

function dragHandle(label) {
  return `<span class="tw-handle" data-drag title="${T.escape(label)}" aria-hidden="true">${T.icon("move", 16)}</span>`;
}

function moreButton(id, label = "Actions") {
  return `<button class="btn-icon tw-more" type="button" data-more="${T.escape(String(id))}" aria-label="${T.escape(label)}" title="${T.escape(label)}" aria-haspopup="menu">${T.icon("more", 16)}</button>`;
}

/* Une erreur de l'hôte en toast, sa phrase telle quelle. */
/* `url` avec des paramètres en plus. */
function withQuery(url, query) {
  return `${url}${url.includes("?") ? "&" : "?"}${query}`;
}

/* Les deux cartes d'OBS sur une fausse scène, avec un exemple tant que rien
   ne joue. Les iframes reçoivent l'habillage comme OBS : elles suivent
   chaque changement. */
function obsPreview(overlay) {
  return `
    <div class="tw-obs-preview" aria-label="Aperçu des habillages, avec un exemple tant que rien ne joue">
      <iframe src="${T.escape(withQuery(overlay.nowPlayingUrl, "demo=1"))}" title="Aperçu du titre en cours" loading="lazy"></iframe>
      <iframe src="${T.escape(withQuery(overlay.queueUrl, "demo=1"))}" title="Aperçu des titres à suivre" loading="lazy"></iframe>
    </div>`;
}

function streamFail(error) {
  T.toast(T.sentence(error && error.message ? error.message : String(error)), "error");
}

/* Champ « Ajouter » : lien YouTube, lien Spotify ou mots. `submit(text)`
   rend une promesse ; le champ se vide quand elle aboutit. */
function addBarHtml(id, placeholder, label) {
  return `
    <form class="tw-add" data-add="${id}" autocomplete="off">
      ${T.icon("search", 16, 'class="tw-add-icon"')}
      <input class="input" name="text" type="text" placeholder="${T.escape(placeholder)}" aria-label="${T.escape(placeholder)}" spellcheck="false" />
      <button class="btn" type="submit">${T.icon("plus", 15)}${label}</button>
    </form>`;
}

function bindAddBar(form, submit) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = form.elements.text;
    const button = form.querySelector("button");
    const text = input.value.trim();
    if (!text) return input.focus();
    button.disabled = true;
    button.classList.add("busy");
    try {
      await submit(text);
      input.value = "";
    } catch (error) {
      streamFail(error);
    } finally {
      button.disabled = false;
      button.classList.remove("busy");
      input.focus();
    }
  });
}

/* Réordonne une liste au glisser par sa poignée ([data-drag]). Les lignes
   portent data-key ; `drop(key, position)` reçoit la nouvelle position, de
   1 à n. Le clavier passe par le menu de la ligne. */
function sortable(list, drop) {
  list.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest("[data-drag]");
    const row = handle && handle.closest("[data-key]");
    if (!row || event.button !== 0) return;
    event.preventDefault();
    const rows = () => [...list.querySelectorAll(":scope > [data-key]")];
    const start = rows().indexOf(row);
    // Positions lues dans la mise en page (offsetTop, la liste est en
    // position relative), que les animations des voisines ne faussent pas.
    const local = (clientY) => clientY - list.getBoundingClientRect().top;
    const offset = local(event.clientY) - row.offsetTop;
    const follow = (clientY) => {
      row.style.transform = `translateY(${local(clientY) - offset - row.offsetTop}px)`;
    };
    row.classList.add("dragging");
    handle.setPointerCapture(event.pointerId);

    const move = (moveEvent) => {
      const y = local(moveEvent.clientY);
      const others = rows().filter((other) => other !== row);
      const after = others.find((other) => y < other.offsetTop + other.offsetHeight / 2) || null;
      if (after !== row.nextElementSibling) M.reorder(others, () => list.insertBefore(row, after));
      follow(moveEvent.clientY);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      row.classList.remove("dragging");
      row.style.transform = "";
      const position = rows().indexOf(row);
      if (position !== start) drop(row.dataset.key, position + 1);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  });
}
