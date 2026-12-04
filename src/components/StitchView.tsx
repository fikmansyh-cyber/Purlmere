import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { exportSwatchWindow } from '../lib/fabric';
import type { Project } from '../lib/model';

// The reference guest studio's 18-stitch starter spans roughly 400 CSS pixels.
const stitchPixels = 22;

/** Inspect large fabric at yarn scale without allocating a full-size bitmap. */
export default function StitchView({ project, gray }: { project: Project; gray: boolean }) {
  const scroll = useRef<HTMLDivElement>(null);
  const drawing = useRef<HTMLCanvasElement>(null);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const width = Math.ceil((project.width * project.repeatX + 0.42) * stitchPixels);
  const height = Math.ceil(
    ((project.height * project.repeatY + 1) * stitchPixels * project.gaugeStitches) /
      project.gaugeRows,
  );

  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    el.scrollLeft = (width - el.clientWidth) / 2;
    el.scrollTop = (height - el.clientHeight) / 2;
  }, [project.id, width, height]);

  useEffect(() => {
    const el = scroll.current;
    const canvas = drawing.current;
    if (!el || !canvas) return;
    let active = true,
      rendering = false,
      frame = 0;
    let tile: { left: number; top: number; right: number; bottom: number } | undefined;
    const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    setFailed(false);
    async function paint() {
      if (!el || !canvas || !active || rendering || !el.clientWidth || !el.clientHeight) return;
      const x = Math.floor(el.scrollLeft),
        y = Math.floor(el.scrollTop);
      const right = Math.min(width, x + el.clientWidth),
        bottom = Math.min(height, y + el.clientHeight);
      if (tile && x >= tile.left && y >= tile.top && right <= tile.right && bottom <= tile.bottom)
        return;
      // Keep extra stitches around the viewport so short pans need no new render.
      const left = Math.max(0, x - 80),
        top = Math.max(0, y - 80);
      const next = {
        left,
        top,
        right: Math.min(width, right + 80),
        bottom: Math.min(height, bottom + 80),
      };
      rendering = true;
      try {
        const result = await exportSwatchWindow(project, {
          left: Math.round(left * scale),
          top: Math.round(top * scale),
          width: Math.ceil((next.right - left) * scale),
          height: Math.ceil((next.bottom - top) * scale),
          stitchPixels: stitchPixels * scale,
        });
        if (!active) return;
        canvas.width = result.width;
        canvas.height = result.height;
        canvas.getContext('2d')!.drawImage(result, 0, 0);
        Object.assign(canvas.style, {
          left: left + 'px',
          top: top + 'px',
          width: next.right - left + 'px',
          height: next.bottom - top + 'px',
        });
        tile = next;
        schedule();
      } catch {
        if (active) setFailed(true);
      } finally {
        rendering = false;
      }
    }
    function schedule() {
      if (!active || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        void paint();
      });
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    el.addEventListener('scroll', schedule, { passive: true });
    schedule();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener('scroll', schedule);
    };
  }, [project, width, height, retry]);

  return (
    <div className="stitch-inspector">
      <div
        ref={scroll}
        className="stitch-scroll"
        tabIndex={0}
        role="region"
        aria-label="Stitch-size preview. Drag or use the arrow keys to pan."
        onPointerDown={(e) => {
          if (e.button !== 0 || e.pointerType === 'touch') return;
          const el = e.currentTarget;
          if (
            e.clientX >= el.getBoundingClientRect().left + el.clientWidth ||
            e.clientY >= el.getBoundingClientRect().top + el.clientHeight
          )
            return;
          el.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          e.currentTarget.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
          e.currentTarget.scrollTop = drag.current.top - (e.clientY - drag.current.y);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={(e) => {
          const steps: Record<string, [number, number]> = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
          };
          const delta = steps[e.key];
          if (!delta) return;
          e.preventDefault();
          e.currentTarget.scrollBy(delta[0] * stitchPixels, delta[1] * stitchPixels);
        }}
      >
        <div className="stitch-sheet" style={{ width, height }}>
          <canvas
            ref={drawing}
            width={1}
            height={1}
            role="img"
            aria-label={'Stitch-size fabric of ' + project.name}
            style={{ filter: gray ? 'grayscale(1)' : undefined }}
          />
        </div>
      </div>
      {failed && (
        <button className="fabric-retry" onClick={() => setRetry(retry + 1)}>
          Reload stitches
        </button>
      )}
    </div>
  );
}
