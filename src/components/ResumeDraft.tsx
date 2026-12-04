import { useEffect, useRef, useState } from 'react';
import { readDraft } from '../lib/files';
import type { Project } from '../lib/model';
import './resume-draft.css';

function DraftThumbnail({ project }: { project: Project }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    // Sample at the thumbnail's resolution, including for large imported charts.
    const scale = Math.min(1, 112 / Math.max(project.width, project.height));
    const width = Math.max(1, Math.round(project.width * scale));
    const height = Math.max(1, Math.round(project.height * scale));
    ctx.canvas.width = width;
    ctx.canvas.height = height;
    const palette = new Map(project.yarns.map((y) => [y.id, y.color]));
    for (let y = 0; y < height; y++) {
      const row = Math.floor((y + .5) * project.height / height);
      for (let x = 0; x < width; x++) {
        const column = Math.floor((x + .5) * project.width / width);
        const color = palette.get(project.cells[row * project.width + column]);
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }, [project]);
  return <canvas className="resume-draft-thumb" ref={canvas} aria-hidden="true" />;
}

export default function ResumeDraft() {
  const [draft, setDraft] = useState<Project | null>();

  useEffect(() => {
    const refresh = () => setDraft(readDraft());
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith('purlmere:')) refresh();
    };
    refresh();
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  if (draft === undefined) return <div className="resume-draft-pending" aria-hidden="true" />;
  if (!draft) return null;
  const link = '/swatch/?draft=' + encodeURIComponent(draft.id);
  const title = draft.name.trim() || 'Untitled design';
  return (
    <aside className="resume-draft" aria-label="Your latest design">
      <DraftThumbnail project={draft} />
      <div className="resume-draft-file">
        <span className="resume-draft-label">Last opened on this device</span>
        <strong>{title}</strong>
        <span className="resume-draft-size">
          {draft.width} {draft.width === 1 ? 'stitch' : 'stitches'} × {draft.height}{' '}
          {draft.height === 1 ? 'row' : 'rows'}
        </span>
      </div>
      <div className="resume-draft-actions">
        <a className="resume-edit" href={link + '&view=chart'} aria-label={'Continue editing ' + title}>
          Continue editing
        </a>
        {draft.cells.some(Boolean) && (
          <a href={link + '&view=knit'} aria-label={'Knit ' + title + ' from row ' + draft.readingRow}>
            Knit from row {draft.readingRow}
          </a>
        )}
      </div>
    </aside>
  );
}
