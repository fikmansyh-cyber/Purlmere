import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { exportAllOverWindow, renderSweater, type GarmentRegion, type SweaterSide } from '../lib/fabric';
import { constructionMetrics } from '../lib/garment-layout';
import type { Project } from '../lib/model';

export type GarmentFocus = 'Whole sweater' | 'Neckline' | 'Left sleeve' | 'Right sleeve';
type Bitmap = { canvas: HTMLCanvasElement; region: GarmentRegion; project: Project; side: SweaterSide };
type Request = () => Promise<Bitmap>;

// The fitting and its enlarged view share a single base image for each side.
const sideImages: Partial<Record<SweaterSide, { project: Project; image: Promise<Bitmap> }>> = {};
function baseImage(project: Project, side: SweaterSide) {
  const previous = sideImages[side];
  if (previous?.project === project) return previous.image;
  const image = renderSweater(project, side, 900, 'cutout').then(canvas => ({
    canvas, project, side, region: {
      x: Number(canvas.dataset.plateX), y: Number(canvas.dataset.plateY),
      width: Number(canvas.dataset.plateWidth), height: Number(canvas.dataset.plateHeight),
    },
  }));
  sideImages[side] = { project, image };
  void image.catch(() => { if (sideImages[side]?.image === image) delete sideImages[side]; });
  return image;
}

// At most one job runs per layer. Pan and zoom updates replace pending work.
function useBitmap(request: Request | null, delay = 0) {
  const queue = useRef(Promise.resolve());
  const [loaded, setLoaded] = useState<{ request: Request; bitmap: Bitmap }>();
  const [failed, setFailed] = useState<Request | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = window.setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (!active) return;
        try {
          const bitmap = await request();
          if (active) {
            setLoaded({ request, bitmap });
            setFailed(null);
          }
        } catch {
          if (active) setFailed(() => request);
        }
      });
    }, delay);
    return () => { active = false; window.clearTimeout(timer); };
  }, [request, attempt, delay]);
  return { loaded, failed: !!request && failed === request, retry: () => setAttempt(a => a + 1) };
}

function ImageLayer({ bitmap, style, detail, current, label }: {
  bitmap: Bitmap; style: CSSProperties; detail?: boolean; current?: boolean; label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const target = ref.current!;
    target.width = bitmap.canvas.width;
    target.height = bitmap.canvas.height;
    target.getContext('2d')?.drawImage(bitmap.canvas, 0, 0);
  }, [bitmap]);
  return <canvas ref={ref} className="garment-camera-layer" style={style}
    role={detail ? undefined : 'img'} aria-hidden={detail || undefined} aria-label={label}
    data-export={detail ? undefined : 'sweater'} data-detail-ready={detail ? !!current : undefined} />;
}

export default function GarmentCamera({ project, side, zoom = 1, rotation = 0, offsetX = 0,
  offsetY = 0, focus = 'Whole sweater', gray = false }: {
  project: Project; side: SweaterSide; zoom?: number; rotation?: number; offsetX?: number;
  offsetY?: number; focus?: GarmentFocus; gray?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = frame.current!;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);
  const baseRequest = useMemo(() => () => baseImage(project, side), [project, side]);
  const base = useBitmap(baseRequest);
  const ready = base.loaded?.request === baseRequest;
  const previous = base.loaded?.bitmap;
  const original = previous?.project.id === project.id && previous.side === side ? previous : undefined;
  const rect = original?.region;
  const quarterTurn = rotation % 180 !== 0;
  const cosine = Math.round(Math.cos(rotation * Math.PI / 180));
  const sine = Math.round(Math.sin(rotation * Math.PI / 180));
  const frameWidth = quarterTurn ? size.height : size.width;
  const frameHeight = quarterTurn ? size.width : size.height;
  const fit = rect ? Math.min(.92 * frameWidth / rect.width, .90 * frameHeight / rect.height) : 0;
  // 'scale' is the CSS width of the original square plate after zoom. The
  // cutout and each detail window use this same transform, even when rotated.
  const inspecting = focus !== 'Whole sweater';
  const scale = inspecting ? Math.max(fit * 3, 28 * 540 / constructionMetrics(project).stitchWidth) : fit * zoom;
  let cx = rect ? rect.x + rect.width / 2 : .5;
  let cy = rect ? rect.y + rect.height / 2 : .5;
  if (focus === 'Neckline') {
    cx = .455; cy = side === 'front' ? .184 : .135;
  } else if (focus === 'Left sleeve' || focus === 'Right sleeve') {
    // At the wrist, the rib and the angled stockinette are visible in one frame.
    cx = focus === 'Left sleeve' ? .085 : .915; cy = .785;
  }
  if (scale > 0) {
    cx -= (cosine * offsetX + sine * offsetY) / scale;
    cy -= (-sine * offsetX + cosine * offsetY) / scale;
  }
  const detailRequest = useMemo(() => {
    if (!ready || !original || !size.width || !size.height || !(scale > 0) || (!inspecting && zoom <= 1)) return null;
    const r = original.region;
    const x = Math.max(r.x, cx - frameWidth / (2 * scale));
    const y = Math.max(r.y, cy - frameHeight / (2 * scale));
    const width = Math.min(r.x + r.width, cx + frameWidth / (2 * scale)) - x;
    const height = Math.min(r.y + r.height, cy + frameHeight / (2 * scale)) - y;
    if (width <= 0 || height <= 0) return null;
    const region = { x, y, width, height };
    const cssW = width * scale, cssH = height * scale;
    const density = Math.min(window.devicePixelRatio || 1, 2, 1600 / Math.max(cssW, cssH),
      Math.sqrt(1_250_000 / (cssW * cssH)));
    return async () => ({
      project, side, region,
      canvas: await exportAllOverWindow(project, side, region, Math.max(1, Math.round(cssW * density)),
        Math.max(1, Math.round(cssH * density))),
    });
  }, [ready, original, size, scale, inspecting, zoom, cx, cy, frameWidth, frameHeight, project, side]);
  const detail = useBitmap(detailRequest, 50);
  const tile = detail.loaded?.bitmap;
  function place(r: GarmentRegion): CSSProperties {
    const dx = (r.x + r.width / 2 - cx) * scale, dy = (r.y + r.height / 2 - cy) * scale;
    return {
      left: size.width / 2 + dx * cosine - dy * sine, top: size.height / 2 + dx * sine + dy * cosine,
      width: r.width * scale, height: r.height * scale,
      transform: 'translate(-50%, -50%) rotate(' + rotation + 'deg)',
    };
  }
  return (
    <div ref={frame} className="garment-camera"
      aria-busy={!ready && !base.failed}
      data-fit-width={rect && fit * (quarterTurn ? rect.height : rect.width)}
      data-fit-height={rect && fit * (quarterTurn ? rect.width : rect.height)}>
      <div className="garment-camera-art" data-gray={gray}>
        {original && <ImageLayer bitmap={original} style={place(original.region)}
          label={project.name + ' on the ' + side + ' of a crewneck sweater' + (inspecting ? ', ' + focus : '')} />}
        {detailRequest && tile?.project === project && tile.side === side && (
          <>
            <span aria-hidden="true" className="garment-camera-underlay" style={place(tile.region)} />
            <ImageLayer bitmap={tile} style={place(tile.region)} detail current={detail.loaded?.request === detailRequest} />
          </>
        )}
        {original && <img src={'/assets/pullover-' + side + '-shadow.webp'} alt="" draggable={false} className="garment-camera-shadow"
          style={place({ x: 0, y: 0, width: 1, height: 1 })} />}
      </div>
      {!original && !base.failed && <span className="garment-camera-pending" role="status">Rendering sweater…</span>}
      {(base.failed || detail.failed) && <button type="button" className="fabric-retry"
        onClick={base.failed ? base.retry : detail.retry}>Reload {base.failed ? 'preview' : 'stitch detail'}</button>}
    </div>
  );
}
