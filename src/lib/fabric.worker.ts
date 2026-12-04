import { rasterizeSwatch, type Relief, type SwatchWindow } from './fabric-raster';
import { rasterizeAllOverWindow, type SweaterSide } from './garment-raster';
import type { GarmentPlate, GarmentRegion } from './garment-window';
import type { Project } from './model';

export type RasterRequest =
  | { kind: 'swatch'; maxDimension: number; viewport?: SwatchWindow }
  | { kind: 'garment'; side: SweaterSide; region: GarmentRegion; width: number; height: number };

let relief: Relief;
const plates = new Map<SweaterSide, GarmentPlate>();
self.onmessage = (
  event: MessageEvent<{ id: number; project: Project; task: RasterRequest; relief?: Relief; plate?: GarmentPlate }>,
) => {
  const job = event.data;
  if (job.relief) relief = job.relief;
  try {
    const task = job.task;
    if (task.kind === 'garment' && job.plate) plates.set(task.side, job.plate);
    const result = task.kind === 'swatch'
      ? rasterizeSwatch(job.project, relief, task.maxDimension, task.viewport)
      : rasterizeAllOverWindow(job.project, task.side, plates.get(task.side)!, relief, task.region, task.width, task.height);
    self.postMessage({ id: job.id, result }, { transfer: [result.pixels.buffer] });
  } catch {
    self.postMessage({ id: job.id, error: true });
  }
};
