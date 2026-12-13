/* --- Ce qui freine ----------------------------------------------------- */

function pingTarget(data) {
  return data.gateway ? "la box" : data.target;
}

function brakeInfo(brake) {
  const d = brake.data;
  switch (brake.kind) {
    case "power-cap":
      return {
        title: `La carte graphique est bridée à ${watts(d.limit)}`,
        short: `Carte bridée à ${watts(d.limit)}`,
        detail: `Sa puissance normale est de ${watts(d.default)}. ${d.driverSinceBoot
          ? `Le pilote graphique a été mis à jour depuis le démarrage${NB}: redémarrez l’ordinateur.`
          : "Vérifiez le mode de performances du logiciel du constructeur, et que le chargeur d’origine est branché."}`,
      };
    case "driver":
      return {
        title: `Le pilote ${vendorName(d.vendor)} attend un redémarrage`,
        short: `Pilote installé${NB}: redémarrer`,
        detail: `Installé ${installedOn(d.installed)}, après le démarrage de Windows. Tant que l’ordinateur n’a pas redémarré, la carte peut rester bridée.`,
      };
    case "power-brake":
      return {
        title: "L’alimentation freine la carte graphique",
        short: "Alimentation insuffisante",
        detail: "La carte demande plus que ce que le chargeur fournit. Branchez le chargeur d’origine plutôt qu’un chargeur USB-C.",
      };
    case "thermal":
      return {
        title: `La carte graphique ralentit à cause de la chaleur${d.temperature ? ` (${celsius(d.temperature)})` : ""}`,
        short: `Carte trop chaude${d.temperature ? ` (${celsius(d.temperature)})` : ""}`,
        detail: "Poussez les ventilateurs dans le logiciel du constructeur et surélevez l’arrière du portable. Si rien n’y fait, il a besoin d’être dépoussiéré.",
      };
    case "hw-slowdown":
      return {
        title: "La carte graphique est ralentie par le matériel",
        short: "Carte ralentie",
        detail: "Le pilote signale que la carte se ralentit d’elle-même, le plus souvent parce qu’elle chauffe.",
      };
    case "integrated-busy": {
      const users = (d.processes || []).map((process) => `${process.name} (${percent(process.load)})`);
      return {
        title: `La puce ${chipName(d.name)} est saturée à ${percent(d.load)}`,
        short: "Puce intégrée saturée",
        detail: `Les images d’un jeu affiché sur l’écran du portable passent par elle avant d’apparaître.${users.length ? ` Elle sert surtout ${users.join(", ")}.` : ""} Réduire ces fenêtres pendant la partie la soulage.`,
      };
    }
    case "cpu-slow":
      return {
        title: `Le processeur tourne à ${percent(d.performance)} de sa fréquence de base`,
        short: "Processeur freiné",
        detail: `Il est occupé à ${percent(d.usage)} sans accélérer, souvent parce qu’il chauffe ou qu’un mode d’économie d’énergie le retient.`,
      };
    case "battery":
      return {
        title: `L’ordinateur est sur batterie${d.battery != null ? ` (${d.battery}${NB}%)` : ""}`,
        short: "Sur batterie",
        detail: "Sur batterie, la carte graphique et le processeur sont bridés exprès. Branchez le chargeur pour jouer.",
      };
    case "battery-saver":
      return {
        title: "L’économiseur de batterie est actif",
        short: "Économiseur de batterie",
        detail: "Windows réduit les performances pour tenir plus longtemps.",
      };
    case "power-scheme":
      return {
        title: `Le mode d’alimentation${d.scheme ? ` «${NB}${d.scheme}${NB}»` : ""} économise l’énergie`,
        short: "Mode économie d’énergie",
        detail: "Choisissez un mode équilibré ou performant dans les options d’alimentation de Windows.",
      };
    case "ping": {
      const target = pingTarget(d);
      let title;
      let short;
      if (d.loss >= 0.05) {
        title = `${percent(d.loss * 100)} des pings vers ${target} restent sans réponse`;
        short = `Ping${NB}: ${percent(d.loss * 100)} perdus`;
      } else if (d.slow) {
        title = `Ping élevé vers ${target}${NB}: ${millis(d.average)} en moyenne`;
        short = `Ping${NB}: ${millis(d.average)}`;
      } else {
        title = `Le ping vers ${target} varie de ${millis(d.jitter)} d’une seconde à l’autre`;
        short = `Ping instable${NB}: ${millis(d.jitter)}`;
      }
      return {
        title,
        short,
        detail: d.gateway
          ? `La box est sur votre réseau${NB}: un ping lent ou des pertes viennent du Wi-Fi ou du câble, pas d’Internet.`
          : "Mesuré sur les 30 dernières secondes.",
      };
    }
    case "disk":
      return {
        title: `${d.name ? `Le disque ${d.name}` : "Un disque"} travaille sans relâche (${percent(d.active)})`,
        short: "Disque occupé",
        detail: "Un chargement, une mise à jour ou une analyse antivirus : les jeux saccadent tant qu’il est occupé.",
      };
    case "refresh":
      return {
        title: `${displayLabel(d)} est réglé à ${hertz(d.refresh)} sur ${hertz(d.max)} possibles`,
        short: `${displayLabel(d)} à ${hertz(d.refresh)}`,
        detail: `À changer dans Paramètres, Système, Écran, Affichage avancé${NB}: «${NB}Choisir une fréquence d’actualisation${NB}».`,
      };
    default:
      return { title: brake.kind, short: brake.kind, detail: "" };
  }
}

/* Clé stable d'un point qui freine : deux écrans mal réglés font deux lignes. */
function brakeKeys(brakes) {
  const seen = new Map();
  return brakes.map((brake) => {
    const base = `${brake.kind}:${brake.data.name ?? brake.data.target ?? ""}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count ? `${base}#${count}` : base;
  });
}

