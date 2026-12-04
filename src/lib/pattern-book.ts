import { makeProject, type Project } from './model.ts';
import { yarnCatalog } from './yarn-catalog.ts';
import { makeSpecimenProject } from './specimen.ts';
import { makeYokeProject } from './yoke-design.ts';

/** Original border repeats. Each line describes stitches from left to right on the chart. */
const borders = {
  snowberry: {
    name: 'Snowberry chain',
    shades: ['587', '104', '230'],
    rows: [
      '000000000000',
      '111111111111',
      '000000000000',
      '010001000100',
      '101010101010',
      '111111111111',
      '020202020202',
      '111111111111',
      '101010101010',
      '010001000100',
      '000000000000',
      '111111111111',
    ],
  },
  bracken: {
    name: 'Bracken steps',
    shades: ['160', '343', '1130'],
    rows: [
      '0000000000000000',
      '1111111111111111',
      '0000000000000000',
      '2222000022220000',
      '0222200002222000',
      '0022220000222200',
      '0002222000022220',
      '0000222200002222',
      '0000111100001111',
      '1000011110000111',
      '1100001111000011',
      '1110000111100001',
      '1111000011110000',
      '0000000000000000',
      '2222222222222222',
      '0000000000000000',
    ],
  },
} as const;

function borderProject(key: keyof typeof borders): Project {
  const base = makeProject('blank');
  const border = borders[key];
  return {
    ...base,
    name: border.name,
    width: border.rows[0].length,
    height: border.rows.length,
    cells: Array.from(border.rows.join(''), (cell) => Number(cell) + 1),
    repeatX: 4,
    repeatY: 1,
    yarns: border.shades.map((code, i) => {
      const shade = yarnCatalog.find(
        (entry) => entry.collection === 'spindrift' && entry.code === code,
      )!;
      return {
        id: i + 1,
        symbol: String.fromCharCode(65 + i),
        name: shade.name,
        color: shade.color,
      };
    }),
    garment: { ...base.garment, placement: 'hem-cuffs', bandRow: 2 },
  };
}

export const studioPatterns = [
  { key: 'juniper', category: 'Circular yoke', make: makeYokeProject },
  { key: 'selburose', category: 'Photographed sweater', make: makeSpecimenProject },
  { key: 'snowberry', category: 'Hem and cuff border', make: () => borderProject('snowberry') },
  { key: 'bracken', category: 'Hem and cuff border', make: () => borderProject('bracken') },
  { key: 'reedbank', category: 'Botanical repeat', make: () => makeProject('reedbank') },
  { key: 'tideline', category: 'Wave repeat', make: () => makeProject('tideline') },
  { key: 'moorland', category: 'Diamond repeat', make: () => makeProject('moorland') },
] as const;
