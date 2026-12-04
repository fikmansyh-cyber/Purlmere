import assert from 'node:assert/strict';
import test from 'node:test';
import { makeProject, resizeGrid } from '../src/lib/model.ts';
import { paintMirrored, fillMirrored } from '../src/lib/mirror-paint.ts';

test('mirror paint follows both axes over fast diagonal strokes on a nonsquare repeat', () => {
  const before = resizeGrid(makeProject('blank'), 8, 7);
  const after = paintMirrored(before, { x: 0, y: 0 }, { x: 3, y: 2 }, 1, 'both');
  assert.equal(before.cells.filter(Boolean).length, 0);
  for (let row = 0; row < 7; row++)
    for (let col = 0; col < 8; col++) {
      assert.equal(after.cells[row * 8 + col], after.cells[(6 - row) * 8 + (7 - col)]);
      assert.equal(after.cells[row * 8 + col], after.cells[row * 8 + (7 - col)]);
    }
});

test('a reflected rectangle crossing the centerline can be erased as one edit', () => {
  const base = resizeGrid(makeProject('blank'), 7, 5);
  const rect = { x: 2, y: 2, width: 2, height: 1 };
  const painted = fillMirrored(base, rect, 2, 'left-right');
  assert.deepEqual(painted.cells.slice(14, 21), [0, 0, 2, 2, 2, 0, 0]);
  assert.equal(fillMirrored(painted, rect, 2, 'both'), painted);
  assert.deepEqual(fillMirrored(painted, rect, 0, 'both').cells, base.cells);
});
