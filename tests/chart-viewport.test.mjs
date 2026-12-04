import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chartDragKind,
  chartViewport,
  initialChartScroll,
  scrollForChartPoint,
} from '../src/lib/chart-viewport.ts';

test('a missed drawing stroke on either ruler cannot arm a selection or stamp a paste', () => {
  for (const axis of ['row', 'column']) {
    for (const tool of ['paint', 'fill']) {
      assert.equal(chartDragKind(tool, { axis }, false), null);
      assert.equal(chartDragKind(tool, { axis }, true), null);
      assert.equal(chartDragKind(tool, {}, false), tool);
    }
    assert.equal(chartDragKind('select', { axis }, true), 'select');
  }
  assert.equal(chartDragKind('pan', null, false), 'pan');
  assert.equal(chartDragKind('select', {}, true), 'paste');
});

test('the blank chart fits a narrow phone while a large chart opens at a drawable scale', () => {
  const phone = { width: 280, height: 350 };
  const starter = chartViewport({ width: 10, height: 10 }, phone, 'edit', 1);
  assert.ok(10 * starter.cell + 2 * starter.ruler <= phone.width);
  assert.ok(starter.cell >= 24);
  const large = { width: 80, height: 80 };
  assert.ok(chartViewport(large, phone, 'edit', 1).cell >= 24);
  const overview = chartViewport(large, phone, 'fit', 1);
  assert.ok(large.width * overview.cell + 2 * overview.ruler <= phone.width);
  assert.ok(large.height * overview.cell + 2 * overview.ruler <= phone.height);
  assert.equal(chartViewport(large, phone, 'zoom', 2).cell, 54);
});

test('a small artboard opens centered and can pan to either side along both axes', () => {
  const chart = { width: 10, height: 8 };
  const view = { width: 1000, height: 600 };
  const layout = chartViewport(chart, view, 'edit', 1);
  const scroll = initialChartScroll(chart, view, layout, false);
  assert.equal(layout.inset.x - scroll.x, (view.width - chart.width * layout.cell) / 2);
  assert.equal(layout.inset.y - scroll.y, (view.height - chart.height * layout.cell) / 2);
  assert.ok(scroll.x >= view.width / 2 && layout.width - view.width - scroll.x >= view.width / 2);
  assert.ok(scroll.y >= view.height / 2 && layout.height - view.height - scroll.y >= view.height / 2);
});

test('a small desktop motif uses the working area while leaving room for its frame and rulers', () => {
  const chart = { width: 12, height: 8 };
  const view = { width: 945, height: 678 };
  const { cell } = chartViewport(chart, view, 'edit', 1);
  assert.ok(chart.width * cell >= view.width * 0.65);
  assert.ok(chart.height * cell >= view.height * 0.60);
  assert.ok(chart.width * cell <= view.width * 0.80);
});

test('oversized charts start at stitch one and respect the knitting direction', () => {
  const chart = { width: 80, height: 90 };
  const view = { width: 300, height: 260 };
  const layout = chartViewport(chart, view, 'edit', 1);
  const bottom = initialChartScroll(chart, view, layout, false);
  const top = initialChartScroll(chart, view, layout, true);
  const rightEdge = layout.inset.x - bottom.x + chart.width * layout.cell;
  const bottomEdge = layout.inset.y - bottom.y + chart.height * layout.cell;
  assert.equal(rightEdge, view.width - layout.ruler);
  assert.equal(bottomEdge, view.height - layout.ruler);
  assert.equal(layout.inset.y - top.y, layout.ruler);
  assert.equal(bottom.x, top.x);
});

test('zoom anchors to a fractional stitch under the pointer and follows a moving pinch midpoint', () => {
  const cursor = { x: 112, y: 75 };
  const stitch = { x: 4.3, y: 9.75 };
  for (const cell of [7, 23, 36, 81]) {
    const inset = { x: 900, y: 680 };
    for (const pt of [cursor, { x: cursor.x + 58, y: cursor.y - 17 }]) {
      const scroll = scrollForChartPoint(inset, cell, stitch, pt);
      assert.ok(Math.abs((pt.x + scroll.x - inset.x) / cell - stitch.x) < 1e-10);
      assert.ok(Math.abs((pt.y + scroll.y - inset.y) / cell - stitch.y) < 1e-10);
    }
  }
});
