import { garmentPlacement, ribbingYarn, type Project } from './model.ts';
import { constructionMetrics, makeAllOverLayout, makeYokeLayout, type AllOverCoordinate } from './garment-layout.ts';
import { sampleGarmentPlate, type GarmentRegion, type GarmentPlate } from './garment-window.ts';
import type { FabricRaster, Relief } from './fabric-raster.ts';
import {
  courseDrift, fabricLevel, joinCoverage, joinFeather, loopJoin, ribWale, sampleWool,
  waleDrift, woolColorOffset, woolPalettes,
} from './wool.ts';

export type SweaterSide = 'front' | 'back';

// Cross sections of the two registered flat lays, measured in a 540-unit
// square. Sleeve axes tilt toward the cuffs; the yoke and ribbing stay plain.
type Panel = { sections: number[][]; tilt: number; hemOffset: number };
const torso: Panel = {
  sections: [
    [148, 159, 381], [180, 144, 391], [220, 130, 399], [260, 123, 404],
    [310, 120, 408], [365, 121, 410], [397, 124, 408], [419, 128, 405],
  ],
  tilt: 0, hemOffset: 0,
};
const leftSleeve: Panel = {
  sections: [
    [119, 119, 171], [148, 103, 159], [180, 86, 144], [220, 69, 130],
    [260, 54, 123], [310, 37, 120], [365, 20, 105], [397, 14, 91], [438, 16, 70],
  ],
  tilt: 0.28, hemOffset: 12,
};
const rightSleeve: Panel = {
  sections: [
    [119, 369, 419], [148, 381, 437], [180, 391, 452], [220, 399, 469],
    [260, 404, 486], [310, 408, 505], [365, 433, 522], [397, 447, 525], [438, 469, 522],
  ],
  tilt: -0.29, hemOffset: 13,
};

export function luminance(data: Uint8ClampedArray, at: number) {
  return 0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2];
}

// The neutral flat lays have different exposures. Their broad illuminated
// midtones measure 185 and 189; at these values the dyed yarn retains the
// swatch's color. Creases and raised shoulders modulate the whole yarn,
// including saturated channels whose fiber highlights are intentionally small.
function plateExposure(midtone: number) {
  return Float32Array.from({ length: 256 }, (_, light) =>
    Math.max(.43, Math.min(1.28, Math.pow(light / midtone, 3.1))),
  );
}
const studioLight = { front: plateExposure(185), back: plateExposure(189) };

// Folded cloth receives indirect light from the wool facing it. Estimate
// that fill from the actual yarn proportions in the repeat, in linear light.
function scatteredWoolLight(project: Project, colors: ReturnType<typeof woolPalettes>) {
  const ground = project.yarns[0]?.id;
  const usage = new Map<number, number>();
  for (const cell of project.cells) {
    const id = colors[cell] ? cell : ground;
    usage.set(id, (usage.get(id) ?? 0) + 1);
  }
  const room = [0, 0, 0], surface = new Map<Uint8ClampedArray, number>();
  const neutral = woolColorOffset(176, 128);
  for (const yarn of project.yarns) {
    const palette = colors[yarn.id];
    const rgb = Array.from(palette.subarray(neutral, neutral + 3), c => (c / 255) ** 2.2);
    const weight = (usage.get(yarn.id) ?? 0) / Math.max(1, project.cells.length);
    for (let i = 0; i < 3; i++) room[i] += weight * rgb[i];
    surface.set(palette, .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]);
  }
  const average = .2126 * room[0] + .7152 * room[1] + .0722 * room[2];
  return { surface, fill: room.map(channel => .035 + .65 * (.80 * average + .20 * channel)) };
}

function panelLight(panel: 'body' | 'sleeve' | 'neck', across: number) {
  if (panel === 'neck') return 1;
  // Soft light from camera left falls off across the rounder sleeve and just
  // around the edges of the flattened body. The same normals follow the cutout.
  const x = Math.max(-1, Math.min(1, across));
  const x2 = x * x;
  const normal = Math.sqrt(1 - (panel === 'sleeve' ? x2 : x2 * x2));
  return panel === 'sleeve' ? .66 + .37 * normal - .065 * x : .78 + .23 * normal - .027 * x;
}

/** Draw a small window at the stitch density of a much larger virtual sweater. */
export function rasterizeAllOverWindow(
  project: Project, side: SweaterSide, plate: GarmentPlate, relief: Relief,
  region: GarmentRegion, width: number, height: number,
): FabricRaster {
  if (garmentPlacement(project) !== 'all-over') throw new Error('This detail requires all-over knitting.');
  const fullWidth = width / region.width, fullHeight = height / region.height;
  const sampled = sampleGarmentPlate(plate, region, width, height);
  const pixels = renderGarmentPixels(project, side, fullWidth, sampled, relief, {
    left: region.x * fullWidth, top: region.y * fullHeight, width, height, fullHeight,
  });
  return { pixels, width, height, message: '' };
}

/** Used for live previews and the corresponding static garment covers. */
export function renderGarmentPixels(project: Project, side: SweaterSide, size: number,
  { pixels: source, mask, diffuse }: GarmentPlate, relief: Relief,
  window?: { left: number; top: number; width: number; height: number; fullHeight: number }) {
  const image = new Uint8ClampedArray(source.data);
  const scale = size / 540;
  const scaleY = window ? window.fullHeight / 540 : scale;
  const { rowSize, rows, stitchWidth, hemRows, echoRows } = constructionMetrics(project);
  const halfBody = project.garment.bodyStitches / 2;
  const start = side === 'back' ? halfBody : 0;
  const colors = woolPalettes(project);
  const material = fabricLevel(relief, stitchWidth * scale, rowSize * scaleY);
  const photoLight = studioLight[side];
  const fitPhotoDetail = Math.max(0, Math.min(1, (10 - stitchWidth * scale) / 8));
  const ground = colors[project.yarns[0]?.id];
  const placement = garmentPlacement(project);
  const bounce = placement === 'all-over' ? scatteredWoolLight(project, colors) : null;
  // Barth's full-length exposure is cooler and darker than the close-up from
  // which the yarns were sampled. Compare the same wool under that lighting.
  const exposure = project.specimen === 'selburose' && placement !== 'all-over'
    ? [0.76, 0.81, 0.81] : [1, 1, 1];
  // The ground yarn dyes the whole sweater. The original lighting, neck,
  // sleeves and ribbing come through the same relief treatment as the band.
  if (ground && placement !== 'all-over') {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const at = i * 4,
        alpha = mask[i] / 255;
      const brightness = luminance(source.data, at);
      const dye = 128 + 2.4 * (brightness - diffuse[i]);
      const shade = woolColorOffset(brightness * 0.95, Math.max(0, Math.min(255, dye)));
      for (let k = 0; k < 3; k++)
        image[at + k] = source.data[at + k] * (1 - alpha) + ground[shade + k] * exposure[k] * alpha;
    }
  }
  const reverse = project.direction === 'top-down';
  const featherX = Math.min(0.5, 0.11 + 0.55 / (stitchWidth * scale));
  const featherY = Math.min(0.5, 0.13 + 0.55 / (rowSize * scale));
  const join = joinFeather(stitchWidth * scale, rowSize * scaleY);
  const adjacent = { x: 0, y: 0 };
  const aspect = rowSize / stitchWidth;
  const wrap = (value: number, width: number) => ((value + project.garment.phase) % width + width) % width;
  type PickYarn = (column: number, row: number) => Uint8ClampedArray | undefined;
  function stitch(index: number, u: number, v: number, height: number | null, edge: number, yarn: PickYarn, weave = 0, light = 1) {
    const fullFabric = height === null;
    let ribShade = 0;
    let ribLight = 1;
    if (fullFabric) {
      const courseOffset = courseDrift(u);
      u += waleDrift(v * aspect);
      v += courseOffset;
      if (weave) {
        // The recessed wale occupies less space across a relaxed 1×1 rib.
        // The loop itself still carries the same photographed fiber as the swatch.
        const ribAngle = Math.PI * (u - .5);
        const recess = .5 - .5 * Math.cos(ribAngle);
        u = ribWale(u, weave);
        ribShade = weave * (4 - 22 * recess * recess);
        ribLight -= .15 * weave * recess * recess;
      }
    }
    const col = Math.floor(u), inside = u - col;
    const course = v - loopJoin(inside, reverse), row = Math.floor(course);
    if (height !== null && (row < 0 || row >= height)) return;
    const base = yarn(col, row);
    if (!base) return;
    const wool = sampleWool(material, u, reverse ? -v : v, col, row);
    // Keep the photographed gathers at viewing distance. On inspection the
    // projected yarn supplies the fine fiber detail at the chart's own gauge.
    const reliefWeight = .22 * fitPhotoDetail + .35 * weave;
    const detail = fullFabric && reliefWeight ? luminance(source.data, index * 4) - diffuse[index] : 0;
    const reliefLight = (wool & 255) - 176;
    const illumination = fullFabric ? 176 + reliefLight + ribShade + detail * reliefWeight
      : diffuse[index] * .95 + reliefLight * .70;
    const shade = woolColorOffset(illumination, wool >>> 8);
    const inRow = course - row;
    let mixX: number, mixY: number, across: Uint8ClampedArray, along: Uint8ClampedArray;
    if (fullFabric) {
      mixX = joinCoverage(inside, course, join, adjacent);
      across = (mixX && yarn(col + adjacent.x, row + adjacent.y)) || base;
      mixY = 0;
      along = base;
    } else {
      mixX = 0.5 * Math.max(0, 1 - Math.min(inside, 1 - inside) / featherX);
      mixY = 0.5 * Math.max(0, 1 - Math.min(inRow, 1 - inRow) / featherY);
      across = (mixX && yarn(col + (inside < 0.5 ? -1 : 1), row)) || base;
      along = (mixY && yarn(col, row + (inRow < 0.5 ? -1 : 1))) || base;
    }
    // A transparent window already carries the silhouette in its alpha channel.
    // Mixing with the photographed backdrop here would leave pale fringes on dark yarn.
    const coverage = Math.min(1, edge) * (window ? 1 : mask[index] / 255);
    // The original photograph resolves the gathers and rib ridges even at
    // fitting size. They cast small shadows across dark dye as well as ecru.
    // Fade the fine photo relief as the projected loops become legible.
    const fineLight = 1 + fitPhotoDetail * Math.max(-.13, Math.min(.10, detail * (.0022 + .0026 * weave)));
    const irradiance = fullFabric ? light * photoLight[diffuse[index]] * ribLight * fineLight : 1;
    const selfScatter = irradiance < 1 && bounce ? .32 * (bounce.surface.get(base) ?? 0) : 0;
    const at = index * 4;
    for (let c = 0; c < 3; c++) {
      const main = base[shade + c];
      const local = main + (across[shade + c] - main) * mixX + (along[shade + c] - main) * mixY;
      // Bright fibers scatter more of the incident and reflected light through
      // a fold. The surrounding dyes contribute a slight tint to the fill.
      const fill = bounce ? Math.min(.80, bounce.fill[c] + selfScatter) : 0;
      const reflected = irradiance <= 1 ? local * (irradiance + (1 - irradiance) * fill)
        : local + local * (irradiance - 1) * (1 - (local / 255) ** 2);
      image[at + c] += (reflected * exposure[c] - image[at + c]) * coverage;
    }
  }
  if (placement === 'all-over') {
    const atHeight = makeAllOverLayout(project, side);
    const point: AllOverCoordinate = {
      u: 0, v: 0, weave: 0, light: 1, panel: 'body', across: 0, trim: false, insideNeck: false,
    };
    const rib = ribbingYarn(project);
    const pick: PickYarn = (col, row) => {
      const y = ((row % project.height) + project.height) % project.height;
      return colors[project.cells[y * project.width + wrap(col, project.width)]] || ground;
    };
    const pickRib = rib ? () => colors[rib.id] : pick;
    const pickGround = () => ground;
    const width = window?.width ?? size, height = window?.height ?? size;
    const left = window?.left ?? 0, top = window?.top ?? 0;
    for (let y = 0; y < height; y++) {
      const projectPoint = atHeight((top + y + .5) / scaleY);
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        if (!mask[index]) continue;
        projectPoint((left + x + .5) / scale, point);
        point.light *= panelLight(point.panel, point.across);
        const yarn = point.trim ? (point.weave ? pickRib : pickGround) : pick;
        stitch(index, point.u, point.v, null, 1, yarn, point.weave, point.light);
      }
    }
    return image;
  }
  if (placement === 'yoke') {
    const yoke = makeYokeLayout(project, side);
    const point = { u: 0, v: 0, width: 0 };
    const pick: PickYarn = (col, row) => {
      if (row < 0 || row >= yoke.yokeRows) return ground;
      const course = yoke.chart[row % project.height];
      return colors[course[wrap(col, course.length)]] || ground;
    };
    for (let y = Math.floor(yoke.top * scale); y < Math.ceil(yoke.bottom * scale); y++) {
      for (let x = Math.floor(78 * scale); x < Math.ceil(463 * scale); x++) {
        const i = y * size + x;
        if (mask[i] && yoke.project((x + 0.5) / scale, (y + 0.5) / scale, point))
          stitch(i, point.u, point.v, yoke.yokeRows, 1, pick);
      }
    }
    if (!project.garment.echoTrim) return image;
  }
  const borders = placement === 'yoke' || placement === 'hem-cuffs';
  const bandHeight = placement === 'yoke' ? echoRows : borders ? hemRows : rows;
  const chartOffset = placement === 'yoke' ? project.height - echoRows : 0;
  const gap = borders ? 1 : project.garment.bandRow;
  const bottom = 416 - gap * rowSize, top = bottom - bandHeight * rowSize;
  const panels = placement === 'body' ? [torso] : [torso, leftSleeve, rightSleeve];
  const pick: PickYarn = (col, row) => {
    if (row < 0 || row >= bandHeight) return ground;
    return colors[project.cells[((row + chartOffset) % project.height) * project.width + wrap(col, project.width)]] || ground;
  };
  for (const panel of panels) {
    const { sections, tilt, hemOffset } = panel;
    const first = Math.max(sections[0][0], top + hemOffset - 15);
    const last = Math.min(sections[sections.length - 1][0], bottom + hemOffset + 16);
    let k = 0;
    for (let y = Math.ceil(first * scale); y < Math.floor(last * scale); y++) {
      const y0 = (y + 0.5) / scale;
      while (k < sections.length - 2 && y0 > sections[k + 1][0]) k++;
      const a = sections[k], b = sections[k + 1];
      const pos = (y0 - a[0]) / (b[0] - a[0]);
      const left = a[1] + (b[1] - a[1]) * pos;
      const right = a[2] + (b[2] - a[2]) * pos;
      const span = right - left;
      const panelStitches = tilt ? span / stitchWidth : halfBody;
      for (let x = Math.ceil(left * scale); x < Math.floor(right * scale); x++) {
        const index = y * size + x;
        if (!mask[index]) continue;
        const fraction = ((x + 0.5) / scale - left) / span;
        const drape = tilt ? (fraction - 0.5) * span * tilt :
          2 * Math.sin(Math.PI * fraction) + 1.1 * Math.sin(4 * Math.PI * fraction);
        const rowFloat = (y0 - top - hemOffset - drape) / rowSize;
        const around = fraction + 0.027 * Math.sin(2 * Math.PI * fraction);
        const horizontal = start + (tilt ? halfBody * 0.36 + (around - 0.5) * panelStitches : around * panelStitches);
        stitch(index, horizontal, rowFloat, bandHeight, Math.min(fraction, 1 - fraction) * span * scale, pick);
      }
    }
  }
  return image;
}
