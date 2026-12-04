import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAllOverLayout, makeYokeLayout } from '../src/lib/garment-layout.ts';
import { courseDrift, loopJoin, ribWale, waleDrift } from '../src/lib/wool.ts';
import { garmentMetrics, renderGarmentPixels } from '../src/lib/fabric.ts';
import { garmentPlacement, makeProject } from '../src/lib/model.ts';
import { parseProject } from '../src/lib/files.ts';
import { makeYokeProject } from '../src/lib/yoke-design.ts';
import { makeSpecimenProject } from '../src/lib/specimen.ts';

test('garment placements and border settings round trip, including older project files', () => {
  const original = makeYokeProject();
  assert.deepEqual(parseProject(JSON.stringify(original)), original);
  for (const placement of ['yoke', 'hem-cuffs', 'body', 'body-sleeves', 'all-over']) {
    const p = { ...original, garment: { ...original.garment, placement, echoTrim: false } };
    const restored = parseProject(JSON.stringify(p));
    assert.equal(garmentPlacement(restored), placement);
    assert.equal(restored.garment.echoTrim, false);
  }
  const previous = { ...original, garment: { bodyStitches: 220, bandRow: 20, phase: 0 } };
  assert.equal(garmentPlacement(parseProject(JSON.stringify(previous))), 'body');
  assert.equal(
    garmentPlacement(parseProject(JSON.stringify(makeSpecimenProject()))),
    'body-sleeves',
  );
  assert.throws(() =>
    parseProject(
      JSON.stringify({ ...original, garment: { ...original.garment, placement: 'unknown' } }),
    ),
  );
});

test('the yoke follows two necklines, spans the sleeve caps and keeps the central motif intact', () => {
  const sample = makeYokeProject();
  assert.equal(sample.width * sample.height, sample.cells.length);
  assert.equal(new Set(sample.cells).size, 4);
  for (let i = 0; i < sample.height; i++) {
    assert.ok(new Set(sample.cells.slice(i * sample.width, (i + 1) * sample.width)).size <= 2);
  }
  const front = makeYokeLayout(sample, 'front'),
    back = makeYokeLayout(sample, 'back');
  const at = (layout, x, y) => {
    const p = { u: 0, v: 0, width: 0 };
    return layout.project(x, y, p) ? p : null;
  };
  assert.equal(at(front, 269.5, 101), null); // ribbed front neckband
  assert.ok(at(back, 269.5, 101)); // back neckline sits higher
  assert.ok(at(front, 147, 115)); // shoulder
  assert.equal(at(front, 269.5, 232), null);
  assert.equal(front.ringStitches[15], front.ringStitches[28]);
  assert.deepEqual(front.ringStitches, back.ringStitches);
  assert.ok(garmentMetrics(sample).yokeHeightCm > 14);
});

test('a shaped wedge keeps its repeat count as the chart grows around the shoulders', () => {
  const p = {
    ...makeProject('blank'),
    width: 4,
    height: 3,
    repeatY: 1,
    shape: 'circle',
    cells: [0, 1, 2, 0, 1, 2, 1, 0, 1, 2, 1, 2],
  };
  const layout = makeYokeLayout(p, 'front');
  assert.deepEqual(
    layout.chart.map((row) => row.length),
    [2, 3, 4],
  );
  assert.equal(layout.ringStitches[0] / 2, layout.ringStitches[1] / 3);
  assert.equal(layout.ringStitches[0] / 2, layout.ringStitches[2] / 4);
});

test('the collar pickup ends on complete rib stitches from either knitting direction', () => {
  for (const direction of ['bottom-up', 'top-down']) {
    const project = { ...makeProject('moorland'), direction };
    const aspect = project.gaugeStitches / project.gaugeRows;
    const front = makeAllOverLayout(project, 'front');
    const back = makeAllOverLayout(project, 'back');
    const point = {};
    for (const x of [242, 254, 270, 279, 295]) {
      for (const [layout, top, bottom, expectedEdges] of [[front, 82, 125, 2], [back, 70, 90, 1]]) {
        let lastWeave, lastCourse, edges = 0;
        for (let y = top; y <= bottom; y += .04) {
          layout(y)(x, point);
          const u = ribWale(point.u + waleDrift(point.v * aspect), 1);
          const course = point.v + courseDrift(point.u) - loopJoin(u - Math.floor(u), direction === 'top-down');
          if (lastWeave !== undefined && point.weave !== lastWeave) {
            const rim = point.weave ? course : lastCourse;
            assert.ok(Math.abs(rim - Math.round(rim)) < .1, `Clipped loop at (${x}, ${y})`);
            edges++;
          }
          lastCourse = course;
          lastWeave = point.weave;
        }
        assert.equal(edges, expectedEdges);
      }
    }
    front(75)(214, point);
    assert.equal(point.weave, 1, 'the binding retains its width as it turns up the shoulder');
  }
});

test('projected accent bands reach both cuffs and the hem without dyeing the ribbing', () => {
  const size = 270,
    pixels = size * size;
  const plate = {
    pixels: { data: new Uint8ClampedArray(pixels * 4).fill(180) },
    diffuse: new Uint8ClampedArray(pixels).fill(180),
    mask: new Uint8Array(pixels).fill(255),
  };
  const relief = { width: 4, height: 4, values: new Uint8Array(16).fill(176) };
  const p = makeYokeProject();
  const render = (placement, echoTrim) =>
    renderGarmentPixels(
      { ...p, cells: p.cells.map(() => 2), garment: { ...p.garment, placement, echoTrim } },
      'front',
      size,
      plate,
      relief,
    );
  const onlyYoke = render('yoke', false);
  const borders = render('yoke', true);
  const hemOnly = render('hem-cuffs', false);
  const diff = (a, b, x, y) =>
    Math.abs(a[4 * ((y >> 1) * size + (x >> 1))] - b[4 * ((y >> 1) * size + (x >> 1))]);
  for (const [x, y] of [
    [270, 410],
    [48, 420],
    [498, 420],
  ])
    assert.ok(diff(onlyYoke, borders, x, y) > 50);
  for (const [x, y] of [
    [270, 450],
    [44, 455],
    [490, 458],
    [270, 97],
  ])
    assert.equal(diff(onlyYoke, borders, x, y), 0);
  assert.ok(diff(hemOnly, onlyYoke, 270, 162) > 50);
  assert.ok(diff(hemOnly, onlyYoke, 145, 115) > 50);
});

test('all-over colorwork follows the body and sleeves with a choice of plain or charted ribbing', () => {
  const size = 540; // Coordinates of the registered sweater photographs.
  const pixels = new Uint8ClampedArray(size * size * 4).fill(180);
  const mask = new Uint8Array(size * size).fill(255);
  const outside = [[270, 28], [112, 390], [10, 10]];
  for (const [x, y] of outside) mask[y * size + x] = 0;
  const plate = { pixels: { data: pixels }, diffuse: new Uint8ClampedArray(mask.length).fill(180), mask };
  const relief = { width: 4, height: 4, values: new Uint8Array(16).fill(176) };
  const base = makeProject('blank');
  const repeat = {
    ...base, width: 4, height: 4, repeatX: 1, repeatY: 1,
    cells: [2, 2, 3, 3, 2, 2, 3, 3, 3, 3, 2, 2, 3, 3, 2, 2],
    yarns: [
      { id: 1, symbol: 'A', name: 'Ground', color: '#237037' },
      { id: 2, symbol: 'B', name: 'Red', color: '#C52128' },
      { id: 3, symbol: 'C', name: 'Blue', color: '#2938BC' },
    ],
    garment: { ...base.garment, placement: 'all-over', bodyStitches: 160, bandRow: 12 },
  };
  const accentAt = (image, x, y) => {
    const offset = 4 * (y * size + x);
    return Math.max(image[offset], image[offset + 2]) > image[offset + 1] + 20;
  };
  for (const side of ['front', 'back']) {
    const image = renderGarmentPixels(
      { ...repeat, garment: { ...repeat.garment, ribYarn: 'pattern' } }, side, size, plate, relief,
    );
    const plain = renderGarmentPixels(repeat, side, size, plate, relief);
    const trimPoints = [[270, side === 'front' ? 101 : 74], [44, 455], [490, 458], [270, 450]];
    const garmentPoints = [
      [270, side === 'front' ? 101 : 74], // ribbed neckline
      [145, 115], [395, 115], // shoulders
      [270, 170], [230, 300], [270, 410], // upper, middle and lower body
      [95, 270], [445, 270], // sleeves
      [44, 455], [490, 458], [270, 450], // both cuffs and hem ribbing
    ];
    for (const [x, y] of garmentPoints)
      assert.ok(accentAt(image, x, y), `${side}: chart yarn at (${x}, ${y})`);
    for (const [x, y] of trimPoints)
      assert.ok(!accentAt(plain, x, y), `${side}: ground yarn in the ribbing at (${x}, ${y})`);
    for (const [x, y] of outside) {
      const at = 4 * (y * size + x);
      assert.deepEqual(image.subarray(at, at + 4), pixels.subarray(at, at + 4));
    }

    // A single chart repeat must tile many times, in both directions, even when
    // the separate swatch preview is set to one repeat across and one high.
    const colorChanges = (line) => {
      let last, changes = 0;
      for (const [x, y] of line) {
        const offset = 4 * (y * size + x);
        const redMinusBlue = image[offset] - image[offset + 2];
        if (Math.abs(redMinusBlue) < 35) continue; // blended stitch boundary
        const color = Math.sign(redMinusBlue);
        if (last !== undefined && color !== last) changes++;
        last = color;
      }
      return changes;
    };
    assert.ok(colorChanges(Array.from({ length: 200 }, (_, i) => [165 + i, 250])) > 8);
    assert.ok(colorChanges(Array.from({ length: 200 }, (_, i) => [260, 170 + i])) > 8);
  }

  const band = renderGarmentPixels(
    { ...repeat, garment: { ...repeat.garment, placement: 'body-sleeves' } }, 'front', size, plate, relief,
  );
  assert.ok(!accentAt(band, 270, 170));
  assert.ok(!accentAt(band, 270, 450));
  assert.ok(accentAt(band, 270, 380));
});

test('the repeat wraps around each sleeve and keeps its stitch count through the lower body', () => {
  const project = makeProject('moorland');
  const at = (layout, x, y) => {
    const coordinate = {};
    layout(y)(x, coordinate);
    return coordinate;
  };
  for (const side of ['front', 'back']) {
    const layout = makeAllOverLayout(project, side);
    for (const [left, right, y] of [[120, 409, 350], [132, 399, 455]]) {
      const a = at(layout, left, y), b = at(layout, right, y);
      assert.ok(Math.abs((b.u - a.u) - project.garment.bodyStitches / 2) < 2);
    }
    for (const [left, mid, right] of [[22, 64, 106], [423, 467.5, 512]]) {
      const innerWidth = at(layout, mid + 3, 350).u - at(layout, mid - 3, 350).u;
      const edgeWidth = at(layout, right - 3, 350).u - at(layout, right - 9, 350).u;
      assert.ok(edgeWidth > innerWidth * 1.25);
      assert.equal(at(layout, mid, 350).panel, 'sleeve');
      assert.ok(at(layout, left + 4, 350).across < -.8 && at(layout, right - 4, 350).across > .8);
    }
  }
  const face = at(makeAllOverLayout(project, 'front'), 270, 89);
  assert.ok(face.insideNeck && face.trim && !face.weave);
  assert.equal(at(makeAllOverLayout(project, 'back'), 270, 100).insideNeck, false);
});
