import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { garmentPlacement, garmentPlacementLabels, isGarmentPlacement, ribbingYarn, type Project, type Yarn } from '../lib/model';
import { exportSwatchCanvas, garmentMetrics, renderSweater, type SweaterSide } from '../lib/fabric';
import { swatchMeasurements } from '../lib/fabric-raster';
import Icon from './Icon';
import StitchView from './StitchView';
import GarmentCamera, { type GarmentFocus } from './GarmentCamera';
import { NumberField } from './Inspector';
import { Dialog } from './StudioDialogs';
import { FinishedPhoto } from './FinishedPhoto';
import {
  makeSpecimenProject,
  specimenDetail,
  specimenMatch,
  sweaterSpecimen,
} from '../lib/specimen';
import './fabric.css';

type Mode = 'swatch' | 'sweater';
interface FabricProps {
  project: Project;
  mode?: Mode;
  initialMode?: Mode;
  onModeChange?: (mode: Mode) => void;
  onChange?: (project: Project) => void;
  onOpenSpecimen?: () => void;
}

function CanvasImage({
  project,
  kind,
  side = 'front',
  small = false,
  onNote,
  style,
}: {
  project: Project;
  kind: Mode;
  side?: SweaterSide;
  small?: boolean;
  onNote?: (value: string) => void;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const queued = useRef<(() => void) | null>(null);
  const busy = useRef(false);
  const [failed, setFailed] = useState(false);
  const [revision, retry] = useState(0);
  useEffect(() => {
    let current = true;
    async function run() {
      busy.current = true;
      try {
        const result =
          kind === 'swatch'
            ? await exportSwatchCanvas(project, small ? 410 : 1060)
            : await renderSweater(project, side, small ? 244 : 900, 'cutout');
        if (current && ref.current) {
          const canvas = ref.current;
          canvas.width = result.width;
          canvas.height = result.height;
          canvas.getContext('2d')!.drawImage(result, 0, 0);
          setFailed(false);
          onNote?.(result.dataset.shapeNote || '');
        }
      } catch {
        if (current) setFailed(true);
      } finally {
        busy.current = false;
        const next = queued.current;
        queued.current = null;
        next?.();
      }
    }
    // Keep the latest design while a previous revision is being rendered.
    if (busy.current) queued.current = run;
    else void run();
    return () => {
      current = false;
      queued.current = null;
    };
  }, [project, kind, side, small, onNote, revision]);
  if (failed && (!small || kind === 'swatch'))
    return (
      <button
        className="fabric-retry"
        onClick={() => {
          setFailed(false);
          retry(revision + 1);
        }}
      >
        Reload preview
      </button>
    );
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={
        kind === 'swatch'
          ? 'Knitted swatch of ' + project.name
          : project.name + ' on the ' + side + ' of a crewneck sweater'
      }
      className={'fabric-image fabric-image-' + kind}
      data-export={kind}
      style={style}
    />
  );
}

export function GarmentThumbnail({ project }: { project: Project }) {
  return <CanvasImage project={project} kind="sweater" small />;
}

export function WorkingSwatch({ project, onInspect }: {project: Project; onInspect: () => void}) {
  const hasStitches = project.cells.some(Boolean);
  return (
    <section className="working-swatch" aria-label="Live swatch">
      <header><h2>Live swatch</h2><button onClick={onInspect}>Inspect</button></header>
      <div className={'working-fabric' + (hasStitches ? '' : ' empty')}>
        {hasStitches
          ? <CanvasImage project={project} kind="swatch" small />
          : <span>Your stitches will appear here.</span>}
      </div>
    </section>
  );
}

function ToolMark({ kind }: { kind: 'minus' | 'rotate' | 'fit' }) {
  const path =
    kind === 'minus'
      ? 'M5 12h14'
      : kind === 'rotate'
        ? 'M19 7a8 8 0 1 0 1 8 M19 3v5h-5'
        : 'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6';
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

const measure = (n: number) => Number(n.toFixed(1)).toLocaleString();
const garmentZoomSteps = [.5, .75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16];
const garmentFocusAreas: GarmentFocus[] = ['Whole sweater', 'Neckline', 'Left sleeve', 'Right sleeve'];

export function FabricPreview({
  project,
  initialMode = 'swatch',
  mode: externalMode,
  onModeChange,
  onChange,
  onOpenSpecimen,
}: FabricProps) {
  const [internalMode, setInternalMode] = useState<Mode>(initialMode);
  const mode = externalMode ?? internalMode;
  const [side, setSide] = useState<SweaterSide>('front');
  const [zoom, setZoom] = useState(1);
  const [stitchScale, setStitchScale] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [measurements, setMeasurements] = useState(false);
  const [detail, setDetail] = useState(false);
  const [myPhoto, setMyPhoto] = useState(() => !!project.finishedPhoto);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [garmentOpen, setGarmentOpen] = useState(false);
  const [garmentFocus, setGarmentFocus] = useState<GarmentFocus>('Neckline');
  const [gray, setGray] = useState(false);
  const [pin, setPin] = useState<{ id: string; yarns: Yarn[] } | null>(null);
  const [note, setNote] = useState('');
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number; x: number; y: number; left: number; top: number; maxX: number; maxY: number;
  } | null>(null);
  const [bounds, setBounds] = useState({ width: 400, height: 220 });
  const metric = garmentMetrics(project);
  const placement = garmentPlacement(project);
  const allOver = placement === 'all-over';
  const rib = ribbingYarn(project);
  const bodyBand = placement === 'body' || placement === 'body-sleeves';
  const rounds = allOver ? null : bodyBand
    ? Math.max(0, Math.min(metric.rows, metric.maxRows - project.garment.bandRow))
    : placement === 'yoke'
      ? metric.yokeRows
      : metric.hemRows;
  const requestedRounds = placement === 'hem-cuffs' ? project.height : metric.rows;
  const placementMeasure = rounds === null
    ? `${project.width} sts × ${project.height} rows per repeat`
    : measure((10 * rounds) / project.gaugeRows) + ' cm deep';
  const match = useMemo(() => specimenMatch(project), [project]);
  const hasPhoto = project.specimen === 'selburose' || match !== 'different';
  const specimen = useMemo(() => (hasPhoto ? makeSpecimenProject() : null), [hasPhoto]);
  const moved =
    specimen &&
    (placement !== garmentPlacement(specimen) ||
      project.garment.bodyStitches !== specimen.garment.bodyStitches ||
      project.garment.bandRow !== specimen.garment.bandRow ||
      project.garment.phase !== specimen.garment.phase ||
      project.gaugeRows !== specimen.gaugeRows ||
      project.gaugeStitches !== specimen.gaugeStitches ||
      project.repeatY !== specimen.repeatY ||
      project.shape !== specimen.shape);
  const photoCaption =
    match === 'different'
      ? 'Original Selbu rose. Your chart has been edited.'
      : match === 'recolored'
        ? 'Same Selbu rose. The photograph shows the original yarn colors.'
        : 'Selbu rose transcribed from this sweater.';
  const repeatProject = useMemo<Project>(
    () => ({ ...project, repeatX: 1, repeatY: 1, shape: 'flat' }),
    [project],
  );
  const photo = detail ? sweaterSpecimen.detailPhoto : sweaterSpecimen.photo;
  const photoAlt = detail ? sweaterSpecimen.detailAlt : sweaterSpecimen.photoAlt;
  const stitchDetail = mode === 'sweater' && hasPhoto && !myPhoto && detail;
  const yarnCamera = mode === 'sweater' && allOver && !stitchDetail;
  const detailProject = useMemo(
    () => (stitchDetail ? specimenDetail(project) : project),
    [stitchDetail, project],
  );
  const swatch = useMemo(() => swatchMeasurements(project), [project]);
  const comparing = !!pin && pin.id === project.id && mode === 'swatch';
  const canInspect = mode === 'swatch' && swatch.flat && !comparing;
  const inspecting = canInspect && stitchScale;
  const pinnedProject = useMemo(
    () =>
      pin
        ? {
            ...project,
            yarns: project.yarns.map((yarn) => pin.yarns.find((old) => old.id === yarn.id) ?? yarn),
          }
        : project,
    [pin, project],
  );
  const fit = () => {
    setStitchScale(false);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };
  const choose = (value: Mode) => {
    setInternalMode(value);
    onModeChange?.(value);
    fit();
    setMeasurements(false);
  };
  useEffect(() => {
    const target = surface.current;
    if (!target) return;
    const observer = new ResizeObserver(([entry]) => {
      setBounds({ width: entry.contentRect.width, height: entry.contentRect.height });
      setOffset({ x: 0, y: 0 });
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    fit();
    setMeasurements(false);
    setPhotoOpen(false);
    setGarmentOpen(false);
    setMyPhoto(!!project.finishedPhoto);
    setDetail(false);
    setSide('front');
  }, [mode, project.id]);
  useEffect(() => {
    if (!yarnCamera) {
      setZoom(value => Math.min(value, 3));
      setOffset({ x: 0, y: 0 });
    }
  }, [yarnCamera]);
  function panLimits(scale: number) {
    const camera = surface.current?.querySelector<HTMLElement>('.garment-camera');
    if (camera && surface.current && scale > 1) {
      return {
        maxX: Math.max(0, (Number(camera.dataset.fitWidth) * scale - surface.current.clientWidth) / 2) || 0,
        maxY: Math.max(0, (Number(camera.dataset.fitHeight) * scale - surface.current.clientHeight) / 2) || 0,
      };
    }
    const canvas = surface.current?.querySelector('canvas');
    const frame = comparing ? canvas?.closest('figure') : surface.current;
    if (!canvas || !frame || scale <= 1) return { maxX: 0, maxY: 0 };
    // Only the drawn fabric can overflow. A tall canvas box can contain a much shorter sweater.
    const fitScale = Math.min(canvas.clientWidth / canvas.width, canvas.clientHeight / canvas.height);
    const width = (rotation % 180 ? canvas.height : canvas.width) * fitScale * scale;
    const height = (rotation % 180 ? canvas.width : canvas.height) * fitScale * scale;
    return {
      maxX: Math.max(0, (width - frame.clientWidth) / 2),
      maxY: Math.max(0, (height - frame.clientHeight) / 2),
    };
  }
  function pan(x: number, y: number, limits: { maxX: number; maxY: number }) {
    setOffset({
      x: Math.max(-limits.maxX, Math.min(limits.maxX, x)),
      y: Math.max(-limits.maxY, Math.min(limits.maxY, y)),
    });
  }
  function changeZoom(scale: number) {
    const factor = yarnCamera ? scale / zoom : 1;
    pan(offset.x * factor, offset.y * factor, panLimits(scale));
    setZoom(scale);
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (start?.id === e.pointerId) {
      pan(start.left + e.clientX - start.x, start.top + e.clientY - start.y, start);
    }
  }
  const artStyle: CSSProperties = {
    maxWidth: (rotation % 180 ? bounds.height : bounds.width) * (mode === 'swatch' ? 0.98 : 0.92),
    maxHeight: (rotation % 180 ? bounds.width : bounds.height) * (mode === 'swatch' ? 0.96 : 0.9),
    transform:
      'translate(' +
      offset.x +
      'px, ' +
      offset.y +
      'px) rotate(' +
      rotation +
      'deg) scale(' +
      zoom +
      ')',
    filter: gray ? 'grayscale(1)' : undefined,
  };
  function setGarment<K extends keyof Project['garment']>(field: K, value: Project['garment'][K]) {
    setDetail(false);
    onChange?.({ ...project, garment: { ...project.garment, [field]: value } });
  }

  return (
    <section
      className={'fabric-pane' + (!hasPhoto && !myPhoto ? ' fabric-original' : '')}
      aria-label="Fabric preview"
    >
      <header className="fabric-heading">
        <h2>{mode === 'sweater' ? 'Sweater fitting' : 'Knitted swatch'}</h2>
        <div className="fabric-switch" role="group" aria-label="Preview view">
          <button type="button" aria-pressed={mode === 'swatch'} onClick={() => choose('swatch')}>
            <Icon name="swatch" size={16} />
            Swatch
          </button>
          <button type="button" aria-pressed={mode === 'sweater'} onClick={() => choose('sweater')}>
            <Icon name="shirt" size={16} />
            Sweater
          </button>
        </div>
      </header>
      {mode === 'sweater' && (
        <div className="garment-construction">
          <label className="garment-location">
            <span>Motif placement</span>
            <span className="garment-select">
              <select
                value={placement}
                disabled={!onChange}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (isGarmentPlacement(value)) setGarment('placement', value);
                }}
              >
                {Object.entries(garmentPlacementLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <Icon name="chevron" size={14} />
            </span>
          </label>
          {allOver && (
            <label className="garment-location garment-ribbing">
              <span>Ribbing</span>
              <span className="garment-select">
                {rib && <i className="garment-rib-color" style={{ backgroundColor: rib.color }} aria-hidden="true" />}
                <select
                  value={rib?.id ?? 'pattern'}
                  disabled={!onChange}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setGarment('ribYarn', value === 'pattern' ? 'pattern' : Number(value));
                  }}
                >
                  {project.yarns.map(yarn => <option key={yarn.id} value={yarn.id}>{yarn.name}</option>)}
                  <option value="pattern">Continue motif</option>
                </select>
                <Icon name="chevron" size={14} />
              </span>
            </label>
          )}
          {placement === 'yoke' && (
            <label
              className="garment-echo"
              title={'Repeat the lower ' + metric.echoRows + ' motif rows above the ribbing'}
            >
              <input
                type="checkbox"
                checked={!!project.garment.echoTrim}
                disabled={!onChange}
                onChange={(event) => setGarment('echoTrim', event.target.checked)}
              />
              Echo at hem &amp; cuffs
            </label>
          )}
        </div>
      )}
      {mode === 'sweater' && (
        <div className="garment-headings">
          <div>
            <h3>{stitchDetail ? 'Rendered stitches' : 'Sweater preview'}</h3>
            {!stitchDetail && (
              <div className="garment-sides" role="group" aria-label="Garment side">
                {(['front', 'back'] as const).map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={side === value}
                    onClick={() => setSide(value)}
                  >
                    {value === 'front' ? 'Front' : 'Back'}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <div
              className="garment-sides garment-reference-tabs"
              role="group"
              aria-label="Preview comparison"
            >
              <button type="button" aria-pressed={!myPhoto} onClick={() => setMyPhoto(false)}>
                {hasPhoto ? 'Source photo' : 'Knitted repeat'}
              </button>
              <button
                type="button"
                aria-label="My sweater photo"
                aria-pressed={myPhoto}
                onClick={() => {
                  setMyPhoto(true);
                  setDetail(false);
                }}
              >
                My photo
              </button>
            </div>
          </div>
        </div>
      )}
      <div
        className={
          'fabric-stage fabric-stage-' +
          mode +
          (comparing ? ' fabric-comparison' : '') +
          (stitchDetail ? ' stitch-detail-comparison' : '') +
          (inspecting ? ' fabric-inspecting' : '')
        }
      >
        <div
          className={'fabric-surface' + (zoom > 1 ? ' fabric-zoomed' : '')}
          ref={surface}
          tabIndex={zoom > 1 ? 0 : undefined}
          role={zoom > 1 ? 'region' : undefined}
          aria-label={zoom > 1 ? 'Zoomed fabric. Use the arrow keys to pan.' : undefined}
          onPointerDown={(e) => {
            if (zoom <= 1 || e.button !== 0 || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              id: e.pointerId, x: e.clientX, y: e.clientY, left: offset.x, top: offset.y,
              ...panLimits(zoom),
            };
          }}
          onPointerMove={move}
          onLostPointerCapture={(event) => {
            if (drag.current?.id === event.pointerId) drag.current = null;
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget || zoom <= 1) return;
            const steps: Record<string, [number, number]> = {
              ArrowLeft: [32, 0], ArrowRight: [-32, 0], ArrowUp: [0, 32], ArrowDown: [0, -32],
            };
            const step = steps[event.key];
            if (!step) return;
            event.preventDefault();
            pan(offset.x + step[0], offset.y + step[1], panLimits(zoom));
          }}
        >
          {inspecting ? (
            <StitchView project={project} gray={gray} />
          ) : comparing ? (
            <div className="fabric-pair">
              <figure>
                <CanvasImage
                  kind="swatch"
                  project={pinnedProject}
                  style={{ ...artStyle, maxWidth: '96%', maxHeight: '78%' }}
                />
                <figcaption>
                  Pinned palette{' '}
                  <span>
                    {pin.yarns.map((y) => (
                      <i key={y.id} title={y.name} style={{ backgroundColor: y.color }} />
                    ))}
                  </span>
                </figcaption>
              </figure>
              <figure>
                <CanvasImage
                  kind="swatch"
                  project={project}
                  onNote={setNote}
                  style={{ ...artStyle, maxWidth: '96%', maxHeight: '78%' }}
                />
                <figcaption>
                  Current palette{' '}
                  <span>
                    {project.yarns.map((y) => (
                      <i key={y.id} title={y.name} style={{ backgroundColor: y.color }} />
                    ))}
                  </span>
                </figcaption>
              </figure>
            </div>
          ) : yarnCamera ? (
            <GarmentCamera project={project} side={side} zoom={zoom} rotation={rotation}
              offsetX={offset.x} offsetY={offset.y} gray={gray} />
          ) : (
            <CanvasImage
              key={project.id + (stitchDetail ? 'detail' : mode) + side}
              kind={stitchDetail ? 'swatch' : mode}
              project={detailProject}
              side={side}
              onNote={setNote}
              style={artStyle}
            />
          )}
          {mode === 'swatch' && !project.cells.some(Boolean) && (
            <span className="fabric-empty">Paint a stitch to see your swatch.</span>
          )}
          {mode === 'sweater' && !stitchDetail && (
            <button
              className={'garment-enlarge' + (yarnCamera ? ' has-detail-label' : '')}
              type="button"
              aria-label={yarnCamera ? 'Stitch detail' : 'Enlarge sweater preview'}
              title={yarnCamera ? 'Inspect neckline and sleeve stitches' : 'Enlarge sweater preview'}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => {
                setGarmentFocus('Neckline');
                setGarmentOpen(true);
              }}
            >
              <ToolMark kind="fit" />
              {yarnCamera && 'Stitch detail'}
            </button>
          )}
        </div>
        {mode === 'swatch' ? (
          !comparing &&
          !inspecting && (
            <button
              type="button"
              className="fabric-specimen"
              onClick={() => choose('sweater')}
              aria-label={
                hasPhoto
                  ? 'Compare sweater preview and knitted sample'
                  : 'See your design on a sweater'
              }
            >
              <span className="fabric-specimen-image">
                {hasPhoto ? (
                  <img src={sweaterSpecimen.photo} alt="" />
                ) : (
                  <CanvasImage kind="sweater" project={project} small />
                )}
              </span>
              <span>
                {hasPhoto ? 'Compare sweater' : 'On the sweater'} <Icon name="arrow" size={15} />
              </span>
            </button>
          )
        ) : myPhoto ? (
          <FinishedPhoto project={project} onChange={onChange} />
        ) : hasPhoto ? (
          <div className="sample-source">
            <button
              type="button"
              className={'sample-photo' + (detail ? ' sample-detail' : '')}
              onClick={() => setPhotoOpen(true)}
              aria-label="Enlarge knitted sample photograph"
            >
              <img src={photo} alt={photoAlt} />
              <span className="sample-enlarge" aria-hidden="true">
                <ToolMark kind="fit" />
              </span>
            </button>
            <div className="garment-sides sample-views" role="group" aria-label="Sample photograph">
              <button type="button" aria-pressed={!detail} onClick={() => setDetail(false)}>
                Sweater
              </button>
              <button type="button" aria-pressed={detail} onClick={() => setDetail(true)}>
                Detail
              </button>
            </div>
          </div>
        ) : (
          <figure className="garment-repeat">
            <div className={'garment-repeat-fabric' + (gray ? ' is-gray' : '')}>
              <CanvasImage kind="swatch" project={repeatProject} />
            </div>
            <figcaption>
              <span>
                <strong>
                  {project.width} sts × {project.height} rows
                </strong>
                {measure(metric.widthCm)} × {measure((10 * project.height) / project.gaugeRows)} cm
              </span>
              <span>
                <strong>Gauge / 10 cm</strong>
                {project.gaugeStitches} sts × {project.gaugeRows} rows
              </span>
            </figcaption>
          </figure>
        )}
      </div>
      {mode === 'sweater' && hasPhoto && !myPhoto && (
        <div className="sample-caption">
          <span>
            {photoCaption}
            {moved && ' Your garment placement or scale differs from the source study.'}
          </span>
          <a
            href={detail ? sweaterSpecimen.detailUrl : sweaterSpecimen.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Photo by {sweaterSpecimen.photographer}
            <Icon name="external" size={12} />
          </a>
        </div>
      )}
      {mode === 'sweater' && !hasPhoto && !myPhoto && onOpenSpecimen && (
        <div className="garment-study">
          <button type="button" onClick={onOpenSpecimen}>
            <Icon name="photo" size={15} />
            Open Selbu photo study
            <Icon name="arrow" size={13} />
          </button>
        </div>
      )}
      {mode === 'sweater' && !stitchDetail && measurements && (
        <div className="garment-placement">
          <p>
            Body circumference {measure(metric.bodyCm)} cm
            {rounds !== null && ` · ${rounds} pattern rounds · ${placementMeasure}`}
            {(bodyBand || allOver) && (
              <>
                {' '}
                · {metric.repeats} body repeats
                {metric.remainder > 0 && ' + ' + metric.remainder + ' sts'}
              </>
            )}
          </p>
          <NumberField
            label="Body stitches"
            value={project.garment.bodyStitches}
            min={1}
            max={2000}
            onCommit={(n) => setGarment('bodyStitches', n)}
          />
          {bodyBand && (
            <NumberField
              label="Rows above ribbing"
              value={project.garment.bandRow}
              min={0}
              max={Math.max(0, metric.maxRows - 1)}
              onCommit={(n) => setGarment('bandRow', n)}
            />
          )}
          <NumberField
            label="Motif offset (stitches)"
            value={project.garment.phase}
            min={0}
            max={Math.max(0, project.width - 1)}
            onCommit={(n) => setGarment('phase', n)}
          />
        </div>
      )}
      {mode === 'swatch' && note && (
        <p className="fabric-note" role="status">
          {note}
        </p>
      )}
      {mode === 'sweater' && !stitchDetail && allOver && !project.cells.some(Boolean) && (
        <p className="fabric-note">Add stitches to your chart to see the repeat across the whole sweater.</p>
      )}
      {mode === 'sweater' && !stitchDetail && project.shape !== 'flat' && placement !== 'yoke' && (
        <p className="fabric-note">
          {allOver
            ? 'The full chart repeats across the sweater. Empty cells use the ground yarn.'
            : 'Select Circular yoke to follow the shaping in your chart around the neckline.'}
        </p>
      )}
      {mode === 'sweater' && !stitchDetail && rounds !== null && rounds < requestedRounds && (
        <p className="fabric-note" role="status">
          {rounds} of {requestedRounds} pattern rounds fit within this{' '}
          {placement === 'yoke' ? 'yoke' : 'band'} at the current gauge and body size.
        </p>
      )}
      <footer className="fabric-footer">
        <span className="fabric-measure">
          <Icon name="gauge" size={15} />
          {mode === 'swatch' ? (
            <>
              {swatch.minStitches === swatch.maxStitches
                ? swatch.maxStitches
                : swatch.minStitches + '–' + swatch.maxStitches} sts × {swatch.rows} rows <i />{' '}
              {swatch.flat
                ? measure((10 * swatch.maxStitches) / project.gaugeStitches) +
                  ' × ' +
                  measure((10 * swatch.rows) / project.gaugeRows) +
                  ' cm'
                : 'Shaped swatch'}
            </>
          ) : (
            <>
              {stitchDetail ? 'Motif detail' : garmentPlacementLabels[placement]} <i />
              {stitchDetail
                ? detailProject.width + ' sts × ' + detailProject.height + ' rows'
                : placementMeasure}
            </>
          )}
        </span>
        <div className="fabric-tools">
          {mode === 'sweater' && !stitchDetail && onChange && (
            <button
              className="fabric-compare"
              type="button"
              aria-expanded={measurements}
              onClick={() => setMeasurements(!measurements)}
            >
              <Icon name="sliders" size={15} />
              <span>Measurements</span>
            </button>
          )}
          {mode === 'swatch' && (
            <button
              className="fabric-compare"
              type="button"
              title={
                comparing
                  ? 'End palette comparison'
                  : 'Pin this palette to compare it with your next yarn choices'
              }
              aria-pressed={comparing}
              onClick={() => {
                setPin(
                  comparing
                    ? null
                    : { id: project.id, yarns: project.yarns.map((yarn) => ({ ...yarn })) },
                );
                fit();
              }}
            >
              <Icon name={comparing ? 'close' : 'duplicate'} size={14} />
              <span>{comparing ? 'End compare' : 'Compare'}</span>
            </button>
          )}
          <div className="fabric-view-tools">
            <button
              type="button"
              className="fabric-gray"
              aria-pressed={gray}
              aria-label="Grayscale preview"
              title="Grayscale preview"
              onClick={() => setGray(!gray)}
            >
              <span />
            </button>
            {canInspect && (
              <button
                className="fabric-actual"
                type="button"
                aria-pressed={inspecting}
                title="Inspect the yarn at 22 screen pixels per stitch"
                aria-label="Inspect at stitch size"
                onClick={() => {
                  fit();
                  setStitchScale(!inspecting);
                }}
              >
                1:1
              </button>
            )}
            {!inspecting && (
              <>
                <button
                  type="button"
                  aria-label="Rotate preview 90 degrees"
                  title="Rotate preview"
                  onClick={() => {
                    setRotation((rotation + 90) % 360);
                    setOffset({ x: 0, y: 0 });
                  }}
                >
                  <ToolMark kind="rotate" />
                </button>
                <span className="fabric-tool-divider" />
                <button
                  type="button"
                  aria-label="Zoom out preview"
                  title="Zoom out"
                  disabled={zoom <= 0.5}
                  onClick={() => changeZoom(yarnCamera
                    ? garmentZoomSteps.findLast(step => step < zoom) ?? .5
                    : Math.max(.5, zoom - .25))}
                >
                  <ToolMark kind="minus" />
                </button>
                <span className="fabric-zoom-label">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  aria-label="Zoom in preview"
                  title="Zoom in"
                  disabled={zoom >= (yarnCamera ? 16 : 3)}
                  onClick={() => changeZoom(yarnCamera
                    ? garmentZoomSteps.find(step => step > zoom) ?? 16
                    : Math.min(3, zoom + .25))}
                >
                  <Icon name="plus" size={15} />
                </button>
              </>
            )}
            <button type="button" aria-label="Fit preview" title="Fit preview" onClick={fit}>
              <ToolMark kind="fit" />
            </button>
          </div>
        </div>
      </footer>
      {garmentOpen && (
        <Dialog title={project.name + (yarnCamera ? ' · Stitch detail' : ' · Sweater preview')} onClose={() => setGarmentOpen(false)}>
          <figure className="garment-lightbox">
            {yarnCamera && (
              <nav className="garment-focus-areas" aria-label="Garment areas">
                {garmentFocusAreas.map(area => (
                  <button key={area} type="button" aria-pressed={area === garmentFocus}
                    onClick={() => setGarmentFocus(area)}>{area}</button>
                ))}
              </nav>
            )}
            <div className={yarnCamera ? 'garment-inspect-frame' : undefined}>
              {yarnCamera
                ? <GarmentCamera project={project} side={side} focus={garmentFocus} gray={gray} />
                : <CanvasImage kind="sweater" project={project} side={side} />}
            </div>
            <figcaption>
              <span>
                {garmentPlacementLabels[placement]} · {placementMeasure}
              </span>
              <div className="garment-sides" role="group" aria-label="Enlarged garment side">
                {(['front', 'back'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={side === value}
                    onClick={() => setSide(value)}
                  >
                    {value === 'front' ? 'Front' : 'Back'}
                  </button>
                ))}
              </div>
            </figcaption>
          </figure>
        </Dialog>
      )}
      {photoOpen && (
        <Dialog
          title={detail ? 'Selburose stitch detail' : 'The knitted Selburose sweater'}
          onClose={() => setPhotoOpen(false)}
        >
          <figure className="sample-lightbox">
            <img src={photo} alt={photoAlt} />
            <figcaption>
              <button type="button" className="text-button" onClick={() => setDetail(!detail)}>
                {detail ? 'View whole sweater' : 'Inspect stitch detail'}
              </button>
              <a
                href={detail ? sweaterSpecimen.detailUrl : sweaterSpecimen.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                {sweaterSpecimen.photographer} · Public domain
              </a>
            </figcaption>
          </figure>
        </Dialog>
      )}
    </section>
  );
}
export default FabricPreview;
