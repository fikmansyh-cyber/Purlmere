import type { Project } from './model';
import { lookupYarnFibers } from './yarn-catalog.ts';

export interface Relief {
  width: number;
  height: number;
  values: Uint8Array;
}

interface MaterialLevel extends Relief {
  dye: Uint8Array;
}

const levels = new WeakMap<Relief, MaterialLevel[]>();
const palettes = new Map<string, Uint8ClampedArray>();
const dyeSteps = 9;
const rampSize = 256 * 3;

function hash(x: number, y: number) {
  let h = Math.imul(x + 19, 0x1b873593) ^ Math.imul(y + 71, 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

function noise(x: number, y: number) {
  const col = Math.floor(x), row = Math.floor(y);
  const u = x - col, v = y - row;
  const a = hash(col, row) & 255, b = hash(col + 1, row) & 255;
  const c = hash(col, row + 1) & 255, d = hash(col + 1, row + 1) & 255;
  return (a + u * (b - a)) * (1 - v) + (c + u * (d - c)) * v;
}

function buildPyramid(relief: Relief) {
  const { width, height } = relief;
  const dye = new Uint8Array(width * height);
  // Dye travels along a length of staple. Stretch two bands of noise in
  // the direction of the arm so heather fibers retain their color along it.
  for (let y = 0; y < height; y++) {
    const v = (4 * y) / height;
    for (let x = 0; x < width; x++) {
      const u = (4 * x) / width;
      const bend = (u % 1 < 0.5 ? -1 : 1) * 0.31 * (v % 1);
      const fine = noise((u + bend) * 52, v * 3);
      const staple = noise((u + bend) * 17, v * 1.6);
      dye[y * width + x] = fine * 0.46 + staple * 0.54;
    }
  }
  const result: MaterialLevel[] = [{ ...relief, dye }];
  let previous = result[0];
  while (previous.width >= 8 && previous.height >= 8) {
    const w = Math.floor(previous.width / 2), h = Math.floor(previous.height / 2);
    const values = new Uint8Array(w * h), colors = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = 2 * y * previous.width + 2 * x, j = i + previous.width;
        values[y * w + x] =
          (previous.values[i] + previous.values[i + 1] + previous.values[j] + previous.values[j + 1] + 2) >> 2;
        colors[y * w + x] =
          (previous.dye[i] + previous.dye[i + 1] + previous.dye[j] + previous.dye[j + 1] + 2) >> 2;
      }
    }
    previous = { width: w, height: h, values, dye: colors };
    result.push(previous);
  }
  return result;
}

export function fabricLevel(relief: Relief, stitchWidth: number, rowHeight: number) {
  let pyramid = levels.get(relief);
  if (!pyramid) {
    pyramid = buildPyramid(relief);
    levels.set(relief, pyramid);
  }
  const footprint = Math.max(1, relief.width / (4 * stitchWidth), relief.height / (4 * rowHeight));
  return pyramid[Math.min(pyramid.length - 1, Math.floor(Math.log2(footprint)))];
}

function rgb(hex: string) {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

// All dye variants share a measured center. Shadows retain more light in the
// dye's strongest channel, while highlights use the remaining sRGB headroom.
// This keeps saturated wool rich in its creases and pale colors out of clipping.
function yarnPalette(hex: string) {
  const key = hex.toLowerCase();
  const cached = palettes.get(key);
  if (cached) return cached;
  const center = rgb(hex), fibers = lookupYarnFibers(hex);
  const ends = fibers ? fibers.map(rgb) : [center, center];
  const ramp = new Uint8ClampedArray(dyeSteps * rampSize);
  for (let d = 0; d < dyeSteps; d++) {
    const depth = (d - 4) / 4;
    const endpoint = ends[depth < 0 ? 0 : 1];
    const channels = center.map((value, c) => value + Math.abs(depth) * (endpoint[c] - value));
    const lowest = Math.min(...channels);
    for (let light = 0; light < 256; light++) {
      const shadow = Math.max(0, 176 - light) / 176;
      const highlight = Math.max(0, light - 176) / 79;
      for (let c = 0; c < 3; c++) {
        const value = channels[c];
        const reflectance = value / 255;
        const shadeDepth = 0.58 * value * (0.5 + 4.5 * reflectance * (1 - reflectance));
        const fiberLight = (0.085 + 0.52 * Math.sqrt(reflectance)) * (255 - value);
        const dyeResponse = 1 - Math.min(0.6, (value - lowest) * 0.005);
        ramp[d * rampSize + light * 3 + c] = value + dyeResponse * (fiberLight * highlight - shadeDepth * shadow);
      }
    }
  }
  if (palettes.size >= 128) palettes.delete(palettes.keys().next().value!);
  palettes.set(key, ramp);
  return ramp;
}

export function woolPalettes(project: Project) {
  const result: Record<number, Uint8ClampedArray> = {};
  for (const yarn of project.yarns) result[yarn.id] = yarnPalette(yarn.color);
  return result;
}

export function woolColorOffset(light: number, dye: number) {
  return Math.min(8, Math.round(dye / 32)) * rampSize + 3 * Math.min(255, Math.max(0, Math.round(light)));
}

// The darkest parts of the relief lie at the join between two courses. The
// curved join passes through the center of a V roughly three fifths of a row
// lower than it does between two columns.
const joins = Float32Array.from({ length: 257 }, (_, i) => {
  const x = Math.abs((i - 128) / 128);
  return 0.62 * (1 - x * x * (3 - 2 * x));
});
export function loopJoin(fraction: number, reverse: boolean) {
  const height = joins[Math.min(256, Math.max(0, Math.round(fraction * 256)))];
  return reverse ? 0.62 - height : height;
}

// Offsets in stitch space follow the same slight variation in yarn tension
// on the flat sample and on the curved panels of a garment.
export function waleDrift(y: number) {
  return Math.sin(y * .89) * .037 + Math.sin(y * 2.6) * .022;
}

export function courseDrift(x: number) {
  return Math.sin(x * .85) * .055 + Math.sin(x * .32) * .09;
}

export function ribWale(u: number, amount: number) {
  return u - .075 * amount * Math.sin(Math.PI * (u - .5));
}

export function joinFeather(stitchPixels: number, rowPixels: number) {
  return { x: Math.min(.17, .031 + .5 / stitchPixels), y: Math.min(.19, .038 + .5 / rowPixels) };
}

/** Find the one neighboring loop that meets this yarn at the nearest boundary. */
export function joinCoverage(
  inside: number, course: number, feather: { x: number; y: number },
  neighbor: { x: number; y: number },
) {
  const across = Math.min(inside, 1 - inside) / feather.x;
  const along = Math.abs(course - Math.round(course)) / feather.y;
  const distance = Math.min(across, along);
  if (distance >= 1) return 0;
  neighbor.x = across < along ? (inside < .5 ? -1 : 1) : 0;
  neighbor.y = across < along ? 0 : (course - Math.floor(course) < .5 ? -1 : 1);
  return .5 * (1 - distance);
}

// Packed return value keeps the preview's inner loop allocation-free.
export function sampleWool(level: MaterialLevel, u: number, v: number, col: number, row: number) {
  const variant = hash(col, row);
  const sx = (u + (variant & 3)) * (level.width / 4);
  const sy = (v + ((variant >>> 2) & 3)) * (level.height / 4);
  const tx = Math.floor(sx), ty = Math.floor(sy);
  const ax = ((tx % level.width) + level.width) % level.width;
  const ay = ((ty % level.height) + level.height) % level.height;
  const bx = (ax + 1) % level.width;
  const top = ay * level.width, bottom = ((ay + 1) % level.height) * level.width;
  const dx = sx - tx, dy = sy - ty;
  const a = (1 - dx) * (1 - dy), b = dx * (1 - dy), c = (1 - dx) * dy, d = dx * dy;
  const { values, dye } = level;
  const light = a * values[top + ax] + b * values[top + bx] + c * values[bottom + ax] + d * values[bottom + bx];
  const tint = a * dye[top + ax] + b * dye[top + bx] + c * dye[bottom + ax] + d * dye[bottom + bx];
  return (Math.round(tint) << 8) | Math.round(light);
}
