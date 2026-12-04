import {
  EMPTY,
  MAX_CHART_SIZE,
  MAX_RENDER_SIZE,
  MAX_YARNS,
  isGarmentPlacement,
  rowLabel,
  stitchLabel,
} from './model.ts';
import type { Project, Yarn } from './model.ts';
import { normalizeKnithubUrl } from './knithub.ts';
import { validateFinishedPhoto } from './finished-photo.ts';

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isText(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  );
}

function isNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isInt(value: unknown, min: number, max: number): value is number {
  return isNumber(value, min, max) && Number.isInteger(value);
}

function invalid(part: string): never {
  throw new Error('The project file contains an invalid ' + part + '.');
}

export function validateProject(value: unknown): Project {
  if (!isObject(value) || value.version !== 1) {
    throw new Error('This file needs Purlmere project format version 1.');
  }
  const {
    id,
    name,
    width,
    height,
    cells,
    yarns,
    nextYarnId,
    gaugeStitches,
    gaugeRows,
    repeatX,
    repeatY,
    direction,
    shape,
    garment,
    readingRow,
    readingMode,
    description,
  } = value;
  if (!isText(id, 128) || !id.trim() || !isText(name, 200)) invalid('design name or ID');
  if (description !== undefined && !isText(description, 10000)) invalid('description');
  const knithubUrl = normalizeKnithubUrl(value.knithubUrl);
  if (value.knithubUrl !== undefined && !knithubUrl) invalid('KnitHub chart link');
  if (!isInt(width, 1, MAX_CHART_SIZE) || !isInt(height, 1, MAX_CHART_SIZE)) invalid('grid size');
  if (!Array.isArray(yarns) || !yarns.length || yarns.length > MAX_YARNS) invalid('yarn list');
  if (nextYarnId !== undefined && !isInt(nextYarnId, 1, Number.MAX_SAFE_INTEGER))
    invalid('next yarn slot');
  const ids = new Set([EMPTY]),
    symbols = new Set<string>();
  const cleanYarns: Yarn[] = yarns.map((slot: unknown) => {
    if (
      !isObject(slot) ||
      !isInt(slot.id, 1, Number.MAX_SAFE_INTEGER) ||
      ids.has(slot.id) ||
      !isText(slot.symbol, 8) ||
      !slot.symbol.trim() ||
      symbols.has(slot.symbol) ||
      !isText(slot.name, 160) ||
      !slot.name.trim() ||
      typeof slot.color !== 'string' ||
      !/^#[\da-f]{6}$/i.test(slot.color)
    )
      invalid('yarn slot');
    ids.add(slot.id);
    symbols.add(slot.symbol);
    return { id: slot.id, name: slot.name, color: slot.color, symbol: slot.symbol };
  });
  if (
    !Array.isArray(cells) ||
    cells.length !== width * height ||
    !cells.every((cell) => typeof cell === 'number' && ids.has(cell))
  )
    invalid('stitch array');
  if (!isNumber(gaugeStitches, 0.01, 1000) || !isNumber(gaugeRows, 0.01, 1000)) invalid('gauge');
  if (
    !isInt(repeatX, 1, Math.floor(MAX_RENDER_SIZE / width)) ||
    !isInt(repeatY, 1, Math.floor(MAX_RENDER_SIZE / height))
  )
    invalid('repeat count');
  if (direction !== 'bottom-up' && direction !== 'top-down') invalid('knitting direction');
  if (shape !== 'flat' && shape !== 'arc' && shape !== 'circle') invalid('preview shape');
  if (
    !isObject(garment) ||
    !isInt(garment.bodyStitches, 1, 10000) ||
    !isInt(garment.bandRow, 0, 10000) ||
    !isInt(garment.phase, -10000, 10000) ||
    (garment.placement !== undefined && !isGarmentPlacement(garment.placement)) ||
    (garment.ribYarn !== undefined && garment.ribYarn !== 'pattern' &&
      !(typeof garment.ribYarn === 'number' && garment.ribYarn !== EMPTY && ids.has(garment.ribYarn))) ||
    (garment.echoTrim !== undefined && typeof garment.echoTrim !== 'boolean')
  )
    invalid('garment placement');
  if (!isInt(readingRow, 1, height)) invalid('knitting row');
  if (readingMode !== undefined && readingMode !== 'flat' && readingMode !== 'round')
    invalid('row reading method');
  return {
    version: 1,
    id,
    name,
    width,
    height,
    cells,
    yarns: cleanYarns,
    gaugeStitches,
    gaugeRows,
    repeatX,
    repeatY: shape === 'flat' ? repeatY : 1,
    direction,
    shape,
    readingRow,
    ...(readingMode === undefined ? {} : { readingMode }),
    garment: {
      bodyStitches: garment.bodyStitches,
      bandRow: garment.bandRow,
      phase: garment.phase,
      ...(garment.placement === undefined ? {} : { placement: garment.placement }),
      ...(garment.echoTrim === undefined ? {} : { echoTrim: garment.echoTrim }),
      ...(garment.ribYarn === undefined ? {} : { ribYarn: garment.ribYarn }),
    },
    ...(nextYarnId === undefined ? {} : { nextYarnId }),
    ...(description === undefined ? {} : { description }),
    ...(knithubUrl ? { knithubUrl } : {}),
    ...(value.specimen === 'selburose' ? { specimen: 'selburose' as const } : {}),
    ...(value.finishedPhoto === undefined ? {} : { finishedPhoto: validateFinishedPhoto(value.finishedPhoto) }),
  };
}

export function parseProject(json: string): Project {
  if (json.length > 4_000_000) throw new Error('Choose a Purlmere project smaller than 4 MB.');
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('This file could not be read as a Purlmere project.');
  }
  return validateProject(data);
}

const prefix = 'purlmere:design:v1:';
export const activeDraftKey = 'purlmere:active:v1';
const lastSeen = new Map<string, { revision: string; project: Project }>();

type SavedDraft = { revision: string; savedAt: number; project: Project };

function unpack(raw: string | null): SavedDraft | undefined {
  if (!raw) return;
  try {
    const entry: unknown = JSON.parse(raw);
    if (
      !isObject(entry) ||
      typeof entry.revision !== 'string' ||
      !isNumber(entry.savedAt, 0, Number.MAX_SAFE_INTEGER)
    )
      return;
    return {
      revision: entry.revision,
      savedAt: entry.savedAt,
      project: validateProject(entry.project),
    };
  } catch {
    return;
  }
}

function draftsIn(store: Storage): SavedDraft[] {
  const rows: SavedDraft[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key?.startsWith(prefix)) continue;
    const item = unpack(store.getItem(key));
    if (item) rows.push(item);
  }
  return rows.sort((a, b) => b.savedAt - a.savedAt);
}

export function listDrafts(): Project[] {
  try {
    return draftsIn(window.localStorage).map((entry) => entry.project);
  } catch {
    return [];
  }
}

export function readDraft(id?: string): Project | null {
  try {
    const store = window.localStorage;
    const chosen = id ?? store.getItem(activeDraftKey);
    let entry = chosen ? unpack(store.getItem(prefix + chosen)) : undefined;
    if (!entry && !id) entry = draftsIn(store)[0];
    if (!entry) return null;
    lastSeen.set(entry.project.id, { revision: entry.revision, project: entry.project });
    return entry.project;
  } catch {
    return null;
  }
}

function uniqueRevision(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function writeDraft(project: Project): void {
  const store = window.localStorage,
    key = prefix + project.id;
  const previous = unpack(store.getItem(key));
  const seen = lastSeen.get(project.id);
  const sameAsSeen =
    seen &&
    (seen.project === project ||
      (previous?.revision !== seen.revision &&
        JSON.stringify(validateProject(project)) ===
          JSON.stringify(validateProject(seen.project))));
  if (!(previous && sameAsSeen)) {
    const clean = validateProject(project);
    const revision = uniqueRevision(),
      savedAt = Date.now();
    if (previous && seen && previous.revision !== seen.revision) {
      if (JSON.stringify(previous.project) === JSON.stringify(clean)) {
        lastSeen.set(project.id, { revision: previous.revision, project });
        store.setItem(activeDraftKey, project.id);
        return;
      }
      // Each branch has genuine edits. Retain the newer on-disk version as a copy.
      const copy: Project = {
        ...previous.project,
        id: uniqueRevision(),
        name: previous.project.name.slice(0, 180) + ' (recovered)',
      };
      store.setItem(
        prefix + copy.id,
        JSON.stringify({ revision: uniqueRevision(), savedAt, project: copy }),
      );
    }
    store.setItem(key, JSON.stringify({ revision, savedAt, project: clean }));
    lastSeen.set(project.id, { revision, project });
  }
  // Reading an unchanged design in another tab must not overwrite newer changes.
  if (store.getItem(activeDraftKey) !== project.id) store.setItem(activeDraftKey, project.id);
}

/** Serialize the synchronous read/check/write across same-origin tabs on supported browsers. */
export async function saveDraft(project: Project): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    await navigator.locks.request('purlmere:design-write', () => writeDraft(project));
  } else {
    writeDraft(project);
  }
}

function basename(p: Project): string {
  return (
    p.name
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/[. ]+$/g, '')
      .slice(0, 100) || 'Purlmere design'
  );
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  // Give Safari enough time to start reading a large rendered file.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function downloadProject(p: Project): void {
  download(
    new Blob([JSON.stringify(p)], { type: 'application/json' }),
    basename(p) + '.purlmere.json',
  );
}

export async function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) =>
        result ? resolve(result) : reject(new Error('The image could not be exported.')),
      'image/png',
    );
  });
  download(blob, filename);
}

function newCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image export requires Canvas support in this browser.');
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, width, height);
  return [canvas, context];
}

function foreground(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#111111' : '#FFFFFF';
}

export function exportChartPNG(p: Project): Promise<void> {
  const step = Math.min(44, Math.max(8, Math.floor(3600 / Math.max(p.width, p.height))));
  const width = Math.max(360, p.width * step + 92);
  const left = Math.floor((width - p.width * step) / 2),
    top = 82,
    right = left + p.width * step,
    bottom = top + p.height * step;
  const [canvas, ctx] = newCanvas(width, bottom + 38);
  const brand = getComputedStyle(document.documentElement);
  ctx.fillStyle = brand.getPropertyValue('--brand-wine').trim();
  ctx.font = '24px Spectral, Georgia, serif';
  ctx.fillText(p.name || 'Untitled design', 18, 32, canvas.width - 36);
  ctx.fillStyle = brand.getPropertyValue('--brand-muted').trim();
  ctx.font = '13px Outfit, sans-serif';
  ctx.fillText('Purlmere   ·   ' + p.width + ' stitches × ' + p.height + ' rows', 18, 53);
  const slots = new Map(p.yarns.map((yarn) => [yarn.id, yarn]));
  ctx.font = Math.max(7, Math.floor(step * 0.45)) + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const slot = slots.get(p.cells[y * p.width + x]);
      const rx = left + x * step,
        ry = top + y * step;
      ctx.fillStyle = slot?.color ?? '#FFFFFF';
      ctx.fillRect(rx, ry, step, step);
      ctx.strokeStyle = '#A9ACA6';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(rx, ry, step, step);
      ctx.fillStyle = slot ? foreground(slot.color) : '#BABAB3';
      ctx.fillText(slot?.symbol ?? '·', rx + step / 2, ry + step / 2);
    }
  }
  ctx.fillStyle = brand.getPropertyValue('--brand-ink').trim();
  ctx.font = '11px sans-serif';
  const stride = step < 26 ? 5 : 1;
  for (let x = 0; x < p.width; x++) {
    const number = stitchLabel(p, x);
    if (number !== 1 && number % stride) continue;
    const px = left + (x + 0.5) * step;
    ctx.fillText(String(number), px, top - 10);
    ctx.fillText(String(number), px, bottom + 14);
  }
  for (let y = 0; y < p.height; y++) {
    const number = rowLabel(p, y);
    if (number !== 1 && number % stride) continue;
    const py = top + (y + 0.5) * step;
    ctx.fillText(String(number), left - 17, py);
    ctx.fillText(String(number), right + 17, py);
  }
  return downloadCanvas(canvas, basename(p) + ' chart.png');
}

export function exportLegendPNG(p: Project): Promise<void> {
  const [canvas, ctx] = newCanvas(760, 110 + p.yarns.length * 62);
  const brand = getComputedStyle(document.documentElement);
  ctx.fillStyle = brand.getPropertyValue('--brand-wine').trim();
  ctx.font = '28px Spectral, Georgia, serif';
  ctx.fillText(p.name || 'Untitled design', 32, 43, 690);
  ctx.fillStyle = brand.getPropertyValue('--brand-muted').trim();
  ctx.font = '16px Outfit, sans-serif';
  ctx.fillText('Purlmere yarn legend', 32, 72);
  p.yarns.forEach((slot, i) => {
    const top = 94 + i * 62;
    ctx.fillStyle = slot.color;
    ctx.fillRect(32, top, 42, 42);
    ctx.fillStyle = foreground(slot.color);
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(slot.symbol, 53, top + 28);
    ctx.textAlign = 'left';
    ctx.fillStyle = brand.getPropertyValue('--brand-ink').trim();
    ctx.font = '20px Outfit, sans-serif';
    ctx.fillText(slot.name, 92, top + 27, 620);
  });
  return downloadCanvas(canvas, basename(p) + ' yarn legend.png');
}

function symbolRows(p: Project): string[][] {
  const slots = new Map(p.yarns.map((slot) => [slot.id, slot.symbol]));
  return Array.from({ length: p.height }, (_, row) =>
    p.cells.slice(row * p.width, (row + 1) * p.width).map((id) => slots.get(id) ?? ''),
  );
}

export function exportChartCSV(p: Project): void {
  download(new Blob([chartCSV(p)], { type: 'text/csv;charset=utf-8' }), basename(p) + ' chart.csv');
}

function paletteIndices(p: Project): Map<number, number> {
  return new Map(p.yarns.map((yarn, index) => [yarn.id, index + 1]));
}

/** Numeric chart data uses the same palette indices as the corresponding bitmap. */
export function chartCSV(p: Project): string {
  const indices = paletteIndices(p);
  const rows = Array.from({ length: p.height }, (_, y) =>
    p.cells
      .slice(y * p.width, (y + 1) * p.width)
      .map((id) => indices.get(id) ?? EMPTY)
      .join(','),
  );
  return rows.join('\r\n') + '\r\n';
}

export function exportChartTXT(p: Project): void {
  const text = symbolRows(p)
    .map((row) => row.map((symbol) => symbol || '.').join(' '))
    .join('\n');
  download(
    new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }),
    basename(p) + ' chart.txt',
  );
}

/** BMP uses one indexed pixel per stitch, BGR palette entries and padded bottom-up rows. */
export function indexedChartBMP(p: Project): Uint8Array<ArrayBuffer> {
  const stride = Math.ceil(p.width / 4) * 4,
    paletteSize = p.yarns.length + 1;
  const offset = 54 + 4 * paletteSize,
    imageSize = stride * p.height;
  const bytes = new Uint8Array(offset + imageSize);
  const header = new DataView(bytes.buffer);
  bytes[0] = 0x42;
  bytes[1] = 0x4d;
  header.setUint32(2, bytes.length, true);
  header.setUint32(10, offset, true);
  header.setUint32(14, 40, true);
  header.setInt32(18, p.width, true);
  header.setInt32(22, p.height, true);
  header.setUint16(26, 1, true);
  header.setUint16(28, 8, true);
  header.setUint32(34, imageSize, true);
  header.setUint32(46, paletteSize, true);
  const palette = ['#FFFFFF', ...p.yarns.map((yarn) => yarn.color)];
  palette.forEach((hex, i) => {
    const rgb = parseInt(hex.slice(1), 16),
      index = 54 + i * 4;
    bytes[index] = rgb & 255;
    bytes[index + 1] = (rgb >> 8) & 255;
    bytes[index + 2] = (rgb >> 16) & 255;
  });
  const indices = paletteIndices(p);
  for (let y = 0; y < p.height; y++) {
    const start = offset + (p.height - 1 - y) * stride;
    for (let x = 0; x < p.width; x++) bytes[start + x] = indices.get(p.cells[y * p.width + x]) ?? 0;
  }
  return bytes;
}

export function exportChartBMP(p: Project): void {
  download(new Blob([indexedChartBMP(p)], { type: 'image/bmp' }), basename(p) + ' chart.bmp');
}
