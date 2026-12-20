/* Pages d'OBS : l'habillage et l'état reçus d'Atelier par le flux /events
   (EventSource se reconnecte seul si Atelier redémarre), et les réglages de
   l'adresse, qui passent avant l'habillage.

   La page déclare sa carte par <html data-overlay="now-playing|queue">.
   Dans <head>, après obs.css, viennent la feuille du thème
   (/obs/themes/<id>.css) puis le CSS de l'utilisateur (<style id="skin-css">).
   Aperçus d'Atelier : `?preset=<thème>` montre un autre thème, `?css=0`
   laisse de côté le CSS de l'utilisateur, `?demo=still` montre l'exemple
   sans ouvrir /events (le catalogue a neuf aperçus, et Chromium n'ouvre que
   six connexions à la fois vers une même adresse). */

const params = new URLSearchParams(location.search);
const OVERLAY = document.documentElement.dataset.overlay;

/* Réglage `name` de l'adresse s'il y est, sinon `fallback`. */
function fromUrl(name, fallback) {
  return params.has(name) ? params.get(name) : fallback;
}

function flag(name, fallback) {
  return params.has(name) ? params.get(name) !== "0" : fallback !== false;
}

/* Les réglages effectifs de la carte, d'après l'habillage reçu. */
function resolveSkin(all) {
  const own = (OVERLAY === "queue" ? all.queue : all.nowPlaying) || {};
  const scale = Number(fromUrl("scale", own.scale));
  const count = Number(fromUrl("count", own.count));
  return {
    theme: params.get("preset") || all.theme || "atelier",
    variant: fromUrl("theme", all.variant) === "light" ? "light" : "dark",
    align: fromUrl("align", own.align) === "right" ? "right" : "left",
    scale: scale >= 0.25 && scale <= 4 ? scale : 1,
    accent: all.accent || null,
    radius: all.radius ?? null,
    font: all.font || null,
    cover: flag("cover", own.cover),
    requester: flag("requester", own.requester),
    progress: flag("progress", own.progress),
    playlist: flag("playlist", own.playlist),
    count: count >= 1 && count <= 10 ? Math.round(count) : 3,
    css: params.get("css") === "0" ? "" : all.css || "",
  };
}

let skin = resolveSkin({});
const skinHandlers = [];

/* Appelle `handler` avec les réglages de la carte, puis à chaque changement. */
function onSkin(handler) {
  skinHandlers.push(handler);
  handler(skin);
}

function headNode(tag, id) {
  let node = document.getElementById(id);
  if (!node) {
    node = document.createElement(tag);
    node.id = id;
    if (tag === "link") node.rel = "stylesheet";
    document.head.append(node);
  }
  return node;
}

function applySkin(all) {
  skin = resolveSkin(all);
  const root = document.documentElement;
  root.dataset.skin = skin.theme;
  // Seul le thème Atelier a une variante claire.
  if (skin.theme === "atelier") root.dataset.theme = skin.variant;
  else delete root.dataset.theme;
  if (skin.align === "right") root.dataset.align = "right";
  else delete root.dataset.align;
  const set = (name, value) => (value == null ? root.style.removeProperty(name) : root.style.setProperty(name, value));
  set("--scale", String(skin.scale));
  set("--accent", skin.accent);
  set("--radius", skin.radius == null ? null : `${skin.radius}px`);
  set("--font", skin.font ? `"${skin.font}"` : null);
  // Le thème d'abord, le CSS de l'utilisateur ensuite : l'ordre des nœuds
  // dans <head> fait la priorité.
  const theme = headNode("link", "skin-theme");
  const href = skin.theme === "atelier" ? "" : `/obs/themes/${encodeURIComponent(skin.theme)}.css`;
  // Sans thème, pas de href : un href vide chargerait la page elle-même.
  if (!href) theme.removeAttribute("href");
  else if (theme.getAttribute("href") !== href) theme.setAttribute("href", href);
  headNode("style", "skin-css").textContent = skin.css;
  skinHandlers.forEach((handler) => handler(skin));
}

/* `?demo=1` (l'aperçu de la page Connexion) : un exemple tant que rien ne
   joue et que personne n'a rien demandé. */
const STILL = params.get("demo") === "still";
const DEMO = STILL || params.get("demo") === "1";

/* Une pochette d'exemple : un dégradé et une note, sans réseau. */
const DEMO_COVER = "data:image/svg+xml," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2a65a"/><stop offset=".55" stop-color="#c2536b"/><stop offset="1" stop-color="#3d3b8e"/></linearGradient></defs><rect width="96" height="96" fill="url(#g)"/><path d="M40 64V32l26-5v31" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round" opacity=".9"/><circle cx="34" cy="64" r="7" fill="#fff" opacity=".9"/><circle cx="60" cy="58" r="7" fill="#fff" opacity=".9"/></svg>`);

function demoTrack(title, artists) {
  return { videoId: null, title, artists, channelName: null, durationMs: 214000, cover: { url: DEMO_COVER }, origin: { kind: "youtube" }, lookup: { kind: "resolved" } };
}

function demoRequest(id, title, artists, login) {
  return { id, position: id, priority: false, persist: false, channel: "chat", requestedAt: 0,
    requester: { userId: "", login, displayName: login, rank: "viewer" }, track: demoTrack(title, artists) };
}

function withDemo(live) {
  if (!DEMO) return live;
  const requests = live.requests && live.requests.length ? live.requests : [
    demoRequest(1, "Courir sous la pluie", ["Mira Sol"], "viewer_1"),
    demoRequest(2, "Rue des Lilas", ["Les Ondes"], "lune_rousse"),
    demoRequest(3, "Dernier métro", ["Kaz", "Ilo"], "pixelrenard"),
  ];
  const playing = { ...requests[0], track: demoTrack("Lumières de minuit", ["Les Ondes"]) };
  const nowPlaying = live.nowPlaying || { from: "request", playlistId: null, startedAt: 0, request: playing, track: playing.track };
  const player = live.nowPlaying ? live.player : { ...live.player, state: "playing", positionMs: 80000, durationMs: 214000, updatedAt: Date.now() };
  return { ...live, requests, nowPlaying, player, upNext: live.upNext || demoTrack("Rue des Lilas", ["Les Ondes"]) };
}

function onLive(handler) {
  if (STILL) {
    applySkin({});
    handler(withDemo({ open: true, requests: [], nowPlaying: null, upNext: null, player: { state: "idle", positionMs: 0, durationMs: 0 } }));
    return;
  }
  const source = new EventSource("/events");
  source.addEventListener("skin", (event) => applySkin(JSON.parse(event.data)));
  source.addEventListener("live", (event) => handler(withDemo(JSON.parse(event.data))));
}

/* 3:07, pour une durée en millisecondes. */
function clock(ms) {
  const seconds = Math.max(0, Math.floor((ms || 0) / 1000));
  const hours = Math.floor(seconds / 3600);
  const rest = `${Math.floor((seconds % 3600) / 60)}`.padStart(hours ? 2 : 1, "0") + ":" + `${seconds % 60}`.padStart(2, "0");
  return hours ? `${hours}:${rest}` : rest;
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
