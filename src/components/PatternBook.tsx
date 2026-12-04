import { useEffect, useMemo, useRef, useState } from 'react';
import { exportSwatchCanvas } from '../lib/fabric';
import type { Project, Yarn } from '../lib/model';
import { studioPatterns } from '../lib/pattern-book';
import { sweaterSpecimen } from '../lib/specimen';
import Icon from './Icon';
import './pattern-book.css';

type Shelf = 'patterns' | 'designs' | 'collection';
interface Entry {
  key: string;
  category: string;
  project: Project;
  usedYarns: Yarn[];
  make?: () => Project;
}
const collectionKey = 'purlmere:pattern-collection:v1';
const swatchImages: Partial<Record<string, string>> = {
  'paper-selburose': sweaterSpecimen.detailPhoto,
  'paper-tideline': '/assets/tideline-repeat.webp',
  'paper-moorland': '/assets/moorland-repeat.webp',
};
let sessionCollection: string[] | undefined;

function readCollection(): string[] {
  const stored: unknown = JSON.parse(localStorage.getItem(collectionKey) || '[]');
  return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [];
}

function yarnsInChart(project: Project) {
  const used = new Set(project.cells);
  return project.yarns.filter((yarn) => used.has(yarn.id));
}

function yarnCountLabel(count: number) {
  return count === 1 ? '1 yarn' : count + ' yarns';
}

function Bookmark({ filled }: { filled: boolean }) {
  return (
    <svg width="17" height="19" viewBox="0 0 18 21" aria-hidden="true">
      <path
        d="M3.5 2.5h11v15.4L9 14.3l-5.5 3.6Z"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
        fill={filled ? 'currentColor' : 'none'}
      />
    </svg>
  );
}

function Plate({ entry }: { entry: Entry }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let active = true;
    const p = entry.project;
    // The quick grid comes straight from the design, including its empty stitches.
    // Keep it visible if this browser cannot run the wool renderer.
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const texture = {
      ...p,
      shape: 'flat' as const,
      repeatX: Math.max(1, Math.round(42 / p.width)),
      repeatY: Math.max(1, Math.round(29 / p.height)),
    };
    const colors = new Map(p.yarns.map((yarn) => [yarn.id, yarn.color]));
    const w = p.width * texture.repeatX,
      h = p.height * texture.repeatY;
    canvas.style.imageRendering = 'pixelated';
    canvas.width = w;
    canvas.height = h;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const color = colors.get(p.cells[(y % p.height) * p.width + (x % p.width)]);
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    const observer = new IntersectionObserver(
      ([visible]) => {
        if (!visible.isIntersecting) return;
        observer.disconnect();
        void exportSwatchCanvas(texture, 490)
          .then((image) => {
            if (!active) return;
            const inset = Math.min(10, Math.floor(Math.min(image.width, image.height) * 0.035));
            canvas.width = image.width - 2 * inset;
            canvas.height = image.height - 2 * inset;
            canvas.style.imageRendering = 'auto';
            ctx.drawImage(image, -inset, -inset);
          })
          .catch(() => {
            /* The editable chart thumbnail remains available. */
          });
      },
      { rootMargin: '60px' },
    );
    observer.observe(canvas);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [entry.project]);
  return <canvas ref={ref} className="book-knit" aria-hidden="true" />;
}

export default function PatternBook({
  designs,
  currentId,
  onOpen,
  onImport,
  onNew,
  onCopy,
  initialShelf = 'patterns',
}: {
  designs: Project[];
  currentId: string;
  onOpen: (p: Project) => void;
  onImport: () => void;
  onNew: () => void;
  onCopy: () => void;
  initialShelf?: Shelf;
}) {
  const [shelf, setShelf] = useState<Shelf>(initialShelf);
  const [query, setQuery] = useState('');
  const [yarnCount, setYarnCount] = useState<number | null>(null);
  const shelves = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const countSelect = useRef<HTMLSelectElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [temporary, setTemporary] = useState(sessionCollection !== undefined);
  const [collection, setCollection] = useState<string[]>(() => {
    if (sessionCollection) return sessionCollection;
    try {
      return readCollection();
    } catch {
      return [];
    }
  });
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== collectionKey && event.key !== null) return;
      try {
        setCollection(readCollection());
        sessionCollection = undefined;
        setTemporary(false);
      } catch {
        /* Keep the collection already open. */
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const [patterns] = useState<Entry[]>(() =>
    studioPatterns.map((pattern) => {
      const project = pattern.make();
      return {
        key: 'paper-' + pattern.key,
        category: pattern.category,
        project,
        usedYarns: yarnsInChart(project),
        make: pattern.make,
      };
    }),
  );
  const saved = useMemo<Entry[]>(
    () =>
      designs.map((project) => ({
        key: 'design-' + project.id,
        category: project.id === currentId ? 'Open in studio' : 'Saved design',
        project,
        usedYarns: yarnsInChart(project),
      })),
    [designs, currentId],
  );
  const bookmarked = [...patterns, ...saved].filter((item) => collection.includes(item.key));
  const items = shelf === 'patterns' ? patterns : shelf === 'designs' ? saved : bookmarked;
  const counts = new Set(items.map((entry) => entry.usedYarns.length));
  if (yarnCount !== null) counts.add(yarnCount);
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const filtering = words.length > 0 || yarnCount !== null;
  const shown = items.filter(({ category, project, usedYarns }) => {
    if (yarnCount !== null && usedYarns.length !== yarnCount) return false;
    const content = [category, project.name, ...project.yarns.map((y) => y.name)]
      .join(' ')
      .toLocaleLowerCase();
    return words.every((word) => content.includes(word));
  });
  const resultNoun = { designs: 'design', collection: 'bookmark', patterns: 'pattern' }[shelf];
  const clearLabel = yarnCount === null
    ? 'Clear search'
    : words.length ? 'Clear search and filter' : 'Clear filter';
  useEffect(() => {
    if (results.current) results.current.scrollTop = 0;
  }, [shelf, query, yarnCount]);
  function clearCriteria() {
    (words.length ? search : countSelect).current?.focus();
    setQuery('');
    setYarnCount(null);
  }
  function toggle(key: string) {
    function changed(ids: string[]) {
      return ids.includes(key) ? ids.filter((id) => id !== key) : [...ids, key];
    }
    let next = changed(collection);
    try {
      if (!temporary) next = changed(readCollection());
      localStorage.setItem(collectionKey, JSON.stringify(next));
      sessionCollection = undefined;
      setTemporary(false);
    } catch {
      sessionCollection = next;
      setTemporary(true);
    }
    if (shelf === 'collection' && !next.includes(key)) {
      const currentShelf = shelves.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      currentShelf?.focus({ preventScroll: true });
    }
    setCollection(next);
  }

  return (
    <div className="pattern-book">
      <div className="book-bar">
        <div ref={shelves} className="book-shelves" role="group" aria-label="Browse pattern book">
          {(
            [
              ['patterns', 'Studio patterns', patterns.length],
              ['designs', 'My designs', saved.length],
              ['collection', 'Bookmarked', bookmarked.length],
            ] as const
          ).map(([key, name, count]) => (
            <button
              key={key}
              type="button"
              aria-pressed={shelf === key}
              onClick={() => setShelf(key)}
            >
              {name}
              <span>{count}</span>
            </button>
          ))}
        </div>
        <div className="book-tools">
          <label className="book-search">
            <Icon name="search" size={17} />
            <input
              ref={search}
              type="search"
              aria-label="Search pattern book"
              placeholder="Pattern or yarn"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="book-yarn-count">
            <select
              ref={countSelect}
              aria-label="Filter by number of yarns used"
              value={yarnCount ?? ''}
              onChange={(event) => setYarnCount(event.target.value === '' ? null : Number(event.target.value))}
            >
              <option value="">Any yarn count</option>
              {[...counts].sort((a, b) => a - b).map((count) => (
                <option key={count} value={count}>{yarnCountLabel(count)}</option>
              ))}
            </select>
            <Icon name="chevron" size={14} />
          </label>
        </div>
      </div>
      <div className="book-scroll" ref={results}>
        <div className={filtering ? 'book-results' : 'visually-hidden'}>
          <p role="status" aria-atomic="true">
            {filtering ? shown.length + ' of ' : ''}{items.length} {resultNoun}{items.length === 1 ? '' : 's'}
          </p>
          {filtering && shown.length > 0 && (
            <button type="button" className="book-text-link" onClick={clearCriteria}>{clearLabel}</button>
          )}
        </div>
        {shown.length ? (
          <div className="book-grid">
            {shown.map((entry) => {
              const p = entry.project,
                featured = entry.key === 'paper-juniper' && shelf === 'patterns' && !filtering;
              const marked = collection.includes(entry.key);
              const swatchImage = swatchImages[entry.key];
              return (
                <article
                  key={entry.key}
                  className={'book-entry' + (featured ? ' book-feature' : '')}
                >
                  <button
                    type="button"
                    className="book-open"
                    onClick={() => onOpen(entry.make ? entry.make() : p)}
                    aria-label={(entry.make ? 'Use pattern ' : 'Open design ') + p.name}
                    aria-description={`${entry.category}, ${p.width} stitches by ${p.height} rows, ${yarnCountLabel(entry.usedYarns.length)}`}
                  >
                    <span className="book-image">
                      {swatchImage ? (
                        <img className="book-knit" src={swatchImage} alt="" loading="lazy" />
                      ) : (
                        <Plate entry={entry} />
                      )}
                      {featured && (
                        <img className="book-garment" src="/assets/juniper-cover.webp" alt="" />
                      )}
                    </span>
                    <span className="book-meta">{entry.category}</span>
                    <strong>{p.name || 'Untitled design'}</strong>
                    <span className="book-dimensions">
                      <span>{p.width} stitches × {p.height} rows</span>
                      <span className="book-yarns">
                        <span className="book-palette" aria-hidden="true">
                          {entry.usedYarns.slice(0, 4).map((yarn) => (
                            <i key={yarn.id} style={{ backgroundColor: yarn.color }} />
                          ))}
                        </span>
                        {yarnCountLabel(entry.usedYarns.length)}
                      </span>
                    </span>
                  </button>
                  <button
                    className="book-bookmark"
                    type="button"
                    aria-pressed={marked}
                    aria-label={'Bookmark ' + p.name}
                    title={marked ? 'Remove bookmark' : 'Bookmark pattern'}
                    onClick={() => toggle(entry.key)}
                  >
                    <Bookmark filled={marked} />
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="book-empty">
            <Icon name={filtering ? 'search' : 'book'} size={26} />
            <p>
              {filtering
                ? 'No matching ' + resultNoun + 's'
                : shelf === 'collection'
                  ? 'Your bookmarks will appear here'
                  : 'Your saved designs will appear here'}
            </p>
            <button
              type="button"
              className="book-text-link"
              onClick={() => {
                if (filtering) {
                  clearCriteria();
                } else {
                  setShelf('patterns');
                  shelves.current?.querySelector('button')?.focus();
                }
              }}
            >
              {filtering ? clearLabel : 'Browse studio patterns'}
            </button>
          </div>
        )}
      </div>
      {temporary && (
        <p className="book-storage-note" role="status">
          Bookmarks are available for this session. Browser storage is unavailable.
        </p>
      )}
      <footer className="book-footer">
        <div>
          <button type="button" className="primary-btn" onClick={onNew}>
            <Icon name="plus" size={16} />
            New design
          </button>
          <button type="button" className="book-text-link" onClick={onImport}>
            <Icon name="upload" size={15} />
            Import project
          </button>
          {shelf === 'designs' && (
            <button type="button" className="book-text-link" onClick={onCopy}>
              <Icon name="duplicate" size={15} />
              Copy current design
            </button>
          )}
        </div>
        <a
          className="book-text-link"
          href="https://knithub.nl/charts"
          target="_blank"
          rel="noreferrer"
        >
          Browse KnitHub <Icon name="external" size={13} />
        </a>
      </footer>
    </div>
  );
}
