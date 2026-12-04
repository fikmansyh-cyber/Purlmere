type Dimensions = { width: number; height: number };
type Point = { x: number; y: number };
export type ChartTool = 'paint' | 'fill' | 'select' | 'pan';
export type ChartScale = 'edit' | 'fit' | 'zoom';

export function chartViewport(
  chart: Dimensions,
  view: Dimensions,
  scale: ChartScale,
  zoom: number,
) {
  // Leave a full ten-stitch starter visible on small phones, including both rulers.
  const narrow = view.width < 330;
  const ruler = narrow ? 17 : view.height < 245 ? 20 : 32;
  const gutter = narrow ? 4 : 12;
  const fitCell = Math.max(
    1,
    Math.min(
      65,
      Math.floor(
        Math.min(
          (view.width - 2 * ruler - gutter) / chart.width,
          (view.height - 2 * ruler) / chart.height,
        ),
      ),
    ),
  );
  const editCeiling = view.width < 620 ? 36 : Math.max(36, Math.round(fitCell * 0.82));
  const editCell = Math.max(view.width < 620 ? 24 : 18, Math.min(editCeiling, fitCell));
  const cell = scale === 'zoom' ? Math.round(27 * zoom) : scale === 'fit' ? fitCell : editCell;
  // Only the viewport is rasterized. The surrounding scrollable space lets a
  // small chart travel across the workspace just like a large one.
  const inset = { x: view.width, y: view.height };
  const width = chart.width * cell + 2 * inset.x;
  const height = chart.height * cell + 2 * inset.y;
  return { ruler, cell, width, height, inset };
}

export function initialChartScroll(
  chart: Dimensions,
  view: Dimensions,
  geometry: ReturnType<typeof chartViewport>,
  fromTop: boolean,
) {
  const { cell, ruler, inset } = geometry;
  const chartWidth = chart.width * cell, chartHeight = chart.height * cell;
  const left = chartWidth + 2 * ruler <= view.width
    ? (view.width - chartWidth) / 2
    : view.width - ruler - chartWidth;
  const top = chartHeight + 2 * ruler <= view.height
    ? (view.height - chartHeight) / 2
    : fromTop ? ruler : view.height - ruler - chartHeight;
  return { x: inset.x - left, y: inset.y - top };
}

export function scrollForChartPoint(inset: Point, cell: number, stitch: Point, screen: Point) {
  return {
    x: inset.x + stitch.x * cell - screen.x,
    y: inset.y + stitch.y * cell - screen.y,
  };
}

export function chartDragKind(
  tool: ChartTool,
  hit: { axis?: 'row' | 'column' } | null,
  pasting: boolean,
) {
  if (tool === 'pan') return 'pan';
  if (!hit) return null;
  if (hit.axis) return tool === 'select' ? 'select' : null;
  return pasting ? 'paste' : tool;
}
