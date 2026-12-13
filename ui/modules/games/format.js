/* « Dernière partie hier, 23 h 12 », d'après les lancements faits par Atelier. */
function lastPlayed(ms) {
  if (!ms) return "Pas encore lancé depuis Atelier";
  const date = new Date(ms);
  const time = `${date.getHours()}${NB}h${NB}${String(date.getMinutes()).padStart(2, "0")}`;
  const day = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((day(new Date()) - day(date)) / 86_400_000);
  if (days === 0) return `Dernière partie aujourd’hui, ${time}`;
  if (days === 1) return `Dernière partie hier, ${time}`;
  if (days < 7) return `Dernière partie ${date.toLocaleDateString("fr-FR", { weekday: "long" })}, ${time}`;
  return `Dernière partie le ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`;
}

/* Ce qui vient de s'ouvrir, d'après la réponse de `launch`. */
function launchText(entry, via, alt) {
  if (via === "launcher") return `${entry.launcherName || "Le launcher"} s’ouvre pour ${entry.name}.`;
  if (via === "alt") return `${entry.altLaunchers?.[alt]?.name || "Le launcher"} s’ouvre pour ${entry.name}.`;
  return `${entry.name} démarre sans son launcher.`;
}

function subline(entry, played) {
  if (entry.offline) return '<small class="off">Sur un disque débranché</small>';
  return `<small>${esc(lastPlayed(played[entry.id]))}</small>`;
}

const hasLauncher = (entry) => Boolean(entry.launcherPath);
const usesLauncher = (entry) => hasLauncher(entry) && entry.click !== "direct";

function launcherCell(entry) {
  if (hasLauncher(entry)) {
    const name = entry.launcherName || targetLabel(entry.launcherPath);
    const extra = entry.altLaunchers?.length
      ? `ou ${entry.altLaunchers.map((alt) => alt.name).join(", ")}`
      : targetLabel(entry.launcherPath);
    return `<div title="${esc(entry.launcherPath)}">${esc(name)}<small>${esc(extra)}</small></div>`;
  }
  return `<div class="gm-none" title="${esc(entry.direct || "")}">Sans launcher<small>${esc(targetLabel(entry.direct))}</small></div>`;
}

