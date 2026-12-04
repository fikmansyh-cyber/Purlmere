import { garmentPlacement, type Project } from './model.ts';
import { constructionMetrics } from './garment-layout.ts';
import { rasterizeSwatch, type FabricRaster, type Relief, type SwatchWindow } from './fabric-raster.ts';
export type { SwatchWindow } from './fabric-raster.ts';
import { luminance, rasterizeAllOverWindow, renderGarmentPixels, type SweaterSide } from './garment-raster.ts';
import type { GarmentRegion, GarmentPlate } from './garment-window.ts';
import type { RasterRequest } from './fabric.worker';
export { renderGarmentPixels, type SweaterSide } from './garment-raster.ts';
export type { GarmentRegion, GarmentPlate } from './garment-window.ts';

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();
function loadImage(path: string) {
  let promise = imageCache.get(path);
  if (!promise) {
    promise = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => {
        imageCache.delete(path);
        reject(new Error('Could not load the material image.'));
      };
      image.src = path;
    });
    imageCache.set(path, promise);
  }
  return promise;
}

let reliefPromise: Promise<Relief> | undefined;
async function loadRelief() {
  return (reliefPromise ??= loadImage('/assets/wool-relief.webp')
    .then((image) => {
      const canvas = canvasOf(image.naturalWidth, image.naturalHeight);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const values = Uint8Array.from(
        { length: canvas.width * canvas.height },
        (_, i) => data[i * 4],
      );
      return { width: canvas.width, height: canvas.height, values };
    })
    .catch((error) => {
      reliefPromise = undefined;
      throw error;
    }));
}

let worker: Worker | null | undefined;
let nextJob = 0;
let sentRelief = false;
const sentPlates = new Set<SweaterSide>();
const pending = new Map<number, { resolve: (r: FabricRaster) => void; reject: () => void }>();
async function renderRaster(project: Project, relief: Relief, task: RasterRequest, plate?: GarmentPlate) {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./fabric.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const task = pending.get(data.id);
        if (data.error) task?.reject();
        else task?.resolve(data.result);
        pending.delete(data.id);
      };
      worker.onerror = () => {
        worker?.terminate();
        worker = null;
        pending.forEach((task) => task.reject());
        pending.clear();
      };
    } catch {
      worker = null;
    }
  }
  if (worker) {
    const current = worker;
    try {
      return await new Promise<FabricRaster>((resolve, reject) => {
        const id = ++nextJob;
        pending.set(id, { resolve, reject });
        try {
          current.postMessage({
            id,
            project: project.finishedPhoto ? { ...project, finishedPhoto: undefined } : project,
            task,
            relief: sentRelief ? undefined : relief,
            plate: task.kind === 'garment' && !sentPlates.has(task.side) ? plate : undefined,
          });
          sentRelief = true;
          if (task.kind === 'garment') sentPlates.add(task.side);
        } catch (error) {
          pending.delete(id);
          reject(error);
        }
      });
    } catch {
      /* Local rendering also works when worker use is restricted. */
    }
  }
  return task.kind === 'swatch'
    ? rasterizeSwatch(project, relief, task.maxDimension, task.viewport)
    : rasterizeAllOverWindow(project, task.side, plate!, relief, task.region, task.width, task.height);
}

export async function exportSwatchCanvas(
  project: Project,
  maxDimension = 1800,
  viewport?: SwatchWindow,
): Promise<HTMLCanvasElement> {
  const raster = await renderRaster(project, await loadRelief(), { kind: 'swatch', maxDimension, viewport });
  const canvas = canvasOf(raster.width, raster.height);
  canvas
    .getContext('2d')!
    .putImageData(new ImageData(raster.pixels, raster.width, raster.height), 0, 0);
  canvas.dataset.shapeNote = raster.message;
  return canvas;
}

export function exportSwatchWindow(project: Project, viewport: SwatchWindow): Promise<HTMLCanvasElement> {
  return exportSwatchCanvas(project, Math.max(viewport.width, viewport.height), viewport);
}

export function garmentMetrics(project: Project) {
  const body = project.garment.bodyStitches;
  const construction = constructionMetrics(project);
  const { rowSize, rows } = construction;
  return {
    ...construction,
    repeats: Math.floor(body / project.width),
    remainder: body % project.width,
    widthCm: (10 * project.width) / project.gaugeStitches,
    bandHeightCm: (10 * rows) / project.gaugeRows,
    bodyCm: (10 * body) / project.gaugeStitches,
    yokeHeightCm: (10 * construction.yokeRows) / project.gaugeRows,
    hemHeightCm: (10 * construction.hemRows) / project.gaugeRows,
    maxRows: Math.floor((416 - 148) / rowSize),
    rowSize,
    rows,
  };
}

const baseImages = new Map<string, Promise<GarmentPlate>>();
async function garmentBase(side: SweaterSide, size: number, allOver = false) {
  const key = side + size + (allOver ? '-knit' : '');
  if (!baseImages.has(key)) {
    const photos = Promise.all([
      loadImage(side === 'front' ? '/assets/pullover-studio.webp' : '/assets/pullover-back.webp'),
      loadImage('/assets/pullover-' + side + '-mask.png'),
      allOver ? loadImage('/assets/pullover-' + side + '-light.webp') : null,
    ]);
    baseImages.set(
      key,
      photos
        .then(([image, maskImage, formLight]) => {
          const ctx = canvasOf(size, size).getContext('2d')!;
          ctx.drawImage(image, 0, 0, size, size);
          const pixels = ctx.getImageData(0, 0, size, size);
          if (formLight) {
            // The measured light maps combine 18px and 4px Gaussian scales
            // from the 1024px photos, normalized by the garment mask. This
            // separates drape from the cream wool's color and its small loops.
            ctx.drawImage(formLight, 0, 0, size, size);
          } else {
            const low = canvasOf(Math.max(1, Math.round(size / 6)), Math.max(1, Math.round(size / 6)));
            const lowContext = low.getContext('2d')!;
            lowContext.imageSmoothingQuality = 'high';
            lowContext.drawImage(image, 0, 0, low.width, low.height);
            ctx.drawImage(low, 0, 0, size, size);
          }
          const blurred = ctx.getImageData(0, 0, size, size).data;
          const diffuse = Uint8ClampedArray.from(
            { length: size * size }, (_, i) => luminance(blurred, i * 4),
          );
          ctx.drawImage(maskImage, 0, 0, size, size);
          const data = ctx.getImageData(0, 0, size, size).data;
          return { pixels, mask: Uint8Array.from({ length: size * size }, (_, i) => data[i * 4]), diffuse };
        })
        .catch((error) => {
          baseImages.delete(key);
          throw error;
        }),
    );
  }
  return (await baseImages.get(key))!;
}

const wholePlate: GarmentRegion = { x: 0, y: 0, width: 1, height: 1 };

async function allOverRaster(project: Project, side: SweaterSide, region: GarmentRegion, width: number, height: number) {
  // Keep the photographed folds and neckline shadow at a fixed physical scale for every zoom.
  const [plate, relief] = await Promise.all([garmentBase(side, 1024, true), loadRelief()]);
  return renderRaster(project, relief, { kind: 'garment', side, region, width, height }, plate);
}

export async function exportAllOverWindow(
  project: Project, side: SweaterSide, region: GarmentRegion, width: number, height: number,
) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
    !Number.isFinite(region.x) || !Number.isFinite(region.y) || !Number.isFinite(region.width) ||
    !Number.isFinite(region.height) || region.width <= 0 || region.height <= 0) {
    throw new Error('The garment detail needs a finite viewing area.');
  }
  const raster = await allOverRaster(project, side, region, width, height);
  const canvas = canvasOf(width, height);
  canvas.getContext('2d')!.putImageData(new ImageData(raster.pixels, width, height), 0, 0);
  return canvas;
}

export async function renderSweater(
  project: Project, side: SweaterSide = 'front', size = 840, presentation: 'plate' | 'cutout' = 'plate',
) {
  let pixels: Uint8ClampedArray<ArrayBuffer>;
  if (presentation === 'cutout' && garmentPlacement(project) === 'all-over') {
    pixels = (await allOverRaster(project, side, wholePlate, size, size)).pixels;
  } else {
    const [plate, relief] = await Promise.all([garmentBase(side, size, garmentPlacement(project) === 'all-over'), loadRelief()]);
    pixels = renderGarmentPixels(project, side, size, plate, relief);
    if (presentation === 'cutout') {
      for (let i = 0; i < plate.mask.length; i++) pixels[4 * i + 3] = plate.mask[i];
    }
  }
  let left = 0, top = 0, right = size - 1, bottom = size - 1;
  if (presentation === 'cutout') {
    left = top = size;
    right = bottom = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const at = y * size + x;
        if (!pixels[at * 4 + 3]) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  const canvas = canvasOf(right - left + 1, bottom - top + 1);
  canvas.dataset.plateX = String(left / size);
  canvas.dataset.plateY = String(top / size);
  canvas.dataset.plateWidth = String(canvas.width / size);
  canvas.dataset.plateHeight = String(canvas.height / size);
  canvas.getContext('2d')!.putImageData(new ImageData(pixels, size, size), -left, -top);
  return canvas;
}

