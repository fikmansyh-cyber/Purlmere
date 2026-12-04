import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addYarn,
  copyBlock,
  deleteBand,
  fillRect,
  insertBand,
  makeProject,
  paintLine,
  pasteBlock,
  removeYarn,
  replaceSelection,
  resizeGrid,
  rowLabel,
  transformBlock,
  transformSelection,
} from '../src/lib/model.ts';
import {
  chartCSV,
  indexedChartBMP,
  listDrafts,
  parseProject,
  readDraft,
  saveDraft,
  writeDraft,
} from '../src/lib/files.ts';

const fixture = () => ({
  ...makeProject(),
  width: 3,
  height: 2,
  cells: [1, 2, 0, 2, 0, 1],
});
const full = { x: 0, y: 0, width: 3, height: 2 };

test('rectangular paste rotates clockwise, leaves empty cells transparent, and clips to the target', () => {
  const project = fixture();
  const rotated = transformBlock(copyBlock(project, full), 'rotate-cw');
  assert.deepEqual(rotated, { width: 2, height: 3, cells: [2, 1, 0, 2, 1, 0] });
  assert.strictEqual(transformSelection(project, full, 'rotate-cw'), project);
  assert.deepEqual(pasteBlock(project, rotated, 1, 0).cells, [1, 2, 1, 2, 0, 2]);
  assert.deepEqual(project.cells, [1, 2, 0, 2, 0, 1]);
  let block = rotated;
  for (let i = 0; i < 3; i++) block = transformBlock(block, 'rotate-cw');
  assert.deepEqual(block, copyBlock(project, full));
});

test('in-place shifts move empty cells, color replacement swaps simultaneously, a no-op preserves identity', () => {
  const project = fixture();
  const shifted = transformSelection(project, full, 'shift-left');
  assert.deepEqual(shifted.cells, [2, 0, 1, 0, 1, 2]);
  assert.deepEqual(transformSelection(shifted, full, 'shift-right').cells, project.cells);
  assert.deepEqual(replaceSelection(project, full, { 1: 2, 2: 1 }).cells, [2, 1, 0, 1, 0, 2]);
  assert.strictEqual(fillRect(project, { x: 5, y: 5, width: 2, height: 2 }, 1), project);
});

test('grid resizing preserves stitch 1 and row 1 for each direction', () => {
  const project = fixture();
  const resized = resizeGrid(project, 4, 3);
  assert.deepEqual(resized.cells, [0, 0, 0, 0, 0, 1, 2, 0, 0, 2, 0, 1]);
  assert.equal(rowLabel(resized, 2), 1);
  const top = resizeGrid({ ...project, direction: 'top-down' }, 4, 3);
  assert.deepEqual(top.cells, [0, 1, 2, 0, 0, 2, 0, 1, 0, 0, 0, 0]);
  assert.equal(rowLabel(top, 0), 1);
  assert.deepEqual(
    deleteBand(insertBand(project, 'column', 1, 2), 'column', 1, 2).cells,
    project.cells,
  );
});

test("row edits retain the knitter's marked row, including top-down charts", () => {
  const p = { ...makeProject('blank'), readingRow: 3 };
  const bottom = insertBand(p, 'row', p.height, 2);
  assert.equal(bottom.readingRow, 5);
  assert.equal(deleteBand(bottom, 'row', bottom.height - 2, 2).readingRow, 3);
  const top = { ...p, direction: 'top-down' };
  assert.equal(insertBand(top, 'row', 0, 3).readingRow, 6);
  assert.equal(deleteBand(top, 'row', 0, 2).readingRow, 1);
  assert.equal(insertBand(top, 'column', 0, 3).readingRow, 3);
});

test('a removed slot in an old clipboard cannot silently turn into a different yarn', () => {
  const p = fixture();
  const block = copyBlock(p, { x: 1, y: 0, width: 1, height: 1 });
  const removed = parseProject(JSON.stringify(removeYarn(p, 2)));
  const next = addYarn(removed, { name: 'Heather', color: '#713853' });
  assert.equal(next.yarns[1].id, 3);
  assert.strictEqual(pasteBlock(next, block, 0, 0), next);
  assert.deepEqual(parseProject(JSON.stringify(next)), next);
});

test('dragging quickly across a chart covers every step and leaves the undo snapshot untouched', () => {
  const project = makeProject('blank');
  const painted = paintLine(project, 0, 0, 9, 9, 2);
  assert.equal(painted.cells.filter((value) => value === 2).length, 10);
  for (let i = 0; i < 10; i++) assert.equal(painted.cells[i * 11], 2);
  assert.ok(project.cells.every((value) => value === 0));
});

test('project files round trip samples and reject missing slots, unsupported versions and excessive grids', () => {
  for (const name of ['reedbank', 'tideline', 'moorland', 'blank']) {
    const project = makeProject(name);
    assert.deepEqual(parseProject(JSON.stringify(project)), project);
    assert.notEqual(project.id, makeProject(name).id);
  }
  const project = fixture();
  assert.throws(
    () => parseProject(JSON.stringify({ ...project, cells: [0, 1, 99, 2, 1, 0] })),
    /stitch array/,
  );
  assert.throws(() => parseProject(JSON.stringify({ ...project, version: 9 })), /version 1/);
  assert.throws(() => parseProject(JSON.stringify({ ...project, width: 401 })), /grid size/);
  for (const shape of ['arc', 'circle']) {
    assert.equal(parseProject(JSON.stringify({ ...project, shape, repeatY: 4 })).repeatY, 1);
  }
  assert.equal(parseProject(JSON.stringify({ ...project, shape: 'flat', repeatY: 4 })).repeatY, 4);
});

test('BMP export preserves the slot colors, padding, row order and empty pixel', () => {
  const project = fixture();
  const bytes = indexedChartBMP(project),
    view = new DataView(bytes.buffer);
  assert.equal(view.getUint16(28, true), 8);
  const pixels = view.getUint32(10, true);
  assert.deepEqual([...bytes.slice(pixels)], [2, 0, 1, 0, 1, 2, 0, 0]);
  assert.deepEqual([...bytes.slice(58, 61)], [0x58, 0x4f, 0x28]);
});

test('CSV and indexed BMP agree on empty and reordered, nonconsecutive yarn slots', () => {
  const p = fixture();
  p.yarns = [
    { ...p.yarns[1], id: 12 },
    { ...p.yarns[0], id: 4 },
  ];
  p.cells = [0, 4, 12, 12, 4, 0];
  assert.equal(chartCSV(p), '0,2,1\r\n1,2,0\r\n');
  const bmp = indexedChartBMP(p);
  const offset = new DataView(bmp.buffer).getUint32(10, true);
  assert.deepEqual([...bmp.slice(offset)], [1, 2, 0, 0, 0, 2, 1, 0]);
});

test('opening one local design retains others and concurrent edits from independent tabs can be recovered', async (t) => {
  const data = new Map();
  const store = {
    get length() {
      return data.size;
    },
    key(index) {
      return [...data.keys()][index];
    },
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
  };
  const previousWindow = globalThis.window;
  globalThis.window = { localStorage: store };
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  const a = makeProject(),
    b = makeProject('blank');
  writeDraft(a);
  writeDraft(b);
  assert.equal(readDraft().id, b.id);
  assert.equal(readDraft(a.id).name, a.name);
  const key = 'purlmere:design:v1:' + a.id;
  const unmodified = readDraft(a.id),
    initial = store.getItem(key);
  writeDraft(unmodified);
  assert.equal(
    store.getItem(key),
    initial,
    'opening or re-saving the same snapshot does not invalidate other tabs',
  );
  const saved = JSON.parse(store.getItem(key));
  saved.revision = 'updated-in-another-tab';
  saved.project.name = 'Other tab';
  store.setItem(key, JSON.stringify(saved));
  writeDraft({ ...unmodified });
  assert.equal(JSON.parse(store.getItem(key)).project.name, 'Other tab');
  assert.equal(listDrafts().length, 2);
  writeDraft({ ...a, name: 'Current tab' });
  assert.deepEqual(
    listDrafts()
      .map((project) => project.name)
      .sort(),
    ['Current tab', 'Other tab (recovered)', 'Untitled design'],
  );
  const otherTab = await import('../src/lib/files.ts?independent-tab');
  const firstVersion = readDraft(b.id),
    secondVersion = otherTab.readDraft(b.id);
  await Promise.all([
    saveDraft({ ...firstVersion, name: 'First colorway' }),
    otherTab.saveDraft({ ...secondVersion, name: 'Second colorway' }),
  ]);
  const names = listDrafts().map((item) => item.name.replace(/ \(recovered\)$/, ''));
  assert.ok(names.includes('First colorway') && names.includes('Second colorway'));
});
