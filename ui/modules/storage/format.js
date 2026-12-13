/* --- Mise en forme ----------------------------------------------------- */

const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/* « 1 fichier », « 12 400 fichiers ». */
function countOf(value, singular, plural) {
  return `${integer.format(value)}${NB}${value > 1 ? plural : singular}`;
}

/* « aujourd’hui », « il y a 3 mois ». */
function ago(milliseconds) {
  if (!milliseconds) return "";
  const days = Math.floor((Date.now() - milliseconds) / 86400000);
  if (days < 1) return "aujourd’hui";
  if (days < 2) return "hier";
  if (days < 31) return `il y a ${days}${NB}jours`;
  const months = Math.floor(days / 30.4);
  if (months < 12) return `il y a ${months}${NB}mois`;
  const years = Math.floor(days / 365);
  return `il y a ${years}${NB}an${years > 1 ? "s" : ""}`;
}

/* Plus fin pour une analyse : « à l’instant », « il y a 4 min ». */
function since(milliseconds) {
  if (!milliseconds) return "";
  const minutes = Math.floor((Date.now() - milliseconds) / 60000);
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes}${NB}min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours}${NB}h`;
  return ago(milliseconds);
}

function volumeName(volume) {
  const letter = volume.root.slice(0, 2);
  if (volume.label) return `${volume.label} (${letter})`;
  return volume.removable ? `Disque amovible (${letter})` : `Disque local (${letter})`;
}

/* Moins de 15 % libres : à surveiller ; moins de 7 % : critique. */
function volumeTone(volume) {
  const share = volume.free / Math.max(1, volume.total);
  return share < 0.07 ? "over" : share < 0.15 ? "soon" : "";
}

/* Les trois parts d'une barre de disque. Ce qui se vide sans perte occupe le
   disque système : la barre le montre à part. `reclaim` vaut null tant que
   la mesure n'a pas eu lieu. */
function partsOf(volume, reclaim) {
  const occupied = Math.max(0, volume.total - volume.free);
  const spare = volume.system && reclaim ? Math.min(occupied, reclaim) : 0;
  return { used: occupied - spare, reclaim: spare, free: volume.free };
}

const PART_LABELS = { used: "Occupé", reclaim: "À vider sans perte", free: "Libre" };

function barHtml(volume) {
  return `<div class="st-bar" role="img" aria-label="Occupation de ${T.escape(volumeName(volume))}">
    <i class="st-part used" data-part="used"></i><i class="st-part reclaim" data-part="reclaim"></i><i class="st-part free" data-part="free"></i>
  </div>`;
}

/* Pose les largeurs d'une barre ; la transition CSS fait glisser les parts. */
function setBar(bar, volume, parts, delay = 0) {
  for (const part of bar.querySelectorAll(".st-part:not(.free)")) {
    part.style.transitionDelay = `${delay}ms`;
    part.style.width = `${(parts[part.dataset.part] / Math.max(1, volume.total)) * 100}%`;
  }
  bar.querySelector(".reclaim").hidden = !parts.reclaim;
}

function legendHtml(withReclaim) {
  return ["used", ...(withReclaim ? ["reclaim"] : []), "free"]
    .map((part) => `<span data-part="${part}"><i class="st-swatch-${part}"></i>${PART_LABELS[part]}</span>`).join("");
}

/* Survol : la part ressort dans toutes les barres et dans la légende. */
function bindPartHighlight(vols, legend) {
  const highlight = (part) => {
    vols.classList.toggle("focus", Boolean(part));
    for (const el of [...vols.querySelectorAll(".st-part"), ...legend.querySelectorAll("span[data-part]")]) {
      el.classList.toggle("hl", el.dataset.part === part);
    }
  };
  vols.addEventListener("pointerover", (event) => highlight(event.target.closest(".st-part")?.dataset.part));
  vols.addEventListener("pointerleave", () => highlight(null));
  legend.addEventListener("pointerover", (event) => highlight(event.target.closest("span[data-part]")?.dataset.part));
  legend.addEventListener("pointerleave", () => highlight(null));
}

function partTip(volume, parts, part) {
  const value = parts[part];
  return `<div class="tooltip-title">${PART_LABELS[part]}</div><div class="tooltip-row"><b>${bytes(value)}</b><span>${percent((value / Math.max(1, volume.total)) * 100)} de ${T.escape(volume.root.slice(0, 2))}</span></div>`;
}

function progressText(state) {
  return `${countOf(state.files || 0, "fichier mesuré", "fichiers mesurés")}, ${bytes(state.bytes || 0)}`;
}

function progressHtml(title, state, action = "") {
  return `
    <div class="st-progress">
      ${T.orb("searching", 28)}
      <div class="st-min">
        <div class="st-progress-title" title="${T.escape(title)}">${T.escape(title)}</div>
        <div class="st-progress-sub" data-progress>${progressText(state)}</div>
      </div>
      ${action || "<span></span>"}
    </div>
    <div class="st-sweep" aria-hidden="true"></div>`;
}

function emptyHtml(icon, text) {
  return `<div class="empty">${T.icon(icon, 26)}<span>${text}</span></div>`;
}

/* Case à cocher dont la coche se trace. */
function checkbox(attributes) {
  return `<label class="st-check"><input type="checkbox" ${attributes} /><span class="box"><svg viewBox="0 0 12 12" aria-hidden="true"><path class="tick" d="M2.5 6.4l2.4 2.4 4.6-5.3"/><path class="dash" d="M3 6h6"/></svg></span></label>`;
}

/* Pendant une boîte de dialogue ou un menu, la page ne se redessine pas. */
function interacting() {
  return Boolean(document.querySelector(".backdrop, .popover"));
}

async function reveal(request, path) {
  try {
    await request("reveal", { path });
  } catch (error) {
    T.toast(sentence(error.message), "error");
  }
}

/* Les erreurs d'un événement ne doivent pas rester silencieuses. */
function safely(fn) {
  return (...args) => Promise.resolve(fn(...args)).catch((error) => console.error(error));
}

const samePath = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();

