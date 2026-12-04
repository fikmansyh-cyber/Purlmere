import { fillRect, paintLine, type Project, type Rect } from './model.ts';

export type MirrorMode = 'off' | 'left-right' | 'top-bottom' | 'both';
type Point = { x: number; y: number };

// Reflect the endpoints before rasterization so a drag between pointer events
// produces a continuous mirrored stroke, including on an even-sized repeat.
function reflectedPairs(project: Project, start: Point, end: Point, mirror: MirrorMode) {
  const pairs: [Point, Point][] = [[start, end]];
  if (mirror === 'left-right' || mirror === 'both') {
    const reflect = (p: Point) => ({ x: project.width - 1 - p.x, y: p.y });
    pairs.push([reflect(start), reflect(end)]);
  }
  if (mirror === 'top-bottom' || mirror === 'both') {
    const reflect = (p: Point) => ({ x: p.x, y: project.height - 1 - p.y });
    pairs.push(...pairs.map(([a, b]): [Point, Point] => [reflect(a), reflect(b)]));
  }
  return pairs;
}

export function paintMirrored(
  project: Project,
  start: Point,
  end: Point,
  yarnId: number,
  mirror: MirrorMode,
) {
  let painted = project;
  for (const [a, b] of reflectedPairs(project, start, end, mirror)) {
    painted = paintLine(painted, a.x, a.y, b.x, b.y, yarnId);
  }
  return painted;
}

export function fillMirrored(project: Project, rect: Rect, yarnId: number, mirror: MirrorMode) {
  const end = { x: rect.x + rect.width - 1, y: rect.y + rect.height - 1 };
  let painted = project;
  for (const [a, b] of reflectedPairs(project, rect, end, mirror)) {
    painted = fillRect(painted, { ...rect, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, yarnId);
  }
  return painted;
}
