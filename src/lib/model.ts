export interface Yarn {
  id: number;
  name: string;
  color: string;
  symbol: string;
}

export const garmentPlacementLabels = {
  'all-over': 'All-over knit',
  yoke: 'Circular yoke',
  'hem-cuffs': 'Hem & cuffs',
  body: 'Body band',
  'body-sleeves': 'Body & sleeve bands',
} as const;
export type GarmentPlacement = keyof typeof garmentPlacementLabels;

export function isGarmentPlacement(value: unknown): value is GarmentPlacement {
  return typeof value === 'string' && Object.hasOwn(garmentPlacementLabels, value);
}

export interface Project {
  version: 1;
  id: string;
  name: string;
  description?: string;
  knithubUrl?: string;
  /** The physical sample this chart was developed from. */
  specimen?: 'selburose';
  /** User-supplied photograph of the finished piece, stored with the design. */
  finishedPhoto?: { dataUrl: string; caption: string; signature: string };
  width: number;
  height: number;
  cells: number[];
  yarns: Yarn[];
  /** Keep deleted slots distinct from yarns added later, including pasted blocks. */
  nextYarnId?: number;
  gaugeStitches: number;
  gaugeRows: number;
  repeatX: number;
  repeatY: number;
  direction: 'bottom-up' | 'top-down';
  shape: 'flat' | 'arc' | 'circle';
  garment: {
    bodyStitches: number;
    bandRow: number;
    phase: number;
    placement?: GarmentPlacement;
    echoTrim?: boolean;
    /** The all-over pullover uses the first yarn for its ribbing unless specified. */
    ribYarn?: number | 'pattern';
  };
  readingRow: number;
  /** Flat knitting starts at the right on row one and alternates on each row. */
  readingMode?: 'round' | 'flat';
}

/** Files saved before construction choices retain their original projection. */
export function garmentPlacement(project: Project): GarmentPlacement {
  return project.garment.placement ?? (project.specimen === 'selburose' ? 'body-sleeves' : 'body');
}

export function ribbingYarn(project: Project): Yarn | undefined {
  const choice = project.garment.ribYarn;
  if (choice === 'pattern') return undefined;
  return project.yarns.find(yarn => yarn.id === choice) ?? project.yarns[0];
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Block {
  width: number;
  height: number;
  cells: number[];
}

export type Transform =
  | 'flip-x'
  | 'flip-y'
  | 'rotate-cw'
  | 'rotate-ccw'
  | 'rotate-180'
  | 'shift-left'
  | 'shift-right'
  | 'shift-up'
  | 'shift-down';

export type Sample = 'reedbank' | 'tideline' | 'moorland' | 'blank';
export const MAX_CHART_SIZE = 400;
export const MAX_RENDER_SIZE = 800;
export const MAX_YARNS = 40;
export const EMPTY = 0;

/** Original digital yarn colors. Each project owns independent numbered slots. */
export const yarnLibrary = [
  { name: 'Lake', color: '#284F58' },
  { name: 'Oat', color: '#E5D5B9' },
  { name: 'Heather', color: '#713853' },
  { name: 'Lichen', color: '#87927B' },
  { name: 'Ecru', color: '#F1E9D8' },
  { name: 'Sloe', color: '#414252' },
  { name: 'Madder', color: '#AA584B' },
  { name: 'Moss', color: '#586455' },
  { name: 'Clay', color: '#C78872' },
  { name: 'Marigold', color: '#BD974F' },
  { name: 'Mist', color: '#B6C4C3' },
  { name: 'Peat', color: '#5A4B44' },
];

const symbols = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789abcdefghijk';

const samples = {
  reedbank: {
    name: 'Reedbank',
    palette: [0, 1],
    rows: [
      '000001000000',
      '000011000100',
      '000111001100',
      '000010011000',
      '000010010000',
      '001010010000',
      '000111100000',
      '000010000000',
    ],
  },
  tideline: {
    name: 'Tideline',
    palette: [0, 10, 4],
    rows: [
      '011000011000',
      '100100100100',
      '000011000011',
      '000000000000',
      '000022000022',
      '200200200200',
      '022000022000',
      '000000000000',
    ],
  },
  moorland: {
    name: 'Moorland',
    palette: [2, 1, 9],
    rows: [
      '000001000000',
      '000011100000',
      '000110110000',
      '001102011000',
      '000110110000',
      '000011100000',
      '000001000000',
      '020000000200',
    ],
  },
};

export function makeProject(sample: Sample = 'reedbank'): Project {
  const blank = sample === 'blank';
  const design = samples[blank ? 'reedbank' : sample];
  const yarns = design.palette.map((libraryIndex, slot) => ({
    ...yarnLibrary[libraryIndex],
    id: slot + 1,
    symbol: symbols[slot],
  }));
  return {
    version: 1,
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'project-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9),
    name: blank ? 'Untitled design' : design.name,
    width: blank ? 10 : design.rows[0].length,
    height: blank ? 10 : design.rows.length,
    cells: blank
      ? Array(100).fill(EMPTY)
      : Array.from(design.rows.join(''), (value) => Number(value) + 1),
    yarns,
    gaugeStitches: 24,
    gaugeRows: 32,
    repeatX: blank ? 1 : 5,
    repeatY: blank ? 1 : 3,
    direction: 'bottom-up',
    shape: 'flat',
    garment: { bodyStitches: 240, bandRow: 48, phase: 0, placement: 'yoke' },
    readingRow: 1,
  };
}

function integerInRange(n: number, min: number, max: number): boolean {
  return Number.isInteger(n) && n >= min && n <= max;
}

function inChart(p: Block, x: number, y: number): boolean {
  return integerInRange(x, 0, p.width - 1) && integerInRange(y, 0, p.height - 1);
}

function isYarn(p: Project, id: number): boolean {
  return id === EMPTY || p.yarns.some((yarn) => yarn.id === id);
}

/** Logical array coordinates are zero-based, top-left. Knitting numbers are one-based. */
export function stitchLabel(p: Project, x: number): number {
  return p.width - x;
}
export function rowLabel(p: Project, y: number): number {
  return p.direction === 'bottom-up' ? p.height - y : y + 1;
}

export function readFromLeft(p: Project, row: number): boolean {
  return p.readingMode === 'flat' && row % 2 === 0;
}

/** Empty cells keep their place in the chart but use no yarn. */
export function rowRuns(p: Project, row: number) {
  const y = p.direction === 'top-down' ? row - 1 : p.height - row;
  const fromLeft = readFromLeft(p, row);
  const runs: { id: number; count: number }[] = [];
  for (let i = 0; i < p.width; i++) {
    const x = fromLeft ? i : p.width - 1 - i;
    const id = p.cells[y * p.width + x];
    const last = runs[runs.length - 1];
    if (last?.id === id) last.count++;
    else runs.push({ id, count: 1 });
  }
  return runs;
}
export function getCell(p: Block, x: number, y: number): number {
  return inChart(p, x, y) ? p.cells[y * p.width + x] : EMPTY;
}

export function setCell(p: Project, x: number, y: number, id: number): Project {
  if (!inChart(p, x, y) || !isYarn(p, id)) return p;
  const index = y * p.width + x;
  if (p.cells[index] === id) return p;
  const cells = p.cells.slice();
  cells[index] = id;
  return { ...p, cells };
}

/** Integer rasterization keeps a continuous stroke when pointer events are far apart. */
export function paintLine(
  p: Project,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  id: number,
): Project {
  if (!inChart(p, x0, y0) || !inChart(p, x1, y1) || !isYarn(p, id)) return p;
  const dx = Math.abs(x1 - x0),
    dy = -Math.abs(y1 - y0);
  const stepX = x0 < x1 ? 1 : -1,
    stepY = y0 < y1 ? 1 : -1;
  let balance = dx + dy;
  let cells = p.cells;
  for (;;) {
    const index = y0 * p.width + x0;
    if (cells[index] !== id) {
      if (cells === p.cells) cells = p.cells.slice();
      cells[index] = id;
    }
    if (x0 === x1 && y0 === y1) break;
    const twice = 2 * balance;
    if (twice >= dy) {
      balance += dy;
      x0 += stepX;
    }
    if (twice <= dx) {
      balance += dx;
      y0 += stepY;
    }
  }
  return cells === p.cells ? p : { ...p, cells };
}

function clipped(p: Block, rect: Rect): Rect {
  if (![rect.x, rect.y, rect.width, rect.height].every(Number.isInteger)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const x = Math.max(0, rect.x),
    y = Math.max(0, rect.y);
  const right = Math.min(p.width, rect.x + rect.width),
    bottom = Math.min(p.height, rect.y + rect.height);
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

function mapSelection(p: Project, rect: Rect, change: (id: number) => number): Project {
  const area = clipped(p, rect);
  let cells = p.cells;
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const index = y * p.width + x;
      const value = change(p.cells[index]);
      if (value === p.cells[index]) continue;
      if (cells === p.cells) cells = p.cells.slice();
      cells[index] = value;
    }
  }
  return cells === p.cells ? p : { ...p, cells };
}

export function fillRect(p: Project, rect: Rect, id: number): Project {
  return isYarn(p, id) ? mapSelection(p, rect, () => id) : p;
}

export function replaceSelection(p: Project, rect: Rect, mapping: Record<number, number>): Project {
  if (!Object.values(mapping).every((id) => isYarn(p, id))) return p;
  return mapSelection(p, rect, (id) => mapping[id] ?? id);
}

export function copyBlock(p: Block, rect: Rect): Block {
  const area = clipped(p, rect);
  const cells: number[] = [];
  for (let row = area.y; row < area.y + area.height; row++) {
    const start = row * p.width + area.x;
    cells.push(...p.cells.slice(start, start + area.width));
  }
  return { width: area.width, height: area.height, cells };
}

function putBlock(
  p: Project,
  block: Block,
  left: number,
  top: number,
  transparent: boolean,
): Project {
  if (!Number.isInteger(left) || !Number.isInteger(top)) return p;
  const area = clipped(p, { x: left, y: top, width: block.width, height: block.height });
  const ids = new Set([EMPTY, ...p.yarns.map((yarn) => yarn.id)]);
  let cells = p.cells;
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const value = block.cells[(y - top) * block.width + (x - left)];
      const index = y * p.width + x;
      if (!ids.has(value) || (transparent && value === EMPTY) || value === p.cells[index]) continue;
      if (cells === p.cells) cells = p.cells.slice();
      cells[index] = value;
    }
  }
  return cells === p.cells ? p : { ...p, cells };
}

export function pasteBlock(p: Project, block: Block, x: number, y: number): Project {
  return putBlock(p, block, x, y, true);
}

export function transformBlock(block: Block, op: Transform): Block {
  const w = block.width,
    h = block.height;
  const quarterTurn = op === 'rotate-cw' || op === 'rotate-ccw';
  const width = quarterTurn ? h : w,
    height = quarterTurn ? w : h;
  const cells = Array<number>(width * height);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let col = x,
        row = y;
      switch (op) {
        case 'flip-x':
          col = w - 1 - x;
          break;
        case 'flip-y':
          row = h - 1 - y;
          break;
        case 'rotate-cw':
          col = h - 1 - y;
          row = x;
          break;
        case 'rotate-ccw':
          col = y;
          row = w - 1 - x;
          break;
        case 'rotate-180':
          col = w - 1 - x;
          row = h - 1 - y;
          break;
        case 'shift-left':
          col = (x + w - 1) % w;
          break;
        case 'shift-right':
          col = (x + 1) % w;
          break;
        case 'shift-up':
          row = (y + h - 1) % h;
          break;
        case 'shift-down':
          row = (y + 1) % h;
          break;
      }
      cells[row * width + col] = block.cells[y * w + x];
    }
  }
  return { width, height, cells };
}

export function transformSelection(p: Project, rect: Rect, op: Transform): Project {
  const area = clipped(p, rect);
  if (area.width !== area.height && (op === 'rotate-cw' || op === 'rotate-ccw')) return p;
  return putBlock(p, transformBlock(copyBlock(p, area), op), area.x, area.y, false);
}

function withGrid(p: Project, width: number, height: number, cells: number[]): Project {
  return {
    ...p,
    width,
    height,
    cells,
    repeatX: Math.min(p.repeatX, Math.floor(MAX_RENDER_SIZE / width)),
    repeatY: Math.min(p.repeatY, Math.floor(MAX_RENDER_SIZE / height)),
    readingRow: Math.min(p.readingRow, height),
  };
}

/** Preserve the right edge and the row-one edge as dimensions change. */
export function resizeGrid(p: Project, width: number, height: number): Project {
  if (!integerInRange(width, 1, MAX_CHART_SIZE) || !integerInRange(height, 1, MAX_CHART_SIZE))
    return p;
  if (width === p.width && height === p.height) return p;
  const dx = width - p.width,
    dy = p.direction === 'bottom-up' ? height - p.height : 0;
  const cells = Array<number>(width * height).fill(EMPTY);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) cells[y * width + x] = getCell(p, x - dx, y - dy);
  }
  return withGrid(p, width, height, cells);
}

function spliceBand(
  p: Project,
  axis: 'row' | 'column',
  index: number,
  count: number,
  insert: boolean,
): Project {
  const isRow = axis === 'row',
    length = isRow ? p.height : p.width;
  if (
    !integerInRange(index, 0, insert ? length : length - 1) ||
    !integerInRange(count, 1, MAX_CHART_SIZE)
  )
    return p;
  const amount = insert ? count : Math.min(count, length - index);
  const newLength = length + (insert ? amount : -amount);
  if (!integerInRange(newLength, 1, MAX_CHART_SIZE)) return p;
  const width = isRow ? p.width : newLength,
    height = isRow ? newLength : p.height;
  const cells = Array<number>(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const coord = isRow ? y : x;
      if (insert && coord >= index && coord < index + amount) {
        cells[y * width + x] = EMPTY;
        continue;
      }
      const source = coord < index ? coord : coord + (insert ? -amount : amount);
      cells[y * width + x] = isRow ? getCell(p, x, source) : getCell(p, source, y);
    }
  }
  const result = withGrid(p, width, height, cells);
  if (isRow) {
    let marked = p.direction === 'top-down' ? p.readingRow - 1 : p.height - p.readingRow;
    if (marked >= index) {
      if (insert) marked += amount;
      else if (marked >= index + amount) marked -= amount;
      else marked = p.direction === 'top-down' ? index : index - 1;
    }
    result.readingRow = rowLabel(result, Math.max(0, Math.min(marked, height - 1)));
  }
  return result;
}

export function insertBand(p: Project, axis: 'row' | 'column', index: number, count = 1): Project {
  return spliceBand(p, axis, index, count, true);
}

export function deleteBand(p: Project, axis: 'row' | 'column', index: number, count = 1): Project {
  return spliceBand(p, axis, index, count, false);
}

function nextSlotId(p: Project): number {
  const next = Math.max(p.nextYarnId ?? 1, ...p.yarns.map((yarn) => yarn.id + 1));
  if (Number.isSafeInteger(next)) return next;
  // A portable file may already use the largest safe integer as a slot ID.
  const ids = new Set(p.yarns.map((slot) => slot.id));
  let id = 1;
  while (ids.has(id)) id++;
  return id;
}

export function addYarn(p: Project, yarn: Pick<Yarn, 'name' | 'color'>): Project {
  if (p.yarns.length >= MAX_YARNS || !yarn.name.trim() || !/^#[0-9a-f]{6}$/i.test(yarn.color))
    return p;
  const used = new Set(p.yarns.map((slot) => slot.symbol));
  const symbol = Array.from(symbols).find((value) => !used.has(value))!;
  const id = nextSlotId(p);
  return {
    ...p,
    nextYarnId: Math.min(Number.MAX_SAFE_INTEGER, id + 1),
    yarns: [...p.yarns, { ...yarn, id, symbol }],
  };
}

export function updateYarn(
  p: Project,
  id: number,
  patch: Partial<Pick<Yarn, 'name' | 'color' | 'symbol'>>,
): Project {
  const slot = p.yarns.find((yarn) => yarn.id === id);
  if (!slot) return p;
  const updated = { ...slot, ...patch };
  if (
    !updated.name.trim() ||
    !/^#[0-9a-f]{6}$/i.test(updated.color) ||
    !updated.symbol.trim() ||
    p.yarns.some((yarn) => yarn.id !== id && yarn.symbol === updated.symbol)
  )
    return p;
  return { ...p, yarns: p.yarns.map((yarn) => (yarn.id === id ? updated : yarn)) };
}

/** Exchange the yarns in two numbered slots without changing their chart symbols. */
export function swapYarns(p: Project, first: number, second: number): Project {
  const a = p.yarns.find((yarn) => yarn.id === first);
  const b = p.yarns.find((yarn) => yarn.id === second);
  if (!a || !b || a === b) return p;
  const yarns = p.yarns.map((slot) => {
    const incoming = slot === a ? b : slot === b ? a : null;
    return incoming ? { ...slot, name: incoming.name, color: incoming.color } : slot;
  });
  return { ...p, yarns };
}

export function removeYarn(p: Project, id: number, replacement = EMPTY): Project {
  if (
    p.yarns.length < 2 ||
    !p.yarns.some((slot) => slot.id === id) ||
    replacement === id ||
    !isYarn(p, replacement)
  )
    return p;
  return {
    ...p,
    nextYarnId: nextSlotId(p),
    yarns: p.yarns.filter((slot) => slot.id !== id),
    cells: p.cells.map((value) => (value === id ? replacement : value)),
    garment: p.garment.ribYarn === id
      ? { ...p.garment, ribYarn: replacement || undefined }
      : p.garment,
  };
}
