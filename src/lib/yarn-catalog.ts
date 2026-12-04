import { yarnLibrary } from './model.ts';
import { cascadeShades, spindriftShades, type ShadeRow } from './yarn-shades.ts';

export const yarnCollections = {
  spindrift: {
    label: 'Jamieson’s Spindrift',
    short: 'Spindrift',
    source: 'https://heritagespinning.com/wp-content/uploads/2026/01/SpindriftDigitalShadeCards.pdf',
  },
  cascade: {
    label: 'Cascade 220',
    short: 'Cascade 220',
    source: 'https://www.cascadeyarns.com/product/cascade-220',
  },
  studio: { label: 'Purlmere palette', short: 'Purlmere', source: '' },
} as const;
export const blackIceReference = 'https://www.yarnbarn.com/yarn/colorcard.asp?partNo=KY-JAM-SSSP';

export type YarnCollection = keyof typeof yarnCollections;
export const colorFamilies = [
  'Neutral', 'Brown', 'Red', 'Pink', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Purple',
] as const;
export type ColorFamily = (typeof colorFamilies)[number];

export interface CatalogYarn {
  collection: YarnCollection;
  code: string;
  shade: string;
  name: string;
  color: string;
  family: ColorFamily;
}

// The source photos contain highlights and strand shadows. Purlmere uses the
// middle 70% of yarn luminances from each central crop to estimate its sRGB.
// Fiber endpoints preserve measured chroma differences at the base luminance.
const fiberPairs = new Map<string, readonly [string, string]>();

export function lookupYarnFibers(hex: string): readonly [string, string] | undefined {
  return fiberPairs.get(hex.toUpperCase());
}

function classifyColor(hex: string): ColorFamily {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), span = max - min;
  const value = (max + min) / 2;
  if (span < 0.065 || (span < 0.14 && (value > 0.72 || value < 0.2))) return 'Neutral';
  const sector = max === r ? (g - b) / span : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  const hue = (sector * 60 + 360) % 360;
  if (hue >= 8 && hue < 52 && value < 0.55 && span < 0.49) return 'Brown';
  if (hue < 12 || hue >= 342) return value > 0.64 ? 'Pink' : 'Red';
  if (hue < 43) return 'Orange';
  if (hue < 68) return 'Yellow';
  if (hue < 159) return 'Green';
  if (hue < 194) return 'Teal';
  if (hue < 260) return 'Blue';
  if (hue < 317) return 'Purple';
  return 'Pink';
}

function fromCard(collection: 'spindrift' | 'cascade', rows: readonly ShadeRow[]): CatalogYarn[] {
  return rows.map(([code, shade, color, fiberA, fiberB]) => {
    if (fiberA && fiberB) fiberPairs.set(color, [fiberA, fiberB]);
    return {
      collection, code, shade, color, family: classifyColor(color),
      // Keep the mill, number and name in exported projects and printable legends.
      name: shade + ' · ' + yarnCollections[collection].short + ' ' + code,
    };
  });
}

export const yarnCatalog: readonly CatalogYarn[] = [
  ...fromCard('cascade', cascadeShades),
  ...fromCard('spindrift', spindriftShades),
  ...yarnLibrary.map(({ name, color }) => ({
    collection: 'studio' as const, code: '', shade: name, name, color, family: classifyColor(color),
  })),
];

export function findCatalogYarn(name: string, color: string): CatalogYarn | undefined {
  const match = catalogByName.get(name);
  return match?.color === color.toUpperCase() ? match : undefined;
}
const catalogByName = new Map(yarnCatalog.map((yarn) => [yarn.name, yarn]));

function searchable(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f'’#]/g, '').toLowerCase();
}
// Common catalog spellings for the same numbered Spindrift yarn.
const spindriftAliases: Record<string, string> = {
  '101': 'Natural Shetland Black',
  '119': 'Mooskit/Sholmit',
  '530': 'Fuschia',
  '572': 'Red Currant',
  '629': 'Lupin',
  '726': 'Prussian Blue',
};
const searchIndex = yarnCatalog.map((yarn) => searchable([
  yarn.name, yarn.collection === 'spindrift' ? 'Jamieson’s of Shetland' : '',
  yarn.collection === 'spindrift' ? spindriftAliases[yarn.code] || '' : '',
  yarnCollections[yarn.collection].label, yarn.family, yarn.color,
].join(' ')));

export function filterYarnCatalog(query: string, collection: YarnCollection | '', family: ColorFamily | '') {
  const words = searchable(query).trim().split(/\s+/).filter(Boolean);
  return yarnCatalog.filter((yarn, index) =>
    (!collection || yarn.collection === collection) &&
    (!family || yarn.family === family) &&
    words.every((word) => searchIndex[index].includes(word)),
  );
}
