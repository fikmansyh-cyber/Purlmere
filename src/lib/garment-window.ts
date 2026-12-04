/** Fractions of the original square garment photograph, including its margins. */
export interface GarmentRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GarmentPlate {
  pixels: Pick<ImageData, 'data'>;
  mask: Uint8Array;
  diffuse: Uint8ClampedArray;
}

/** Resample only the garment's shape and lighting. Yarn is drawn at the destination resolution. */
export function sampleGarmentPlate(
  source: GarmentPlate, region: GarmentRegion, width: number, height: number,
): GarmentPlate {
  const size = Math.sqrt(source.mask.length);
  const mask = new Uint8Array(width * height);
  const diffuse = new Uint8ClampedArray(mask.length);
  const data = new Uint8ClampedArray(mask.length * 4);
  const photo = source.pixels.data;
  const columns = new Float64Array(width);
  for (let x = 0; x < width; x++) columns[x] = size * (region.x + (x + .5) * region.width / width) - .5;
  for (let y = 0; y < height; y++) {
    const sy = size * (region.y + (y + .5) * region.height / height) - .5;
    if (sy < -.5 || sy >= size - .5) continue;
    const y0 = Math.max(0, Math.floor(sy)), y1 = Math.min(size - 1, y0 + 1);
    const fy = Math.max(0, sy - y0);
    for (let x = 0; x < width; x++) {
      const sx = columns[x];
      if (sx < -.5 || sx >= size - .5) continue;
      const x0 = Math.max(0, Math.floor(sx)), x1 = Math.min(size - 1, x0 + 1);
      const a = y0 * size + x0, b = y0 * size + x1, c = y1 * size + x0, d = y1 * size + x1;
      if (!(source.mask[a] || source.mask[b] || source.mask[c] || source.mask[d])) continue;
      const fx = Math.max(0, sx - x0);
      const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy;
      const i = y * width + x;
      mask[i] = Math.round(wa * source.mask[a] + wb * source.mask[b] + wc * source.mask[c] + wd * source.mask[d]);
      diffuse[i] = wa * source.diffuse[a] + wb * source.diffuse[b] + wc * source.diffuse[c] + wd * source.diffuse[d];
      for (let k = 0; k < 3; k++) {
        data[i * 4 + k] = wa * photo[a * 4 + k] + wb * photo[b * 4 + k] + wc * photo[c * 4 + k] + wd * photo[d * 4 + k];
      }
      data[i * 4 + 3] = mask[i];
    }
  }
  return { pixels: { data }, mask, diffuse };
}
