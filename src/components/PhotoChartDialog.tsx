import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from './StudioDialogs';
import {
  makePhotoProject,
  matchPhotoYarns,
  photoDimensions,
  type PhotoLine,
  type PhotoPattern,
} from '../lib/photo-chart';
import type { Project } from '../lib/model';
import { yarnCatalog, yarnCollections, type CatalogYarn } from '../lib/yarn-catalog';
import { sweaterSpecimen } from '../lib/specimen';
import './photo-chart.css';

type Source = { url: string; name: string; specimen?: boolean };
type Props = {
  onCreate: (project: Project) => void;
  onClose: () => void;
  gaugeStitches?: number;
  gaugeRows?: number;
};

function ChartSample({
  pattern,
  shades,
  ratio,
}: {
  pattern: PhotoPattern;
  shades: CatalogYarn[];
  ratio: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const colors = shades.map((shade) => parseInt(shade.color.slice(1), 16));
    const bitmap = ctx.createImageData(pattern.width, pattern.height);
    pattern.cells.forEach((id, i) => {
      if (!id) return;
      const color = colors[id - 1];
      bitmap.data.set([color >> 16, (color >> 8) & 255, color & 255, 255], i * 4);
    });
    ctx.putImageData(bitmap, 0, 0);
  }, [pattern, shades]);
  return (
    <canvas
      ref={ref}
      width={pattern.width}
      height={pattern.height}
      role="img"
      aria-label={
        'Converted chart with ' + pattern.width + ' stitches and ' + pattern.height + ' rows'
      }
      style={{ width: `min(100cqw, ${100 * ratio}cqh)`, height: `min(100cqh, ${100 / ratio}cqw)` }}
    />
  );
}

export function PhotoChartDialog({ onCreate, onClose, gaugeStitches = 24, gaugeRows = 32 }: Props) {
  const [source, setSource] = useState<Source | null>(null);
  const [loaded, setLoaded] = useState<{ source: Source; image: HTMLImageElement } | null>(null);
  const [name, setName] = useState('');
  const [columns, setColumns] = useState(40);
  const [count, setCount] = useState(5);
  const [line, setLine] = useState<PhotoLine>('spindrift');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const [edits, setEdits] = useState<{ pattern: PhotoPattern; choices: CatalogYarn[] } | null>(
    null,
  );
  useEffect(() => {
    if (!source) return;
    let active = true;
    const picture = new Image();
    picture.onload = () => {
      if (active) setLoaded({ source, image: picture });
    };
    picture.onerror = () => {
      if (active)
        setError('This image could not be opened. Choose a PNG, JPEG, WebP or AVIF image.');
    };
    picture.src = source.url;
    return () => {
      active = false;
      if (source.url.startsWith('blob:')) URL.revokeObjectURL(source.url);
    };
  }, [source]);

  function choose(next: Source) {
    setLoaded(null);
    setSource(next);
    setName(next.name);
    setError('');
    setEdits(null);
  }
  function fileSelected(file?: File) {
    if (!file) return;
    if (file.type && !['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(file.type)) {
      setError('Choose a PNG, JPEG, WebP or AVIF image.');
      return;
    }
    choose({
      url: URL.createObjectURL(file),
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'Photo chart',
    });
  }
  const result = useMemo(() => {
    if (!loaded || loaded.source !== source) return null;
    const { image } = loaded;
    const { width, height } = photoDimensions(
      image.naturalWidth,
      image.naturalHeight,
      columns,
      gaugeStitches,
      gaugeRows,
    );
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, width, height);
      const pixels = ctx.getImageData(0, 0, width, height);
      return { pattern: matchPhotoYarns(pixels.data, width, height, count, line) };
    } catch {
      return { problem: 'The browser could not sample this image. Try a smaller file.' };
    }
  }, [loaded, source, columns, gaugeStitches, gaugeRows, count, line]);
  const pattern = result?.pattern;
  const shades = useMemo(
    () => (pattern && edits?.pattern === pattern ? edits.choices : (pattern?.shades ?? [])),
    [pattern, edits],
  );
  const choices = useMemo(
    () =>
      yarnCatalog
        .filter((y) => y.collection === line)
        .sort((a, b) => a.shade.localeCompare(b.shade)),
    [line],
  );

  return createPortal(
    <Dialog title="Photo to chart" onClose={onClose}>
      <div className="photo-chart">
        <input
          type="file"
          ref={upload}
          hidden
          accept="image/png,image/jpeg,image/webp,image/avif"
          aria-label="Choose a local image"
          onChange={(e) => {
            fileSelected(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {!source ? (
          <>
            <button
              type="button"
              className={'photo-drop' + (dragging ? ' over' : '')}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                fileSelected(e.dataTransfer.files[0]);
              }}
              onClick={() => upload.current?.click()}
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="8" cy="8" r="1.4" />
                <path d="m3 17 5-5 4 4 4-6 5 6" />
              </svg>
              <strong>Choose a photo</strong>
              <span>or drop a PNG, JPEG, WebP or AVIF here</span>
            </button>
            <button
              type="button"
              className="photo-example"
              onClick={() =>
                choose({
                  name: 'Selbu rose study',
                  url: sweaterSpecimen.detailPhoto,
                  specimen: true,
                })
              }
            >
              <img src={sweaterSpecimen.detailPhoto} alt="" />
              <span>Try the Selbu rose photograph</span>
              <span aria-hidden="true">↗</span>
            </button>
            <p className="photo-help">
              Your image stays in this browser. Only the converted chart and yarn choices are saved.
            </p>
          </>
        ) : (
          <>
            <div className="photo-studies">
              <figure>
                <div className="photo-frame">
                  <img src={source.url} alt="Source photograph for the chart" />
                </div>
                <figcaption>
                  Source photo{' '}
                  <button type="button" autoFocus onClick={() => upload.current?.click()}>
                    Change image
                  </button>
                </figcaption>
              </figure>
              <figure>
                <div className="photo-frame photo-graph">
                  {pattern && (
                    <ChartSample
                      pattern={pattern}
                      shades={shades}
                      ratio={(pattern.width * gaugeRows) / (pattern.height * gaugeStitches)}
                    />
                  )}
                </div>
                <figcaption>
                  Yarn preview{' '}
                  <span aria-live="polite">
                    {pattern ? pattern.width + ' sts × ' + pattern.height + ' rows' : 'Preparing…'}
                  </span>
                </figcaption>
              </figure>
            </div>
            <div className="photo-settings">
              <label>
                Max. stitches across{' '}
                <input
                  aria-label="Photo chart stitches across"
                  type="number"
                  min={1}
                  max={160}
                  value={columns}
                  onChange={(e) =>
                    setColumns(Math.min(160, Math.max(1, Math.round(Number(e.target.value) || 1))))
                  }
                />
              </label>
              <label>
                Max. colors{' '}
                <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                  {Array.from({ length: 11 }, (_, i) => (
                    <option key={i} value={i + 2}>
                      {i + 2}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Yarn line{' '}
                <select value={line} onChange={(e) => setLine(e.target.value as PhotoLine)}>
                  <option value="spindrift">{yarnCollections.spindrift.label}</option>
                  <option value="cascade">{yarnCollections.cascade.label}</option>
                </select>
              </label>
            </div>
            <p className="photo-help">
              Row count follows your gauge of {gaugeStitches} stitches and {gaugeRows} rows per 10
              cm. Transparent areas become empty stitches.
            </p>
            {pattern && !!shades.length && (
              <div className="photo-yarns" role="group" aria-label="Matched yarn shades">
                {shades.map((shade, i) => (
                  <label key={i}>
                    <span className="photo-slot" style={{ backgroundColor: shade.color }} />
                    <span className="photo-symbol">{String.fromCharCode(65 + i)}</span>
                    <select
                      aria-label={'Yarn for photo color ' + String.fromCharCode(65 + i)}
                      value={shade.name}
                      onChange={(e) => {
                        const selected = choices.find((s) => s.name === e.target.value)!;
                        setEdits({
                          pattern,
                          choices: shades.map((old, j) => (j === i ? selected : old)),
                        });
                      }}
                    >
                      {choices.map((choice) => (
                        <option key={choice.name} value={choice.name}>
                          {choice.shade} · {choice.code}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {pattern && !pattern.shades.length && (
              <p role="status">
                The preview contains only transparent stitches. Choose an image with a visible
                motif.
              </p>
            )}
            <label className="field">
              Design name{' '}
              <input maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            {source.specimen && (
              <a
                className="photo-credit"
                href={sweaterSpecimen.detailUrl}
                target="_blank"
                rel="noreferrer"
              >
                Photograph by {sweaterSpecimen.photographer}
              </a>
            )}
          </>
        )}
        {(error || result?.problem) && <p role="alert">{error || result?.problem}</p>}
        {source && (
          <footer className="dialog-actions end">
            <button type="button" className="secondary-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="primary-btn"
              disabled={!pattern || !shades.length}
              onClick={() => {
                if (pattern)
                  onCreate(makePhotoProject(name, pattern, shades, gaugeStitches, gaugeRows));
              }}
            >
              Create chart
            </button>
          </footer>
        )}
      </div>
    </Dialog>,
    document.body,
  );
}
