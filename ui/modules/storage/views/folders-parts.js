/* --- Dossiers lourds : chemin, carte et choix du dossier --------------- */

/* Le fil d'Ariane, le placement des cases de la carte (squarify) et la
   fenêtre de choix du dossier, appelés par la vue Dossiers (folders.js). */

/* Le chemin découpé en étapes, de la racine de l'analyse au dossier vu. */
function crumbs(rootPath, path) {
  const steps = [rootPath];
  if (!path.toLowerCase().startsWith(rootPath.toLowerCase())) return steps;
  const rest = path.slice(rootPath.length).replace(/^\\/, "");
  let current = rootPath.replace(/\\$/, "");
  for (const part of rest.split("\\").filter(Boolean)) {
    current = `${current}\\${part}`;
    steps.push(current);
  }
  return steps;
}

function entryLabel(entry) {
  if (entry.kind !== "rest") return entry.name;
  return entry.count ? countOf(entry.count, "autre élément", "autres éléments") : "Le reste";
}

/* Découpe en cases presque carrées (« squarified »). */
function squarify(items, x, y, w, h) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  let rest = items.map((item) => ({ item, area: (item.value / total) * w * h }));
  const rects = [];
  const worst = (row, side) => {
    const sum = row.reduce((a, n) => a + n.area, 0);
    const max = Math.max(...row.map((n) => n.area));
    const min = Math.min(...row.map((n) => n.area));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    rest = rest.slice(i);
    const area = row.reduce((a, n) => a + n.area, 0);
    if (w >= h) {
      const cw = area / h;
      let cy = y;
      row.forEach((n) => { const nh = n.area / cw; rects.push({ item: n.item, x, y: cy, w: cw, h: nh }); cy += nh; });
      x += cw;
      w -= cw;
    } else {
      const rh = area / w;
      let cx = x;
      row.forEach((n) => { const nw = n.area / rh; rects.push({ item: n.item, x: cx, y, w: nw, h: rh }); cx += nw; });
      y += rh;
      h -= rh;
    }
  }
  return rects;
}

const GAP = 3;
const MIXES = [56, 47, 40, 34, 29, 25, 22];

function askFolder(done) {
  T.dialog({
    title: "Analyser un dossier",
    build(body) {
      body.innerHTML = `
        <div class="field" style="margin:0">
          <label class="field-label" for="explore-path">Dossier</label>
          <input class="input" id="explore-path" placeholder="C:\\Users" spellcheck="false" autocomplete="off" />
          <div class="field-hint">Collez son chemin depuis l’Explorateur.</div>
        </div>`;
    },
    actions: [
      { label: "Annuler", ghost: true },
      { spacer: true },
      {
        label: "Analyser",
        primary: true,
        run: async (close) => {
          const input = document.querySelector("#explore-path");
          const value = input.value.trim().replace(/^"|"$/g, "");
          if (!value) {
            input.classList.add("invalid");
            return;
          }
          if (await done(value)) close();
          else input.classList.add("invalid");
        },
      },
    ],
  });
}
