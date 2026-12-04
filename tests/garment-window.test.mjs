import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProject } from '../src/lib/model.ts';
import { rasterizeAllOverWindow } from '../src/lib/garment-raster.ts';
import { sampleGarmentPlate } from '../src/lib/garment-window.ts';
import { contactShadow } from '../scripts/garment-shadow.ts';

// A sloped fabric edge and a gradual fold make mask or lighting misregistration visible.
function samplePlate(size) {
  const data = new Uint8ClampedArray(size * size * 4);
  const mask = new Uint8Array(size * size), diffuse = new Uint8ClampedArray(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      diffuse[i] = 155 + Math.round(34 * Math.sin(Math.PI * x / size));
      mask[i] = x >= y / 3 ? 255 : 0;
      data.set([diffuse[i], diffuse[i], diffuse[i], 255], 4 * i);
    }
  }
  return { pixels: { data }, mask, diffuse };
}

test('a sweater detail preserves the exact stitch, lighting and cutout registration on either side', () => {
  const p = makeProject('tideline');
  p.garment.placement = 'all-over';
  const plate = samplePlate(64);
  const relief = { width: 32, height: 32, values: Uint8Array.from({ length: 32 * 32 }, (_, i) => 116 + i % 115) };
  const whole = { x: 0, y: 0, width: 1, height: 1 };
  const detail = { x: 0, y: .375, width: .5, height: .25 };
  for (const side of ['front', 'back']) {
    const full = rasterizeAllOverWindow(p, side, plate, relief, whole, 256, 256);
    const crop = rasterizeAllOverWindow(p, side, plate, relief, detail, 128, 64);
    for (let y = 0; y < crop.height; y++) {
      const expected = ((y + 96) * full.width) * 4;
      assert.deepEqual(crop.pixels.subarray(y * 512, (y + 1) * 512), full.pixels.subarray(expected, expected + 512));
    }
  }
});

test('a magnified camera can cross the plate border while the outside remains transparent', () => {
  const plate = sampleGarmentPlate(samplePlate(64), { x: .875, y: .125, width: .25, height: .125 }, 200, 100);
  assert.equal(plate.mask[99], 255);
  assert.equal(plate.pixels.data[4 * 99 + 3], 255);
  assert.equal(plate.mask[100], 0);
  assert.equal(plate.pixels.data[4 * 100 + 3], 0);
});

test('a partially covered silhouette retains the yarn color right to its edge', () => {
  const project = makeProject('tideline');
  project.garment.placement = 'all-over';
  const plate = samplePlate(64);
  const relief = { width: 32, height: 32, values: new Uint8Array(32 * 32).fill(170) };
  const region = { x: .075, y: .76, width: .03, height: .03 };
  function draw(coverage) {
    plate.mask.fill(coverage);
    return rasterizeAllOverWindow(project, 'front', plate, relief, region, 45, 45).pixels;
  }
  const solid = draw(255);
  const edge = draw(80);
  for (let i = 0; i < solid.length; i += 4) {
    assert.deepEqual(edge.subarray(i, i + 3), solid.subarray(i, i + 3));
    assert.equal(edge[i + 3], 80);
  }
});

test('the table shadow stays on the photographed side of the fabric and fades off the plate', () => {
  const size = 160;
  const plate = samplePlate(size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      plate.mask[i] = x >= 46 && x <= 92 && y >= 20 && y <= 146 ? 255 : 0;
      const backing = x > 92 && x < 100 && y > 20 && y < 146 ? 125 : 180;
      plate.pixels.data.set([backing, backing, backing, 255], 4 * i);
    }
  }
  const matte = contactShadow(plate);
  const alpha = (x, y) => matte.pixels[4 * (y * matte.size + x) + 3];
  assert.ok(alpha(47, 40) > 45);
  for (const x of [0, 22, 32, 55, matte.size - 1]) assert.equal(alpha(x, 40), 0);
});
