import {
  useEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import ChartEditor, { type ChartTools } from './ChartEditor';
import FabricPreview, { WorkingSwatch } from './FabricPreview';
import Inspector from './Inspector';
import Icon from './Icon';
import WorkspaceBar, { PanelDrawer } from './WorkspaceBar';
import PatternNavigator, {
  activeStudioView,
  ViewLinks,
  type WorkspaceView,
} from './PatternNavigator';
import './design-app.css';
import PatternBook from './PatternBook';
import { PhotoChartDialog } from './PhotoChartDialog';
import { makeYokeProject } from '../lib/yoke-design';
import { printChart } from '../lib/print-chart';
import {
  Dialog,
  ExportDialog,
  NewDesign,
  StudioGuide,
  YarnChooser,
  type ExportType,
} from './StudioDialogs';
import {
  type Project,
  type Rect,
  addYarn,
  makeProject,
  removeYarn,
  swapYarns,
  updateYarn,
} from '../lib/model';
import {
  downloadCanvas,
  downloadProject,
  exportChartBMP,
  exportChartCSV,
  exportChartPNG,
  exportChartTXT,
  exportLegendPNG,
  listDrafts,
  parseProject,
  readDraft,
  saveDraft,
  validateProject,
} from '../lib/files';
import { exportSwatchCanvas } from '../lib/fabric';
import { makeSpecimenProject } from '../lib/specimen';

type DocState = { current: Project; before: Project[]; after: Project[] };
type Change =
  | { type: 'switch' | 'edit'; project: Project }
  | { type: 'read'; row: number; readingMode?: Project['readingMode'] }
  | { type: 'undo' | 'redo' };
function history(state: DocState, change: Change): DocState {
  if (change.type === 'switch') return { current: change.project, before: [], after: [] };
  if (change.type === 'read')
    return {
      ...state,
      current: {
        ...state.current,
        readingRow: change.row,
        readingMode: change.readingMode ?? state.current.readingMode,
      },
    };
  if (change.type === 'edit') {
    if (state.current === change.project) return state;
    const limit = Math.min(80, Math.max(5, Math.floor(3000000 / state.current.cells.length)));
    return {
      current: change.project,
      before: [...state.before, state.current].slice(-limit),
      after: [],
    };
  }
  const source = change.type === 'undo' ? state.before : state.after;
  if (!source.length) return state;
  const current = { ...source[source.length - 1], readingMode: state.current.readingMode };
  return change.type === 'undo'
    ? { current, before: source.slice(0, -1), after: [...state.after, state.current] }
    : { current, before: [...state.before, state.current], after: source.slice(0, -1) };
}
type Panel = 'new' | 'library' | 'export' | 'help' | 'yarn' | 'photo' | 'remove-yarn' | null;
const entryQuery = () => new URLSearchParams(window.location.search);
type LibraryShelf = 'patterns' | 'designs' | 'collection';
function entryView(): WorkspaceView {
  const query = entryQuery();
  if (query.get('new') === 'blank') return 'chart';
  const view = query.get('view');
  if (
    view === 'split' ||
    view === 'chart' ||
    view === 'knit' ||
    view === 'swatch' ||
    view === 'sweater'
  )
    return view;
  return query.get('sample') === 'selburose' || query.get('sample') === 'juniper'
    ? 'sweater'
    : 'chart';
}
function openStudy(template: Project) {
  // The validator normalizes optional fields and property order across project versions.
  const content = (p: Project) =>
    JSON.stringify({ ...validateProject(p), id: '', readingRow: 1, readingMode: undefined });
  const original = content(template);
  const saved = listDrafts().find((p) => p.name === template.name && content(p) === original);
  return (saved && readDraft(saved.id)) || template;
}
function initialProject() {
  if (entryQuery().get('new') === 'blank') return makeProject('blank');
  const sample = entryQuery().get('sample');
  if (sample === 'selburose') return openStudy(makeSpecimenProject());
  if (sample === 'juniper' || sample === 'tideline' || sample === 'moorland') {
    return openStudy(sample === 'juniper' ? makeYokeProject() : makeProject(sample));
  }
  const entryId = window.history.state?.purlmereDraftId;
  const entryDraft = typeof entryId === 'string' ? readDraft(entryId) : null;
  return entryDraft || readDraft() || makeProject('reedbank');
}
function startingYarn(project: Project) {
  return project.cells.some(Boolean)
    ? (project.yarns[1]?.id ?? project.yarns[0].id)
    : project.yarns[0].id;
}
function readSplit(): number {
  try {
    const v = Number(localStorage.getItem('purlmere:preview-height'));
    if (v >= 170 && v <= 580) return v;
  } catch {}
  return Math.max(185, Math.min(375, Math.round(window.innerHeight * 0.48 - 112)));
}
export default function Studio() {
  const [requestedDraft] = useState(() => {
    const query = entryQuery();
    const id = query.get('draft');
    if (!id || query.has('sample') || query.has('new')) return null;
    return { project: readDraft(id) };
  });
  if (requestedDraft && !requestedDraft.project) {
    return (
      <main className="ed-missing-draft">
        <h1>Design unavailable on this device</h1>
        <p>This link opens a locally saved chart. You can choose another design or import a Purlmere project file.</p>
        <a href="/swatch/?panel=library&shelf=designs">Open saved designs</a>
        <a href="/">Return to Purlmere</a>
      </main>
    );
  }
  return <StudioWorkspace requestedProject={requestedDraft?.project} />;
}

function StudioWorkspace({ requestedProject }: { requestedProject?: Project | null }) {
  const [doc, dispatch] = useReducer(history, undefined, () => ({
    current: requestedProject || initialProject(),
    before: [],
    after: [],
  }));
  const p = doc.current;
  const [preview, setPreview] = useState<Project | null>(null);
  const [chosen, setChosen] = useState(() => startingYarn(p));
  const active = chosen === 0 || p.yarns.some((y) => y.id === chosen) ? chosen : p.yarns[0].id;
  const [panel, setPanel] = useState<Panel>(() => {
      const requested = entryQuery().get('panel');
      return requested === 'photo' ||
        requested === 'library' ||
        requested === 'yarn' ||
        requested === 'new'
        ? requested
        : null;
    }),
    [slot, setSlot] = useState<number | null>(null);
  const [library, setLibrary] = useState<Project[]>(() =>
    panel === 'library' ? listDrafts() : [],
  );
  const [libraryShelf, setLibraryShelf] = useState<LibraryShelf>(
    () => entryQuery().get('shelf') === 'designs' ? 'designs' : 'patterns',
  );
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [drawer, setDrawer] = useState<'file' | 'properties' | null>(null);
  const [selection, setSelection] = useState<Rect | null>(null);
  const [spotlight, setSpotlight] = useState<number | null>(null);
  const isolatedYarn = p.yarns.some((yarn) => yarn.id === spotlight) ? spotlight : null;
  const [wideLayout, setWideLayout] = useState(
    () => window.matchMedia('(min-width:951px)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(min-width:951px)');
    const sync = () => {
      setWideLayout(media.matches);
      setDrawer(null);
    };
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>(entryView);
  const [, viewIcon, viewName] = activeStudioView(workspaceView);
  const knitting = workspaceView === 'knit';
  const mode = workspaceView === 'sweater' ? 'sweater' : 'swatch';
  const chartVisible = workspaceView === 'chart' || knitting;
  const focusPane = chartVisible ? 'chart' : workspaceView === 'split' ? 'both' : 'preview';
  const [split, setSplit] = useState(readSplit);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [splitMaximum, setSplitMaximum] = useState(580);
  const visibleSplit = Math.min(split, splitMaximum);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || workspaceView !== 'split') return;
    const measure = () => setSplitMaximum(Math.max(170, Math.min(580, canvas.clientHeight - 270)));
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(canvas);
    return () => resize.disconnect();
  }, [workspaceView]);
  useEffect(() => {
    if (workspaceView !== 'split') return;
    const screen = window.matchMedia('(max-width:700px)');
    const fitWorkspace = () => {
      if (screen.matches) showWorkspace('chart');
    };
    fitWorkspace();
    screen.addEventListener('change', fitWorkspace);
    return () => screen.removeEventListener('change', fitWorkspace);
  }, [workspaceView]);
  const [saveError, setSaveError] = useState(false),
    [saving, setSaving] = useState(true),
    [alert, setAlert] = useState('');
  const importRef = useRef<HTMLInputElement>(null),
    drag = useRef<{ y: number; h: number } | null>(null);
  const chartPaneRef = useRef<HTMLDivElement>(null);
  const chartTools = useRef<ChartTools>(null);
  const needsDrawingFocus = useRef(entryQuery().get('new') === 'blank');
  useEffect(() => {
    if (!needsDrawingFocus.current || panel || workspaceView !== 'chart') return;
    const frame = requestAnimationFrame(() => {
      chartPaneRef.current
        ?.querySelector<HTMLElement>('[role="grid"]')
        ?.focus({ preventScroll: true });
      needsDrawingFocus.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [p.id, panel, workspaceView]);
  useEffect(() => {
    // Reload and browser Back should reopen this tab's design, even when another tab saves.
    const url = new URL(window.location.href);
    const hasEntryAction =
      url.searchParams.has('sample') ||
      url.searchParams.has('panel') ||
      url.searchParams.has('draft') ||
      url.searchParams.has('new');
    if (hasEntryAction) {
      url.searchParams.set('view', entryView());
      url.searchParams.delete('sample');
      url.searchParams.delete('panel');
      url.searchParams.delete('new');
      url.searchParams.delete('draft');
      url.searchParams.delete('shelf');
    }
    if (hasEntryAction || window.history.state?.purlmereDraftId !== p.id) {
      window.history.replaceState({ ...window.history.state, purlmereDraftId: p.id }, '', url);
    }
  }, [p.id]);
  useEffect(() => {
    let current = true;
    setSaving(true);
    saveDraft(p)
      .then(
        () => {
          if (current) setSaveError(false);
        },
        () => {
          if (current) setSaveError(true);
        },
      )
      .finally(() => {
        if (current) setSaving(false);
      });
    return () => {
      current = false;
    };
  }, [p]);
  useEffect(() => {
    if (!alert) return;
    const id = window.setTimeout(() => setAlert(''), 6500);
    return () => clearTimeout(id);
  }, [alert]);
  function chooseYarn(id: number) {
    setChosen(id);
    if (isolatedYarn !== null) setSpotlight(id || null);
  }
  useEffect(() => {
    if (spotlight !== null && isolatedYarn === null) setSpotlight(null);
  }, [spotlight, isolatedYarn]);
  function openPanel(next: Panel) {
    setDrawer(null);
    setPanel(next);
  }
  function edit(next: Project) {
    setPreview(null);
    dispatch({ type: 'edit', project: next });
  }
  function openProject(next: Project) {
    needsDrawingFocus.current = true;
    setPreview(null);
    dispatch({ type: 'switch', project: next });
    setChosen(startingYarn(next));
    setPanel(null);
    setSelection(null);
    setSpotlight(null);
    showWorkspace('chart');
  }
  function openLibrary(shelf: LibraryShelf = 'patterns') {
    setLibraryShelf(shelf);
    setDrawer(null);
    setLibrary(listDrafts());
    setPanel('library');
  }
  function openYarn(id: number | null) {
    setSlot(id);
    openPanel('yarn');
  }
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        panel ||
        document.querySelector('dialog[open]') ||
        e.defaultPrevented ||
        e.altKey ||
        !(e.ctrlKey || e.metaKey)
      )
        return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable=true]')) return;
      const k = e.key.toLowerCase();
      if (e.code === 'Backslash' && e.shiftKey && wideLayout) {
        e.preventDefault();
        const open = !leftOpen && !rightOpen;
        setLeftOpen(open);
        setRightOpen(open);
      } else if (k === 'z' || k === 'y') {
        e.preventDefault();
        setPreview(null);
        dispatch({ type: k === 'y' || e.shiftKey ? 'redo' : 'undo' });
      } else if (k === 's') {
        e.preventDefault();
        saveDraft(p).then(
          () => {
            setSaveError(false);
            setAlert('Saved on this device.');
          },
          () => setSaveError(true),
        );
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [panel, p, wideLayout, leftOpen, rightOpen]);
  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      if (file.size > 4000000) throw Error('Choose a project smaller than 4 MB.');
      let loaded = parseProject(await file.text());
      if (listDrafts().some((item) => item.id === loaded.id))
        loaded = {
          ...loaded,
          id: makeProject('blank').id,
          name: (loaded.name + ' (imported)').slice(0, 200),
        };
      openProject(loaded);
      setAlert('Project imported.');
    } catch (error) {
      setAlert(error instanceof Error ? error.message : 'Unable to import that project.');
    }
  }
  async function exportFile(type: ExportType) {
    if (type === 'pdf') {
      await printChart(p);
      setPanel(null);
      return;
    } else if (type === 'swatch') {
      const canvas = await exportSwatchCanvas(p);
      await downloadCanvas(
        canvas,
        (p.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Purlmere') + ' swatch.png',
      );
    } else {
      const actions = {
        chart: exportChartPNG,
        legend: exportLegendPNG,
        project: downloadProject,
        csv: exportChartCSV,
        txt: exportChartTXT,
        bmp: exportChartBMP,
      };
      await actions[type](p);
    }
    setPanel(null);
    setAlert('Export ready.');
  }
  function showWorkspace(view: WorkspaceView) {
    const url = new URL(window.location.href);
    url.searchParams.set('view', view);
    window.history.replaceState(window.history.state, '', url);
    setDrawer(null);
    setWorkspaceView(view);
  }
  const limitHeight = (value: number) => Math.min(splitMaximum, Math.max(170, Math.round(value)));
  function rememberSplit(height: number) {
    try {
      localStorage.setItem('purlmere:preview-height', String(height));
    } catch {}
  }
  function finishSplit(e: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    rememberSplit(visibleSplit);
  }
  const selectedSlot = p.yarns.find((y) => y.id === slot);
  const navigator = (
    <PatternNavigator
      project={p}
      activeYarn={active}
      spotlight={isolatedYarn}
      view={workspaceView}
      onView={showWorkspace}
      onProject={openProject}
      onBook={() => openLibrary()}
      onGuide={() => openPanel('help')}
      onClose={() => (wideLayout ? setLeftOpen(false) : setDrawer(null))}
      onAdd={() => openYarn(null)}
      onYarn={(id) => {
        chartTools.current?.chooseInk(id);
        showWorkspace(workspaceView === 'split' ? 'split' : 'chart');
      }}
      onSpotlight={(id) => {
        setSpotlight(isolatedYarn === id ? null : id);
        setChosen(id);
        showWorkspace(workspaceView === 'split' ? 'split' : 'chart');
      }}
    />
  );
  const inspector = (
    <Inspector
      key={p.id}
      project={p}
      activeYarn={active}
      onSelectYarn={chooseYarn}
      onChange={edit}
      onYarnLibrary={openYarn}
      selection={!knitting && focusPane !== 'preview' ? selection : null}
      liveSwatch={
        workspaceView === 'chart' ? (
          <WorkingSwatch project={p} onInspect={() => showWorkspace('swatch')} />
        ) : undefined
      }
      onCollapse={() => (wideLayout ? setRightOpen(false) : setDrawer(null))}
    />
  );
  return (
    <>
      <a className="skip-link" href="#worktable">
        Skip to knitting studio
      </a>
      <main className="design-app" id="worktable">
        <WorkspaceBar
          key={p.id}
          name={p.name}
          saving={saving}
          saveError={saveError}
          onRename={(name) => edit({ ...p, name })}
          fileOpen={wideLayout ? leftOpen : drawer === 'file'}
          propertiesOpen={wideLayout ? rightOpen : drawer === 'properties'}
          toggleFile={() => (wideLayout ? setLeftOpen(!leftOpen) : setDrawer('file'))}
          toggleProperties={() => (wideLayout ? setRightOpen(!rightOpen) : setDrawer('properties'))}
          onNew={() => openProject(makeProject('blank'))}
          onSetup={() => openPanel('new')}
          onPhoto={() => openPanel('photo')}
          onImport={() => importRef.current?.click()}
          onDrafts={() => openLibrary('designs')}
          onExport={() => openPanel('export')}
        />
        {!wideLayout && <ViewLinks compact view={workspaceView} onView={showWorkspace} />}
        {saveError && (
          <p className="notice" role="alert">
            Browser storage is unavailable.{' '}
            <button onClick={() => downloadProject(p)}>Download a project backup</button> before
            closing this page.
          </p>
        )}
        <div className="ed-layout">
          {wideLayout && leftOpen && (
            <aside className="ed-navigation" aria-label="Pattern navigator">
              {navigator}
            </aside>
          )}
          <div
            className={'ed-canvas' + (focusPane === 'both' ? ' is-split' : '')}
            ref={canvasRef}
            style={{ '--preview-height': visibleSplit + 'px' } as CSSProperties}
          >
            {focusPane !== 'chart' && (
              <div className="ed-preview">
                <FabricPreview
                  project={workspaceView === 'split' ? preview || p : p}
                  onChange={edit}
                  mode={mode}
                  onModeChange={showWorkspace}
                  onOpenSpecimen={() => {
                    openProject(openStudy(makeSpecimenProject()));
                    showWorkspace('sweater');
                  }}
                />
              </div>
            )}
            {focusPane === 'both' && (
              <div
                className="ed-split-handle"
                role="separator"
                aria-label="Resize fabric preview"
                aria-orientation="horizontal"
                aria-valuemin={170}
                aria-valuemax={splitMaximum}
                aria-valuenow={visibleSplit}
                tabIndex={0}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { y: e.clientY, h: visibleSplit };
                }}
                onPointerMove={(e) => {
                  if (drag.current)
                    setSplit(limitHeight(drag.current.h + e.clientY - drag.current.y));
                }}
                onPointerUp={finishSplit}
                onPointerCancel={finishSplit}
                onDoubleClick={() => {
                  const height = limitHeight(274);
                  setSplit(height);
                  rememberSplit(height);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    const height = limitHeight(visibleSplit + (e.key === 'ArrowDown' ? 16 : -16));
                    setSplit(height);
                    rememberSplit(height);
                  }
                }}
              >
                <span />
              </div>
            )}
            <div className="ed-chart" ref={chartPaneRef} hidden={focusPane === 'preview'}>
              <ChartEditor
                key={p.id}
                project={p}
                activeYarn={active}
                knitMode={knitting}
                onKnitModeChange={(v) => showWorkspace(v ? 'knit' : 'chart')}
                onAddYarn={() => openYarn(null)}
                onCreateProject={openProject}
                onSelectYarn={chooseYarn}
                spotlightYarn={knitting ? null : isolatedYarn}
                onSelectionChange={setSelection}
                toolsRef={chartTools}
                onChange={edit}
                onPreview={workspaceView === 'split' ? setPreview : undefined}
                onReadRow={(row, readingMode) => dispatch({ type: 'read', row, readingMode })}
                onUndo={() => {
                  setPreview(null);
                  dispatch({ type: 'undo' });
                }}
                onRedo={() => {
                  setPreview(null);
                  dispatch({ type: 'redo' });
                }}
                canUndo={!!doc.before.length}
                canRedo={!!doc.after.length}
              />
            </div>
            <footer className="ed-status">
              <span>
                <Icon name={viewIcon} size={14} />
                {viewName}
              </span>
              <span>
                {p.width} stitches × {p.height} rows
              </span>
              {isolatedYarn !== null && !knitting && focusPane !== 'preview' && (
                <button className="ed-clear-isolation" onClick={() => setSpotlight(null)}>
                  <Icon name="eye" size={14} />
                  Show all yarns
                </button>
              )}
              {(workspaceView === 'split' ||
                workspaceView === 'chart' ||
                workspaceView === 'swatch') && (
                <button
                  className="ed-split-toggle"
                  aria-pressed={workspaceView === 'split'}
                  onClick={() => showWorkspace(workspaceView === 'split' ? 'chart' : 'split')}
                >
                  <Icon name="split" size={15} />
                  {workspaceView === 'split' ? 'Close split view' : 'Split view'}
                </button>
              )}
            </footer>
          </div>
          {wideLayout && rightOpen && (
            <aside className="ed-inspector" aria-label="Chart properties">
              {inspector}
            </aside>
          )}
        </div>
        {!wideLayout && drawer && (
          <PanelDrawer
            key={drawer}
            side={drawer === 'file' ? 'left' : 'right'}
            label={drawer === 'file' ? 'Pattern navigator' : 'Chart properties'}
            onClose={() => setDrawer(null)}
          >
            {drawer === 'file' ? navigator : inspector}
          </PanelDrawer>
        )}
      </main>
      <input
        type="file"
        hidden
        tabIndex={-1}
        accept=".json,.purlmere,application/json"
        ref={importRef}
        onChange={importFile}
        aria-label="Import a Purlmere project"
      />
      {panel === 'photo' && (
        <PhotoChartDialog
          onCreate={openProject}
          onClose={() => setPanel(null)}
          gaugeStitches={p.gaugeStitches}
          gaugeRows={p.gaugeRows}
        />
      )}
      {panel && panel !== 'photo' && (
        <Dialog
          title={
            {
              new: 'New design',
              library: 'Pattern book',
              export: 'Export design',
              help: 'Studio guide',
              yarn: selectedSlot ? 'Change yarn' : 'Add a yarn',
              'remove-yarn': 'Remove yarn',
            }[panel]
          }
          onClose={() => setPanel(null)}
        >
          {panel === 'new' && (
            <NewDesign onCreate={openProject} onPhoto={() => setPanel('photo')} />
          )}
          {panel === 'library' && (
            <PatternBook
              initialShelf={libraryShelf}
              designs={library.some((item) => item.id === p.id) ? library : [p, ...library]}
              currentId={p.id}
              onOpen={(x) => openProject(readDraft(x.id) || x)}
              onNew={() => setPanel('new')}
              onImport={() => importRef.current?.click()}
              onCopy={() =>
                openProject({
                  ...p,
                  id: makeProject('blank').id,
                  name: (p.name + ' (copy)').slice(0, 200),
                })
              }
            />
          )}
          {panel === 'export' && <ExportDialog onExport={exportFile} />}
          {panel === 'help' && <StudioGuide />}
          {panel === 'yarn' && (
            <YarnChooser
              slot={selectedSlot}
              yarns={p.yarns}
              onSwap={(id) => {
                if (slot !== null) edit(swapYarns(p, slot, id));
                setPanel(null);
              }}
              onRemove={
                slot !== null && p.yarns.length > 1 ? () => setPanel('remove-yarn') : undefined
              }
              onChoose={(value) => {
                const next = slot === null ? addYarn(p, value) : updateYarn(p, slot, value);
                edit(next);
                chooseYarn(slot ?? next.yarns[next.yarns.length - 1].id);
                setPanel(null);
              }}
            />
          )}
          {panel === 'remove-yarn' && selectedSlot && (
            <>
              <p>
                Remove {selectedSlot.name} and clear its stitches from this chart? You can undo this
                edit.
              </p>
              <div className="dialog-actions end">
                <button className="secondary-btn" onClick={() => setPanel('yarn')}>
                  Keep yarn
                </button>
                <button
                  className="primary-btn"
                  onClick={() => {
                    edit(removeYarn(p, selectedSlot.id));
                    setPanel(null);
                  }}
                >
                  Remove yarn
                </button>
              </div>
            </>
          )}
          {alert && (
            <p className="dialog-notice" role="status">
              {alert}
            </p>
          )}
        </Dialog>
      )}
      {alert && !panel && (
        <div className="toast" role="status">
          {alert}
          <button aria-label="Dismiss message" onClick={() => setAlert('')}>
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
    </>
  );
}
