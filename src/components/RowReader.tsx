import { useMemo, useRef, useState } from 'react';
import { readFromLeft, rowRuns, type Project } from '../lib/model';
import Icon from './Icon';

interface Props {
  project: Project;
  onGoTo: (row: number) => void;
  onMethod: (method: NonNullable<Project['readingMode']>) => void;
}

export default function RowReader({ project, onGoTo, onMethod }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [draftRow, setDraftRow] = useState<string | null>(null);
  const [view, setView] = useState('order');
  const { readingRow, height, yarns } = project;
  const direction = readFromLeft(project, readingRow) ? 'Left to right' : 'Right to left';
  const runs = useMemo(() => rowRuns(project, readingRow), [project, readingRow]);
  const counts = new Map<number, number>();
  for (const run of runs) {
    if (run.id) counts.set(run.id, (counts.get(run.id) ?? 0) + run.count);
  }
  const list =
    view === 'order'
      ? runs
      : yarns.map(yarn => ({ id: yarn.id, count: counts.get(yarn.id) ?? 0 }))
          .filter(run => run.count > 0);

  function commitRow() {
    if (draftRow !== null && input.current?.validity.valid) onGoTo(input.current.valueAsNumber);
    setDraftRow(null);
  }

  return (
    <div className="ce-reader">
      <div className="ce-reader-controls">
        <form
          className="ce-row-nav"
          aria-label="Knitting progress"
          onSubmit={e => {
            e.preventDefault();
            commitRow();
            input.current?.select();
          }}
        >
          <button
            type="button"
            aria-label="Previous knitting row"
            disabled={readingRow === 1}
            onClick={() => onGoTo(readingRow - 1)}
          >
            <Icon name="chevron" size={17} style={{ transform: 'rotate(90deg)' }} />
          </button>
          <label>
            Row{' '}
            <input
              ref={input}
              type="number"
              inputMode="numeric"
              enterKeyHint="go"
              aria-label="Jump to knitting row"
              min={1}
              max={height}
              required
              value={draftRow ?? readingRow}
              onFocus={e => e.currentTarget.select()}
              onChange={e => setDraftRow(e.currentTarget.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') setDraftRow(null);
              }}
              onBlur={commitRow}
            />{' '}
            of {height}
          </label>
          <button
            type="button"
            aria-label="Next knitting row"
            disabled={readingRow === height}
            onClick={() => onGoTo(readingRow + 1)}
          >
            <Icon name="chevron" size={17} style={{ transform: 'rotate(-90deg)' }} />
          </button>
        </form>
        <select
          className="ce-reading-method"
          aria-label="Knitting method"
          value={project.readingMode ?? 'round'}
          onChange={e => onMethod(e.target.value === 'flat' ? 'flat' : 'round')}
        >
          <option value="round">In the round</option>
          <option value="flat">Flat knitting</option>
        </select>
      </div>
      <div className="ce-reader-line">
        <select aria-label="Row instructions" value={view} onChange={e => setView(e.target.value)}>
          <option value="order">Stitch order</option>
          <option value="totals">Yarn totals</option>
        </select>
        <span className="ce-run-direction">{view === 'order' ? direction : 'One repeat'}</span>
        <div className="ce-runs" role="list" aria-label={view === 'order' ? 'Stitch sequence' : 'Stitches per yarn'}>
          {counts.size === 0 ? (
            <span role="listitem">No yarn assigned to this row.</span>
          ) : list.map((run, index) => {
            const yarn = yarns.find(yarn => yarn.id === run.id);
            const label = yarn
              ? run.count + (run.count === 1 ? ' stitch in ' : ' stitches in ') + yarn.name
              : run.count + (run.count === 1 ? ' empty cell' : ' empty cells');
            return (
              <span key={index} role="listitem" aria-label={label} title={label}>
                <i aria-hidden="true" style={{ backgroundColor: yarn?.color ?? 'transparent' }} />
                {view === 'totals' && yarn
                  ? yarn.symbol + ' · ' + yarn.name + ' × ' + run.count
                  : run.count + ' ' + (yarn?.symbol ?? 'empty')}
              </span>
            );
          })}
        </div>
      </div>
      <span className="ce-sr" role="status">Row {readingRow} of {height}. {direction}.</span>
    </div>
  );
}
