import { rowLabel, stitchLabel, type Project, type Rect, type Yarn } from './model.ts';
import { normalizeKnithubUrl } from './knithub.ts';

// 4.45 mm squares remain legible on both A4 and US Letter at normal print scale.
const tileWidth = 36,
  tileHeight = 36;
const cellMm = 4.45;
const charEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => charEntities[char]);
const series = (n: number) => Array.from({ length: n }, (_, i) => i);
const defaultFont = 'Arial, Helvetica, sans-serif';

export function chartTiles(p: Project): Rect[] {
  const tiles: Rect[] = [];
  for (let row = 0; row < p.height; row += tileHeight) {
    const height = Math.min(tileHeight, p.height - row);
    const y = p.direction === 'bottom-up' ? p.height - row - height : row;
    for (let stitch = 0; stitch < p.width; stitch += tileWidth) {
      const width = Math.min(tileWidth, p.width - stitch);
      tiles.push({ x: p.width - stitch - width, y, width, height });
    }
  }
  return tiles;
}

/** Entries are in knitting-row order. A zero slot is an empty chart cell. */
export function rowYarnCounts(p: Project): Map<number, number>[] {
  return series(p.height).map((i) => {
    const y = p.direction === 'bottom-up' ? p.height - 1 - i : i;
    const counts = new Map<number, number>();
    for (let x = 0; x < p.width; x++) {
      const id = p.cells[y * p.width + x];
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  });
}

function ink(color: string) {
  const linear = [1, 3, 5].map((i) => {
    const n = parseInt(color.slice(i, i + 2), 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] > 0.18 ? '#101211' : '#fff';
}

function iconKey(yarn: Yarn) {
  return `<span class="key" style="background:${yarn.color};color:${ink(yarn.color)}">${escape(yarn.symbol)}</span>`;
}

function repeatOverview(p: Project) {
  const scale = Math.max(1, Math.ceil(Math.max(p.width, p.height) / 90));
  const w = Math.ceil(p.width / scale),
    h = Math.ceil(p.height / scale);
  const colors = new Map(p.yarns.map((y) => [y.id, y.color]));
  const paths = new Map<string, string[]>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const color = colors.get(p.cells[y * scale * p.width + x * scale]);
      if (!color) continue;
      if (!paths.has(color)) paths.set(color, []);
      paths.get(color)!.push(`M${x} ${y}h1v1h-1z`);
    }
  }
  return `<svg viewBox="0 0 ${w} ${h}" class="overview" role="img" aria-label="Chart overview" shape-rendering="crispEdges">${[...paths].map(([color, path]) => `<path fill="${color}" d="${path.join('')}"/>`).join('')}</svg>`;
}

function drawTile(p: Project, region: Rect, index: number) {
  const { x, y, width: w, height: h } = region;
  const prefix = 't' + index + '-';
  const fills: string[] = [];
  const paths = new Map<number, string[]>();
  for (let yy = 0; yy < h; yy++) {
    let xx = 0;
    while (xx < w) {
      const at = (y + yy) * p.width + x + xx;
      const id = p.cells[at],
        start = xx++;
      while (xx < w && p.cells[(y + yy) * p.width + x + xx] === id) xx++;
      if (!paths.has(id)) paths.set(id, []);
      paths.get(id)!.push(`M${start} ${yy}h${xx - start}v1h-${xx - start}z`);
    }
  }
  for (const yarn of p.yarns) {
    if (!paths.has(yarn.id)) continue;
    const size = Math.min(0.56, 0.95 / Math.max(1, Array.from(yarn.symbol).length * 0.61));
    fills.push(
      `<pattern id="${prefix}${yarn.id}" patternUnits="userSpaceOnUse" width="1" height="1"><rect width="1" height="1" fill="${yarn.color}"/><text x=".5" y=".7" text-anchor="middle" font-family="${defaultFont}" font-size="${size}" fill="${ink(yarn.color)}">${escape(yarn.symbol)}</text></pattern>`,
    );
  }
  fills.push(
    `<pattern id="${prefix}0" patternUnits="userSpaceOnUse" width="1" height="1"><rect width="1" height="1" fill="white"/><path d="M0 1L1 0" stroke="#b0aaa4" stroke-width=".05"/></pattern>`,
  );
  const rulers: string[] = [];
  const addLabel = (tx: number, ty: number, label: number) =>
    rulers.push(`<text x="${tx}" y="${ty}" font-size=".54" text-anchor="middle">${label}</text>`);
  for (let xx = 0; xx < w; xx++) {
    const n = stitchLabel(p, x + xx);
    if (xx === 0 || xx === w - 1 || n % 5 === 0) addLabel(xx + 0.5, h + 0.9, n);
  }
  for (let yy = 0; yy < h; yy++) {
    const n = rowLabel(p, y + yy);
    addLabel(w + 0.97, yy + 0.7, n);
  }
  const lines = [`M0 0H${w}V${h}H0Z`];
  for (let xx = 1; xx < w; xx++) lines.push(`M${xx} 0v${h}`);
  for (let yy = 1; yy < h; yy++) lines.push(`M0 ${yy}h${w}`);
  return `<svg class="tile" style="width:${(w + 2.4) * cellMm}mm;height:${(h + 1.8) * cellMm}mm" viewBox="-.15 -.15 ${w + 2.4} ${h + 1.8}" role="img" aria-label="Numbered stitch chart"><defs>${fills.join('')}</defs>${[...paths].map(([id, path]) => `<path d="${path.join('')}" fill="url(#${prefix}${id})"/>`).join('')}<path d="${lines.join('')}" stroke="#817b72" stroke-width=".032" fill="none"/><g fill="#313631" font-family="${defaultFont}">${rulers.join('')}</g></svg>`;
}

const styles = `
*{box-sizing:border-box}html{color:#251d1e;background:#edeae6;font:10pt/1.36 Arial,Helvetica,sans-serif}body{margin:0}
.tools{position:sticky;top:0;z-index:1;background:#59131d;color:#fffdfa;text-align:center;padding:10px}
.tools button{padding:8px 18px;color:#59131d;background:#fffdfa;border:0;border-radius:3px;font:600 10pt Arial;cursor:pointer}
.tools button:focus-visible{outline:2px solid #d9b583;outline-offset:3px}
.sheet{margin:12px auto;padding:13mm;width:min(100%,210mm);min-height:254mm;background:white;break-after:page;page-break-after:always}
.sheet:last-of-type{break-after:auto;page-break-after:auto}
header{display:flex;align-items:baseline;justify-content:space-between;border-bottom:1px solid #8c9189;padding-bottom:2mm;color:#45564d}
.brand{font:italic 16pt Georgia,serif;letter-spacing:-.8pt}.folio{font:8pt Arial}.folio a{color:inherit;text-underline-offset:2pt;margin-right:3mm}
h1,h2,h3,p{margin:0}h1,h2{font:normal 24pt/1.08 Georgia,serif;letter-spacing:-.7pt;overflow-wrap:anywhere;margin:5mm 0 2mm}h2{font-size:20pt}h3{font:600 11pt Arial;margin:5mm 0 2mm}
.project{font-size:9pt;margin-top:1mm;overflow-wrap:anywhere}.lead{color:#415047;margin-bottom:4mm}
.compact{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6mm;align-items:start;margin:3mm 0}.compact .tile{margin:0}.compact h3{margin-top:0}
.summary{display:flex;gap:7mm;align-items:center;margin:5mm 0}.overview{width:52mm;height:37mm;flex:none;background:#f6f4ee}.metrics{display:grid;gap:2mm}
.keyrow{display:flex;align-items:center;gap:3mm;padding:1.3mm 0;border-bottom:1px solid #dfdfd7;min-height:8mm;break-inside:avoid;overflow-wrap:anywhere}
.key{display:inline-grid;place-items:center;flex:none;min-width:7mm;min-height:6mm;padding:0 1mm;border:1px solid #9e9b94;font:600 9pt Arial}
.tile{display:block;max-width:100%;margin:4mm auto}.legend-note{margin:3mm 0;color:#45564d;font-size:9pt}
table{width:100%;border-collapse:collapse;border-spacing:0;text-align:center;font-variant-numeric:tabular-nums}
th,td{border-bottom:1px solid #cdcec8;padding:1mm 1.2mm;line-height:1.2}th{background:#efeee5;font-weight:600}th:first-child{text-align:left}
.print-help{color:#566157;margin-top:3mm;font-size:9pt}
@page{size:auto;margin:13mm}
@media print{html,body{background:white;-webkit-print-color-adjust:exact;print-color-adjust:exact}.tools{display:none}.sheet{width:100%;min-height:0;padding:0;margin:0;border:0}}
`;

export function chartPrintDocument(p: Project): string {
  const title = escape(p.name || 'Untitled design');
  const pages: string[] = [];
  const counts = rowYarnCounts(p);
  const tiles = chartTiles(p);
  const rowsForward = p.direction === 'bottom-up' ? 'bottom edge' : 'top edge';
  const readingOrder = p.readingMode === 'flat'
    ? 'For flat knitting, read odd rows from the right and even rows from the left.'
    : 'Read each round from the right.';
  const legend = (yarns: Yarn[]) =>
    yarns
      .map((yarn) => `<div class="keyrow">${iconKey(yarn)}<span>${escape(yarn.name)}</span></div>`)
      .join('');
  function countTable(row: number, length: number, yarns: Yarn[]) {
    const body = counts
      .slice(row, row + length)
      .map(
        (values, j) =>
          `<tr><th scope="row">${row + j + 1}</th>${yarns.map((y) => `<td>${values.get(y.id) ?? '·'}</td>`).join('')}</tr>`,
      )
      .join('');
    return `<table><thead><tr><th>Row</th>${yarns.map((y) => `<th>${iconKey(y)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
  }
  const compact =
    p.width <= 20 &&
    p.height <= 16 &&
    p.yarns.length <= 4 &&
    p.name.length <= 88 &&
    p.yarns.every((yarn) => yarn.name.length <= 75);
  if (compact) {
    pages.push(
      `<h1>${title}</h1><p class="lead">${p.width} stitches × ${p.height} rows per repeat · Gauge ${p.gaugeStitches} stitches × ${p.gaugeRows} rows per 10 cm</p><div class="compact">${drawTile(p, tiles[0], 0)}<div><h3>Yarn key</h3>${legend(p.yarns)}<p class="legend-note">Row 1 starts at the ${rowsForward}, with stitch 1 at the right. ${readingOrder} A diagonal slash marks an empty cell.</p></div></div><h3>Stitches per row in one repeat</h3>${countTable(0, p.height, p.yarns)}<p class="print-help">Swatch repeats · ${p.repeatX} across × ${p.repeatY} down. A dot means this yarn is unused in that row.</p>`,
    );
  } else {
    // Chunk long shade lists so user-supplied names can wrap and still fit on paper.
    for (let i = 0; i < p.yarns.length; i += 10) {
      const summary =
        i === 0
          ? `<h1>${title}</h1><div class="summary">${repeatOverview(p)}<div class="metrics"><strong>${p.width} stitches × ${p.height} rows per repeat</strong><span>Gauge · ${p.gaugeStitches} stitches × ${p.gaugeRows} rows per 10 cm</span><span>Swatch repeats · ${p.repeatX} across × ${p.repeatY} down</span></div></div>`
          : `<p class="project">${title}</p>`;
      const key = legend(p.yarns.slice(i, i + 10));
      pages.push(
        `${summary}<h2>Yarn key${i ? ' (continued)' : ''}</h2>${key}<p class="legend-note">A diagonal slash marks an empty chart cell.</p>${i === 0 ? `<h3>Reading the chart</h3><p>Stitch 1 is at the right edge. Row 1 starts at the ${rowsForward}. ${readingOrder} Each chart page is labeled with its row and stitch range. The row counts list stitches for one repeat.</p>` : ''}`,
      );
    }
    tiles.forEach((tile, i) => {
      const lowSt = stitchLabel(p, tile.x + tile.width - 1),
        highSt = stitchLabel(p, tile.x);
      const a = rowLabel(p, tile.y),
        b = rowLabel(p, tile.y + tile.height - 1);
      pages.push(
        `<p class="project">${title}</p><h2>Stitch chart</h2><p class="lead">Stitches ${lowSt}–${highSt} of ${p.width} · Rows ${Math.min(a, b)}–${Math.max(a, b)} of ${p.height}</p>${drawTile(p, tile, i)}`,
      );
    });
    // Split on both axes. Even a full forty-yarn palette has readable columns.
    for (let row = 0; row < p.height; row += 28) {
      for (let slot = 0; slot < p.yarns.length; slot += 8) {
        const yarns = p.yarns.slice(slot, slot + 8);
        const group = p.yarns.length > 8 ? ` · Yarns ${slot + 1}–${slot + yarns.length}` : '';
        pages.push(
          `<p class="project">${title}</p><h2>Stitches by yarn</h2><p class="lead">One repeat · Rows ${row + 1}–${Math.min(p.height, row + 28)}${group}</p>${countTable(row, 28, yarns)}<p class="print-help">A dot means this yarn is unused in that row.</p>`,
        );
      }
    }
  }
  const source = normalizeKnithubUrl(p.knithubUrl);
  const sourceLink = source ? `<a href="${escape(source)}">Original KnitHub chart</a>` : '';
  const sections = pages
    .map(
      (body, i) =>
        `<section class="sheet"><header><span class="brand">Purlmere</span><span class="folio">${sourceLink}Chart sheet · ${i + 1} / ${pages.length}</span></header>${body}</section>`,
    )
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Purlmere chart</title><style>${styles}</style></head><body><div class="tools"><button type="button" id="print">Print or save PDF</button></div>${sections}</body></html>`;
}

export async function printChart(p: Project): Promise<void> {
  // Open synchronously during the user's Export click so browser popup rules are respected.
  const page = window.open('', '_blank');
  if (!page) throw new Error('Allow the print window to open, then try again.');
  page.opener = null;
  page.document.open();
  page.document.write(chartPrintDocument(p));
  page.document.close();
  page.document.getElementById('print')?.addEventListener('click', () => page.print());
  page.focus();
  // The ordinary button remains available after closing the native print dialog.
  page.requestAnimationFrame(() =>
    page.requestAnimationFrame(() => {
      if (!page.closed) page.print();
    }),
  );
}
