/* --- Répartition de la mémoire ----------------------------------------- */

const PART_TIPS = {
  apps: "Mémoire que chaque processus est seul à occuper, additionnée.",
  kernel: `Pilotes et objets du système${NB}: fichiers ouverts, handles, tampons.`,
  other: "Bibliothèques communes à plusieurs programmes, fichiers projetés en mémoire, pilotes graphiques.",
  free: "Libre, ou occupé par un cache que Windows rend dès qu’un programme en a besoin.",
};
const PART_COLORS = {
  apps: "var(--mod)",
  other: "color-mix(in srgb, var(--text-2) 26%, var(--surface-2))",
  free: "var(--surface-2)",
};
/* Les grosses applications, de la plus foncée à la plus claire. */
const APP_MIX = [100, 76, 58, 44];

function kernelColor(alerts) {
  const alert = alerts.find((candidate) => candidate.kind === "kernel");
  if (!alert) return "color-mix(in srgb, var(--mod) 30%, var(--surface-3))";
  return alert.tone === "critical" ? "var(--critical)" : "var(--warning)";
}

/* Ton d'une valeur de la légende : le noyau et le disponible peuvent alerter. */
function partTone(id, alerts) {
  const kind = { kernel: "kernel", free: "pressure" }[id];
  const alert = kind && alerts.find((candidate) => candidate.kind === kind);
  return alert ? alert.tone : "";
}

/*
  Les cases de la barre : les grosses applications une à une (2 % de la
  mémoire au moins, quatre au plus), le reste des applications, le noyau,
  le partagé, le disponible.
*/
function barParts(breakdown, memory, alerts, groups) {
  const floor = memory.total * 0.02;
  const big = [...groups].sort((a, b) => b.privateBytes - a.privateBytes)
    .filter((group) => group.privateBytes >= floor && group.privateBytes > 0).slice(0, 4);
  const rest = Math.max(0, breakdown.apps - sum(big, (group) => group.privateBytes));
  return [
    ...big.map((group, index) => ({
      id: `app:${group.key}`, key: group.key, label: displayName(group), value: group.privateBytes,
      color: `color-mix(in srgb, var(--mod) ${APP_MIX[index]}%, var(--surface-2))`,
    })),
    { id: "apps-rest", label: big.length ? "Autres applications" : "Applications", value: rest, color: "color-mix(in srgb, var(--mod) 32%, var(--surface-2))" },
    { id: "kernel", label: "Noyau", value: breakdown.kernel, color: kernelColor(alerts) },
    { id: "other", label: "Partagé et système", value: breakdown.other, color: PART_COLORS.other },
    { id: "free", label: "Disponible", value: breakdown.available },
  ];
}

