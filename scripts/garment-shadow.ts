import type { GarmentPlate } from '../src/lib/garment-window.ts';

/** Isolate the shadows already on the photographed table, in square plate coordinates. */
export function contactShadow(plate: Pick<GarmentPlate, 'pixels' | 'mask'>) {
  const sourceSize = Math.sqrt(plate.mask.length);
  const size = Math.ceil(sourceSize / 2);
  const distance = new Float32Array(size * size);
  const luminance = new Float32Array(size * size);
  const silhouette = new Uint8Array(size * size);
  const pixels = plate.pixels.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, src = 2 * (y * sourceSize + x);
      silhouette[i] = plate.mask[src];
      distance[i] = silhouette[i] > 127 ? 0 : size;
      luminance[i] = .2126 * pixels[4 * src] + .7152 * pixels[4 * src + 1] + .0722 * pixels[4 * src + 2];
    }
  }
  // Only consider the table close to an edge of the wool. Two distance passes
  // cover the narrow gaps between the sleeves and body as well as the outside.
  for (let i = 0; i < distance.length; i++) {
    if (i % size) distance[i] = Math.min(distance[i], distance[i - 1] + 1);
    if (i >= size) distance[i] = Math.min(distance[i], distance[i - size] + 1);
  }
  for (let i = distance.length - 1; i >= 0; i--) {
    if ((i + 1) % size) distance[i] = Math.min(distance[i], distance[i + 1] + 1);
    if (i + size < distance.length) distance[i] = Math.min(distance[i], distance[i + size] + 1);
  }
  const radius = Math.max(2, Math.round(size * .065));
  const offsets = Array.from({ length: 16 }, (_, i) => {
    const angle = i * Math.PI / 8;
    return [Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle))];
  });
  let backing = 0, count = 0;
  for (let i = 0; i < distance.length; i += 5) {
    if (distance[i] > radius) { backing += luminance[i]; count++; }
  }
  const typical = backing / Math.max(1, count);
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (silhouette[i] === 255 || distance[i] >= radius) continue;
      let reference = typical, samples = 1;
      for (const [dx, dy] of offsets) {
        const nx = x + dx, ny = y + dy, j = ny * size + nx;
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
        const weight = Math.max(0, Math.min(1, (distance[j] / radius - .4) * 3));
        reference += weight * luminance[j];
        samples += weight;
      }
      // Local unshadowed exposure accounts for the light falling across the table.
      const light = reference / samples;
      const occlusion = Math.max(0, (light - luminance[i] - 3) / Math.max(1, light));
      const fade = Math.min(1, 2 * (1 - distance[i] / radius));
      const border = Math.min(1, Math.min(x, y, size - x - 1, size - y - 1) / (radius * .48));
      rgba[4 * i + 3] = 255 * Math.min(.55, occlusion * 1.15) * fade * border * (1 - silhouette[i] / 255);
    }
  }
  return { pixels: rgba, size };
}
