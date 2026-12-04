import assert from 'node:assert/strict';
import test from 'node:test';
import { filterYarnCatalog, findCatalogYarn, lookupYarnFibers, yarnCatalog } from '../src/lib/yarn-catalog.ts';
import { makeProject, updateYarn } from '../src/lib/model.ts';
import { parseProject } from '../src/lib/files.ts';

test('shared shade numbers retain their suffix and survive a project round trip', () => {
  const matches = filterYarnCatalog('9465', 'cascade', '');
  assert.deepEqual(matches.map((y) => [y.code, y.shade]), [
    ['9465', 'Vashon Island Heather'], ['9465B', 'Burnt Orange'],
  ]);
  const orange = matches[1];
  const project = updateYarn(makeProject('reedbank'), 1, { name: orange.name, color: orange.color });
  const slot = parseProject(JSON.stringify(project)).yarns[0];
  assert.equal(findCatalogYarn(slot.name, slot.color), orange);
  assert.notEqual(matches[0].color, orange.color);
});

test('shade numbers and common catalog spellings identify the same Spindrift yarn', () => {
  for (const [query, code] of [
    ['woodgreen', '318'], ['Black Ice', '1341'], ['red currant', '572'],
    ["Jamieson's Spindrift 103", '103'],
  ]) {
    assert.ok(filterYarnCatalog(query, 'spindrift', '').some((y) => y.code === code));
  }
  const keys = yarnCatalog.map((y) => y.collection + '/' + (y.code || y.shade));
  assert.equal(new Set(keys).size, keys.length);
});

test('measured fiber colors add hue variation without adding a second set of shadows', () => {
  function luminance(hex) {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  }
  const heather = filterYarnCatalog('1087', 'cascade', '')[0];
  assert.ok(lookupYarnFibers(heather.color.toLowerCase()));
  for (const { color } of yarnCatalog) {
    for (const fiber of lookupYarnFibers(color) || []) {
      assert.ok(Math.abs(luminance(color) - luminance(fiber)) < 0.6, color);
    }
  }
});
