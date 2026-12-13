/* --- Processeur : la courbe ------------------------------------------- */

/*
  Les points viennent de la moitié Rust (`cpuHistory` de « processes ») :
  la surveillance de fond en ajoute un toutes les 10 secondes, la page un
  toutes les 2 secondes. La page s'ouvre donc sur une courbe déjà tracée.
*/
const CPU_PERIOD = 2000;
const CPU_SPAN = 40;
let cpuSamples = [];

function readCpu(processes) {
  cpuSamples = (processes.cpuHistory || []).map(([at, value]) => ({ at, value }));
}

/*
  Trace la courbe. Le point le plus récent entre par la droite pendant une
  période : la tête de la courbe reste au bord et glisse d'une valeur à la
  suivante, au lieu de sauter.
*/
function drawSpark(svg, now) {
  const width = svg.clientWidth;
  const height = svg.clientHeight;
  if (!width || !height || !cpuSamples.length) return;
  const right = width - 6;
  const dx = right / (CPU_SPAN - 1);
  const last = cpuSamples[cpuSamples.length - 1];
  const progress = Math.min(1, (now - last.at) / CPU_PERIOD);
  const y = (value) => height - 8 - (Math.min(100, value) / 100) * (height - 16);
  const xs = cpuSamples.map((sample) => right - ((last.at - sample.at) / CPU_PERIOD + progress - 1) * dx);
  let points = cpuSamples.map((sample, index) => [xs[index], y(sample.value)]);
  // La tête : là où la courbe croise le bord droit.
  let head = points[points.length - 1];
  if (points.length > 1) {
    const a = points[points.length - 2];
    const b = points[points.length - 1];
    const t = b[0] === a[0] ? 1 : Math.max(0, Math.min(1, (right - a[0]) / (b[0] - a[0])));
    head = [right, a[1] + (b[1] - a[1]) * t];
    points = [...points.slice(0, -1), head];
  } else {
    head = [right, points[0][1]];
    points = [[right - dx, head[1]], head];
  }
  let path = `M${points[0][0]} ${points[0][1]}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] || points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] || p2;
    path += `C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
  }
  svg.querySelector(".line").setAttribute("d", path);
  svg.querySelector(".area").setAttribute("d", `${path}L${head[0]} ${height}L${points[0][0]} ${height}Z`);
  svg.querySelector(".head").setAttribute("cx", head[0]);
  svg.querySelector(".head").setAttribute("cy", head[1]);
  const middle = y(50);
  svg.querySelector(".grid").setAttribute("y1", middle);
  svg.querySelector(".grid").setAttribute("y2", middle);
}

