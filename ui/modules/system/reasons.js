/* --- Raisons et alertes ------------------------------------------------ */

function reasonInfo(reason, suspect) {
  switch (reason.kind) {
    case "handles":
      return {
        title: `${countOf(reason.value, "handles")} ouverts`,
        short: countOf(reason.value, "handles"),
        detail: "Un programme ordinaire en garde quelques milliers. Chacun occupe de la mémoire du noyau, rendue seulement à l’arrêt du processus.",
      };
    case "memory":
      return {
        title: `${bytes(reason.value)} de mémoire`,
        short: `${bytes(reason.value)} de mémoire`,
        detail: `${percent((reason.share || 0) * 100)} de la mémoire de l’ordinateur${suspect.targets.length > 1 ? `, répartis sur ${suspect.targets.length}${NB}processus` : ""}.`,
      };
    case "cpu":
      return {
        title: `${percent(reason.value)} du processeur`,
        short: `${percent(reason.value)} du processeur`,
        detail: `Sans relâche depuis plus de 30${NB}secondes, et sans aucune fenêtre ouverte.`,
      };
    default:
      return {
        title: "Resté seul",
        short: "resté seul",
        detail: `Une commande dont le terminal ou le script s’est fermé${NB}: plus personne ne lit ce qu’elle affiche.`,
      };
  }
}

function alertInfo(alert, memory) {
  switch (alert.kind) {
    case "kernel":
      return {
        title: `Le noyau occupe ${bytes(alert.value)}`,
        detail: `${percent(alert.share * 100)} de la mémoire, contre 1 à 1,5${NB}Go d’ordinaire. La cause habituelle est un processus qui accumule les handles${NB}: ${count(memory.handles)} sont ouverts sur l’ordinateur.`,
      };
    case "pressure":
      return {
        title: `Il ne reste que ${bytes(alert.value)} de mémoire disponible`,
        detail: `Windows écrit sur le disque ce qui ne tient plus en mémoire${NB}: tout ralentit.`,
      };
    default:
      return {
        title: "La mémoire engagée approche de sa limite",
        detail: `${bytes(alert.value)} sur ${bytes(memory.commitLimit)} possibles, fichier d’échange compris. Au-delà, des applications peuvent échouer.`,
      };
  }
}

