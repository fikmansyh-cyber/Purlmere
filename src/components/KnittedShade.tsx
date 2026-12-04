import { useEffect, useRef } from 'react';
import { exportSwatchCanvas } from '../lib/fabric';
import { makeProject, type Project } from '../lib/model';

// Only render swatches that enter the viewport or the visible part of the shade drawer.
// Cache the small canvases across searches without retaining the entire catalog.
type DrawShade = (image: HTMLCanvasElement) => void;
const thumbnails = new Map<string, HTMLCanvasElement>();
const thumbnailQueue = new Map<string, { drawing: boolean; listeners: Set<DrawShade> }>();
let thumbnailJobs = 0;
let thumbnailProject: Project | undefined;

function renderNextShade() {
  if (thumbnailJobs >= 2) return;
  const next = Array.from(thumbnailQueue).find(([, request]) => !request.drawing);
  if (!next) return;
  const [color, request] = next;
  request.drawing = true;
  thumbnailJobs++;
  thumbnailProject ??= {
    ...makeProject('blank'), width: 1, height: 1, cells: [1], repeatX: 11, repeatY: 8,
  };
  const project = {
    ...thumbnailProject,
    yarns: [{ id: 1, name: 'Shade', symbol: 'A', color }],
  };
  void exportSwatchCanvas(project, 164).then((image) => {
    if (thumbnails.size >= 80) thumbnails.delete(thumbnails.keys().next().value!);
    thumbnails.set(color, image);
    for (const draw of request.listeners) draw(image);
  }).catch(() => { /* The solid shade remains visible if a render is unavailable. */ })
    .finally(() => {
      thumbnailJobs--;
      thumbnailQueue.delete(color);
      renderNextShade();
    });
}

function requestThumbnail(color: string, draw: DrawShade): () => void {
  const cached = thumbnails.get(color);
  if (cached) {
    thumbnails.delete(color);
    thumbnails.set(color, cached);
    draw(cached);
    return () => {};
  }
  const request = thumbnailQueue.get(color) ?? { drawing: false, listeners: new Set<DrawShade>() };
  request.listeners.add(draw);
  thumbnailQueue.set(color, request);
  renderNextShade();
  return () => {
    if (!request.listeners.delete(draw)) return;
    if (!request.drawing && !request.listeners.size) thumbnailQueue.delete(color);
  };
}
export default function KnittedShade({ color }: { color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let active = true;
    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      cancel?.();
      if (!active || !entry.isIntersecting) return;
      cancel = requestThumbnail(color, (image) => {
        observer.disconnect();
        // Crop out the exposed edge loops of the one-color sample.
        canvas.getContext('2d')?.drawImage(
          image, 14, 14, image.width - 28, image.height - 28, 0, 0, canvas.width, canvas.height,
        );
      });
    }, { root: canvas.closest('.shade-scroll') });
    observer.observe(canvas);
    return () => { active = false; cancel?.(); observer.disconnect(); };
  }, [color]);
  return <canvas key={color} ref={ref} width="136" height="68" style={{ backgroundColor: color }} aria-hidden="true" />;
}
