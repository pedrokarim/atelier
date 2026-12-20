/* Pages d'OBS : réglages lus dans l'adresse, état reçu d'Atelier par le flux
   /events (EventSource se reconnecte seul si Atelier redémarre). */

const params = new URLSearchParams(location.search);
document.documentElement.dataset.theme = params.get("theme") === "light" ? "light" : "dark";
if (params.get("align") === "right") document.documentElement.dataset.align = "right";
const scale = Number(params.get("scale"));
if (scale > 0.25 && scale < 4) document.documentElement.style.setProperty("--scale", String(scale));

/* `?demo=1` (l'aperçu de la page Connexion) : un exemple tant que rien ne
   joue et que personne n'a rien demandé. */
const DEMO = params.get("demo") === "1";

function demoTrack(title, artists) {
  return { videoId: null, title, artists, channelName: null, durationMs: 214000, cover: null, origin: { kind: "youtube" }, lookup: { kind: "resolved" } };
}

function demoRequest(id, title, artists, login) {
  return { id, position: id, priority: false, persist: false, channel: "chat", requestedAt: 0,
    requester: { userId: "", login, displayName: login, rank: "viewer" }, track: demoTrack(title, artists) };
}

function withDemo(live) {
  if (!DEMO) return live;
  const requests = live.requests && live.requests.length ? live.requests
    : [demoRequest(1, "Titre demandé par le chat", ["Artiste"], "viewer_1"), demoRequest(2, "Un autre titre", ["Artiste"], "viewer_2")];
  const nowPlaying = live.nowPlaying || { from: "request", playlistId: null, startedAt: 0, request: requests[0], track: demoTrack("Le titre en cours", ["Artiste"]) };
  const player = live.nowPlaying ? live.player : { ...live.player, state: "paused", positionMs: 80000, durationMs: 214000, updatedAt: Date.now() };
  return { ...live, requests, nowPlaying, player };
}

/* Ouverte dans un onglet plutôt que dans OBS (qui expose `window.obsstudio`)
   et hors de l'aperçu d'Atelier : un fond et une phrase, au lieu d'une page
   blanche. */
if (!("obsstudio" in window) && window.self === window.top && !DEMO) {
  document.documentElement.classList.add("browser");
  addEventListener("DOMContentLoaded", () => {
    const note = document.createElement("p");
    note.className = "browser-note";
    note.textContent = "Habillage pour une source navigateur d’OBS. Ce fond n’existe qu’ici : dans OBS, la page est transparente, et la carte se cache quand il n’y a rien à montrer.";
    document.body.append(note);
  });
}

function onLive(handler) {
  const source = new EventSource("/events");
  source.addEventListener("live", (event) => handler(withDemo(JSON.parse(event.data))));
}

function coverUrl(cover) {
  if (!cover) return "";
  return cover.file ? `/covers/${encodeURIComponent(cover.file)}` : cover.url || "";
}

function byline(track) {
  return track.artists && track.artists.length ? track.artists.join(", ") : track.channelName || "";
}

function requesterName(requester) {
  return requester ? requester.displayName || requester.login : "";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/* Position du lecteur maintenant, d'après la dernière nouvelle. */
function playerPosition(player) {
  if (!player) return 0;
  const elapsed = player.state === "playing" ? Date.now() - (player.updatedAt || Date.now()) : 0;
  return Math.min(player.durationMs || Infinity, (player.positionMs || 0) + elapsed);
}
