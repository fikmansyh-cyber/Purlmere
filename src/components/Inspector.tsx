import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  type Project,
  type Rect,
  makeProject,
  rowLabel,
  stitchLabel,
  resizeGrid,
  swapYarns,
  MAX_CHART_SIZE,
  MAX_RENDER_SIZE,
  MAX_YARNS,
} from '../lib/model';
import Icon from './Icon';
import RepeatWidthPlanner from './RepeatWidthPlanner';
import './chart-settings.css';
import { findCatalogYarn, yarnCollections } from '../lib/yarn-catalog';
import KnittedShade from './KnittedShade';
import { normalizeKnithubUrl } from '../lib/knithub';
import { exportSwatchCanvas } from '../lib/fabric';

export function NumberField({
  label,
  value,
  onCommit,
  min = 1,
  max = 400,
  step = 1,
  disabled = false,
}: {
  label: string;
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const numeric = Number(text);
    if (!text.trim() || !Number.isFinite(numeric)) {
      setText(String(value));
      return;
    }
    const next = Math.min(
      max,
      Math.max(min, step === 1 ? Math.round(numeric) : Math.round(numeric * 10) / 10),
    );
    setText(String(next));
    if (next !== value) onCommit(next);
  };
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
  );
}
function Section({
  title,
  children,
  initial = true,
  meta,
}: {
  title: string;
  children: ReactNode;
  initial?: boolean;
  meta?: string;
}) {
  const [open, setOpen] = useState(initial);
  const contentId = useId();
  return (
    <section className="settings-section">
      <button
        className="section-toggle"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen(!open)}
      >
        <span>{title}</span>
        {meta && <small>{meta}</small>}
        <Icon name="chevron" size={15} style={{ transform: open ? 'rotate(180deg)' : undefined }} />
      </button>
      <div id={contentId} className="section-content" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
function SelectionProperties({ project, selection }: { project: Project; selection: Rect }) {
  const left = Math.max(0, selection.x);
  const top = Math.max(0, selection.y);
  const right = Math.min(project.width, selection.x + selection.width);
  const bottom = Math.min(project.height, selection.y + selection.height);
  if (left >= right || top >= bottom) return null;
  const range = (a: number, b: number) =>
    a === b ? String(a) : Math.min(a, b) + '–' + Math.max(a, b);
  const stitches = range(stitchLabel(project, left), stitchLabel(project, right - 1));
  const rows = range(rowLabel(project, top), rowLabel(project, bottom - 1));
  return (
    <section className="selected-area" aria-label="Selection properties">
      <div className="property-caption">
        <h3>Selection</h3>
        <span>
          {right - left} × {bottom - top}
        </span>
      </div>
      <dl className="property-measurements">
        <div>
          <dt>Stitches</dt>
          <dd>{stitches}</dd>
        </div>
        <div>
          <dt>Rows</dt>
          <dd>{rows}</dd>
        </div>
      </dl>
    </section>
  );
}

const propertyTabs = ['Design', 'Yarn'] as const;
type PropertyTab = (typeof propertyTabs)[number];

function YarnDetail({ color }: { color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let current = true;
    const yarn = { color, name: 'Sample', symbol: 'A', id: 1 };
    const sample = {
      ...makeProject('blank'),
      width: 1,
      height: 1,
      cells: [1],
      yarns: [yarn],
      repeatX: 22,
      repeatY: 10,
    };
    void exportSwatchCanvas(sample, 640)
      .then((swatch) => {
        if (!current) return;
        // Fill the sample with complete stitches from the interior of the fabric.
        const x = Math.ceil(swatch.width / sample.repeatX);
        const y = Math.ceil(swatch.height / sample.repeatY);
        canvas.width = swatch.width - 2 * x;
        canvas.height = swatch.height - 2 * y;
        canvas.getContext('2d')?.drawImage(swatch, -x, -y);
      })
      .catch(() => {
        /* The yarn color is still visible while the texture is unavailable. */
      });
    return () => {
      current = false;
    };
  }, [color]);
  return <canvas key={color} ref={ref} aria-hidden="true" />;
}

export default function Inspector({
  project: p,
  activeYarn,
  onChange,
  onSelectYarn,
  onYarnLibrary,
  onCollapse,
  selection,
  liveSwatch,
}: {
  project: Project;
  activeYarn: number;
  onChange: (p: Project) => void;
  onSelectYarn: (id: number) => void;
  onYarnLibrary: (slot: number | null) => void;
  onCollapse: () => void;
  selection?: Rect | null;
  liveSwatch?: ReactNode;
}) {
  const [tab, setTab] = useState<PropertyTab>('Design');
  const tabId = useId();
  const selectedYarn = p.yarns.find((yarn) => yarn.id === activeYarn);
  const catalogShade = selectedYarn && findCatalogYarn(selectedYarn.name, selectedYarn.color);
  const stitchCount = useMemo(() => {
    if (tab !== 'Yarn' || !selectedYarn) return 0;
    return p.cells.reduce((count, id) => count + Number(id === selectedYarn.id), 0);
  }, [tab, p.cells, selectedYarn?.id]);
  const cm = (count: number, gauge: number) => Number(((10 * count) / gauge).toFixed(1));
  const [source, setSource] = useState(p.knithubUrl ?? '');
  const [invalidSource, setInvalidSource] = useState(false);
  const [dragYarn, setDragYarn] = useState<number | null>(null);
  useEffect(() => {
    setSource(p.knithubUrl ?? '');
    setInvalidSource(false);
  }, [p.id, p.knithubUrl]);
  function saveSource() {
    const url = normalizeKnithubUrl(source);
    if (source.trim() && !url) {
      setInvalidSource(true);
      return;
    }
    setInvalidSource(false);
    setSource(url ?? '');
    if (p.knithubUrl !== url) onChange({ ...p, knithubUrl: url });
  }
  function changeShape(shape: Project['shape']) {
    onChange({ ...p, shape, repeatY: shape === 'flat' ? p.repeatY : 1 });
  }
  return (
    <aside className="inspector chart-settings property-panel" aria-label="Design settings">
      <header className="inspector-head">
        <div className="property-tabs" role="tablist" aria-label="Inspector">
          {propertyTabs.map((item, index) => (
            <button
              key={item}
              type="button"
              role="tab"
              id={tabId + item}
              aria-selected={tab === item}
              aria-controls={tabId + item + '-panel'}
              tabIndex={tab === item ? 0 : -1}
              onClick={() => setTab(item)}
              onKeyDown={(e) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                e.preventDefault();
                const next =
                  e.key === 'Home' ? 'Design' : e.key === 'End' ? 'Yarn' : propertyTabs[1 - index];
                setTab(next);
                e.currentTarget.ownerDocument.getElementById(tabId + next)?.focus();
              }}
            >
              {item}
            </button>
          ))}
        </div>
        <button
          className="bare-icon property-close"
          title="Collapse settings"
          aria-label="Collapse settings"
          onClick={onCollapse}
        >
          <Icon name="panel" size={16} />
        </button>
      </header>
      <div
        role="tabpanel"
        aria-labelledby={tabId + 'Design'}
        id={tabId + 'Design-panel'}
        hidden={tab !== 'Design'}
      >
        {selection && <SelectionProperties project={p} selection={selection} />}
        <Section title="Chart size">
          <div className="field-pair">
            <NumberField
              label="Stitches"
              value={p.width}
              max={MAX_CHART_SIZE}
              onCommit={(n) => onChange(resizeGrid(p, n, p.height))}
            />
            <NumberField
              label="Rows"
              value={p.height}
              max={MAX_CHART_SIZE}
              onCommit={(n) => onChange(resizeGrid(p, p.width, n))}
            />
          </div>
          <div className="property-size">
            <span>Size at gauge</span>
            <output>
              {cm(p.width, p.gaugeStitches)} × {cm(p.height, p.gaugeRows)} cm
            </output>
          </div>
          <label className="row-field">
            <span>Row numbering</span>
            <select
              value={p.direction}
              onChange={(e) =>
                onChange({ ...p, direction: e.target.value as Project['direction'] })
              }
            >
              <option value="bottom-up">Bottom up</option>
              <option value="top-down">Top down</option>
            </select>
          </label>
        </Section>
        <Section
          title="Gauge"
          initial={false}
          meta={p.gaugeStitches + ' × ' + p.gaugeRows + ' / 10 cm'}
        >
          <div className="field-pair">
            <NumberField
              label="Stitches / 10 cm"
              value={p.gaugeStitches}
              min={1}
              max={150}
              step={0.1}
              onCommit={(n) => onChange({ ...p, gaugeStitches: n })}
            />
            <NumberField
              label="Rows / 10 cm"
              value={p.gaugeRows}
              max={150}
              step={0.1}
              onCommit={(n) => onChange({ ...p, gaugeRows: n })}
            />
          </div>
          <p className="field-note">Use your blocked swatch measurements.</p>
        </Section>
        <Section title="Repeats & width" initial={false} meta={p.repeatX + ' × ' + p.repeatY}>
          <div className="field-pair">
            <NumberField
              label="Repeats across"
              value={p.repeatX}
              max={Math.floor(MAX_RENDER_SIZE / p.width)}
              onCommit={(n) => onChange({ ...p, repeatX: n })}
            />
            <NumberField
              label="Repeats down"
              value={p.repeatY}
              disabled={p.shape !== 'flat'}
              max={Math.floor(MAX_RENDER_SIZE / p.height)}
              onCommit={(n) => onChange({ ...p, repeatY: n })}
            />
          </div>
          <label className="row-field">
            <span>Swatch shape</span>
            <select
              value={p.shape}
              onChange={(e) => changeShape(e.target.value as Project['shape'])}
            >
              <option value="flat">Flat swatch</option>
              <option value="arc">Arc</option>
              <option value="circle">Circle</option>
            </select>
          </label>
          {p.shape === 'flat' ? (
            <RepeatWidthPlanner key={p.id} projectId={p.id}
              stitches={p.width} gauge={p.gaugeStitches} current={p.repeatX}
              maximum={Math.floor(MAX_RENDER_SIZE / p.width)}
              onApply={repeatX => onChange({ ...p, repeatX })} />
          ) : (
            <p className="field-note">Choose a flat swatch to plan repeats for a target width.</p>
          )}
        </Section>
        {liveSwatch && tab === 'Design' && <div className="property-swatch">{liveSwatch}</div>}
        <Section title="Notes & source" initial={false}>
          <label className="field notes-field">
            <span>Project notes</span>
            <textarea
              value={p.description || ''}
              maxLength={2000}
              onChange={(e) => onChange({ ...p, description: e.target.value })}
            />
          </label>
          <div className="field notes-field">
            <div className="field-title">
              <label htmlFor="knithub-source">KnitHub chart link</label>
              {p.knithubUrl && (
                <a className="quiet-link" target="_blank" rel="noreferrer" href={p.knithubUrl}>
                  View on KnitHub
                </a>
              )}
            </div>
            <input
              id="knithub-source"
              type="url"
              maxLength={2048}
              spellCheck={false}
              placeholder="https://knithub.nl/charts/…"
              value={source}
              aria-invalid={invalidSource || undefined}
              aria-describedby={invalidSource ? 'knithub-source-error' : undefined}
              onChange={(e) => {
                setSource(e.currentTarget.value);
                setInvalidSource(false);
              }}
              onBlur={saveSource}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
            {invalidSource && (
              <p id="knithub-source-error" className="field-note" role="alert">
                Paste the full link to a chart on knithub.nl.
              </p>
            )}
          </div>
        </Section>
      </div>
      <div
        role="tabpanel"
        aria-labelledby={tabId + 'Yarn'}
        id={tabId + 'Yarn-panel'}
        hidden={tab !== 'Yarn'}
      >
        {tab === 'Yarn' && (
          <>
            {selectedYarn && (
              <section className="property-shade">
                <div className="property-caption">
                  <h3>Active yarn</h3>
                  <span>{selectedYarn.symbol}</span>
                </div>
                <div className="property-knit" style={{ backgroundColor: selectedYarn.color }}>
                  <YarnDetail color={selectedYarn.color} />
                </div>
                <div className="shade-name">
                  <strong>{catalogShade?.shade ?? selectedYarn.name}</strong>
                  <button
                    className="property-text-action"
                    onClick={() => onYarnLibrary(selectedYarn.id)}
                  >
                    Change yarn
                  </button>
                </div>
                <div className="shade-type">
                  {catalogShade
                    ? [yarnCollections[catalogShade.collection].short, catalogShade.code]
                        .filter(Boolean)
                        .join(' · ')
                    : selectedYarn.color.toUpperCase()}
                </div>
                <div className="property-size">
                  <span>Stitches in chart</span>
                  <output>{stitchCount.toLocaleString()}</output>
                </div>
              </section>
            )}
            <section className="property-yarns">
              <div className="property-caption">
                <h3>Yarn palette</h3>
                <span>{p.yarns.length}</span>
              </div>
              <div className="slot-list">
                {p.yarns.map((y) => {
                  const shade = findCatalogYarn(y.name, y.color);
                  return (
                    <div
                      className={'slot-row ' + (activeYarn === y.id ? 'chosen' : '')}
                      key={y.id}
                      draggable
                      onDragStart={(e) => {
                        setDragYarn(y.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', y.symbol);
                      }}
                      onDragEnd={() => setDragYarn(null)}
                      onDragOver={(e) => {
                        if (dragYarn !== null) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragYarn !== null) onChange(swapYarns(p, dragYarn, y.id));
                        setDragYarn(null);
                      }}
                      title={'Drag to swap yarn ' + y.symbol + ' with another slot'}
                    >
                      <button
                        className="yarn-pick"
                        aria-pressed={activeYarn === y.id}
                        aria-label={'Paint with ' + y.name}
                        onClick={() => onSelectYarn(y.id)}
                      >
                        <span className="yarn-disc" style={{ backgroundColor: y.color }}>
                          <KnittedShade color={y.color} />
                        </span>
                        <span className="slot-details">
                          <span className="slot-name">{shade?.shade ?? y.name}</span>
                          {shade?.code && (
                            <small>
                              {yarnCollections[shade.collection].short} · {shade.code}
                            </small>
                          )}
                        </span>
                        <span className="slot-key">{y.symbol}</span>
                      </button>
                      <button
                        className="bare-icon"
                        onClick={() => onYarnLibrary(y.id)}
                        aria-label={'Change ' + y.name}
                        title={'Change ' + y.name}
                      >
                        <Icon name="edit" size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
              <button
                className="add-yarn"
                onClick={() => onYarnLibrary(null)}
                disabled={p.yarns.length >= MAX_YARNS}
              >
                <Icon name="plus" size={15} />
                Add yarn
              </button>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
