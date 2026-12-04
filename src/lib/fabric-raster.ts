import type { Project } from './model';
import {
  courseDrift, fabricLevel, joinCoverage, joinFeather, loopJoin, sampleWool,
  waleDrift, woolColorOffset, woolPalettes, type Relief,
} from './wool.ts';
export type { Relief } from './wool.ts';

export interface FabricRaster {
  width: number;
  height: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
  message: string;
}

/** Device pixels in the full, virtual swatch at the requested stitch width. */
export interface SwatchWindow {
  left: number;
  top: number;
  width: number;
  height: number;
  stitchPixels: number;
}

const TAU = 2 * Math.PI;

function shaping(project: Project) {
  if (project.shape === 'flat') return null;
  const rows = Array.from({ length: project.height }, (_, y) =>
    project.cells.slice(y * project.width, (y + 1) * project.width).filter(Boolean),
  );
  const counts = rows.map((row) => row.length);
  const increasing = counts.some((n, i) => i > 0 && n > counts[i - 1]);
  const decreasing = counts.some((n, i) => i > 0 && n < counts[i - 1]);
  if (increasing && decreasing)
    return {
      flat: true as const,
      message: 'Mixed increases and decreases. Showing the flat swatch.',
    };
  const first = counts[0],
    last = counts[counts.length - 1];
  const depth = (project.height * project.gaugeStitches) / project.gaugeRows;
  const difference = Math.abs(last - first);
  const ideal = difference ? (TAU * depth) / difference : Infinity;
  const minRepeats = Math.max(1, Math.ceil(ideal * 0.85));
  const maxRepeats = Math.max(minRepeats, Math.floor(ideal * 1.15));
  const closes =
    project.shape === 'circle' && project.repeatX >= minRepeats && project.repeatX <= maxRepeats;
  const angle = closes
    ? TAU
    : Math.min(Math.max(0.42, (difference * project.repeatX) / depth), TAU * 0.86);
  const inner = (Math.min(first, last) * project.repeatX) / angle;
  const outer = inner + depth;
  const halfWidth = outer * Math.sin(Math.min(angle / 2, Math.PI / 2));
  const minY = Math.min(inner * Math.cos(angle / 2), outer * Math.cos(angle / 2));
  let message = '';
  if (project.shape === 'circle' && !closes) {
    message = difference
      ? 'Showing an arc. Closing this ring needs ' +
        minRepeats +
        '–' +
        maxRepeats +
        ' stitch repeats.'
      : 'Showing an arc. Add increase or decrease rows to close a ring.';
  }
  if (project.repeatY > 1) message += (message ? ' ' : '') + 'Shaped previews use one row repeat.';
  return {
    flat: false as const,
    message,
    angle,
    inner,
    outer,
    halfWidth,
    minY,
    depth,
    rows,
    outward: last >= first,
  };
}

/** Count the rows and stitches actually present in the rendered fabric. */
export function swatchMeasurements(project: Project) {
  const shape = shaping(project);
  if (!shape || shape.flat) {
    const stitches = project.width * project.repeatX;
    return { flat: true, minStitches: stitches, maxStitches: stitches, rows: project.height * project.repeatY };
  }
  const counts = shape.rows.map(row => row.length * project.repeatX);
  return {
    flat: false, minStitches: Math.min(...counts), maxStitches: Math.max(...counts), rows: project.height,
  };
}

export function rasterizeSwatch(
  project: Project,
  relief: Relief,
  maxDimension: number,
  viewport?: SwatchWindow,
): FabricRaster {
  const shape = shaping(project);
  const curve = shape && !shape.flat ? shape : null;
  const columns = project.width * project.repeatX;
  const rows = project.height * project.repeatY;
  const aspect = project.gaugeStitches / project.gaugeRows;
  const worldW = curve ? 2 * curve.halfWidth : columns + 0.42;
  const worldH = curve ? curve.outer - curve.minY : (rows + 1) * aspect;
  const scale = viewport?.stitchPixels ?? Math.min(maxDimension / worldW, maxDimension / worldH);
  const fullWidth = Math.max(1, Math.ceil(worldW * scale));
  const fullHeight = Math.max(1, Math.ceil(worldH * scale));
  const left = Math.max(0, Math.min(fullWidth - 1, Math.floor(viewport?.left ?? 0)));
  const top = Math.max(0, Math.min(fullHeight - 1, Math.floor(viewport?.top ?? 0)));
  const width = Math.max(1, Math.min(fullWidth - left, Math.ceil(viewport?.width ?? fullWidth)));
  const height = Math.max(1, Math.min(fullHeight - top, Math.ceil(viewport?.height ?? fullHeight)));
  const pixels = new Uint8ClampedArray(width * height * 4);
  const palettes = woolPalettes(project);
  const material = fabricLevel(relief, scale, scale * aspect);
  const acrossPixel = 1 / scale, alongPixel = 1 / (scale * aspect);
  const feather = joinFeather(scale, scale * aspect);
  const adjacent = { x: 0, y: 0 };
  const looseX = Float32Array.from(
    { length: height },
    (_, i) => waleDrift((i + top) / scale),
  );
  const looseY = Float32Array.from(
    { length: width },
    (_, i) => courseDrift((i + left) / scale),
  );
  const reverse = project.direction === 'top-down';
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let u: number, v: number;
      let yarnRow: number[] | undefined;
      if (curve) {
        const dx = (left + x + 0.5) / scale - curve.halfWidth,
          dy = curve.outer - (top + y + 0.5) / scale;
        const radial = Math.hypot(dx, dy);
        if (radial < curve.inner || radial >= curve.outer) continue;
        const angle = Math.atan2(dx, dy) / curve.angle + 0.5;
        if (angle < 0 || angle >= 1) continue;
        const position = (radial - curve.inner) / curve.depth;
        v = (curve.outward ? position : 1 - position) * project.height;
        yarnRow = curve.rows[Math.min(project.height - 1, Math.floor(v))];
        u = angle * yarnRow.length * project.repeatX;
      } else {
        u = (left + x + 0.5) / scale - 0.21 + looseX[y];
        v = (top + y + 0.5) / (scale * aspect) - 0.2 + looseY[x];
        if (u < -acrossPixel || u > columns + acrossPixel) continue;
      }
      const col = Math.min(curve ? Infinity : columns - 1, Math.max(0, Math.floor(u)));
      const inside = Math.min(1, Math.max(0, u - col));
      const join = loopJoin(inside, reverse);
      const course = curve ? v : v - join;
      const row = Math.min((curve ? project.height : rows) - 1, Math.max(0, Math.floor(course)));
      const id = yarnRow
        ? yarnRow[col % yarnRow.length]
        : project.cells[(row % project.height) * project.width + (col % project.width)];
      const shade = palettes[id];
      if (!shade) continue;
      const fiber = sampleWool(material, u, reverse ? -v : v, col, row);
      const dye = fiber >>> 8, light = fiber & 255;
      let alpha = 1, illumination = light;
      if (!curve && (col === 0 || col === columns - 1 || row === 0 || row === rows - 1)) {
        // Exposed terminal loops round over at the tips and curl at the sides.
        // A small, fiber-dependent coverage ramp gives their outlines a nap.
        const crown = 0.23 * (1 - loopJoin(inside, false) / 0.62);
        const heel = 0.31 * loopJoin(inside, false) / 0.62;
        const upper = reverse ? 0.31 - heel : crown;
        const lower = rows + (reverse ? 0.23 - crown : heel);
        const nap = (dye / 255 - 0.5) * 0.065;
        const side = 0.024 + 0.042 * Math.cos(TAU * v);
        const sideDistance = Math.min(u, columns - u) - side + nap;
        const endDistance = Math.min(v - upper, lower - v) + nap;
        const widthX = 0.047 + acrossPixel * 0.82, widthY = 0.052 + alongPixel * 0.82;
        alpha = Math.max(0, Math.min(1, 0.5 + sideDistance / widthX, 0.5 + endDistance / widthY));
        if (!alpha) continue;
        const depth = Math.min(1, Math.max(0, Math.min(sideDistance, endDistance) / 0.29));
        illumination -= 17 * (1 - depth) * (1 - depth);
      }
      const sample = woolColorOffset(illumination, dye), target = (y * width + x) * 4;
      let neighbor: Uint8ClampedArray | undefined;
      let mix = 0;
      if (!curve) {
        const coverage = joinCoverage(inside, course, feather, adjacent);
        if (coverage) {
          const nextCol = col + adjacent.x;
          const nextRow = adjacent.y ? Math.floor(course) + adjacent.y : row;
          if (nextCol >= 0 && nextCol < columns && nextRow >= 0 && nextRow < rows) {
            const otherId = project.cells[(nextRow % project.height) * project.width + nextCol % project.width];
            mix = coverage;
            neighbor = palettes[otherId];
            if (!neighbor) alpha *= 1 - mix;
          }
        }
      }
      for (let channel = 0; channel < 3; channel++) {
        const yarnColor = shade[sample + channel];
        pixels[target + channel] = neighbor
          ? yarnColor + mix * (neighbor[sample + channel] - yarnColor)
          : yarnColor;
      }
      pixels[target + 3] = 255 * alpha;
    }
  }
  return { width, height, pixels, message: shape?.message || '' };
}
