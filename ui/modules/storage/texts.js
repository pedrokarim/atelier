/* --- Textes ------------------------------------------------------------ */

const GROUPS = [
  { id: "shaders", title: "Shaders des jeux" },
  { id: "packages", title: "Paquets des outils de développement" },
  { id: "windows", title: "Windows et applications" },
];

const SHADERS = `Un jeu recompile les siens à son lancement suivant${NB}: quelques saccades, une seule fois.`;
const PACKAGES = `Les projets déjà installés ne perdent rien${NB}; la prochaine installation retélécharge ce qui lui manque.`;

/* Ce que contient chaque emplacement, et ce que coûte de le vider. */
const SPOTS = {
  "nvidia-shaders": { vendor: "NVIDIA", title: "Shaders NVIDIA", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés et les anciennes versions du pilote. ${SHADERS}` },
  "amd-shaders": { vendor: "AMD", title: "Shaders AMD", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés. ${SHADERS}` },
  "intel-shaders": { vendor: "Intel", title: "Shaders Intel", detail: `Compilés par le pilote pour chaque jeu, y compris les jeux désinstallés. ${SHADERS}` },
  "directx-shaders": { brand: "microsoft", title: "Shaders DirectX", detail: "Le cache de Windows pour les jeux et applications DirectX. Il se reconstruit à l’usage." },
  npm: { brand: "npm", title: "Cache de npm", detail: `Les paquets déjà téléchargés par npm. ${PACKAGES}` },
  bun: { brand: "bun", title: "Cache de bun", detail: `Les paquets déjà téléchargés par bun. ${PACKAGES}` },
  yarn: { brand: "yarn", title: "Cache de Yarn", detail: `Les paquets déjà téléchargés par Yarn. ${PACKAGES}` },
  pip: { brand: "python", title: "Cache de pip", detail: `Les paquets Python déjà téléchargés. ${PACKAGES}` },
  cargo: { brand: "rust", title: "Crates de Rust", detail: "Les crates téléchargées et leurs sources décompressées. Cargo les retélécharge à la compilation suivante." },
  gradle: { brand: "gradle", title: "Cache de Gradle", detail: "Dépendances et résultats de compilation partagés par les projets Java et Android. Le build suivant les retélécharge, ce qui peut prendre plusieurs minutes." },
  go: { brand: "go", title: "Cache de compilation de Go", detail: "Go recompile ce qui manque au build suivant." },
  nuget: { brand: "nuget", title: "Paquets NuGet", detail: ".NET restaure les paquets au build suivant." },
  temp: { title: "Fichiers temporaires", detail: `Ceux de plus de 7${NB}jours. Les plus récents restent${NB}: un programme ouvert peut encore s’en servir.` },
  "crash-dumps": { title: "Copies de plantage", detail: "La mémoire de programmes au moment où ils ont planté. Elles ne servent qu’à envoyer un rapport à leur éditeur." },
  "error-reports": { brand: "windows", title: "Rapports d’erreurs de Windows", detail: "Rapports déjà envoyés à Microsoft, ou en attente d’envoi." },
  squirrel: { title: "Restes d’installation", detail: "Fichiers laissés par les installateurs Squirrel, ceux de Discord ou de GitHub Desktop par exemple." },
  updaters: { brand: "electron", title: "Installateurs de mises à jour", detail: "Les applications Electron gardent l’installateur de leur dernière mise à jour, déjà appliquée." },
  "recycle-bin": { title: "Corbeille", detail: "Ce que vous avez supprimé, sur tous les disques. La vider est définitif." },
};

function spotInfo(id) {
  return SPOTS[id] || { title: id, detail: "" };
}

/* Le vrai logo de la marque citée (fiche `brand` de brands.js, ou matériel
   reconnu par Atelier.vendor), ou rien : la place n'est prise que s'il existe. */
function logoOf(info, size = 18) {
  if (info.vendor) return T.vendor ? T.vendor(info.vendor, size) : "";
  return info.brand ? T.brand(info.brand, size) : "";
}

const code = (text) => `<code class="st-code">${T.escape(text)}</code>`;

/* Ce qu'est chaque gros fichier, et comment en rendre la place. */
function imageInfo(item) {
  const name = T.escape(item.name);
  switch (item.kind) {
    case "wsl":
      return {
        icon: "layers",
        brand: /ubuntu/i.test(item.name) ? "ubuntu" : "windows",
        title: `WSL${NB}: ${item.name}`,
        detail: `Le disque virtuel de la distribution. Il grossit avec ce qu’on y installe, et ne rend pas la place libérée à l’intérieur. ${code(`wsl --manage ${item.name} --set-sparse true`)} la lui fait rendre à l’avenir.`,
      };
    case "docker":
      return {
        icon: "layers",
        brand: "docker",
        title: `Docker${NB}: ${item.name}`,
        detail: `Images, conteneurs et cache de build de Docker. ${code("docker system prune")} retire ce qui ne sert plus${NB}; le disque virtuel ne rétrécit qu’après un compactage.`,
      };
    case "android":
      return {
        icon: "monitor",
        brand: "android",
        title: `Émulateur Android${NB}: ${item.name}`,
        detail: "Disque, instantanés et mémoire sauvegardée de l’émulateur. Le gestionnaire d’appareils d’Android Studio l’efface ou le supprime.",
      };
    case "play-games":
      return {
        icon: "layers",
        brand: "google-play",
        title: "Google Play Jeux",
        detail: `Les jeux Android installés. Le fichier annonce bien plus qu’il n’occupe${NB}: seule la place occupée compte ici.`,
      };
    case "claude-vm":
      return {
        icon: "layers",
        brand: "claude",
        title: "Machine virtuelle de Claude",
        detail: `Sert à Claude Desktop pour exécuter du code (${name}). Supprimée, elle se retélécharge au besoin.`,
      };
    case "hibernation":
      return {
        icon: "power",
        title: "Fichier d’hibernation",
        detail: `Sert à la veille prolongée et au démarrage rapide. ${code("powercfg /h /type reduced")}, en administrateur, le réduit de moitié en gardant le démarrage rapide.`,
      };
    case "pagefile":
      return {
        icon: "memory",
        title: "Fichier d’échange",
        detail: `Le prolongement de la mémoire sur le disque. Windows en règle la taille${NB}: mieux vaut le laisser.`,
      };
    case "swapfile":
      return {
        icon: "memory",
        title: "Fichier d’échange des applications",
        detail: "Utilisé par les applications du Microsoft Store. Windows le gère.",
      };
    default:
      return { icon: "file", title: item.name, detail: "" };
  }
}

/* Les trois vues de la page, et leur chapeau. */
const VIEWS = {
  space: {
    label: "Vue d’ensemble",
    lede: "La place libre sur chaque disque, ce qui se vide sans rien perdre, et les gros fichiers qu’on ne soupçonne pas.",
  },
  folders: {
    label: "Dossiers lourds",
    lede: "Un disque ou un dossier mesuré en entier, puis parcouru de dossier en dossier. Seule compte la place occupée sur le disque.",
  },
  projects: {
    label: "Projets",
    lede: `Les dossiers que l’installation ou la compilation recrée${NB}: ${code("node_modules")}, ${code(".next")}, ${code("target")}. Proposés seulement si le fichier du projet est à côté, et jamais s’ils contiennent un fichier suivi par Git.`,
  },
};

/* Quelle vue suit quelle analyse de fond. */
const JOB_VIEWS = { spots: "space", explore: "folders", projects: "projects" };

