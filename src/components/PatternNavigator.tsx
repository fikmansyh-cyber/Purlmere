import { useMemo, useState } from 'react';
import { MAX_YARNS, type Project } from '../lib/model';
import { studioPatterns } from '../lib/pattern-book';
import { GarmentThumbnail } from './FabricPreview';
import Icon from './Icon';
import RepeatGrid from './RepeatGrid';

export type WorkspaceView = 'chart' | 'swatch' | 'sweater' | 'knit' | 'split';
const views = [
  ['chart', 'grid', 'Stitch chart', 'Chart'],
  ['swatch', 'swatch', 'Knitted swatch', 'Swatch'],
  ['sweater', 'shirt', 'Sweater fitting', 'Sweater'],
  ['knit', 'rows', 'Row tracker', 'Knit'],
] as const;

export function activeStudioView(view: WorkspaceView) {
  return views.find(([id]) => id === view) ?? views[0];
}

export function ViewLinks({
  view,
  onView,
  compact = false,
}: {
  view: WorkspaceView;
  onView: (view: WorkspaceView) => void;
  compact?: boolean;
}) {
  return (
    <nav className={compact ? 'ed-mobile-views' : 'ed-views'} aria-label="Studio views">
      {views.map(([id, icon, name, short]) => (
        <button
          key={id}
          aria-current={view === id || (id === 'chart' && view === 'split') ? 'page' : undefined}
          onClick={() => onView(id)}
        >
          <Icon name={icon} size={16} />
          {compact ? short : name}
        </button>
      ))}
    </nav>
  );
}

function Library({ onProject, onBook }: { onProject: (p: Project) => void; onBook: () => void }) {
  const [search, setSearch] = useState('');
  const designs = useMemo(
    () => studioPatterns.map((item) => ({ ...item, project: item.make() })),
    [],
  );
  const matches = designs.filter(({ project, category }) =>
    (project.name + ' ' + category).toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div className="ed-library">
      <label className="ed-search">
        <Icon name="search" size={15} />
        <input
          aria-label="Find a pattern"
          placeholder="Find a pattern"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <h3>Studio patterns</h3>
      {matches.map(({ key, project, make }) => (
        <button key={key} className="ed-pattern" onClick={() => onProject(make())}>
          <span className="ed-pattern-tile">
            <RepeatGrid project={project} />
          </span>
          <span>
            <strong>{project.name}</strong>
            <small>
              {project.width} stitches × {project.height} rows
            </small>
          </span>
        </button>
      ))}
      {!matches.length && <p>No matching patterns.</p>}
      <button className="ed-link" onClick={onBook}>
        Open pattern book <Icon name="arrow" size={14} />
      </button>
    </div>
  );
}

interface NavigatorProps {
  project: Project;
  activeYarn: number;
  spotlight: number | null;
  view: WorkspaceView;
  onView: (view: WorkspaceView) => void;
  onYarn: (id: number) => void;
  onSpotlight: (id: number) => void;
  onAdd: () => void;
  onGuide: () => void;
  onBook: () => void;
  onProject: (p: Project) => void;
  onClose: () => void;
}
export default function PatternNavigator({
  project,
  activeYarn,
  spotlight,
  view,
  onView,
  onYarn,
  onSpotlight,
  onAdd,
  onGuide,
  onBook,
  onProject,
  onClose,
}: NavigatorProps) {
  const [tab, setTab] = useState<'file' | 'assets'>('file');
  return (
    <div className="ed-file-panel">
      <header className="ed-file-tabs">
        <div role="group" aria-label="Navigator content">
          <button aria-pressed={tab === 'file'} onClick={() => setTab('file')}>
            File
          </button>
          <button aria-pressed={tab === 'assets'} onClick={() => setTab('assets')}>
            Library
          </button>
        </div>
        <button
          className="ed-square"
          onClick={onClose}
          aria-label="Close pattern navigator"
          title="Close navigator"
        >
          <Icon name="leftRail" size={16} />
        </button>
      </header>
      <div className="ed-file-body">
        {tab === 'file' ? (
          <>
            <section className="ed-view-section">
              <h3>Views</h3>
              <ViewLinks view={view} onView={onView} />
            </section>
            <section className="ed-channels">
              <div className="ed-group-head">
                <h3>Chart yarns</h3>
                <button
                  onClick={onAdd}
                  className="ed-square"
                  aria-label="Add a chart yarn"
                  disabled={project.yarns.length >= MAX_YARNS}
                  title="Add a yarn"
                >
                  <Icon name="plus" size={15} />
                </button>
              </div>
              {project.yarns.map((y) => (
                <div className={'ed-channel' + (y.id === activeYarn ? ' active' : '')} key={y.id}>
                  <button
                    className="ed-channel-yarn"
                    aria-pressed={activeYarn === y.id}
                    title={'Draw with ' + y.name}
                    onClick={() => onYarn(y.id)}
                  >
                    <i style={{ backgroundColor: y.color }} />
                    <span>{y.name}</span>
                    <small>{y.symbol}</small>
                  </button>
                  <button
                    className="ed-eye"
                    aria-pressed={spotlight === y.id}
                    aria-label={'Isolate ' + y.name}
                    title={spotlight === y.id ? 'Show all yarns' : 'Isolate ' + y.name}
                    onClick={() => onSpotlight(y.id)}
                  >
                    <Icon name="eye" size={14} />
                  </button>
                </div>
              ))}
            </section>
            {(view === 'chart' || view === 'knit') && (
              <button
                className="ed-garment-link"
                onClick={() => onView('sweater')}
                aria-label="Open sweater fitting"
              >
                <span className="ed-garment-thumb">
                  <GarmentThumbnail project={project} />
                </span>
                <span>
                  On the sweater <Icon name="arrow" size={15} />
                </span>
              </button>
            )}
          </>
        ) : (
          <Library onProject={onProject} onBook={onBook} />
        )}
      </div>
      <footer>
        <button onClick={onGuide}>
          <Icon name="help" size={16} />
          Studio guide
        </button>
      </footer>
    </div>
  );
}
