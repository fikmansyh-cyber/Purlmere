import assert from 'node:assert/strict';
import test from 'node:test';
import { photoDimensions, matchPhotoYarns, makePhotoProject } from '../src/lib/photo-chart.ts';
import { parseProject } from '../src/lib/files.ts';
import { yarnCatalog } from '../src/lib/yarn-catalog.ts';

const inks = ['868', '271', '104'].map((code) =>
  yarnCatalog.find((y) => y.collection === 'spindrift' && y.code === code),
);
const pixels = (items) =>
  new Uint8ClampedArray(
    items.flatMap((shade) =>
      shade
        ? [1, 3, 5].map((offset) => parseInt(shade.color.slice(offset, offset + 2), 16)).concat(255)
        : [0, 0, 0, 0],
    ),
  );

test('photo sampling corrects physical stitch aspect and caps both dimensions on tall images', () => {
  assert.deepEqual(photoDimensions(300, 200, 36, 24, 32), { width: 36, height: 32 });
  assert.deepEqual(photoDimensions(1, 1000, 120, 24, 32), { width: 1, height: 400 });
});

test('photo conversion identifies exact real shade samples and preserves transparent stitches', () => {
  const pattern = matchPhotoYarns(
    pixels([inks[1], inks[1], inks[0], null, inks[1], inks[2]]),
    3,
    2,
    4,
    'spindrift',
  );
  assert.equal(pattern.shades[0].name, inks[1].name);
  assert.deepEqual(
    pattern.cells.map((id) => pattern.shades[id - 1]?.name),
    [inks[1].name, inks[1].name, inks[0].name, undefined, inks[1].name, inks[2].name],
  );
  const reduced = matchPhotoYarns(pixels(inks), 3, 1, 2, 'cascade');
  assert.ok(reduced.shades.length <= 2);
  assert.ok(reduced.shades.every((shade) => shade.collection === 'cascade'));
});

test('a manually merged shade survives serialization and all transparent photos remain empty', () => {
  const pattern = matchPhotoYarns(pixels([inks[1], inks[0], null]), 3, 1, 2, 'spindrift');
  const project = makePhotoProject('Leaf', pattern, [inks[2], inks[2]], 21, 27);
  assert.equal(project.yarns.length, 1);
  assert.deepEqual(project.cells, [1, 1, 0]);
  assert.equal(project.gaugeStitches, 21);
  assert.equal(project.specimen, undefined);
  assert.deepEqual(parseProject(JSON.stringify(project)), project);
  assert.deepEqual(matchPhotoYarns(pixels([null]), 1, 1, 3, 'cascade').shades, []);
});
