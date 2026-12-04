import assert from 'node:assert/strict';
import test from 'node:test';
import { makeProject, swapYarns } from '../src/lib/model.ts';
import { garmentMetrics, renderGarmentPixels } from '../src/lib/fabric.ts';
import { rasterizeSwatch, swatchMeasurements } from '../src/lib/fabric-raster.ts';
import { fabricLevel, woolColorOffset, woolPalettes } from '../src/lib/wool.ts';

const relief = { width: 4, height: 4, values: new Uint8Array(16).fill(177) };

test('the sweater band has the specified blocked gauge and preserves a partial repeat', () => {
  const project = makeProject('reedbank');
  const band = garmentMetrics(project);
  assert.deepEqual(
    [band.repeats, band.remainder, band.bodyCm, band.widthCm, band.bandHeightCm],
    [20, 0, 100, 5, 7.5],
  );
  const wider = garmentMetrics({ ...project, garment: { ...project.garment, bodyStitches: 244 } });
  assert.equal(wider.repeats, 20);
  assert.equal(wider.remainder, 4);
  assert.equal(wider.widthCm, band.widthCm);
});

test('exchanging yarns recolors the fabric while keeping every chart cell and symbol', () => {
  const project = makeProject('reedbank');
  const swapped = swapYarns(project, 1, 2);
  assert.equal(swapped.cells, project.cells);
  assert.deepEqual(swapped.yarns.map(y => y.symbol), project.yarns.map(y => y.symbol));
  assert.deepEqual(swapped.yarns.map(y => y.name), ['Oat', 'Lake']);
  assert.notDeepEqual(
    rasterizeSwatch(project, relief, 100).pixels,
    rasterizeSwatch(swapped, relief, 100).pixels,
  );
});

test('empty stitches stay transparent in flat and shaped exports', () => {
  const empty = makeProject('blank');
  for (const shape of ['flat', 'arc', 'circle']) {
    const raster = rasterizeSwatch({ ...empty, shape }, relief, 96);
    assert.ok(raster.width > 0 && raster.height > 0);
    assert.ok(raster.pixels.every(channel => channel === 0));
  }
});

test('swatch measurements follow shaped rows and the flat fallback for mixed shaping', () => {
  const project = {
    ...makeProject('blank'), shape: 'arc', width: 3, height: 3, repeatX: 2, repeatY: 4,
    cells: [1, 0, 0, 1, 1, 0, 1, 1, 1],
  };
  assert.deepEqual(swatchMeasurements(project), { flat: false, minStitches: 2, maxStitches: 6, rows: 3 });
  const mixed = { ...project, cells: [1, 0, 0, 1, 1, 1, 1, 1, 0] };
  assert.match(rasterizeSwatch(mixed, relief, 96).message, /flat swatch/);
  assert.deepEqual(swatchMeasurements(mixed), { flat: true, minStitches: 6, maxStitches: 6, rows: 12 });
});

test('the inspection window is the exact crop of the virtual full-resolution swatch', () => {
  const project = { ...makeProject('reedbank'), width: 5, height: 4, repeatX: 2, repeatY: 2 };
  const texture = { width: 32, height: 32, values: Uint8Array.from({ length: 1024 }, (_, i) => (i * 79) % 256) };
  const stitchPixels = 22;
  const fullSize = Math.max(project.width * project.repeatX + 0.42,
    (project.height * project.repeatY + 1) * project.gaugeStitches / project.gaugeRows) * stitchPixels;
  for (const direction of ['top-down', 'bottom-up']) {
    const design = { ...project, direction };
    const full = rasterizeSwatch(design, texture, fullSize);
    for (const [left, top, requestedWidth, requestedHeight] of [[0, 0, 71, 53], [93, 55, 94, 67], [181, 107, 80, 95]]) {
      const window = rasterizeSwatch(design, texture, 1,
        { left, top, width: requestedWidth, height: requestedHeight, stitchPixels });
      assert.equal(window.width, Math.min(requestedWidth, full.width - left));
      assert.equal(window.height, Math.min(requestedHeight, full.height - top));
      for (let y = 0; y < window.height; y++) {
        const start = ((top + y) * full.width + left) * 4;
        assert.deepEqual(window.pixels.slice(y * window.width * 4, (y + 1) * window.width * 4),
          full.pixels.slice(start, start + window.width * 4));
      }
    }
  }
});

test('neutral illumination keeps the catalog color and its photographed heather fiber endpoints', () => {
  const project = { ...makeProject(), yarns: [{ id: 1, color: '#F1B289' }] };
  const palette = woolPalettes(project)[1];
  const sample = (light, dye) => {
    const offset = woolColorOffset(light, dye);
    return [...palette.slice(offset, offset + 3)];
  };
  assert.deepEqual(sample(176, 128), [241, 178, 137]);
  assert.deepEqual(sample(176, 0), [255, 175, 125]);
  assert.deepEqual(sample(176, 255), [230, 181, 146]);
  assert.ok(sample(235, 128).every((channel, i) => channel > sample(176, 128)[i] && channel < 255));
  assert.ok(sample(135, 128).every((channel, i) => channel < sample(176, 128)[i]));
});

test('fine relief is averaged when small stitches project below the texture resolution', () => {
  const texture = { width: 32, height: 32, values: Uint8Array.from({ length: 1024 }, (_, i) => (i % 2 ? 255 : 0)) };
  const near = fabricLevel(texture, 8, 8);
  const far = fabricLevel(texture, 1, 1);
  assert.ok(near.values.includes(0) && near.values.includes(255));
  assert.ok(far.width < near.width && far.values.every((val) => val === 128));
});

test('all-over stitches carry the swatch yarn contrast into the neckline, sleeve and cuff', () => {
  const base = makeProject('blank');
  const project = {
    ...base, cells: base.cells.map(() => 1),
    yarns: [{ id: 1, color: '#826043', name: 'Chestnut', symbol: 'A' }],
    garment: { ...base.garment, placement: 'all-over' },
  };
  const size = 540;
  const locations = [[270, 105], [95, 270], [44, 455], [270, 230]];
  const mask = new Uint8Array(size * size);
  for (const [x, y] of locations) mask[y * size + x] = 255;
  const plate = {
    pixels: { data: new Uint8ClampedArray(size * size * 4).fill(185) },
    mask, diffuse: new Uint8ClampedArray(size * size).fill(185),
  };
  const samples = [124, 219].map(tone => {
    const material = { width: 4, height: 4, values: new Uint8Array(16).fill(tone) };
    const swatch = rasterizeSwatch(project, material, 120);
    const center = (Math.floor(swatch.height / 2) * swatch.width + Math.floor(swatch.width / 2)) * 4;
    return {
      sample: swatch.pixels[center],
      garment: renderGarmentPixels(project, 'front', size, plate, material),
    };
  });
  const [dark, bright] = samples;
  for (const [x, y] of locations) {
    const at = 4 * (y * size + x);
    // Ribbing shifts a stitch into shade; the yarn must still show its loop relief there.
    const contrast = bright.garment[at] - dark.garment[at];
    assert.ok(contrast >= .8 * (bright.sample - dark.sample), `Loop contrast at ${x},${y}: ${contrast}`);
  }
});

test('photographed folds shade saturated yarn while the lit chest keeps its dyed color', () => {
  const base = makeProject('blank');
  const project = {
    ...base, cells: base.cells.map(() => 1),
    yarns: [{ id: 1, color: '#982638', name: 'Ruby', symbol: 'A' }],
    garment: { ...base.garment, placement: 'all-over' },
  };
  const size = 540, i = 250 * size + 270;
  const mask = new Uint8Array(size * size);
  mask[i] = 255;
  const material = { width: 4, height: 4, values: new Uint8Array(16).fill(176) };
  for (const [side, midtone] of [['front', 185], ['back', 189]]) {
    const chestAt = tone => {
      const diffuse = new Uint8ClampedArray(size * size);
      const data = new Uint8ClampedArray(mask.length * 4);
      diffuse[i] = tone;
      data.set([tone, tone, tone, 255], i * 4);
      return renderGarmentPixels(project, side, size, { pixels: { data }, mask, diffuse }, material)
        .subarray(i * 4, i * 4 + 3);
    };
    const neutral = chestAt(midtone), shadow = chestAt(midtone - 23), highlight = chestAt(midtone + 8);
    assert.ok(neutral.every((v, k) => Math.abs(v - [152, 38, 56][k]) <= 2));
    assert.ok(shadow[0] < neutral[0] * .8 && highlight[0] > neutral[0]);
    // Folds modulate all dye channels together, including the dominant red.
    assert.ok(Math.abs(shadow[1] / shadow[0] - neutral[1] / neutral[0]) < .015);
    assert.ok(Math.abs(shadow[2] / shadow[0] - neutral[2] / neutral[0]) < .015);
  }
});

test('pale ribbing receives reflected light from the yarns worked around it', () => {
  const base = makeProject('blank');
  const yarns = ['#E5D5B9', '#284F58', '#EEDCCA', '#522D35'].map((color, i) =>
    ({ id: i + 1, symbol: String.fromCharCode(65 + i), color, name: color }));
  const material = { width: 4, height: 4, values: new Uint8Array(16).fill(176) };
  const window = { left: 270, top: 445, width: 1, height: 1, fullHeight: 540 };
  const render = (first, second, tone) => {
    const project = {
      ...base, yarns, cells: base.cells.map((_, i) => i % 2 ? first : second),
      garment: { ...base.garment, placement: 'all-over', ribYarn: 1 },
    };
    const plate = {
      pixels: { data: Uint8ClampedArray.of(tone, tone, tone, 255) },
      diffuse: Uint8ClampedArray.of(tone), mask: Uint8Array.of(255),
    };
    return renderGarmentPixels(project, 'front', 540, plate, material, window);
  };
  const pale = render(1, 3, 145), dark = render(2, 4, 145), lit = render(1, 3, 185);
  assert.ok(pale[0] > .78 * lit[0] && pale[0] < lit[0]);
  assert.ok(pale[0] > dark[0] + 18);
  assert.ok(pale[0] / pale[2] >= lit[0] / lit[2] - .01);
});
