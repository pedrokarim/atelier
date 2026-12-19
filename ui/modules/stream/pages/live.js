/* --- Page Twitch : connexion et état du chat ------------------------------
   Trois états, dans le même cadre :
   - pas de compte : ce qu'Atelier fera dans le chat, et le bouton qui ouvre
     la connexion ;
   - connexion en cours : le code à taper sur twitch.tv/activate, en grand ;
   - connecté : la chaîne, l'état du chat, les commandes et les dernières
     réponses.
   La moitié Rust diffuse `stream.status` et `stream.command` : la page se
   redessine sans attendre. */

const COMMANDS = [
  { name: "!sr", text: "ajoute un titre YouTube à la file", ready: false },
  { name: "!song", text: "le titre en cours et qui l’a demandé", ready: true },
  { name: "!queue", text: "les prochains titres et la longueur de la file", ready: true },
  { name: "!wrongsong", text: "retire sa dernière demande", ready: false },
  { name: "!skip", text: "passe au titre suivant, modérateurs seulement", ready: false },
];

const RIGHTS = [
  ["message", "Lire le chat et y répondre sous le nom de votre chaîne"],
  ["star", "Créer la récompense de points de chaîne et rembourser une demande refusée"],
];

const SOCKET_TEXT = {
  off: "Chat déconnecté",
  connecting: "Connexion au chat…",
  live: "Chat connecté",
  retrying: "Reconnexion au chat…",
};

const BROADCASTER_TYPE = {
  partner: "Partenaire",
  affiliate: "Affiliée",
  "": "Chaîne non affiliée",
};

function streamTime(ms) {
  return new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function streamError(status) {
  if (!status.error) return "";
  return `<div class="tw-error" role="alert">${T.icon("alert", 18)}<span>${T.escape(status.error)}</span></div>`;
}

function welcomeView(status) {
  return `
    <section class="tw-hero">
      <div class="tw-hero-text">
        <h2>Connecter votre chaîne</h2>
        <p>Atelier lit les commandes de votre chat et y répond sous le nom de votre chaîne. La musique demandée se joue dans OBS, sur son propre volume.</p>
        <ul class="tw-rights">${RIGHTS.map(([icon, text]) => `<li>${T.icon(icon, 18)}<span>${text}</span></li>`).join("")}</ul>
        ${streamError(status)}
        <div class="tw-actions">
          <button class="btn tw-connect" type="button" data-action="connect">${T.brand("twitch", 18)}Se connecter avec Twitch</button>
        </div>
        <p class="tw-note">Votre navigateur s’ouvre sur Twitch pour valider la connexion. Atelier ne voit jamais votre mot de passe.</p>
      </div>
      ${stageScene()}
    </section>`;
}

/* Schéma de ce que le song request relie : le chat de Twitch envoie la
   commande, Atelier tient la file, OBS joue la musique dans le direct. */
function stageScene() {
  const mark = document.querySelector(".brand-mark");
  const node = (logo, label) => `<div class="tw-node"><span class="tw-node-mark">${logo}</span><span>${label}</span></div>`;
  return `
    <div class="tw-scene" aria-hidden="true" data-slop-ignore>
      ${node(T.brand("twitch", 30), "Chat")}
      <span class="tw-wire"><span>!sr</span></span>
      ${node(mark ? mark.outerHTML : "", "Atelier")}
      <span class="tw-wire"><span>${T.icon("music", 14)}</span></span>
      ${node(T.brand("obs", 30), "OBS")}
    </div>`;
}

function linkView(status) {
  const link = status.link;
  const minutes = Math.max(0, Math.round((link.expiresAt - Date.now()) / 60000));
  const host = String(link.verificationUri || "").replace(/^https?:\/\//, "").replace(/\?.*$/, "");
  return `
    <section class="tw-link">
      <h2>Entrez ce code sur Twitch</h2>
      <p>La page ${T.escape(host)} vient de s’ouvrir dans votre navigateur. Connectez-vous avec le compte de votre chaîne, puis entrez ce code.</p>
      <div class="tw-code" aria-label="Code de connexion">${T.escape(link.userCode)}</div>
      <p class="tw-wait">${T.icon("refresh", 16, 'class="tw-spin"')}<span>En attente de Twitch${NB}· le code expire dans ${minutes}${NB}min</span></p>
      ${streamError(status)}
      <div class="tw-actions">
        <button class="btn btn-primary" type="button" data-action="openActivation">${T.icon("external", 16)}Rouvrir la page Twitch</button>
        <button class="btn" type="button" data-action="copy">${T.icon("clipboard", 16)}Copier le code</button>
        <button class="btn btn-ghost" type="button" data-action="cancel">Annuler</button>
      </div>
    </section>`;
}

function accountView(status, recent) {
  const account = status.account;
  const type = BROADCASTER_TYPE[account.broadcasterType || ""] ?? account.broadcasterType;
  const affiliated = account.broadcasterType === "partner" || account.broadcasterType === "affiliate";
  const socket = status.socket || "off";
  const avatar = account.avatarUrl
    ? `<img class="tw-avatar" src="${T.escape(account.avatarUrl)}" alt="" width="56" height="56" />`
    : `<span class="tw-avatar">${T.brand("twitch", 28)}</span>`;
  return `
    <section class="tw-account">
      ${avatar}
      <div class="tw-account-text">
        <h2 title="${T.escape(account.displayName)}">${T.escape(account.displayName)}</h2>
        <p>${T.brand("twitch", 14)}<span>twitch.tv/${T.escape(account.login)}${T.sep}${T.escape(type)}</span></p>
      </div>
      <div class="tw-socket" data-socket="${T.escape(socket)}">${T.icon(socket === "live" ? "check" : "refresh", 16)}<span>${SOCKET_TEXT[socket] || socket}</span></div>
      <button class="btn btn-ghost" type="button" data-action="disconnect">Se déconnecter</button>
    </section>
    ${streamError(status)}
    ${affiliated ? "" : `<p class="tw-note tw-points">Les points de chaîne n’existent que pour les chaînes affiliées ou partenaires${NB}: les demandes passeront par la commande !sr.</p>`}
    <div class="tw-columns">
      <section class="tw-panel">
        <h3>Commandes du chat</h3>
        <ul class="tw-commands">${COMMANDS.map((command) => `
          <li class="${command.ready ? "" : "later"}"><code>${command.name}</code><span>${command.text}</span>${command.ready ? "" : `<em>bientôt</em>`}</li>`).join("")}
        </ul>
      </section>
      <section class="tw-panel">
        <h3>Dernières réponses</h3>
        <div class="tw-feed">${feedItems(recent)}</div>
      </section>
    </div>`;
}

function feedItems(recent) {
  if (!recent.length) {
    return `<p class="tw-empty">Aucune commande depuis l’ouverture d’Atelier. Tapez <code>!song</code> dans votre chat pour essayer.</p>`;
  }
  return `<ol class="tw-lines">${recent.slice(-12).reverse().map((entry) => `
    <li>
      <span class="tw-line-head"><b>${T.escape(entry.user)}</b><code>!${T.escape(entry.command || "")}</code><time>${streamTime(entry.at)}</time></span>
      ${entry.reply ? `<span class="tw-reply">${T.escape(entry.reply)}</span>` : ""}
    </li>`).join("")}</ol>`;
}

async function renderLive(root, ctx) {
  root.innerHTML = pageHead("Twitch", "Le song request de votre chat, joué dans OBS.");
  const body = document.createElement("div");
  body.className = "tw-page";
  root.append(body);

  let status = await ctx.request("status");
  let recent = status.account ? await ctx.request("recent").catch(() => []) : [];

  const draw = () => {
    if (!root.isConnected) return;
    body.innerHTML = status.link ? linkView(status) : status.account ? accountView(status, recent) : welcomeView(status);
  };
  draw();

  const act = async (button, action) => {
    if (action === "copy") {
      await copyText(status.link?.userCode || "");
      T.toast("Code copié");
      return;
    }
    if (action === "disconnect" && !(await T.confirm(`Se déconnecter de Twitch${NB}?`,
      "Atelier ne répondra plus dans votre chat. Vous pourrez vous reconnecter à tout moment.", "Se déconnecter"))) return;
    button.disabled = true;
    try {
      const next = await ctx.request(action);
      if (next && typeof next === "object" && "socket" in next) status = next;
      draw();
    } catch (error) {
      button.disabled = false;
      T.toast(T.sentence(error.message), "error");
    }
  };
  body.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (button) act(button, button.dataset.action);
  });

  ctx.on("stream.status", (next) => {
    const linked = !status.account && next.account;
    status = next;
    if (linked) T.toast(`Connecté à Twitch${NB}: ${next.account.displayName}`);
    draw();
  });
  ctx.on("stream.command", (entry) => {
    recent = [...recent, entry].slice(-30);
    draw();
  });
  // Le compte à rebours du code avance même sans nouvelle de l'hôte.
  ctx.every(30, () => { if (status.link) draw(); });
}
