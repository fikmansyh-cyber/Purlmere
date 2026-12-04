import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { makeProject, MAX_CHART_SIZE, resizeGrid, type Project, type Yarn } from '../lib/model';
import KnittedShade from './KnittedShade';
import {
  blackIceReference,
  colorFamilies,
  filterYarnCatalog,
  yarnCatalog,
  yarnCollections,
  type ColorFamily,
  type YarnCollection,
} from '../lib/yarn-catalog';
import './yarn-picker.css';
import './chart-settings.css';
import Icon from './Icon';
import { makeSpecimenProject, sweaterSpecimen } from '../lib/specimen';
import { makeYokeProject } from '../lib/yoke-design';
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
  useLayoutEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const preferred = dialog.querySelector<HTMLElement>('[data-dialog-focus]');
    if (preferred) preferred.focus({ preventScroll: true });
    else if (!dialog.contains(document.activeElement))
      dialog.querySelector<HTMLButtonElement>('.dialog-head button')?.focus({ preventScroll: true });
  }, [title]);
  return (
    <dialog
      className="studio-dialog"
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const b = ref.current.getBoundingClientRect();
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            onClose();
        }
      }}
    >
      <header className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button className="bare-icon" aria-label="Close dialog" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="dialog-content">{children}</div>
    </dialog>
  );
}
export function YarnChooser({
  slot,
  yarns,
  onSwap,
  onChoose,
  onRemove,
}: {
  slot: Yarn | undefined;
  yarns: Yarn[];
  onSwap: (id: number) => void;
  onChoose: (value: { name: string; color: string }) => void;
  onRemove?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [collection, setCollection] = useState<YarnCollection | ''>('');
  const [family, setFamily] = useState<ColorFamily | ''>('');
  const [limit, setLimit] = useState(40);
  const [custom, setCustom] = useState(false);
  const [name, setName] = useState(slot?.name || ''),
    [color, setColor] = useState(slot?.color || '#284f58');
  const results = filterYarnCatalog(query, collection, family);
  const filtered = Boolean(query || collection || family);
  const search = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const firstNewShade = useRef<number | undefined>(undefined);
  useEffect(() => {
    const index = firstNewShade.current;
    if (index === undefined) return;
    const card = scroller.current?.querySelectorAll<HTMLButtonElement>('.shade-card')[index];
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest' });
    firstNewShade.current = undefined;
  }, [limit]);
  function resetResults() {
    firstNewShade.current = undefined;
    setLimit(40);
    if (scroller.current) scroller.current.scrollTop = 0;
  }
  function clearFilters() {
    setQuery('');
    setCollection('');
    setFamily('');
    resetResults();
    search.current?.focus();
  }
  return (
    <div className="shade-picker">
      <p className="dialog-intro">
        {slot
          ? 'Choose a shade to replace yarn ' + slot.symbol + ' throughout this design.'
          : 'Choose a shade to add to this design.'}
      </p>
      <div className="shade-filters">
        <label className="shade-search">
          <span>Search yarns</span>
          <span className="search-input">
            <Icon name="search" size={17} />
            <input
              ref={search}
              type="search"
              aria-label="Search yarn colors"
              placeholder="Name or shade number"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                resetResults();
              }}
            />
          </span>
        </label>
        <label>
          <span>Yarn line</span>
          <select
            aria-label="Yarn line"
            value={collection}
            onChange={(e) => {
              setCollection(e.target.value as YarnCollection | '');
              resetResults();
            }}
          >
            <option value="">All yarns</option>
            {Object.entries(yarnCollections).map(([key, info]) => (
              <option key={key} value={key}>
                {info.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Color family</span>
          <select
            aria-label="Color family"
            value={family}
            onChange={(e) => {
              setFamily(e.target.value as ColorFamily | '');
              resetResults();
            }}
          >
            <option value="">All colors</option>
            {colorFamilies.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="shade-result-bar">
        <span role="status">
          {filtered ? results.length + ' of ' : ''}
          {yarnCatalog.length} shades
        </span>
        {filtered && (
          <button className="shade-reset" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>
      <div className="shade-scroll" ref={scroller}>
        <div className="shade-grid">
          {results.slice(0, limit).map((y) => {
            const selected = y.name === slot?.name && y.color === slot.color.toUpperCase();
            return (
              <button
                className="shade-card"
                key={y.name}
                aria-label={y.name}
                aria-current={selected || undefined}
                onClick={() => onChoose({ name: y.name, color: y.color })}
              >
                <span className="shade-fabric" style={{ backgroundColor: y.color }}>
                  <KnittedShade color={y.color} />
                  {selected && (
                    <span className="shade-check">
                      <Icon name="check" size={13} />
                    </span>
                  )}
                </span>
                <span className="shade-card-name">{y.shade}</span>
                <span className="shade-card-line">
                  {yarnCollections[y.collection].short}
                  {y.code && ' · ' + y.code}
                </span>
              </button>
            );
          })}
        </div>
        {!results.length && <p className="shade-empty">No shades match these filters.</p>}
        {limit < results.length && (
          <button
            className="secondary-btn shade-more"
            onClick={() => {
              firstNewShade.current = limit;
              setLimit(limit + 40);
            }}
          >
            Show {Math.min(40, results.length - limit)} more shades
          </button>
        )}
      </div>
      <details className="shade-sources">
        <summary>About these colors</summary>
        <p>
          Display colors are measured from yarn photographs. A physical shade card is the best guide
          for choosing yarn. Purlmere shades are digital colors.
        </p>
        <p>
          <a href={yarnCollections.spindrift.source} target="_blank" rel="noreferrer">
            Spindrift shade card
          </a>
          <span aria-hidden="true"> · </span>
          <a href={blackIceReference} target="_blank" rel="noreferrer">
            Black Ice swatch
          </a>
          <span aria-hidden="true"> · </span>
          <a href={yarnCollections.cascade.source} target="_blank" rel="noreferrer">
            Cascade 220 shade card
          </a>
        </p>
      </details>
      {slot && yarns.length > 1 && (
        <label className="field swap-slot">
          <span>Swap with another slot</span>
          <select
            aria-label="Swap with another slot"
            value=""
            onChange={(e) => {
              if (e.target.value) onSwap(Number(e.target.value));
            }}
          >
            <option value="">Choose a yarn</option>
            {yarns
              .filter((y) => y.id !== slot.id)
              .map((y) => (
                <option key={y.id} value={y.id}>
                  {y.symbol} · {y.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <div className="dialog-actions">
        <button className="secondary-btn" onClick={() => setCustom(!custom)} aria-expanded={custom}>
          <Icon name="palette" size={16} />
          Custom color
        </button>
        {onRemove && (
          <button className="text-button remove-slot" onClick={onRemove}>
            Remove yarn
          </button>
        )}
      </div>
      {custom && (
        <form
          className="custom-yarn"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onChoose({ name: name.trim(), color });
          }}
        >
          <label className="field">
            Yarn name
            <input
              autoFocus
              required
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="field">
            Color
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </label>
          <button className="primary-btn">Use yarn</button>
        </form>
      )}
    </div>
  );
}
function MiniChart({ project: p }: { project: Project }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = 84,
      h = 52;
    ctx.clearRect(0, 0, w, h);
    const colors = new Map(p.yarns.map((y) => [y.id, y.color]));
    const cell = Math.max(1, Math.min(7, 84 / Math.min(84, p.width), 52 / Math.min(52, p.height)));
    for (let y = 0; y < Math.ceil(h / cell); y++)
      for (let x = 0; x < Math.ceil(w / cell); x++) {
        ctx.fillStyle = colors.get(p.cells[(y % p.height) * p.width + (x % p.width)]) || '#ebe7dd';
        ctx.fillRect(x * cell, y * cell, Math.ceil(cell), Math.ceil(cell));
      }
  }, [p]);
  return <canvas className="mini-chart" ref={ref} width="84" height="52" aria-hidden="true" />;
}
// The reference studio starts with a 6 × 6 chart of three-stitch checks.
function makeCheckerboard(): Project {
  const base = makeProject('blank');
  const yarns = ['271', '868'].map((code, index) => {
    const shade = yarnCatalog.find((y) => y.collection === 'spindrift' && y.code === code)!;
    return {
      id: index + 1,
      name: shade.name,
      color: shade.color,
      symbol: base.yarns[index].symbol,
    };
  });
  return {
    ...base,
    name: 'Three-stitch check',
    width: 6,
    height: 6,
    cells: Array.from(
      { length: 36 },
      (_, i) => 1 + ((Math.floor(i / 18) + Math.floor((i % 6) / 3)) % 2),
    ),
    yarns,
    gaugeStitches: 20,
    gaugeRows: 20,
    repeatX: 3,
    repeatY: 3,
  };
}

export function NewDesign({
  onCreate,
  onPhoto,
}: {
  onCreate: (p: Project) => void;
  onPhoto: () => void;
}) {
  const [blank] = useState(() => makeProject('blank'));
  const [templates] = useState(() => [
    { project: makeCheckerboard(), detail: 'Three-by-three color blocks' },
    { project: makeProject('reedbank'), detail: 'Botanical repeat' },
    { project: makeProject('tideline'), detail: 'Wave repeat' },
    { project: makeProject('moorland'), detail: 'Diamond repeat' },
    { project: makeYokeProject(), detail: 'Circular yoke' },
    { project: makeSpecimenProject(), detail: 'Photographed sweater' },
  ]);
  const [name, setName] = useState('');
  function start(project: Project) {
    onCreate({ ...project, name: name.trim() || project.name });
  }
  return (
    <div className="chart-start">
      <form
        className="chart-start-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          start(resizeGrid(blank, Number(data.get('width')), Number(data.get('height'))));
        }}
      >
        <div className="chart-start-dimensions">
          <label className="field">
            <span>Stitches across</span>
            <input
              type="number"
              inputMode="numeric"
              name="width"
              required
              min={1}
              max={MAX_CHART_SIZE}
              defaultValue={blank.width}
            />
          </label>
          <span className="chart-start-times" aria-hidden="true">
            ×
          </span>
          <label className="field">
            <span>Rows high</span>
            <input
              type="number"
              inputMode="numeric"
              name="height"
              required
              min={1}
              max={MAX_CHART_SIZE}
              defaultValue={blank.height}
            />
          </label>
        </div>
        <label className="field chart-start-name">
          <span>
            Chart name <small>(optional)</small>
          </span>
          <input
            type="text"
            placeholder={blank.name}
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </label>
        <button className="primary-btn chart-start-button" type="submit" data-dialog-focus>
          Create blank chart
        </button>
      </form>
      <div className="chart-start-alternatives">
        <details className="chart-start-patterns">
          <summary>
            Start from a pattern
            <Icon name="chevron" size={15} />
          </summary>
          <div className="chart-start-list">
            {templates.map(({ project, detail }) => (
              <button
                type="button"
                key={project.id}
                className="chart-start-template"
                onClick={() => start(project)}
                aria-label={'Start with ' + project.name}
              >
                <MiniChart project={project} />
                <span>
                  <strong>{project.name}</strong>
                  <small>
                    {detail} · {project.width} × {project.height}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </details>
        <button type="button" className="chart-start-photo" onClick={onPhoto}>
          <Icon name="photo" size={17} />
          Chart a photo
        </button>
      </div>
    </div>
  );
}
export type ExportType = 'pdf' | 'chart' | 'swatch' | 'legend' | 'project' | 'csv' | 'txt' | 'bmp';
const formats: { id: ExportType; name: string; info: string; ext: string }[] = [
  {
    id: 'pdf',
    name: 'Print chart',
    info: 'Numbered chart, yarn key and stitch counts by row',
    ext: 'PDF',
  },
  { id: 'chart', name: 'Stitch chart', info: 'Numbered grid with yarn symbols', ext: 'PNG' },
  {
    id: 'swatch',
    name: 'Knitted swatch',
    info: 'Rendered fabric at the current gauge',
    ext: 'PNG',
  },
  { id: 'legend', name: 'Yarn legend', info: 'Symbols, yarn names and colors', ext: 'PNG' },
  {
    id: 'project',
    name: 'Editable project',
    info: 'Reopen your design on another device',
    ext: 'JSON',
  },
  { id: 'csv', name: 'Chart data', info: 'Comma-separated stitch indices', ext: 'CSV' },
  { id: 'txt', name: 'Text chart', info: 'Plain text rows and symbols', ext: 'TXT' },
  { id: 'bmp', name: 'Indexed chart', info: 'Palette-indexed bitmap', ext: 'BMP' },
];
export function ExportDialog({ onExport }: { onExport: (kind: ExportType) => Promise<void> }) {
  const [kind, setKind] = useState<ExportType>('chart'),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState('');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr('');
        try {
          await onExport(kind);
        } catch (error) {
          setErr(error instanceof Error ? error.message : 'Could not export this file. Try again.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="formats">
        {formats.map((f) => (
          <label key={f.id} className={'format-choice ' + (f.id === kind ? 'active' : '')}>
            <input
              type="radio"
              name="format"
              value={f.id}
              checked={f.id === kind}
              onChange={() => setKind(f.id)}
            />
            <span>
              <strong>{f.name}</strong>
              <small>{f.info}</small>
            </span>
            <code>{f.ext}</code>
          </label>
        ))}
      </div>
      {err && <p role="alert">{err}</p>}
      <div className="dialog-actions end">
        <button disabled={busy} className="primary-btn">
          <Icon name={kind === 'pdf' ? 'print' : 'download'} size={16} />
          {busy ? 'Preparing…' : kind === 'pdf' ? 'Print or save PDF' : 'Download file'}
        </button>
      </div>
    </form>
  );
}
export function StudioGuide() {
  return (
    <div className="guide">
      <h3>Draw the repeat</h3>
      <p>
        New chart opens a blank grid. Choose a yarn above it, then click or drag to draw. Erase
        clears individual stitches. With Fill, drag between two corners to fill a rectangle. Undo
        takes back the last stroke.
      </p>
      <p>
        Click the chart title to rename it. Open Design in the properties panel to change the chart size or gauge. To reflect a brushstroke across the chart, choose Left–right, Top–bottom or
        Both axes in the mirror control.
      </p>
      <h3>Move around the worktable</h3>
      <p>Hold Space and drag to pan. A two-finger scroll on a trackpad moves the chart.
        Pinch or use Ctrl or ⌘ and the scroll wheel to zoom at the pointer. Fit shows the entire repeat.
        Use the eye beside a chart yarn to isolate its stitches. Click the eye again to show every color.</p>
      <p>Open Library in the navigator to start from a studio motif. Drafts in the top bar opens your
        saved designs. On a phone, the panel buttons open the navigator and properties.</p>
      <h3>Chart a photograph</h3>
      <p>
        Open the file menu beside the Purlmere mark and choose Chart a photo. Set the width and number of colors,
        then compare the sampled motif with the source and swap individual yarns. The row count
        follows your stitch gauge. Your photo stays on this device and the chart opens as a new
        design.
      </p>
      <h3>Fit the motif to a sweater</h3>
      <p>
        Measure the stitches and rows in 10 cm of washed, dried fabric and enter that gauge. In
        Sweater, a circular yoke carries a motif around the neck and across the shoulders. Try
        Juniper Yoke to see its bands follow the widening shoulder rounds. Hem and cuff borders
        place the repeat above the ribbing. All-over knit carries your chart across the front,
        back, and sleeves. Under Ribbing, choose a yarn for the neck, cuffs, and hem, or choose
        Continue motif to knit those edges in pattern.
      </p>
      <p>
        When knitting a yoke, choose a garment pattern for your size and gauge. Match your motif
        width to the stitch count between its shaping rounds.{' '}
        <a
          href="https://blog.tincanknits.com/2018/11/09/how-to-design-a-strange-brew-yoke/"
          target="_blank"
          rel="noreferrer"
        >
          Yoke design
        </a>
        {' · '}
        <a
          href="https://blog.tincanknits.com/2018/10/18/developing-your-custom-sweater-concept/"
          target="_blank"
          rel="noreferrer"
        >
          Motif placement
        </a>
      </p>
      <h3>Study a knitted example</h3>
      <p>
        Open Selbu rose for a chart transcribed from a Norwegian sweater. Compare the live preview
        with the garment photograph, then open Detail to inspect the individual stitches. When you
        edit the chart, the photograph remains a record of the original knit.{' '}
        <a href={sweaterSpecimen.sourceUrl} target="_blank" rel="noreferrer">
          Original sweater photograph
        </a>
      </p>
      <p>
        For your own knitted sample, choose My photo in the Sweater view. Add a photograph of the
        finished piece and give it a caption. Purlmere keeps the photo in the editable project and
        flags later changes to the chart, yarn colors or placement.
      </p>
      <h3>Follow the chart</h3>
      <p>
        Open Row tracker (Knit on a phone) to follow one repeat. Tap a chart row or enter its number
        to jump there. In the round, read every row from the right. For flat knitting, start row 1
        on the right and even rows on the left. Yarn totals shows how many stitches use each color.
      </p>
      <h3>Print or take a copy</h3>
      <p>
        Export a Print chart to put a numbered grid, yarn key and per-row counts on paper or save
        them as a PDF. Your Pattern book saves designs in this browser. Export an Editable project
        and use Import project in the Pattern book to reopen it on another device.
      </p>
      <h3>Keyboard</h3>
      <dl>
        <div>
          <dt>Toggle both side panels on desktop</dt>
          <dd>Ctrl or ⌘ + Shift + Backslash</dd>
        </div>
        <div>
          <dt>Undo / redo</dt>
          <dd>Ctrl or ⌘ + Z / Shift + Z</dd>
        </div>
        <div>
          <dt>Change yarn</dt>
          <dd>Yarn symbol</dd>
        </div>
        <div>
          <dt>Move within the chart</dt>
          <dd>Arrow keys</dd>
        </div>
        <div>
          <dt>Draw the selected stitch</dt>
          <dd>Space or Enter</dd>
        </div>
        <div>
          <dt>Clear a stitch or selection</dt>
          <dd>Delete</dd>
        </div>
      </dl>
    </div>
  );
}
