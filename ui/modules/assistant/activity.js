/* --- Ce que fait l'assistant, lisible ----------------------------------- */

const appOf = (key) => T.escape(T.appName({ key, name: String(key || "").split("\\").pop() }));

function budgetLength(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours ? `${hours}${NB}h` : ""}${hours && rest ? " " : ""}${rest ? `${rest}${NB}min` : ""}`;
}

/* Les arguments d'une étape, sur une ligne (HTML échappé). */
function describe(entry) {
  const args = entry.arguments || {};
  switch (entry.tool) {
    case "set_budget":
      return `${appOf(args.app)}, ${budgetLength(args.minutes)} par jour`;
    case "delete_budget":
    case "extend_budget":
      return appOf(args.app);
    case "pause_tracking":
      return args.paused ? "suivi suspendu" : "suivi repris";
    case "stop_processes":
      return `${T.escape(args.app_name || "")}, ${(args.targets || []).length}${NB}processus`;
    case "find_app":
    case "list_processes":
      return args.query ? `«${NB}${T.escape(args.query)}${NB}»` : "";
    case "screen_time_day":
      return args.date ? T.escape(args.date) : "aujourd’hui";
    case "screen_time_range":
      return `${args.days}${NB}jours`;
    case "open_page":
      return T.escape(args.page || "");
    case "arrange_board":
      return `${(args.board || []).length}${NB}widgets`;
    default:
      return "";
  }
}

/* Ce que la carte de confirmation détaille : [terme, valeur HTML]. */
function facts(entry) {
  const args = entry.arguments || {};
  const sizes = { s: "S", m: "M", l: "L", w: "XL" };
  switch (entry.tool) {
    case "set_budget":
      return [
        ["Application", appOf(args.app)],
        ["Limite", `${budgetLength(args.minutes)} par jour`],
        ["Temps compté", args.metric === "open" ? "tant qu’elle est lancée" : "au premier plan"],
        ["À l’épuisement", args.action === "close" ? "fermer l’application" : "prévenir"],
      ];
    case "delete_budget":
    case "extend_budget":
      return [["Application", appOf(args.app)]];
    case "pause_tracking":
      return [["Suivi du temps d’écran", args.paused ? "suspendu jusqu’à sa reprise" : "repris"]];
    case "stop_processes": {
      const pids = (args.targets || []).map((target) => target.pid);
      return [
        ["Application", T.escape(args.app_name || "")],
        ["Processus", `${pids.length} (PID ${pids.slice(0, 8).join(", ")}${pids.length > 8 ? "…" : ""})`],
      ];
    }
    case "arrange_board":
      return [["Widgets", (args.board || []).map((item) => {
        const widget = T.widgets.get(item.widget);
        return `${T.escape(widget ? widget.title : item.widget)}${NB}(${sizes[item.size] || T.escape(item.size)})`;
      }).join(", ")]];
    default:
      return [];
  }
}

