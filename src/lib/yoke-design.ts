import { makeProject, type Project } from './model.ts';
import { yarnCatalog } from './yarn-catalog.ts';

// Original 24-stitch Juniper repeat. Mirrored half rows keep its stepped
// branches centered. Each course carries at most two of the four yarns.
const mirrored = (half: string) => half + Array.from(half).reverse().join('');
const boughs = Array.from({ length: 24 }, (_, row) =>
  Array.from({ length: 12 }, (_, column) => {
    const fromStem = 11 - column;
    const stem = fromStem === 0 && row > 0 && row < 22;
    const branch = [1, 5, 9, 12].some(
      (tip, i) => fromStem <= 3 + i * 2 && row - tip - fromStem >= 0 && row - tip - fromStem <= 1,
    );
    const berry = Math.abs(row - 10) + column === 2 || Math.abs(row - 20) + column === 1;
    return stem || branch || berry ? 'A' : 'B';
  }).join(''),
);
const juniperRows = [
  'AAAAAAAAAAAA',
  'CACCACCACCAC',
  'ACCCACCCACCC',
  'CCCCCCCCCCCC',
  'AAAAAAAAAAAA',
  'ADDDAAADDDAA',
  'AADAAAAADAAA',
  'AAAAAAAAAAAA',
  'BBBBBBBBBBBB',
  'ABBBABBBABBB',
  'BBBBBBBBBBBB',
  ...boughs,
  'BBBBBBBBBBBB',
  'DBBBDBBBDBBB',
  'BBBBBBBBBBBB',
  'AAAAAAAAAAAA',
  'CCCCCAAAAACC',
  'ACCCACAAACAC',
  'AACAAACACAAA',
  'AAAAAAACAAAA',
  'AAAAAAAAAAAA',
  'DADADADADADA',
  'AAAAAAAAAAAA',
  'ACCCACCCACCC',
  'CCCCCCCCCCCC',
  'AAAAAAAAAAAA',
].map(mirrored);

export function makeYokeProject(): Project {
  const yarns = ['104', '292', '805', '230'].map((code, index) => {
    const shade = yarnCatalog.find(
      (yarn) => yarn.collection === 'spindrift' && yarn.code === code,
    )!;
    return { id: index + 1, symbol: 'ABCD'[index], name: shade.name, color: shade.color };
  });
  return {
    ...makeProject('blank'),
    name: 'Juniper Yoke',
    description: 'Stepped boughs in forest wool, with spruce borders and small ochre seeds.',
    width: 24,
    height: juniperRows.length,
    cells: Array.from(juniperRows.join(''), (value) => 'ABCD'.indexOf(value) + 1),
    yarns,
    nextYarnId: 5,
    gaugeStitches: 26,
    gaugeRows: 34,
    repeatX: 4,
    repeatY: 1,
    garment: { bodyStitches: 252, bandRow: 2, phase: 0, placement: 'yoke', echoTrim: true },
  };
}
