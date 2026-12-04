import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProject } from '../src/lib/files.ts';
import { resizeGrid, setCell, swapYarns } from '../src/lib/model.ts';
import { makeSpecimenProject, specimenDetail, specimenMatch } from '../src/lib/specimen.ts';

test('a saved physical reference distinguishes a recolor from a changed motif', () => {
  const project = parseProject(JSON.stringify(makeSpecimenProject()));
  assert.equal(project.specimen, 'selburose');
  assert.equal(specimenMatch(project), 'original');
  assert.equal(specimenMatch(swapYarns(project, 1, 2)), 'recolored');
  const revised = setCell(project, 24, 24, 0);
  assert.equal(specimenMatch(revised), 'different');
  assert.equal(revised.specimen, 'selburose');
});

test('the photographed detail stays centered on the same live stitch after a resize', () => {
  for (const direction of ['bottom-up', 'top-down']) {
    const project = setCell({ ...makeSpecimenProject(), direction }, 24, 24, 0);
    const larger = resizeGrid(project, 52, 55);
    for (const p of [project, larger]) {
      const detail = specimenDetail(p);
      assert.deepEqual(
        [detail.width, detail.height, detail.repeatX, detail.repeatY],
        [47, 51, 1, 1],
      );
      assert.equal(detail.cells[25 * detail.width + 23], 0);
      assert.equal(detail.yarns, p.yarns);
    }
  }
});
