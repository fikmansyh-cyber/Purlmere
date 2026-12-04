import { memo, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { makeSpecimenProject, specimenDetail, sweaterSpecimen } from '../lib/specimen';
import RepeatGrid from './RepeatGrid';
import './specimen-viewer.css';

const specimen = makeSpecimenProject();
const detailChart = specimenDetail(specimen);
const views = [
  { id: 'detail', label: 'Stitch detail', image: sweaterSpecimen.detailPhoto },
  { id: 'garment', label: 'Garment', image: '/assets/selburose-thumb.webp' },
  { id: 'chart', label: 'Chart' },
] as const;

type View = (typeof views)[number]['id'];

function TiledRepeat() {
  const id = useId();
  const { width, height } = specimen;
  return (
    <svg className="specimen-tiled" viewBox={`0 0 ${3 * width} ${3 * height}`}
      preserveAspectRatio="xMidYMid slice" role="img"
      aria-label="Selbu roses tiled edge to edge, with one complete repeat outlined in the center">
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={width} height={height}
          viewBox={`0 0 ${width} ${height}`}>
          <RepeatGrid project={specimen} width={width} height={height} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
      <rect x={width} y={height} width={width} height={height} fill="none"
        stroke="var(--brand-paper)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      <rect x={width} y={height} width={width} height={height} fill="none"
        stroke="var(--brand-wine)" strokeWidth="2" strokeDasharray="6 3" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const DetailGrid = memo(function DetailGrid() {
  // The chart uses the photograph’s proportions because real stitches are wider than they are tall.
  return (
    <svg
      className="specimen-overlay"
      viewBox="0 0 960 721"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <RepeatGrid project={detailChart} stretch />
    </svg>
  );
});

function FabricComparison({ instructionId, hidden }: { instructionId: string; hidden: boolean }) {
  const [photoCoverage, setPhotoCoverage] = useState(70);
  return (
    <div
      className="specimen-comparison"
      hidden={hidden}
      style={{ '--photo-coverage': photoCoverage + '%' } as CSSProperties}
    >
      <img
        className="specimen-photograph"
        alt={sweaterSpecimen.detailAlt}
        src={sweaterSpecimen.detailPhoto}
        width={960}
        height={721}
        fetchPriority="high"
      />
      <DetailGrid />
      <span className="specimen-divider" aria-hidden="true" />
      <span className="specimen-grip" aria-hidden="true">
        <svg
          viewBox="0 0 30 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          width="27"
          height="15"
        >
          <path d="M10 4 6 8l4 4m10-8 4 4-4 4" />
        </svg>
      </span>
      <input
        className="specimen-range"
        type="range"
        min="0"
        max="100"
        step="1"
        value={photoCoverage}
        onChange={(e) => setPhotoCoverage(e.currentTarget.valueAsNumber)}
        aria-label="Fabric and chart comparison"
        aria-describedby={instructionId}
        aria-valuetext={photoCoverage + '% photograph, ' + (100 - photoCoverage) + '% chart'}
      />
    </div>
  );
}

export default function SpecimenViewer() {
  const [view, setView] = useState<View>('detail');
  const [tiled, setTiled] = useState(false);
  const base = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelId = base + '-panel';

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % views.length;
        break;
      case 'ArrowLeft':
        next = (index + views.length - 1) % views.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = views.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    tabs.current[next]?.focus();
    setView(views[next].id);
  }

  return (
    <section className="specimen-viewer" aria-label="Selbu rose study">
      <div className="specimen-view-controls" role="tablist" aria-label="Inspect the Selbu rose">
        {views.map((item, index) => (
          <button
            key={item.id}
            id={base + item.id}
            type="button"
            role="tab"
            aria-selected={view === item.id}
            aria-controls={panelId}
            ref={(el) => {
              tabs.current[index] = el;
            }}
            tabIndex={view === item.id ? 0 : -1}
            onKeyDown={(event) => navigate(event, index)}
            onClick={() => setView(item.id)}
          >
            <span className="specimen-contact" aria-hidden="true">
              {'image' in item ? (
                <img src={item.image} alt="" width="48" height="48" decoding="async" />
              ) : (
                <RepeatGrid project={specimen} />
              )}
            </span>
            {item.label}
          </button>
        ))}
      </div>
      <figure id={panelId} role="tabpanel" aria-labelledby={base + view} tabIndex={0}>
        <div className={'specimen-plate specimen-plate-' + view}>
          <FabricComparison instructionId={base + '-compare-help'} hidden={view !== 'detail'} />
          {view === 'chart' && tiled && <TiledRepeat />}
          {view === 'chart' && !tiled && (
            <div
              className="specimen-repeat"
              role="img"
              aria-label={
                'Selbu rose repeat, ' +
                specimen.width +
                ' stitches and ' +
                specimen.height +
                ' rows'
              }
            >
              <RepeatGrid project={specimen} />
              <span className="specimen-stitches" aria-hidden="true">
                <span>{specimen.width}</span>
                <span>1</span>
              </span>
              <span className="specimen-rows" aria-hidden="true">
                <span>{specimen.height}</span>
                <span>1</span>
              </span>
            </div>
          )}
          {view === 'garment' && (
            <img
              className="specimen-photograph"
              src={sweaterSpecimen.photo}
              alt={sweaterSpecimen.photoAlt}
              width={1100}
              height={1073}
            />
          )}
        </div>
        <figcaption>
          {view === 'chart' ? (
            <>
              <span>{tiled ? `The outline marks one ${specimen.width} × ${specimen.height} repeat.` : 'One complete repeat from the knitted rose.'}</span>
              <button className="specimen-tile-toggle" type="button" aria-pressed={tiled}
                onClick={() => setTiled(!tiled)}>Tile repeats</button>
            </>
          ) : (
            <>
              <span className={view === 'detail' ? 'specimen-instruction' : undefined}
                id={view === 'detail' ? base + '-compare-help' : undefined}>
                {view === 'detail' ? 'Slide to compare fabric and chart.' : 'Selbu sweater, front'}
              </span>
              <noscript>Knitted rose and stitch chart.</noscript>
              <a
                href={view === 'detail' ? sweaterSpecimen.detailUrl : sweaterSpecimen.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Photo by {sweaterSpecimen.photographer}
              </a>
            </>
          )}
        </figcaption>
      </figure>
    </section>
  );
}
