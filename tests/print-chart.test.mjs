import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProject, resizeGrid, rowRuns } from '../src/lib/model.ts';
import { chartPrintDocument, chartTiles, rowYarnCounts } from '../src/lib/print-chart.ts';
import { studioPatterns } from '../src/lib/pattern-book.ts';
import { parseProject } from '../src/lib/files.ts';

test('numbered print tiles cover every stitch exactly once and begin with knitting row one', () => {
  for (const direction of ['bottom-up', 'top-down']) {
    const p = { ...resizeGrid(makeProject('blank'), 79, 58), direction };
    const tiles = chartTiles(p);
    const hits = new Uint8Array(p.width * p.height);
    for (const tile of tiles) {
      for (let y = tile.y; y < tile.y + tile.height; y++) {
        for (let x = tile.x; x < tile.x + tile.width; x++) hits[y * p.width + x]++;
      }
    }
    assert.ok(hits.every((count) => count === 1));
    assert.equal(tiles[0].x + tiles[0].width, p.width);
    assert.equal(
      direction === 'bottom-up' ? tiles[0].y + tiles[0].height : tiles[0].y,
      direction === 'bottom-up' ? p.height : 0,
    );
  }
});

test('printed counts follow knitting direction, ignore holes and preserve sparse slot IDs', () => {
  const base = { ...makeProject(), width: 3, height: 2, cells: [2, 2, 0, 0, 5, 2] };
  assert.deepEqual(
    [...rowYarnCounts({ ...base, direction: 'bottom-up' })[0]],
    [
      [5, 1],
      [2, 1],
    ],
  );
  assert.deepEqual([...rowYarnCounts({ ...base, direction: 'top-down' })[0]], [[2, 2]]);
});

test('row reading follows knitting row parity and keeps holes separate from yarn', () => {
  const p = { ...resizeGrid(makeProject('tideline'), 5, 2), cells: [1, 0, 2, 2, 3, 3, 0, 1, 2, 2] };
  const sequence = (project, row) => rowRuns(project, row).flatMap(run => Array(run.count).fill(run.id));
  assert.deepEqual(sequence(p, 2), [3, 2, 2, 0, 1]);
  const flat = { ...p, readingMode: 'flat', readingRow: 2 };
  assert.deepEqual(sequence(flat, 1), [2, 2, 1, 0, 3]);
  assert.deepEqual(sequence(flat, 2), [1, 0, 2, 2, 3]);
  assert.deepEqual(sequence({ ...flat, direction: 'top-down' }, 2), [3, 0, 1, 2, 2]);
  const restored = parseProject(JSON.stringify(flat));
  assert.equal(restored.readingRow, 2);
  assert.equal(restored.readingMode, 'flat');
  assert.equal(parseProject(JSON.stringify(p)).readingMode, undefined);
  assert.throws(() => parseProject(JSON.stringify({ ...p, readingMode: 'unknown' })), /reading method/);
  assert.match(chartPrintDocument(restored), /even rows from the left/);
  assert.match(chartPrintDocument(resizeGrid(restored, 53, 2)), /even rows from the left/);
  assert.deepEqual(rowYarnCounts(p), rowYarnCounts(restored));
});

test('the local print document treats custom titles, names and chart symbols as text', () => {
  const p = makeProject();
  const html = chartPrintDocument({
    ...p,
    name: '<script>oops()</script>',
    yarns: p.yarns.map((y) => ({ ...y, name: '"<b>"', symbol: '<&>' })),
  });
  assert.ok(!html.includes('<script>') && !html.includes('<b>'));
  assert.ok(html.includes('&lt;script&gt;') && html.includes('&lt;&amp;&gt;'));
  assert.ok(html.includes('Gauge') && html.includes('Stitches per row'));
  assert.equal(html.match(/<section class="sheet">/g)?.length, 1);
});

test('all pattern book plates produce independent, portable, editable projects', () => {
  for (const pattern of studioPatterns) {
    const first = pattern.make(),
      second = pattern.make();
    assert.notEqual(first.id, second.id);
    const saved = parseProject(JSON.stringify(first));
    assert.equal(saved.name, first.name);
    assert.deepEqual(saved.cells, first.cells);
    assert.equal(saved.garment.placement, first.garment.placement);
    assert.ok(first.cells.every((slot) => !slot || first.yarns.some((y) => y.id === slot)));
  }
});
