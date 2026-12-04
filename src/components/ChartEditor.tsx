import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, Ref } from 'react';
import {
  MAX_YARNS,
  copyBlock,
  deleteBand,
  fillRect,
  getCell,
  insertBand,
  pasteBlock,
  readFromLeft,
  replaceSelection,
  transformBlock,
  transformSelection,
} from '../lib/model';
import type { Block, Project, Rect } from '../lib/model';
import { fillMirrored, paintMirrored, type MirrorMode } from '../lib/mirror-paint';
import {
  chartDragKind,
  chartViewport,
  initialChartScroll,
  scrollForChartPoint,
  type ChartTool as Mode,
  type ChartScale,
} from '../lib/chart-viewport';
import { PhotoChartDialog } from './PhotoChartDialog';
import RowReader from './RowReader';
import KnittingLight from './KnittingLight';
import './chart.css';

export type ChartTools = { chooseInk: (id: number) => void };
type Props = {
  project: Project;
  activeYarn: number;
  spotlightYarn?: number | null;
  onSelectionChange?: (area: Rect | null) => void;
  toolsRef?: Ref<ChartTools>;
  onSelectYarn: (id: number) => void;
  onAddYarn?: () => void;
  onChange: (next: Project) => void;
  onCreateProject?: (next: Project) => void;
  knitMode?: boolean;
  onKnitModeChange?: (active: boolean) => void;
  onPreview?: (next: Project | null) => void;
  onReadRow?: (row: number, readingMode?: Project['readingMode']) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};
type DrawingTool = Mode | 'erase';
type Point = { x: number; y: number };
type Paste = Point & { block: Block };
type Operation = Parameters<typeof transformBlock>[1];
type Hit = { point: Point; axis?: 'row' | 'column' };
type Pinch = { distance: number; zoom: number; anchor: Point };
type Drag = {
  pointer: number;
  start: Point;
  last: Point;
  source: Project;
  draft?: Project;
  selection?: Rect;
  axis?: 'row' | 'column';
  edges?: { left: boolean; right: boolean; top: boolean; bottom: boolean };
  kind: Mode | 'move' | 'resize' | 'paste';
};

const paths = {
  paint: 'm3.5 16.5-1 4 4-1L18 8l-3-3z M13.5 6.5l3 3 M15 5l1.5-1.5a2.1 2.1 0 0 1 3 3L18 8',
  erase: 'm3 13 10-10 8 8-10 10H9z M7 9l8 8 M11 21h10',
  fill: 'm4 11 7-7 8 8-7 7z M4 11h14 M9 3l4 4 M20 14s-2 2.6-2 3.7a2 2 0 0 0 4 0C22 16.6 20 14 20 14z',
  select:
    'M4 9V5a1 1 0 0 1 1-1h4 M12 4h3 M18 4h1a1 1 0 0 1 1 1v4 M20 12v3 M20 18v1a1 1 0 0 1-1 1h-4 M12 20H9 M6 20H5a1 1 0 0 1-1-1v-4 M4 12v-1',
  pan: 'M7 12V7a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 1 1 3 0v6-5a1.5 1.5 0 1 1 3 0v6-3a1.5 1.5 0 1 1 3 0v6c0 4-2 6-5 6h-2c-2 0-4-1-5-3l-3-5a1.5 1.5 0 0 1 2.5-1.5L8 14',
  undo: 'M8 5 3 10l5 5 M4 10h10a6 6 0 0 1 6 6v2',
  redo: 'm16 5 5 5-5 5 M20 10H10a6 6 0 0 0-6 6v2',
  fit: 'M8 4H4v4 M16 4h4v4 M4 16v4h4 M20 16v4h-4 M8 8h8v8H8z',
  minus: 'M5 12h14',
  plus: 'M5 12h14 M12 5v14',
  chevron: 'm7 10 5 5 5-5',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  more: 'M4 12h.02 M12 12h.02 M20 12h.02',
  grid: 'M3.5 3.5h17v17h-17z M9 3.5v17 M15 3.5v17 M3.5 9h17 M3.5 15h17',
  check: 'm4 12 5 5 11-12',
  close: 'm6 6 12 12 M18 6 6 18',
  book: 'M3 4.5q4.5-1.5 9 1.5 4.5-3 9-1.5v14q-4.5-1.5-9 1.5-4.5-3-9-1.5z M12 6v14',
  mirror: 'M12 3v3m0 3v3m0 3v3m0 2v1 M3 17l6-12v12z M21 17 15 5v12z',
};
function Icon({ name, size = 17 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3.5 : 1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
function spanning(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}
function contains(r: Rect, p: Point) {
  return p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
}
function bounded(r: Rect, p: Pick<Project, 'width' | 'height'>): Rect {
  const width = Math.max(1, Math.min(r.width, p.width));
  const height = Math.max(1, Math.min(r.height, p.height));
  return { x: clamp(r.x, p.width - width), y: clamp(r.y, p.height - height), width, height };
}
const rowNumber = (p: Project, row: number) =>
  p.direction === 'top-down' ? row + 1 : p.height - row;
const modes: { key: DrawingTool; label: string; title: string }[] = [
  { key: 'paint', label: 'Draw', title: 'Draw stitches (Ctrl+Alt+B)' },
  { key: 'erase', label: 'Erase', title: 'Erase stitches (Backspace)' },
  { key: 'fill', label: 'Fill', title: 'Fill a rectangle (Ctrl+Alt+F)' },
  { key: 'select', label: 'Select', title: 'Select stitches (Ctrl+Alt+S)' },
  { key: 'pan', label: 'Pan', title: 'Pan the chart' },
];
const toolHint: Record<DrawingTool, string> = {
  paint: 'Drag to draw stitches',
  erase: 'Drag to erase stitches',
  fill: 'Drag to fill a rectangle',
  select: 'Drag to select stitches',
  pan: 'Drag to move the chart',
};
function shiftBlock(block: Block, count: number, direction: string): Block {
  const horizontal = direction === 'left' || direction === 'right';
  const step = count * (direction === 'left' || direction === 'up' ? -1 : 1);
  const cells = block.cells.map((_, index) => {
    const x = index % block.width,
      y = Math.floor(index / block.width);
    const dx = horizontal ? step : 0,
      dy = horizontal ? 0 : step;
    const ox = (((x - dx) % block.width) + block.width) % block.width,
      oy = (((y - dy) % block.height) + block.height) % block.height;
    return block.cells[oy * block.width + ox];
  });
  return { ...block, cells };
}
const operations: { key: Operation; label: string }[] = [
  { key: 'flip-x', label: 'Flip horizontally' },
  { key: 'flip-y', label: 'Flip vertically' },
  { key: 'rotate-cw', label: 'Rotate 90°' },
  { key: 'rotate-180', label: 'Rotate 180°' },
  { key: 'rotate-ccw', label: 'Rotate 270°' },
];

const lightInk = '#ffffff';
function symbolColor(hex: string) {
  const rgb = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = rgb.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  const contrastWithBlack = (luminance + 0.05) / 0.05;
  const contrastWithWhite = 1.05 / (luminance + 0.05);
  return contrastWithBlack > contrastWithWhite ? '#000000' : lightInk;
}

export default function ChartEditor({
  project,
  activeYarn,
  spotlightYarn,
  onSelectionChange,
  toolsRef,
  onSelectYarn,
  onAddYarn,
  onChange,
  onCreateProject,
  knitMode,
  onKnitModeChange,
  onPreview,
  onReadRow,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const chartInk = useRef<{ accent: string; ink: string; paper: string; muted: string } | null>(null);
  const yarnStrip = useRef<HTMLDivElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag | null>(null);
  const touches = useRef(new Map<number, Point>());
  const touchStart = useRef<{ selection: Rect | null; paste: Paste | null; cursor: Point; row?: number } | null>(null);
  const pinch = useRef<Pinch | null>(null);
  const space = useRef<'idle' | 'pressed' | 'panning'>('idle');
  const [handHeld, setHandHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const zoomAnchor = useRef<{ stitch: Point; screen: Point } | null>(null);
  const fitReturn = useRef<{ scale: 'zoom' | 'edit'; stitch: Point } | null>(null);
  const opened = useRef<string | null>(null);
  const previousView = useRef<{ width: number; height: number; cell: number } | null>(null);
  const clipboard = useRef<Block | null>(null);
  const previousYarn = useRef(activeYarn || project.yarns[0].id);
  const [mode, setMode] = useState<Mode>('paint');
  const [localKnitMode, setLocalKnitMode] = useState(false);
  const knitting = knitMode ?? localKnitMode;
  const [mirror, setMirror] = useState<MirrorMode>('off');
  const [photoOpen, setPhotoOpen] = useState(false);
  const [selection, setSelection] = useState<Rect | null>(null);
  const [paste, setPaste] = useState<Paste | null>(null);
  const [draft, setDraft] = useState<Project | null>(null);
  const [cursor, setCursor] = useState<Point>({ x: 0, y: 0 });
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [hover, setHover] = useState<Point | null>(null);
  const [zoom, setZoom] = useState(1);
  const [scale, setScale] = useState<ChartScale>('edit');
  const fit = scale === 'fit';
  const [symbols, setSymbols] = useState<boolean | null>(null);
  const showSymbols = symbols ?? knitting;
  const [menu, setMenu] = useState<'actions' | 'replace' | 'shift' | 'bands' | null>(null);
  const [mapping, setMapping] = useState<Record<number, number>>({});
  const [shiftAxis, setShiftAxis] = useState('right');
  const [shiftCount, setShiftCount] = useState(1);
  const [bandAxis, setBandAxis] = useState<'row' | 'column'>('row');
  const [bandCount, setBandCount] = useState(1);
  const [announcement, setAnnouncement] = useState('');
  const [view, setView] = useState({ width: 0, height: 0, left: 0, top: 0 });
  const activeSlot = project.yarns.find((yarn) => yarn.id === activeYarn);
  const pickedTool: DrawingTool = mode === 'paint' && !activeSlot ? 'erase' : mode;
  useLayoutEffect(() => {
    const strip = yarnStrip.current;
    const chip = strip?.querySelector('[aria-pressed="true"]');
    if (!strip || !chip || !strip.clientWidth) return;
    const visible = strip.getBoundingClientRect();
    const selected = chip.getBoundingClientRect();
    if (selected.left < visible.left) strip.scrollLeft += selected.left - visible.left;
    else if (selected.right > visible.right) strip.scrollLeft += selected.right - visible.right;
  }, [activeYarn, knitting, view.width]);
  useEffect(() => {
    if (activeSlot) previousYarn.current = activeSlot.id;
  }, [activeSlot]);
  const displayed = draft || project;
  const geometry = chartViewport(project, view, scale, zoom);
  const { ruler, cell, width: sw, height: sh, inset } = geometry;
  const shownZoom = cell / 27;
  const origin = {
    x: inset.x - view.left,
    y: inset.y - view.top,
  };
  const actualSelection = useMemo(
    () => selection ? bounded(selection, project) : null,
    [selection, project.width, project.height],
  );
  useEffect(() => {
    onSelectionChange?.(actualSelection);
  }, [actualSelection, onSelectionChange]);
  const target = actualSelection || {
    x: clamp(cursor.x, project.width - 1),
    y: clamp(cursor.y, project.height - 1),
    width: 1,
    height: 1,
  };
  const adjustment = useMemo(() => {
    if (menu !== 'shift' && menu !== 'replace') return null;
    const block = paste?.block || copyBlock(project, target);
    return menu === 'shift'
      ? shiftBlock(block, shiftCount, shiftAxis)
      : { ...block, cells: block.cells.map((id) => mapping[id] ?? id) };
  }, [
    menu,
    paste,
    project,
    target.x,
    target.y,
    target.width,
    target.height,
    shiftAxis,
    shiftCount,
    mapping,
  ]);
  const chosen = hover || (keyboardFocus ? cursor : null);
  const readIndex =
    project.direction === 'top-down' ? project.readingRow - 1 : project.height - project.readingRow;
  const reading =
    chosen && chosen.x < project.width && chosen.y < project.height
      ? 'Row ' + rowNumber(project, chosen.y) + ', stitch ' + (project.width - chosen.x)
      : '';

  const refreshViewport = useCallback(() => {
    const el = viewport.current;
    if (!el || !el.clientWidth || !el.clientHeight) return;
    const next = {
      width: el.clientWidth,
      height: el.clientHeight,
      left: el.scrollLeft,
      top: el.scrollTop,
    };
    setView((old) =>
      old.width === next.width &&
      old.height === next.height &&
      old.left === next.left &&
      old.top === next.top
        ? old
        : next,
    );
  }, []);
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver(refreshViewport);
    observer.observe(el);
    refreshViewport();
    return () => observer.disconnect();
  }, [refreshViewport]);
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !view.width || !view.height || !el.clientWidth) return;
    const frame = project.id + '/' + project.width + '/' + project.height;
    const previous = previousView.current;
    previousView.current = { width: view.width, height: view.height, cell };
    const anchor = zoomAnchor.current;
    zoomAnchor.current = null;
    let scroll: Point;
    if (opened.current !== frame) {
      opened.current = frame;
      fitReturn.current = null;
      scroll = initialChartScroll(project, view, geometry, project.direction === 'top-down');
    } else if (anchor) {
      scroll = scrollForChartPoint(inset, cell, anchor.stitch, anchor.screen);
    } else if (previous && (previous.width !== view.width || previous.height !== view.height)) {
      const center = scale === 'fit' ? { x: project.width / 2, y: project.height / 2 } : {
        x: (el.scrollLeft - previous.width / 2) / previous.cell,
        y: (el.scrollTop - previous.height / 2) / previous.cell,
      };
      scroll = scrollForChartPoint(inset, cell, center, { x: view.width / 2, y: view.height / 2 });
    } else return;
    el.scrollLeft = scroll.x;
    el.scrollTop = scroll.y;
    refreshViewport();
  }, [
    project.id,
    project.direction,
    project.width,
    project.height,
    view.width,
    view.height,
    sw,
    sh,
    cell,
    scale,
    zoom,
    refreshViewport,
  ]);
  useEffect(() => {
    setSelection(null);
    setPaste(null);
    setDraft(null);
    setHover(null);
    setCursor({
      x: project.width - 1,
      y: project.direction === 'top-down' ? 0 : project.height - 1,
    });
    setMenu(null);
    drag.current = null;
    touches.current.clear();
    touchStart.current = null;
    pinch.current = null;
    space.current = 'idle';
    setHandHeld(false);
    setPanning(false);
  }, [project.id, project.width, project.height]);
  useEffect(() => {
    clipboard.current = null;
  }, [project.id]);
  useEffect(() => {
    if (!menu) return;
    function dismiss(e: globalThis.PointerEvent) {
      if (
        !menuBox.current?.contains(e.target as Node) &&
        !actionButton.current?.contains(e.target as Node)
      )
        setMenu(null);
    }
    function escape(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenu(null);
        actionButton.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !view.width || !view.height) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(view.width * dpr),
      pixelHeight = Math.round(view.height * dpr);
    if (el.width !== pixelWidth) el.width = pixelWidth;
    if (el.height !== pixelHeight) el.height = pixelHeight;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    if (!chartInk.current) {
      const css = getComputedStyle(el);
      chartInk.current = {
        accent: css.getPropertyValue('--brand-red').trim(),
        ink: css.getPropertyValue('--brand-ink').trim(),
        paper: css.getPropertyValue('--brand-surface').trim(),
        muted: css.getPropertyValue('--brand-muted').trim(),
      };
    }
    const { accent, ink, paper, muted: labelInk } = chartInk.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(origin.x, origin.y, displayed.width * cell, displayed.height * cell);
    const x0 = clamp(Math.floor(-origin.x / cell), displayed.width - 1);
    const y0 = clamp(Math.floor(-origin.y / cell), displayed.height - 1);
    const x1 = clamp(Math.ceil((view.width - origin.x) / cell), displayed.width);
    const y1 = clamp(Math.ceil((view.height - origin.y) / cell), displayed.height);
    const slots = new Map(
      displayed.yarns.map((yarn) => [yarn.id, { ...yarn, text: symbolColor(yarn.color) }]),
    );
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '500 ' + Math.min(15, Math.max(8, cell * 0.37)) + 'px system-ui, sans-serif';
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        let id = displayed.cells[y * displayed.width + x];
        if (
          paste &&
          x >= paste.x &&
          y >= paste.y &&
          x < paste.x + paste.block.width &&
          y < paste.y + paste.block.height
        ) {
          const block = adjustment || paste.block;
          id = block.cells[(y - paste.y) * block.width + x - paste.x] || id;
        } else if (!paste && adjustment && contains(target, { x, y })) {
          id = adjustment.cells[(y - target.y) * adjustment.width + x - target.x];
        }
        const yarn = slots.get(id),
          px = origin.x + x * cell,
          py = origin.y + y * cell;
        if (!yarn) continue;
        const muted = spotlightYarn != null && yarn.id !== spotlightYarn;
        ctx.globalAlpha = muted ? 0.18 : 1;
        ctx.fillStyle = yarn.color;
        ctx.fillRect(px, py, cell, cell);
        if (cell >= 8 && yarn.text === lightInk && !muted) {
          // A dark grid alone disappears into navy, charcoal and other deep yarns.
          const row = project.direction === 'top-down' ? y : displayed.height - y;
          ctx.fillStyle = (displayed.width - x) % 5 === 0 ? '#ffffff85' : '#ffffff48';
          ctx.fillRect(px, py, 1, cell);
          ctx.fillStyle = row % 5 === 0 ? '#ffffff85' : '#ffffff48';
          ctx.fillRect(px, py, cell, 1);
        }
        if (cell >= 13 && showSymbols) {
          ctx.fillStyle = yarn.text;
          ctx.fillText(yarn.symbol, px + cell / 2, py + cell / 2 + 0.5);
        }
      }
    }
    ctx.globalAlpha = 1;
    if (knitting) {
      ctx.fillStyle = 'rgb(255 255 255 / 67%)';
      ctx.fillRect(origin.x, origin.y, displayed.width * cell, readIndex * cell);
      ctx.fillRect(
        origin.x,
        origin.y + (readIndex + 1) * cell,
        displayed.width * cell,
        (displayed.height - readIndex - 1) * cell,
      );
    }
    if (cell >= 4) {
      ctx.strokeStyle = 'rgb(37 29 30 / 20%)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = x0; x <= x1; x++) {
        const px = origin.x + x * cell + 0.5;
        ctx.moveTo(px, origin.y + y0 * cell);
        ctx.lineTo(px, origin.y + y1 * cell);
      }
      for (let y = y0; y <= y1; y++) {
        const py = origin.y + y * cell + 0.5;
        ctx.moveTo(origin.x + x0 * cell, py);
        ctx.lineTo(origin.x + x1 * cell, py);
      }
      ctx.stroke();
    }
    if (cell >= 9) {
      // Heavier lines mark groups of five stitches, counted from stitch one.
      ctx.strokeStyle = 'rgb(37 29 30 / 32%)';
      ctx.beginPath();
      for (let x = x0; x <= x1; x++) {
        if ((displayed.width - x) % 5) continue;
        const px = origin.x + x * cell + 0.5;
        ctx.moveTo(px, origin.y + y0 * cell);
        ctx.lineTo(px, origin.y + y1 * cell);
      }
      for (let y = y0; y <= y1; y++) {
        if ((project.direction === 'top-down' ? y : displayed.height - y) % 5) continue;
        const py = origin.y + y * cell + 0.5;
        ctx.moveTo(origin.x + x0 * cell, py);
        ctx.lineTo(origin.x + x1 * cell, py);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgb(37 29 30 / 50%)';
    ctx.lineWidth = 1;
    ctx.strokeRect(origin.x + 0.5, origin.y + 0.5, project.width * cell, project.height * cell);
    const tick = cell >= 25 ? 1 : Math.max(5, 5 * Math.ceil(3.4 / cell));
    if (!knitting && (mode === 'paint' || mode === 'fill') && mirror !== 'off') {
      ctx.save();
      ctx.beginPath();
      if (mirror === 'left-right' || mirror === 'both') {
        const x = origin.x + (displayed.width * cell) / 2;
        ctx.moveTo(x, origin.y);
        ctx.lineTo(x, origin.y + displayed.height * cell);
      }
      if (mirror === 'top-bottom' || mirror === 'both') {
        const y = origin.y + (displayed.height * cell) / 2;
        ctx.moveTo(origin.x, y);
        ctx.lineTo(origin.x + displayed.width * cell, y);
      }
      ctx.strokeStyle = paper;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.restore();
    }
    const labelY = origin.y - 27;
    if (labelY >= 6 && labelY < view.height && origin.x + displayed.width * cell > 0) {
      ctx.save();
      ctx.font = '600 12px "Source Sans 3", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = labelInk;
      const available = displayed.width * cell;
      let name = project.name.length > 96 ? project.name.slice(0, 95) + '…' : project.name || 'Untitled chart';
      if (ctx.measureText(name).width > available) {
        while (name && ctx.measureText(name + '…').width > available) name = name.slice(0, -1);
        name += '…';
      }
      ctx.fillText(name, origin.x, labelY);
      ctx.restore();
    }
    ctx.font = '500 10px ui-monospace, Consolas, monospace';
    ctx.fillStyle = labelInk;
    for (let x = x0; x < x1; x++) {
      const n = project.width - x;
      if (n !== 1 && n !== project.width && n % tick) continue;
      const px = origin.x + (x + 0.5) * cell;
      ctx.fillText(String(n), px, origin.y - 11);
      ctx.fillText(String(n), px, origin.y + project.height * cell + 13);
    }
    for (let y = y0; y < y1; y++) {
      const n = rowNumber(project, y);
      if (n !== 1 && n !== project.height && n % tick) continue;
      const py = origin.y + (y + 0.5) * cell;
      const labelInset = Math.min(15, ruler / 2);
      ctx.fillText(String(n), origin.x - labelInset, py);
      ctx.fillText(String(n), origin.x + project.width * cell + labelInset, py);
    }
    const border = (r: Rect, outline: string, dashed = false) => {
      const x = origin.x + r.x * cell,
        y = origin.y + r.y * cell;
      ctx.strokeStyle = paper;
      ctx.lineWidth = 3.5;
      ctx.strokeRect(x + 0.7, y + 0.7, r.width * cell - 1.4, r.height * cell - 1.4);
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.7;
      ctx.setLineDash(dashed ? [5, 3] : []);
      ctx.strokeRect(x + 0.7, y + 0.7, r.width * cell - 1.4, r.height * cell - 1.4);
      ctx.setLineDash([]);
    };
    if (knitting)
      border({ x: 0, y: readIndex, width: displayed.width, height: 1 }, accent);
    if (actualSelection && !paste) {
      border(actualSelection, accent);
      const { x, y, width, height } = actualSelection;
      if (width * cell > 8 && height * cell > 8) {
        ctx.fillStyle = paper;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        for (const col of [x, x + width]) {
          for (const row of [y, y + height]) {
            const px = origin.x + col * cell - 2.5, py = origin.y + row * cell - 2.5;
            ctx.fillRect(px, py, 5, 5);
            ctx.strokeRect(px, py, 5, 5);
          }
        }
      }
    }
    if (paste)
      border({ ...paste, width: paste.block.width, height: paste.block.height }, accent, true);
    if (chosen && !knitting && !actualSelection && !paste)
      border({ ...chosen, width: 1, height: 1 }, ink);
  }, [
    displayed,
    project,
    paste,
    adjustment,
    target,
    view,
    cell,
    origin.x,
    origin.y,
    actualSelection,
    chosen,
    showSymbols,
    spotlightYarn,
    knitting,
    readIndex,
    mode,
    mirror,
  ]);

  function local(e: { clientX: number; clientY: number }) {
    const bounds = viewport.current!.getBoundingClientRect();
    return { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
  }
  function identify(pos: Point, force = false): Hit | null {
    const xx = pos.x - inset.x + (viewport.current?.scrollLeft ?? view.left),
      yy = pos.y - inset.y + (viewport.current?.scrollTop ?? view.top);
    const rawX = Math.floor(xx / cell),
      rawY = Math.floor(yy / cell);
    const insideX = rawX >= 0 && rawX < project.width,
      insideY = rawY >= 0 && rawY < project.height;
    const point = { x: clamp(rawX, project.width - 1), y: clamp(rawY, project.height - 1) };
    if (force || (insideX && insideY)) return { point };
    if (insideX && yy >= -ruler && yy < project.height * cell + ruler)
      return { point, axis: 'column' };
    if (insideY && xx >= -ruler && xx < project.width * cell + ruler) return { point, axis: 'row' };
    return null;
  }
  function selectTo(a: Point, b: Point, axis?: 'row' | 'column') {
    const r = spanning(a, b);
    if (axis === 'row') {
      r.x = 0;
      r.width = project.width;
    }
    if (axis === 'column') {
      r.y = 0;
      r.height = project.height;
    }
    return r;
  }
  function showDraft(next: Project) {
    if (drag.current) drag.current.draft = next;
    setDraft(next);
    onPreview?.(next);
  }
  function setTool(next: Mode) {
    setMode(next);
    setMenu(null);
    setPaste(null);
    if (next !== 'select') setSelection(null);
  }
  function useDrawingTool(tool: DrawingTool) {
    if (tool === 'erase') onSelectYarn(0);
    else if (tool === 'paint' && !activeSlot) {
      const yarn = project.yarns.find((y) => y.id === previousYarn.current) || project.yarns[0];
      onSelectYarn(yarn.id);
    }
    setTool(tool === 'erase' ? 'paint' : tool);
  }
  function pickYarn(id: number) {
    onSelectYarn(id);
    setTool(mode === 'fill' ? 'fill' : 'paint');
  }
  useImperativeHandle(toolsRef, () => ({ chooseInk: pickYarn }));
  function positionPaste(point: Point) {
    setPaste(
      (old) =>
        old && {
          ...old,
          x: clamp(point.x, project.width - Math.min(old.block.width, project.width)),
          y: clamp(point.y, project.height - Math.min(old.block.height, project.height)),
        },
    );
  }
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') {
      const pos = local(e);
      if (!touches.current.size) touchStart.current = { selection, paste, cursor };
      touches.current.set(e.pointerId, pos);
      e.currentTarget.setPointerCapture(e.pointerId);
      if (touches.current.size === 2) {
        const [a, b] = Array.from(touches.current.values());
        const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        pinch.current = {
          distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          zoom: cell / 27,
          anchor: {
            x: (center.x + e.currentTarget.scrollLeft - inset.x) / cell,
            y: (center.y + e.currentTarget.scrollTop - inset.y) / cell,
          },
        };
        if (drag.current?.draft) {
          setDraft(null);
          onPreview?.(null);
        }
        if (touchStart.current) {
          setSelection(touchStart.current.selection);
          setPaste(touchStart.current.paste);
          setCursor(touchStart.current.cursor);
          touchStart.current = null;
        }
        drag.current = null;
        setPanning(false);
      }
      if (pinch.current) return;
    }
    if ((e.button !== 0 && e.button !== 1) || drag.current) return;
    const pos = local(e);
    const hit = identify(pos);
    const hand = e.button === 1 || space.current !== 'idle' || (!knitting && mode === 'pan');
    if (knitting && !hand) {
      if (hit) {
        e.currentTarget.focus({ preventScroll: true });
        const row = rowNumber(project, hit.point.y);
        if (e.pointerType === 'touch' && touchStart.current) touchStart.current.row = row;
        else goToRow(row);
      }
      return;
    }
    const kind = chartDragKind(hand ? 'pan' : mode, hit, !!paste);
    if (!kind) {
      if (mode === 'select' && !paste) setSelection(null);
      return;
    }
    e.currentTarget.focus({ preventScroll: true });
    setKeyboardFocus(false);
    const point = hit?.point || { x: 0, y: 0 };
    const d: Drag = {
      kind,
      pointer: e.pointerId,
      start: point,
      last: point,
      source: project,
      axis: hit?.axis,
    };
    drag.current = d;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (kind === 'pan') {
      e.preventDefault();
      if (space.current !== 'idle') space.current = 'panning';
      d.start = { x: e.clientX, y: e.clientY };
      d.last = { x: e.currentTarget.scrollLeft, y: e.currentTarget.scrollTop };
      setPanning(true);
      setHover(null);
      return;
    }
    setCursor(point);
    if (kind === 'paste') {
      if (
        paste &&
        contains({ ...paste, width: paste.block.width, height: paste.block.height }, point)
      ) {
        d.selection = {
          x: paste.x,
          y: paste.y,
          width: paste.block.width,
          height: paste.block.height,
        };
      } else {
        positionPaste(point);
        d.selection = { ...point, width: 1, height: 1 };
      }
      return;
    }
    if (kind === 'select') {
      setMode('select');
      if (!hit?.axis && actualSelection && contains(actualSelection, point)) {
        const a = actualSelection,
          margin = Math.min(5, cell / 4),
          colX = pos.x - origin.x,
          rowY = pos.y - origin.y;
        d.edges = {
          left: Math.abs(colX - a.x * cell) < margin,
          right: Math.abs(colX - (a.x + a.width) * cell) < margin,
          top: Math.abs(rowY - a.y * cell) < margin,
          bottom: Math.abs(rowY - (a.y + a.height) * cell) < margin,
        };
        d.kind = Object.values(d.edges).some(Boolean) ? 'resize' : 'move';
        d.selection = a;
      } else {
        setSelection(selectTo(point, point, hit?.axis));
        setPaste(null);
      }
      return;
    }
    setSelection(null);
    showDraft(paintMirrored(project, point, point, activeYarn, mirror));
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, local(e));
      const g = pinch.current,
        v = viewport.current;
      if (g && touches.current.size >= 2 && v) {
        const [a, b] = Array.from(touches.current.values());
        const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const next = Math.max(
          0.25,
          Math.min(3, (g.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / g.distance),
        );
        zoomAt(next, center, g.anchor);
        return;
      }
      if (g) return;
    }
    const d = drag.current;
    if (d && d.pointer !== e.pointerId) return;
    if (d?.kind === 'pan') {
      // Base the displacement on the drag start so fractional pointer
      // coordinates never accumulate native scroll rounding errors.
      e.currentTarget.scrollLeft = d.last.x + d.start.x - e.clientX;
      e.currentTarget.scrollTop = d.last.y + d.start.y - e.clientY;
      return;
    }
    const hit = identify(local(e), !!d);
    const pt = hit?.point;
    if (!d) {
      setHover(space.current === 'idle' && mode !== 'pan' && hit && !hit.axis ? hit.point : null);
      return;
    }
    if (!pt || samePoint(d.last, pt)) return;
    setCursor(pt);
    setHover(pt);
    const dx = pt.x - d.start.x,
      dy = pt.y - d.start.y;
    if (d.kind === 'paint')
      showDraft(paintMirrored(d.draft || d.source, d.last, pt, activeYarn, mirror));
    if (d.kind === 'fill')
      showDraft(fillMirrored(d.source, spanning(d.start, pt), activeYarn, mirror));
    if (d.kind === 'select') setSelection(selectTo(d.start, pt, d.axis));
    if (d.kind === 'move' && d.selection)
      setSelection(
        bounded({ ...d.selection, x: d.selection.x + dx, y: d.selection.y + dy }, project),
      );
    if (d.kind === 'resize' && d.selection && d.edges) {
      const a = d.selection,
        edges = d.edges;
      const lo = { x: edges.left ? pt.x : a.x, y: edges.top ? pt.y : a.y };
      const hi = {
        x: edges.right ? pt.x : a.x + a.width - 1,
        y: edges.bottom ? pt.y : a.y + a.height - 1,
      };
      setSelection(spanning(lo, hi));
    }
    if (d.kind === 'paste' && d.selection)
      positionPaste({ x: d.selection.x + dx, y: d.selection.y + dy });
    d.last = pt;
  }
  function finish(e: PointerEvent<HTMLDivElement>, cancel = false) {
    const endedTouch = touches.current.delete(e.pointerId);
    if (endedTouch && !touches.current.size && touchStart.current) {
      const { selection, paste, cursor, row } = touchStart.current;
      touchStart.current = null;
      if (cancel) {
        setSelection(selection);
        setPaste(paste);
        setCursor(cursor);
      } else if (row !== undefined) goToRow(row);
    }
    if (pinch.current) {
      if (touches.current.size === 0) pinch.current = null;
      return;
    }
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    if (!cancel) move(e);
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    drag.current = null;
    if (d.kind === 'pan') setPanning(false);
    if (d.draft && !cancel && d.draft !== d.source) onChange(d.draft);
    if (d.draft) {
      setDraft(null);
      onPreview?.(null);
    }
  }
  function copy() {
    const r = actualSelection || target;
    const block = copyBlock(project, r);
    clipboard.current = block;
    setPaste({ ...r, block });
    setMode('select');
    setMenu(null);
    setAnnouncement('Paste preview ready. Move it, then press Enter to stamp.');
  }
  function stamp() {
    if (!paste) {
      const block = clipboard.current;
      if (block) {
        setMode('select');
        setPaste({
          x: clamp(target.x, Math.max(0, project.width - block.width)),
          y: clamp(target.y, Math.max(0, project.height - block.height)),
          block,
        });
        setMenu(null);
      }
      return;
    }
    onChange(pasteBlock(project, paste.block, paste.x, paste.y));
    setMenu(null);
    setAnnouncement('Stitches pasted.');
  }
  function transform(op: Operation) {
    if (paste) {
      const block = transformBlock(paste.block, op);
      setPaste({
        ...paste,
        block,
        x: clamp(paste.x, Math.max(0, project.width - block.width)),
        y: clamp(paste.y, Math.max(0, project.height - block.height)),
      });
    } else if (actualSelection) onChange(transformSelection(project, actualSelection, op));
    setMenu(null);
  }
  function editBand(remove: boolean) {
    const axis = bandAxis;
    const idx = axis === 'row' ? target.y : target.x;
    const total = axis === 'row' ? project.height : project.width;
    const count = Math.min(bandCount, remove ? Math.min(total - 1, total - idx) : 400 - total);
    if (count > 0) onChange((remove ? deleteBand : insertBand)(project, axis, idx, count));
    setSelection(null);
    setPaste(null);
    setMenu(null);
  }
  function applyAdjustment() {
    const block = adjustment;
    if (!block) return;
    if (paste) setPaste({ ...paste, block });
    else if (menu === 'replace') onChange(replaceSelection(project, target, mapping));
    else {
      const next = project.cells.slice();
      for (let r = 0; r < target.height; r++) {
        for (let col = 0; col < target.width; col++)
          next[(target.y + r) * project.width + target.x + col] =
            block.cells[r * target.width + col];
      }
      onChange({ ...project, cells: next });
    }
    setMenu(null);
  }
  const zoomAt = useCallback((next: number, screen: Point, fixedStitch?: Point) => {
    const el = viewport.current;
    if (!el) return;
    const nextZoom = Math.max(0.25, Math.min(3, next));
    const stitch = fixedStitch ?? {
      x: (screen.x + el.scrollLeft - inset.x) / cell,
      y: (screen.y + el.scrollTop - inset.y) / cell,
    };
    if (Math.round(nextZoom * 27) === cell) {
      // Pinching can move the midpoint even when the cell size is unchanged.
      const scroll = scrollForChartPoint(inset, cell, stitch, screen);
      el.scrollLeft = scroll.x;
      el.scrollTop = scroll.y;
      zoomAnchor.current = null;
      refreshViewport();
    } else zoomAnchor.current = { stitch, screen };
    setZoom(nextZoom);
    setScale('zoom');
  }, [cell, inset.x, inset.y, refreshViewport]);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    let currentZoom = scale === 'zoom' ? zoom : cell / 27;
    function wheel(e: WheelEvent) {
      if (!el || e.defaultPrevented) return;
      e.preventDefault();
      if (drag.current || pinch.current) return;
      setHover(null);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      if (e.ctrlKey || e.metaKey) {
        const bounds = el.getBoundingClientRect();
        currentZoom = Math.max(0.25, Math.min(3, currentZoom * Math.exp(-e.deltaY * unit * 0.008)));
        zoomAt(currentZoom, { x: e.clientX - bounds.left, y: e.clientY - bounds.top });
      } else {
        const sideways = e.shiftKey && !e.deltaX;
        el.scrollLeft += (sideways ? e.deltaY : e.deltaX) * unit;
        if (!sideways) el.scrollTop += e.deltaY * unit;
        refreshViewport();
      }
    }
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [cell, scale, zoom, zoomAt, refreshViewport]);
  function changeZoom(next: number) {
    zoomAt(next, { x: view.width / 2, y: view.height / 2 });
  }
  function toggleFit() {
    const screen = { x: view.width / 2, y: view.height / 2 };
    if (scale !== 'fit') {
      fitReturn.current = {
        scale,
        stitch: { x: (screen.x - origin.x) / cell, y: (screen.y - origin.y) / cell },
      };
      zoomAnchor.current = { stitch: { x: project.width / 2, y: project.height / 2 }, screen };
      setScale('fit');
      return;
    }
    const previous = fitReturn.current;
    if (previous) zoomAnchor.current = { stitch: previous.stitch, screen };
    setScale(previous?.scale || 'edit');
  }
  function ensureVisible(p: Point) {
    const v = viewport.current;
    if (!v) return;
    const x = origin.x + p.x * cell,
      y = origin.y + p.y * cell;
    if (x < ruler) v.scrollLeft += x - ruler;
    if (x + cell > view.width - ruler) v.scrollLeft += x + cell - view.width + ruler;
    if (y < ruler) v.scrollTop += y - ruler;
    if (y + cell > view.height - ruler) v.scrollTop += y + cell - view.height + ruler;
  }
  function goToRow(value: number) {
    const row = Math.max(1, Math.min(project.height, value));
    const point = {
      x: readFromLeft(project, row) ? 0 : project.width - 1,
      y: project.direction === 'top-down' ? row - 1 : project.height - row,
    };
    setCursor(point);
    ensureVisible(point);
    if (row !== project.readingRow) {
      if (onReadRow) onReadRow(row);
      else onChange({ ...project, readingRow: row });
    }
  }
  function toggleKnitting() {
    if (knitMode === undefined) setLocalKnitMode(!knitting);
    onKnitModeChange?.(!knitting);
  }
  useEffect(() => {
    if (!knitting) return;
    setSelection(null);
    setPaste(null);
    setMenu(null);
    setHover(null);
    goToRow(project.readingRow);
  }, [knitting, project.id, project.readingMode]);
  const releaseHand = useCallback(() => {
    space.current = 'idle';
    setHandHeld(false);
  }, []);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    function holdOverCanvas(e: globalThis.KeyboardEvent) {
      if (e.key !== ' ' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!el?.matches(':hover') || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      const target = e.target;
      if (target instanceof HTMLElement && target !== document.body && target !== document.documentElement &&
        (target.matches(':focus-visible') || target.closest('input, textarea, select, [contenteditable]'))) return;
      e.preventDefault();
      if (space.current === 'idle') {
        space.current = 'pressed';
        setHandHeld(true);
        setHover(null);
      }
    }
    function release(e: globalThis.KeyboardEvent) {
      if (e.key === ' ') releaseHand();
    }
    function blurWindow() {
      releaseHand();
      const current = drag.current;
      if (current?.kind === 'pan') {
        drag.current = null;
        setPanning(false);
        if (el?.hasPointerCapture(current.pointer)) el.releasePointerCapture(current.pointer);
      }
    }
    window.addEventListener('keydown', holdOverCanvas);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blurWindow);
    return () => {
      window.removeEventListener('keydown', holdOverCanvas);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blurWindow);
    };
  }, [releaseHand]);
  function applyAtCursor() {
    if (knitting || mode === 'pan') return;
    if (mode === 'select') {
      if (!actualSelection && !paste) setSelection({ ...cursor, width: 1, height: 1 });
      return;
    }
    onChange(paintMirrored(project, cursor, cursor, activeYarn, mirror));
  }
  function keyboardRelease(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== ' ' || space.current === 'idle') return;
    e.preventDefault();
    const tapped = space.current === 'pressed';
    releaseHand();
    if (tapped) applyAtCursor();
  }
  function keyboard(e: KeyboardEvent<HTMLDivElement>) {
    const k = e.key.toLowerCase(),
      cmd = e.ctrlKey || e.metaKey;
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
      setKeyboardFocus(true);
      setHover(null);
    };
    if (k === ' ' && !cmd && !e.altKey) {
      handled();
      if (space.current === 'idle') {
        space.current = drag.current ? 'panning' : 'pressed';
        setHandHeld(true);
      }
      return;
    }
    if (knitting) {
      if (k.startsWith('arrow') || k === 'home' || k === 'end') {
        handled();
        const step =
          k === 'arrowright'
            ? 1
            : k === 'arrowleft'
              ? -1
              : (k === 'arrowdown' ? 1 : -1) * (project.direction === 'top-down' ? 1 : -1);
        goToRow(k === 'home' ? 1 : k === 'end' ? project.height : project.readingRow + step);
      }
      return;
    }
    if (cmd && e.altKey && ['b', 's', 'f'].includes(k)) {
      handled();
      useDrawingTool(k === 'b' ? 'paint' : k === 's' ? 'select' : 'fill');
      return;
    }
    if (cmd && k === 'z') {
      handled();
      if (e.shiftKey) {
        if (canRedo) onRedo();
      } else if (canUndo) onUndo();
      return;
    }
    if (cmd && k === 'y') {
      handled();
      if (canRedo) onRedo();
      return;
    }
    if (cmd && k === 'a') {
      handled();
      setMode('select');
      setPaste(null);
      setSelection({ x: 0, y: 0, width: project.width, height: project.height });
      return;
    }
    if (cmd && k === 'c') {
      handled();
      copy();
      return;
    }
    if (cmd && k === 'v') {
      handled();
      stamp();
      return;
    }
    if (k === 'escape') {
      handled();
      setSelection(null);
      setPaste(null);
      setMenu(null);
      return;
    }
    if ((k === 'f10' && e.shiftKey) || k === 'contextmenu') {
      handled();
      setMenu('actions');
      return;
    }
    if (e.code === 'Backquote') {
      handled();
      const cycle: Mode[] = ['select', 'paint', 'fill'];
      setTool(cycle[(cycle.indexOf(mode) + (e.shiftKey ? 2 : 1)) % 3]);
      return;
    }
    if (k.startsWith('arrow')) {
      handled();
      const dx = k === 'arrowleft' ? -1 : k === 'arrowright' ? 1 : 0,
        dy = k === 'arrowup' ? -1 : k === 'arrowdown' ? 1 : 0;
      if (cmd && (paste || actualSelection)) {
        if (e.shiftKey) {
          if (dx && !paste && actualSelection?.width !== actualSelection?.height) return;
          transform(dx === 1 ? 'rotate-cw' : dx === -1 ? 'rotate-ccw' : 'rotate-180');
        } else transform(dx ? 'flip-x' : 'flip-y');
      } else if (paste) {
        const p = {
          x: paste.x + dx * (e.shiftKey ? paste.block.width : 1),
          y: paste.y + dy * (e.shiftKey ? paste.block.height : 1),
        };
        positionPaste(p);
        ensureVisible(p);
      } else if (mode === 'select' && actualSelection) {
        const s = actualSelection;
        const next = e.altKey
          ? bounded(
              { ...s, width: Math.max(1, s.width + dx), height: Math.max(1, s.height + dy) },
              project,
            )
          : bounded(
              {
                ...s,
                x: s.x + dx * (e.shiftKey ? s.width : 1),
                y: s.y + dy * (e.shiftKey ? s.height : 1),
              },
              project,
            );
        setSelection(next);
        setCursor({ x: next.x, y: next.y });
        ensureVisible(next);
      } else {
        const p = {
          x: clamp(cursor.x + dx, project.width - 1),
          y: clamp(cursor.y + dy, project.height - 1),
        };
        setCursor(p);
        ensureVisible(p);
      }
      return;
    }
    if (cmd || e.altKey) return;
    if (k === 'enter' && paste) {
      handled();
      stamp();
      return;
    }
    const yarn =
      project.yarns.find((y) => y.symbol === e.key) ||
      project.yarns.find((y) => y.symbol.toLowerCase() === k);
    if (yarn) {
      handled();
      onSelectYarn(yarn.id);
      if (mode === 'select' && actualSelection)
        onChange(fillRect(project, actualSelection, yarn.id));
      return;
    }
    if (['delete', 'backspace'].includes(k) && mode === 'select' && actualSelection) {
      handled();
      onChange(fillRect(project, actualSelection, 0));
      return;
    }
    if (k === 'backspace') {
      handled();
      if (mode === 'fill') onSelectYarn(0);
      else useDrawingTool('erase');
      return;
    }
    if (k === 'delete') {
      handled();
      onChange(
        paintMirrored(
          project,
          cursor,
          cursor,
          0,
          mode === 'paint' || mode === 'fill' ? mirror : 'off',
        ),
      );
      return;
    }
    if (k === 'enter') {
      handled();
      applyAtCursor();
    }
  }
  const hasArea = !!(actualSelection || paste);
  const canQuarter = !!paste || actualSelection?.width === actualSelection?.height;
  return (
    <section className="ce-panel ce-workspace" aria-label="Chart editor">
      <header className="ce-hud">
        <h2 className={knitting ? 'ce-reader-title' : 'ce-sr'}>
          {knitting ? 'Row tracker' : 'Chart editor'}
        </h2>
        {!knitting && (
          <div className="ce-palette" role="group" aria-label="Drawing yarns">
            <div className="ce-inks" ref={yarnStrip}>
              {project.yarns.map((yarn) => (
                <button
                  type="button"
                  key={yarn.id}
                  aria-pressed={yarn.id === activeYarn}
                  className="ce-ink"
                  aria-label={'Use ' + yarn.name + ' (' + yarn.symbol + ')'}
                  title={yarn.symbol + ' · ' + yarn.name}
                  onClick={(event) => {
                    pickYarn(yarn.id);
                    if (event.detail) viewport.current?.focus({ preventScroll: true });
                  }}
                >
                  <span
                    className="ce-ink-sample"
                    style={{ backgroundColor: yarn.color, color: symbolColor(yarn.color) }}
                  >
                    {yarn.symbol}
                  </span>
                  <span className="ce-ink-name">{yarn.name.split(' · ')[0]}</span>
                </button>
              ))}
            </div>
            {project.yarns.length > 3 && (
              <label className="ce-all-yarns" title={`Choose from ${project.yarns.length} chart yarns`}>
                <span aria-hidden="true">{project.yarns.length}</span>
                <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="m2 4 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.3" />
                </svg>
                <select
                  aria-label="Choose a drawing yarn"
                  value={activeYarn || ''}
                  onChange={(event) => pickYarn(Number(event.target.value))}
                >
                  <option value="" disabled>Choose yarn</option>
                  {project.yarns.map((yarn) => (
                    <option key={yarn.id} value={yarn.id}>{yarn.symbol} · {yarn.name}</option>
                  ))}
                </select>
              </label>
            )}
            {onAddYarn && project.yarns.length < MAX_YARNS && (
              <button
                type="button"
                className="ce-add-ink"
                title="Add yarn to this chart"
                aria-label="Add drawing yarn"
                onClick={onAddYarn}
              >
                <Icon name="plus" size={15} />
              </button>
            )}
          </div>
        )}
        <div className="ce-navigation">
          {knitMode === undefined && (
            <button
              className="ce-knit"
              type="button"
              onClick={toggleKnitting}
              aria-pressed={knitting}
              title="Follow a row while knitting"
            >
              <Icon name="book" size={15} />
              <span>Knit mode</span>
            </button>
          )}
          <div className="ce-history">
            <button
              type="button"
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              onClick={onUndo}
              disabled={!canUndo}
            >
              <Icon name="undo" />
            </button>
            <button
              type="button"
              aria-label="Redo"
              title="Redo (Ctrl+Shift+Z)"
              onClick={onRedo}
              disabled={!canRedo}
            >
              <Icon name="redo" />
            </button>
          </div>
          <div className="ce-magnification" role="group" aria-label="Chart magnification">
            <div className="ce-zoom">
              <button
                type="button"
                onClick={() => changeZoom(shownZoom - 0.25)}
                disabled={shownZoom <= 0.25}
                aria-label="Zoom chart out"
              >
                <Icon name="minus" size={13} />
              </button>
              <output aria-label="Chart zoom">{Math.round(shownZoom * 100)}%</output>
              <button
                type="button"
                onClick={() => changeZoom(shownZoom + 0.25)}
                disabled={shownZoom >= 3}
                aria-label="Zoom chart in"
              >
                <Icon name="plus" size={13} />
              </button>
            </div>
            <button
              className="ce-fit"
              type="button"
              title="Fit chart to view"
              aria-label="Fit chart to view"
              aria-pressed={fit}
              onClick={toggleFit}
            >
              <Icon name="fit" size={15} />
              <span>Fit</span>
            </button>
          </div>
        </div>
      </header>
      {knitting && (
        <RowReader
          project={project}
          onGoTo={goToRow}
          onMethod={(method) => {
            if (onReadRow) onReadRow(project.readingRow, method);
            else onChange({ ...project, readingMode: method });
          }}
        />
      )}
      {paste && (
        <div className="ce-stamp">
          <span>Paste preview</span>
          <button onClick={stamp}>
            <Icon name="check" size={15} /> Apply paste
          </button>
          <button onClick={() => setPaste(null)}>Cancel</button>
        </div>
      )}
      <div className="ce-stage">
        <div
          className={'ce-scroll ce-mode-' + (handHeld || panning ? 'pan' : knitting ? 'read' : mode) + (panning ? ' ce-dragging' : '')}
          ref={viewport}
          role="grid"
          aria-label="Purlmere stitch chart"
          aria-rowcount={project.height}
          aria-colcount={project.width}
          aria-activedescendant="ce-current-cell"
          aria-describedby="ce-key-help"
          tabIndex={0}
          onScroll={refreshViewport}
          onKeyDown={keyboard}
          onKeyUp={keyboardRelease}
          onFocus={(e) => setKeyboardFocus(e.currentTarget.matches(':focus-visible'))}
          onBlur={() => { setKeyboardFocus(false); releaseHand(); }}
          onPointerDown={begin}
          onPointerMove={move}
          onPointerUp={(e) => finish(e)}
          onPointerCancel={(e) => finish(e, true)}
          onLostPointerCapture={(e) => finish(e, true)}
          onAuxClick={(e) => { if (e.button === 1) e.preventDefault(); }}
          onPointerLeave={() => {
            if (!drag.current) setHover(null);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            if (knitting) return;
            const h = identify(local(e));
            if (h && !(actualSelection && contains(actualSelection, h.point))) {
              setSelection(selectTo(h.point, h.point, h.axis));
              setCursor(h.point);
            }
            setMode('select');
            setMenu('actions');
          }}
        >
          <div className="ce-spacer" style={{ width: sw, height: sh }} />
          <div
            role="row"
            className="ce-sr"
            aria-live={keyboardFocus ? 'polite' : 'off'}
            aria-rowindex={clamp(cursor.y, project.height - 1) + 1}
          >
            <span
              role="gridcell"
              id="ce-current-cell"
              aria-colindex={clamp(cursor.x, project.width - 1) + 1}
            >
              Row {rowNumber(project, clamp(cursor.y, project.height - 1))}, stitch{' '}
              {project.width - clamp(cursor.x, project.width - 1)},{' '}
              {project.yarns.find(
                (y) =>
                  y.id ===
                  getCell(
                    displayed,
                    clamp(cursor.x, project.width - 1),
                    clamp(cursor.y, project.height - 1),
                  ),
              )?.name || 'empty'}
            </span>
          </div>
        </div>
        <canvas
          ref={canvas}
          style={{ width: view.width, height: view.height }}
          aria-hidden="true"
        />
      </div>
      <footer className="ce-bottom">
        {!knitting && (
          <div className="ce-dock" role="toolbar" aria-label="Chart tools">
            <div className="ce-modes" role="group" aria-label="Drawing tools">
              {modes.map((tool) => (
                <button
                  type="button"
                  key={tool.key}
                  title={tool.title}
                  aria-label={tool.label + ' tool'}
                  aria-pressed={pickedTool === tool.key}
                  onClick={(event) => {
                    useDrawingTool(tool.key);
                    if (event.detail) viewport.current?.focus({ preventScroll: true });
                  }}
                >
                  <Icon name={tool.key} />
                  <span>{tool.label}</span>
                </button>
              ))}
            </div>
            <div className="ce-dock-extra">
              <label
                className={'ce-mirror' + (mirror !== 'off' ? ' active' : '')}
                title={mirror === 'off' ? 'Mirror painting is off' : `Mirror painting: ${mirror}`}
              >
                <Icon name="mirror" />
                <span aria-hidden="true">Mirror</span>
                <select
                  aria-label="Paint symmetry"
                  value={mirror}
                  onChange={(event) => setMirror(event.target.value as MirrorMode)}
                >
                  <option value="off">Mirror off</option>
                  <option value="left-right">Mirror left–right</option>
                  <option value="top-bottom">Mirror top–bottom</option>
                  <option value="both">Mirror both axes</option>
                </select>
              </label>
              <div className="ce-action-wrap">
                <button
                  type="button"
                  ref={actionButton}
                  className="ce-more"
                  aria-label="Chart actions"
                  aria-expanded={!!menu}
                  onClick={() => setMenu(menu ? null : 'actions')}
                  title="Chart actions"
                >
                  <Icon name="more" />
                  <span>More</span>
                </button>
                {menu && (
                  <div
                    className="ce-menu"
                    ref={menuBox}
                    role="group"
                    aria-label="Chart actions"
                    style={view.height ? { maxHeight: Math.min(440, view.height + 18) } : undefined}
                  >
                    {menu === 'actions' ? (
                      <>
                        {onCreateProject && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenu(null);
                              setPhotoOpen(true);
                            }}
                          >
                            Create chart from photo…
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setTool('select');
                            setSelection({ x: 0, y: 0, width: project.width, height: project.height });
                          }}
                        >
                          Select entire chart
                        </button>
                        <button disabled={!hasArea} onClick={copy}>
                          Copy selection
                        </button>
                        <button disabled={!clipboard.current} onClick={stamp}>
                          {paste ? 'Apply paste' : 'Paste preview'}
                        </button>
                        <button
                          disabled={!hasArea}
                          onClick={() => {
                            onChange(fillRect(project, target, activeYarn));
                            setMenu(null);
                          }}
                        >
                          Fill with active yarn
                        </button>
                        <button
                          disabled={!hasArea}
                          onClick={() => {
                            onChange(fillRect(project, target, 0));
                            setMenu(null);
                          }}
                        >
                          Clear selection
                        </button>
                        <div className="ce-menu-rule" />
                        {operations.map((op) => (
                          <button
                            disabled={
                              !hasArea || (!canQuarter && ['rotate-cw', 'rotate-ccw'].includes(op.key))
                            }
                            key={op.key}
                            onClick={() => transform(op.key)}
                          >
                            {op.label}
                          </button>
                        ))}
                        <button
                          disabled={!hasArea}
                          onClick={() => {
                            setShiftCount(1);
                            setMenu('shift');
                          }}
                        >
                          Shift and wrap…
                        </button>
                        <button
                          disabled={!hasArea}
                          onClick={() => {
                            setMapping({});
                            setMenu('replace');
                          }}
                        >
                          Find and replace…
                        </button>
                        <div className="ce-menu-rule" />
                        <button
                          onClick={() => {
                            setBandCount(1);
                            setMenu('bands');
                          }}
                        >
                          Insert or delete rows / stitches…
                        </button>
                        <button
                          onClick={() => {
                            setSymbols(!showSymbols);
                            setMenu(null);
                          }}
                        >
                          {showSymbols ? 'Hide' : 'Show'} yarn symbols
                        </button>
                      </>
                    ) : (
                      <div className="ce-form">
                        <div className="ce-form-head">
                          <strong>
                            {menu === 'replace'
                              ? 'Find and replace'
                              : menu === 'shift'
                                ? 'Shift and wrap'
                                : 'Rows and stitches'}
                          </strong>
                          <button aria-label="Close actions" onClick={() => setMenu(null)}>
                            <Icon name="close" size={15} />
                          </button>
                        </div>
                        {menu === 'replace' && (
                          <>
                            {project.yarns.map((y) => (
                              <label key={y.id}>
                                {y.symbol} · {y.name}
                                <select
                                  value={mapping[y.id] ?? y.id}
                                  onChange={(e) => setMapping({ ...mapping, [y.id]: +e.target.value })}
                                >
                                  {[...project.yarns, { id: 0, symbol: '–', name: 'Empty' }].map(
                                    (n) => (
                                      <option key={n.id} value={n.id}>
                                        {n.symbol} · {n.name}
                                      </option>
                                    ),
                                  )}
                                </select>
                              </label>
                            ))}
                            <button className="ce-apply" onClick={applyAdjustment}>
                              Apply replacement
                            </button>
                          </>
                        )}
                        {menu === 'shift' && (
                          <>
                            <label>
                              Direction
                              <select value={shiftAxis} onChange={(e) => setShiftAxis(e.target.value)}>
                                {['left', 'right', 'up', 'down'].map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label>
                              Stitches
                              <input
                                type="number"
                                min="1"
                                max="400"
                                value={shiftCount}
                                onChange={(e) =>
                                  setShiftCount(Math.min(400, Math.max(1, Math.floor(+e.target.value))))
                                }
                              />
                            </label>
                            <button className="ce-apply" onClick={applyAdjustment}>
                              Apply shift
                            </button>
                          </>
                        )}
                        {menu === 'bands' && (
                          <>
                            <label>
                              Axis
                              <select
                                value={bandAxis}
                                onChange={(e) => setBandAxis(e.target.value as 'row' | 'column')}
                              >
                                <option value="row">Rows</option>
                                <option value="column">Stitch columns</option>
                              </select>
                            </label>
                            <label>
                              Count
                              <input
                                type="number"
                                value={bandCount}
                                min="1"
                                max="400"
                                onChange={(e) =>
                                  setBandCount(Math.min(400, Math.max(1, Math.floor(+e.target.value))))
                                }
                              />
                            </label>
                            <p>
                              At{' '}
                              {bandAxis === 'row'
                                ? 'row ' + rowNumber(project, target.y)
                                : 'stitch ' + (project.width - target.x)}
                              .
                            </p>
                            <button
                              className="ce-apply"
                              disabled={(bandAxis === 'row' ? project.height : project.width) >= 400}
                              onClick={() => editBand(false)}
                            >
                              Insert here
                            </button>
                            <button
                              disabled={(bandAxis === 'row' ? project.height : project.width) <= 1}
                              onClick={() => editBand(true)}
                            >
                              Delete here
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        <div className="ce-status">
          {knitting && <KnittingLight />}
          <span className="ce-coordinate">
            {actualSelection
              ? actualSelection.width + ' × ' + actualSelection.height + ' selected'
              : reading || (knitting ? project.width + ' chart columns' : toolHint[pickedTool])}
          </span>
          {keyboardFocus && !knitting && mode === 'paint' && (
            <span className="ce-key-tip">Arrows move · Space draws</span>
          )}
        </div>
      </footer>
      <span className="ce-sr" id="ce-key-help">
        {knitting
          ? 'Use the arrow keys to change row.'
          : 'Use arrow keys to move, Space to draw, or Delete to clear a stitch. Press a yarn symbol to change color.'}
      </span>
      <div className="ce-sr" role="status">
        {announcement}
      </div>
      {photoOpen && onCreateProject && (
        <PhotoChartDialog
          gaugeStitches={project.gaugeStitches}
          gaugeRows={project.gaugeRows}
          onClose={() => setPhotoOpen(false)}
          onCreate={(p) => {
            setPhotoOpen(false);
            onCreateProject(p);
          }}
        />
      )}
    </section>
  );
}
