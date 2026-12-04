import test from 'node:test';
import assert from 'node:assert/strict';
import { planRepeatWidth } from '../src/lib/repeat-width.ts';

test('a width between whole repeats gives the actual measures on both sides', () => {
  assert.deepEqual(planRepeatWidth(12, 24, 17), [
    { repeats: 3, stitches: 36, widthCm: 15, differenceCm: -2 },
    { repeats: 4, stitches: 48, widthCm: 20, differenceCm: 3 },
  ]);
});

test('exact conversions give one result and a narrow width never suggests zero repeats', () => {
  const exactTarget = 12 * 3 * 10 / 23.5;
  const [fit, extra] = planRepeatWidth(12, 23.5, (exactTarget / 2.54) * 2.54);
  assert.equal(fit.repeats, 3);
  assert.equal(fit.differenceCm, 0);
  assert.equal(extra, undefined);
  assert.deepEqual(planRepeatWidth(12, 24, 3), [
    { repeats: 1, stitches: 12, widthCm: 5, differenceCm: 2 },
  ]);
});

test('planning beyond the swatch preview still gives real counts; invalid measures give none', () => {
  assert.equal(planRepeatWidth(48, 26, 1000)[0].stitches, 2592);
  for (const values of [[0, 24, 20], [12, 0, 10], [12, 24, -1], [12, 24, NaN], [12, 24, 1e40]])
    assert.deepEqual(planRepeatWidth(...values), []);
});
