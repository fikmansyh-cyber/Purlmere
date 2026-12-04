import { useId } from 'react';
import type { Project } from '../lib/model';

export default function RepeatGrid({
  project,
  stretch = false,
  width,
  height,
}: {
  project: Project;
  stretch?: boolean;
  width?: number;
  height?: number;
}) {
  const gridId = useId();
  const paths = new Map<number, string[]>();
  for (let i = 0; i < project.cells.length; ) {
    const start = i;
    const slot = project.cells[i++];
    while (i % project.width !== 0 && i < project.cells.length && project.cells[i] === slot) i++;
    if (!slot) continue;
    const path = paths.get(slot) || [];
    path.push(
      `M${start % project.width} ${Math.floor(start / project.width)}h${i - start}v1h-${i - start}z`,
    );
    paths.set(slot, path);
  }
  return (
    <svg
      aria-hidden="true"
      width={width}
      height={height}
      viewBox={`0 0 ${project.width} ${project.height}`}
      preserveAspectRatio={stretch ? 'none' : undefined}
      shapeRendering="crispEdges"
    >
      <defs>
        <pattern id={gridId} width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M0 1V0H1" fill="none" stroke="#362d26" strokeWidth="0.15" opacity="0.32" />
        </pattern>
      </defs>
      {project.yarns.map((y) => (
        <path key={y.id} d={paths.get(y.id)?.join('')} fill={y.color} />
      ))}
      <rect width={project.width} height={project.height} fill={`url(#${gridId})`} />
    </svg>
  );
}
