import { makeProject, MAX_CHART_SIZE, type Project } from './model.ts';
import { yarnCatalog, type CatalogYarn, type YarnCollection } from './yarn-catalog.ts';

type Lab = [number, number, number];
type Sample = { lab: Lab; count: number; key: number };
export type PhotoLine = Exclude<YarnCollection, 'studio'>;
export type PhotoPattern = {
  width: number;
  height: number;
  cells: number[];
  shades: CatalogYarn[];
};

// A stitch is wider than a course is tall at most stockinette gauges. Correcting
// the raster's row count preserves the picture's proportions in the knitted cloth.
export function photoDimensions(
  imageWidth: number,
  imageHeight: number,
  columns: number,
  stitches: number,
  rows: number,
) {
  const ratio = ((imageHeight / imageWidth) * rows) / stitches;
  const width = Math.max(
    1,
    Math.min(MAX_CHART_SIZE, Math.floor(MAX_CHART_SIZE / ratio), Math.round(columns)),
  );
  return { width, height: Math.max(1, Math.min(MAX_CHART_SIZE, Math.round(width * ratio))) };
}

const linear = Array.from({ length: 256 }, (_, n) => {
  const c = n / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

function toLab(red: number, green: number, blue: number): Lab {
  const r = linear[Math.round(red)],
    g = linear[Math.round(green)],
    b = linear[Math.round(blue)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const millShades = yarnCatalog
  .filter((y) => y.collection !== 'studio')
  .map((shade) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(shade.color.slice(i, i + 2), 16));
    return { shade, lab: toLab(r, g, b) };
  });

function distance(a: Lab, b: Lab) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function cluster(samples: Sample[]) {
  const mean: Lab = [0, 0, 0],
    variance: Lab = [0, 0, 0];
  let weight = 0;
  for (const { count, lab } of samples) {
    weight += count;
    for (let i = 0; i < 3; i++) mean[i] += count * lab[i];
  }
  for (let i = 0; i < 3; i++) mean[i] /= weight;
  for (const { count, lab } of samples) {
    for (let i = 0; i < 3; i++) variance[i] += count * (lab[i] - mean[i]) ** 2;
  }
  const spread = Math.max(...variance);
  return { samples, weight, mean, spread, axis: variance.indexOf(spread) };
}

function nearest<T extends { lab: Lab }>(items: T[], lab: Lab): T {
  let best = items[0],
    score = Infinity;
  for (const item of items) {
    const d = distance(lab, item.lab);
    if (d < score) {
      score = d;
      best = item;
    }
  }
  return best;
}

export function matchPhotoYarns(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  count: number,
  line: PhotoLine,
): PhotoPattern {
  const histogram = new Map<number, { count: number; r: number; g: number; b: number }>();
  const keys = new Int32Array(width * height).fill(-1);
  for (let i = 0; i < keys.length; i++) {
    const p = i * 4;
    if (rgba[p + 3] < 128) continue;
    const r = rgba[p],
      g = rgba[p + 1],
      b = rgba[p + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    keys[i] = key;
    const sample = histogram.get(key);
    if (sample) {
      sample.count++;
      sample.r += r;
      sample.g += g;
      sample.b += b;
    } else histogram.set(key, { count: 1, r, g, b });
  }
  if (!histogram.size) return { width, height, cells: Array(width * height).fill(0), shades: [] };
  const samples = [...histogram].map(([key, c]) => ({
    key,
    count: c.count,
    lab: toLab(c.r / c.count, c.g / c.count, c.b / c.count),
  }));
  const groups = [cluster(samples)];
  while (groups.length < count) {
    groups.sort((a, b) => b.spread - a.spread);
    const { spread, weight, samples: group, axis } = groups[0];
    if (group.length < 2 || spread < 1e-12) break;
    group.sort((a, b) => a.lab[axis] - b.lab[axis]);
    let cut = 0,
      cumulative = 0;
    do {
      cumulative += group[cut++].count;
    } while (cut < group.length - 1 && cumulative < weight / 2);
    groups.splice(0, 1, cluster(group.slice(0, cut)), cluster(group.slice(cut)));
  }
  const available = millShades.filter((x) => x.shade.collection === line);
  // The ground yarn controls the unpatterned part of the garment. Give the
  // dominant sampled tone the first slot; merge any coincident mill matches.
  const selected = [
    ...new Set(
      groups.sort((a, b) => b.weight - a.weight).map((group) => nearest(available, group.mean)),
    ),
  ];
  const slots = new Map(
    samples.map((sample) => [sample.key, selected.indexOf(nearest(selected, sample.lab)) + 1]),
  );
  const rawCells = Array.from(keys, (k) => slots.get(k) ?? 0);
  const usage = selected.map(() => 0);
  for (const id of rawCells) if (id) usage[id - 1]++;
  const order = selected
    .map((_, i) => i)
    .filter((i) => usage[i])
    .sort((a, b) => usage[b] - usage[a]);
  const remap = new Map(order.map((i, position) => [i + 1, position + 1]));
  return {
    width,
    height,
    cells: rawCells.map((id) => remap.get(id) ?? 0),
    shades: order.map((i) => selected[i].shade),
  };
}

export function makePhotoProject(
  name: string,
  pattern: PhotoPattern,
  shades: CatalogYarn[],
  gaugeStitches: number,
  gaugeRows: number,
): Project {
  const unique = [...new Map(shades.map((shade) => [shade.name, shade])).values()];
  const ids = new Map(unique.map((shade, i) => [shade.name, i + 1]));
  return {
    ...makeProject('blank'),
    name: name.trim().slice(0, 100) || 'Photo chart',
    width: pattern.width,
    height: pattern.height,
    gaugeRows,
    gaugeStitches,
    cells: pattern.cells.map((id) => (id ? ids.get(shades[id - 1].name)! : 0)),
    yarns: unique.map((shade, i) => ({
      id: i + 1,
      symbol: String.fromCharCode(65 + i),
      name: shade.name,
      color: shade.color,
    })),
    nextYarnId: unique.length + 1,
  };
}
