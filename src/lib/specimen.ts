import { makeProject, type Project } from './model.ts';

export const sweaterSpecimen = {
  name: 'Selbu rose',
  photo: '/assets/selburose-sweater.webp',
  detailPhoto: '/assets/selburose-detail.webp',
  photoAlt: 'A person wearing a deep green Norwegian sweater with rows of pale eight-petal roses across the body and sleeves.',
  detailAlt: 'Individual green and pale wool stitches form an eight-petal rose framed by diamonds and small chequered squares.',
  photographer: 'Nils R. Barth',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Selburose-sweater.jpg',
  detailUrl: 'https://commons.wikimedia.org/wiki/File:Selburose-detail.jpg',
  license: 'Public domain',
  description: 'Charted from the eight-petal rose on the photographed sweater. The yarn shades are sampled from the close-up.',
} as const;

// Transcribed from Barth's close-up, in rows from the centre towards the edge
// of one diamond. The black spaces in the four axial petals and the chequered
// border squares are individual dark stitches. The horizontal stalk skips the
// two stitches immediately alongside the centre, as in the photograph.
const quadrant = [
  '#.#######.#.###...#.##..#',
  '##.....###.###.#.#..#..#',
  '#.#.....#####...#.....#',
  '#..#.....###.#.#....##',
  '#...#.....#...#.....#',
  '#....#####.#.#.#####',
  '#....####...#..#.#.',
  '##...###.#.#...##.',
  '###..##...#....#.',
  '.###.#.#.#.....#',
  '#.###...#.#####',
  '.###.#.#..#.#.',
  '###...#...##.',
  '##.#.#....#.',
  '#...#.....#',
  '.#.#.#####',
  '..#..#.#.',
  '.#...##.',
  '#....#.',
  '.....#',
  '##.##',
  '#..#',
  '..#',
  '.#',
  '#',
];

const halfDrop = quadrant.length - 1;
const chartSize = 2 * halfDrop;
const ground = '#263B3D';
const rose = '#C4C1BC';

// Adjacent roses are displaced by half a repeat both horizontally and
// vertically. Mirroring only the four quadrants preserves the asymmetry of
// horizontal and vertical stalks. The rectangular chart tiles without seams.
const chart = Array.from({ length: chartSize * chartSize }, (_, index) => {
  const column = Math.abs((index % chartSize) - halfDrop);
  const row = Math.abs(Math.floor(index / chartSize) - halfDrop);
  const adjacent = column + row > halfDrop;
  const x = adjacent ? halfDrop - column : column;
  const y = adjacent ? halfDrop - row : row;
  return quadrant[y][x] === '#' ? 2 : 1;
});

export function makeSpecimenProject(): Project {
  return {
    ...makeProject('blank'),
    specimen: 'selburose',
    name: sweaterSpecimen.name,
    description: sweaterSpecimen.description,
    width: chartSize,
    height: chartSize,
    cells: [...chart],
    yarns: [
      { id: 1, name: 'Spruce wool', color: ground, symbol: 'A' },
      { id: 2, name: 'Natural wool', color: rose, symbol: 'B' },
    ],
    nextYarnId: 3,
    repeatX: 3,
    repeatY: 3,
    // Gauge and body count set the scale of this illustrative pullover.
    // The photographed garment has no documented gauge or stitch count.
    gaugeStitches: 26,
    gaugeRows: 34,
    garment: { bodyStitches: 240, bandRow: 3, phase: 12 },
  };
}

/** The 1,204 × 904 photographic detail spans about 47 stitches and 51 rows. */
export function specimenDetail(project: Project): Project {
  const width = 47;
  const height = 51;
  // Match resizeGrid's right-edge and row-one anchors, so extending the grid
  // leaves the photographed rose in the same place. Its centre was (24, 24).
  const centreX = halfDrop + project.width - chartSize;
  const centreY = halfDrop + (project.direction === 'bottom-up' ? project.height - chartSize : 0);
  const left = centreX - Math.floor(width / 2);
  const top = centreY - Math.floor(height / 2);
  const wrap = (value: number, count: number) => ((value % count) + count) % count;
  const cells = Array.from({ length: width * height }, (_, i) => {
    const x = wrap(left + (i % width), project.width);
    const y = wrap(top + Math.floor(i / width), project.height);
    return project.cells[y * project.width + x];
  });
  return { ...project, width, height, cells, shape: 'flat', repeatX: 1, repeatY: 1, readingRow: 1 };
}

/** A reordered palette still matches if it gives the same stitches the same colors. */
export function specimenMatch(project: Project): 'original' | 'recolored' | 'different' {
  if (project.width !== chartSize || project.height !== chartSize || project.cells.length !== chart.length) {
    return 'different';
  }
  const roles = new Map<number, number>();
  for (let i = 0; i < chart.length; i++) {
    const yarnId = project.cells[i];
    if (yarnId === 0) return 'different';
    const recorded = roles.get(chart[i]);
    if (recorded !== undefined && recorded !== yarnId) return 'different';
    roles.set(chart[i], yarnId);
  }
  if (roles.get(1) === roles.get(2)) return 'different';
  const colorFor = (role: number) => project.yarns.find((yarn) => yarn.id === roles.get(role))?.color.toUpperCase();
  if (colorFor(1) === ground && colorFor(2) === rose) return 'original';
  return 'recolored';
}
