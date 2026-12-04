import type { Project } from './model.ts';
import { courseDrift, loopJoin, ribWale, waleDrift } from './wool.ts';

export interface GarmentCoordinate {
  u: number;
  v: number;
  width: number;
}

/** The 540-unit photographed flat lays share a 286-unit body width. */
export function constructionMetrics(project: Project) {
  const stitchWidth = 572 / project.garment.bodyStitches;
  const rowSize = (stitchWidth * project.gaugeStitches) / project.gaugeRows;
  const rows = project.height * project.repeatY;
  const maxYokeRows = Math.max(1, Math.floor(112 / rowSize));
  return {
    stitchWidth,
    rowSize,
    rows,
    maxYokeRows,
    yokeRows: Math.min(rows, maxYokeRows),
    hemRows: Math.min(project.height, Math.max(1, Math.floor(112 / rowSize))),
    echoRows: Math.min(project.height, 8, Math.max(1, Math.floor(27 / rowSize))),
  };
}

export type AllOverCoordinate = {
  u: number; v: number; weave: number; light: number;
  trim: boolean; insideNeck: boolean;
  panel: 'body' | 'sleeve' | 'neck'; across: number;
};

// Measured on the registered flat lays. At and below the underarm the sleeve
// and body have separate edges, and the two cuffs lie at different angles.
// y | body left/right | left sleeve left/right | right sleeve left/right.
const sections = [
  [50, 222, 317, 218, 222, 317, 321], [60, 221, 318, 202, 221, 318, 335],
  [75, 212, 327, 162, 212, 327, 374], [90, 198, 341, 142, 198, 341, 394],
  [120, 174, 365, 120, 174, 365, 415], [175, 147, 390, 87, 147, 390, 445],
  [220, 132, 399, 66, 132, 399, 465], [270, 123, 405, 46, 123, 405, 484],
  [315, 120, 409, 32, 120, 409, 500], [350, 120, 409, 22, 106, 423, 512],
  [375, 120, 409, 15, 96, 434, 518], [400, 122, 408, 12, 88, 444, 524],
  [416, 124, 405, 14, 80, 452, 524], [435, 128, 402, 16, 69, 463, 522],
  [455, 132, 399, 14, 61, 474, 523], [475, 135, 397, 12, 55, 479, 524],
];

// A cubic seam/axis trace supplies both its orientation and travelled length.
// Arc length is integrated once on the reference plate, independent of zoom.
function trace(measure: (section: number[]) => number) {
  const values = sections.map(measure);
  function at(y: number) {
    let i = 0;
    while (i < sections.length - 2 && y > sections[i + 1][0]) i++;
    const j = i + 1, prev = Math.max(0, i - 1), next = Math.min(sections.length - 1, j + 1);
    const span = sections[j][0] - sections[i][0];
    const t = Math.max(0, Math.min(1, (y - sections[i][0]) / span));
    const a = values[i], b = values[j];
    const m = span * (b - values[prev]) / (sections[j][0] - sections[prev][0]);
    const n = span * (values[next] - a) / (sections[next][0] - sections[i][0]);
    const c = 3 * (b - a) - 2 * m - n, d = 2 * (a - b) + m + n;
    const x = a + t * (m + t * (c + t * d));
    const slope = (m + t * (2 * c + 3 * t * d)) / span;
    return { x, slope, normal: Math.hypot(1, slope) };
  }
  const distances = new Float64Array(542);
  for (let y = 1; y < distances.length; y++) distances[y] = distances[y - 1] + at(y - .5).normal;
  return (y: number) => {
    const position = Math.max(0, Math.min(540, y)), row = Math.floor(position);
    const arc = distances[row] + (position - row) * (distances[row + 1] - distances[row]);
    return { ...at(y), arc: arc - distances[470] };
  };
}

const leftRaglan = trace(s => s[1]), rightRaglan = trace(s => s[2]);
const leftArm = trace(s => (s[3] + s[4]) / 2), rightArm = trace(s => (s[5] + s[6]) / 2);
const leftWidth = trace(s => (s[4] - s[3]) / 2), rightWidth = trace(s => (s[6] - s[5]) / 2);

// A shallow tuck displaces nearby courses as well as drawing neighbouring
// wales closer together. Its influence falls away on both sides of the ridge.
function foldProfile(x: number, ridge: number, width: number) {
  const distance = (x - ridge) / width;
  const falloff = 1 + distance * distance;
  return 1 / (falloff * falloff);
}

/** Stitch coordinates on the complete raglan pullover, in the flat lay's 540-unit space. */
export function makeAllOverLayout(project: Project, side: 'front' | 'back') {
  const { stitchWidth, rowSize } = constructionMetrics(project);
  const halfBody = project.garment.bodyStitches / 2;
  const bodyOrigin = (side === 'back' ? 1.5 : .5) * halfBody;
  const sleeveOrigin = halfBody / 2 + (side === 'back' ? Math.round(82 / stitchWidth) : 0);
  const neckColumns = Math.max(1, Math.round(Math.PI * 52 / stitchWidth));
  const neckRows = Math.max(2, Math.round(20 / rowSize));
  const reverse = project.direction === 'top-down';
  const aspect = rowSize / stitchWidth;
  const center = 269.5;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const signed = (v: number) => Math.max(-1, Math.min(1, v));
  // A picked-up edge casts a short, soft shadow into its first stitch course.
  function contact(distanceInRows: number) {
    const t = clamp(1 - distanceInRows / 1.4);
    return t * t * (3 - 2 * t);
  }

  // The binding sits over the opening and body. Trace its actual terminal
  // loops so their tips and the shadows beneath them follow the curved edge.
  function bindingCourse(u: number, v: number) {
    const wale = ribWale(u + waleDrift(v * aspect), 1);
    return v + courseDrift(u) - loopJoin(wale - Math.floor(wale), reverse);
  }

  return function atHeight(y: number) {
    const left = leftRaglan(y), right = rightRaglan(y);
    const armL = leftArm(y), armR = rightArm(y);
    const radiusL = Math.max(2, leftWidth(y).x), radiusR = Math.max(2, rightWidth(y).x);
    const bodyCenter = (left.x + right.x) / 2;
    const bodyRadius = (right.x - left.x) / 2;
    const shoulder = clamp((223 - y) / 164);
    // The body loses stitches along the raglans; its middle stays at gauge.
    // At the welt the same live stitches draw in with the contracted ribbing.
    const welt = clamp((y - 385) / 72);
    const fabricRadius = 143 + welt * (bodyRadius - 143);
    const seamWidth = Math.min(3.2, stitchWidth) * clamp((206 - y) / 34);
    const foldAtWaist = Math.exp(-((y - 330) ** 2) / (2 * 78 ** 2));
    const lowerDrape = clamp((y - 229) / 105) * clamp((450 - y) / 46);
    const leftRidge = 184 + .26 * (y - 270);
    const rightRidge = 353 + .22 * (y - 253);
    const hipRidge = 138 + .62 * (y - 376);
    const hipTuck = Math.exp(-((y - 394) ** 2) / (2 * 26 ** 2));
    const armholePull = Math.exp(-((y - 196) ** 2) / (2 * 53 ** 2));

    return function projectPoint(x: number, point: AllOverCoordinate) {
      const dx = x - center;
      point.light = 1;
      point.trim = false;
      point.insideNeck = false;
      point.panel = 'body';
      point.across = signed((x - bodyCenter) / bodyRadius);
      if (y < 116 + 2 * rowSize && Math.abs(dx) < 66 + rowSize) {
        let insideFront = Infinity;
        if (side === 'front' && y >= 51) {
          // The outer, picked-up edge has a larger radius at the shoulder as
          // well as at center front. A fixed number of rib courses spans it.
          const dy = y - 51, distance = Math.hypot(dx, dy);
          const angle = Math.atan2(dx, dy);
          const sin = Math.sin(angle), cos = Math.cos(angle);
          const outer = 1 / Math.hypot(sin / 65, cos / 63);
          const inner = 1 / Math.hypot(sin / 48, cos / 44);
          const u = bodyOrigin + neckColumns * angle / Math.PI;
          const v = .31 + neckRows * (distance - outer) / (outer - inner);
          const course = bindingCourse(u, v);
          if (course <= 0 && course >= -neckRows) {
            point.u = u;
            point.v = v;
            point.weave = 1;
            point.trim = true;
            point.panel = 'neck';
            point.across = signed(dx / 65);
            point.light = 1 + .065 * contact(Math.min(-course, course + neckRows));
            return;
          }
          insideFront = -neckRows - course;
          if (course > 0) point.light -= .21 * contact(course);
        }
        if (Math.abs(dx) < 52 && insideFront >= 0) {
          const arc = Math.sqrt(1 - (dx / 52) ** 2);
          const slope = 29 * dx / (52 * 52 * Math.max(.1, arc));
          const backRows = (y - 52 - 29 * arc) / (rowSize * Math.hypot(1, slope));
          const u = bodyOrigin + 60 * Math.asin(dx / 60) / stitchWidth;
          const v = backRows + .31, course = bindingCourse(u, v);
          if (course <= 0) {
            point.u = u;
            point.v = v;
            point.weave = 1;
            point.trim = true;
            point.panel = 'neck';
            point.across = signed(dx / 52);
            point.light = 1 + .055 * contact(-course) - .15 * contact(insideFront);
            return;
          }
          if (side === 'front') {
            point.u = bodyOrigin + halfBody + dx / stitchWidth;
            point.v = (y - 461) / rowSize;
            point.weave = 0;
            point.trim = true;
            point.insideNeck = true;
            point.panel = 'neck';
            point.across = signed(dx / 52);
            point.light = .84 - .23 * contact(Math.min(course, insideFront));
            return;
          }
          point.light -= .21 * contact(course);
        }
      }

      if (seamWidth > 0) {
        const seam = x < bodyCenter ? left : right;
        const across = (x - seam.x) / seam.normal;
        const edge = Math.abs(across) - seamWidth;
        if (edge <= 0) {
          // Two uninterrupted wales between the paired raglan decreases.
          point.u = 2 + across / stitchWidth;
          point.v = (seam.arc + across * seam.slope) / rowSize;
          point.weave = 0;
          point.trim = true;
          point.light *= 1.025;
          return;
        }
        if (edge < rowSize) point.light *= 1 - .14 * contact(edge / rowSize);
      }
      if (x < left.x || x > right.x) {
        const isLeft = x < left.x, arm = isLeft ? armL : armR;
        const offset = x - arm.x, across = signed(offset / (isLeft ? radiusL : radiusR));
        const edge = across * across;
        const along = arm.arc + offset * arm.slope / arm.normal;
        const cuff = clamp((along + 48) / 13);
        // Integrate the longer surface distance toward a sleeve's receding edge.
        // The top of a sleeve cap rounds down from the shoulder. Courses flatten
        // along the forearm, then draw into the ribbed cuff.
        const wrapped = (offset / arm.normal) * (1 + edge * (.16 + .045 * edge));
        const crown = (1.65 + 5.3 * shoulder) * edge;
        point.panel = 'sleeve';
        point.across = across;
        point.u = sleeveOrigin + wrapped / (stitchWidth * (1 - .12 * cuff));
        point.v = (along + crown) / rowSize;
        const cuffCourse = Math.round((isLeft ? -43 : -45) / rowSize);
        const row = point.v - cuffCourse;
        point.trim = Math.abs(row) > 1.6 ? row > 0 : bindingCourse(point.u, point.v) >= cuffCourse;
        point.weave = point.trim ? 1 : 0;
        return;
      }

      const across = (x - bodyCenter) / fabricRadius, edge = across * across;
      // The middle lies almost flat. Wale spacing compresses around the side
      // folds, while the physical number of body stitches stays the same.
      const arc = across * (.94 + .04 * edge + .02 * edge * edge);
      const bias = (side === 'front' ? 1 : -1) * foldAtWaist * (1.4 - 3.6 * edge);
      // The photographed flat lay gathers forward at the left hip and into
      // a deeper crease on its right. Their positions drift down the cloth.
      const leftGather = lowerDrape * foldProfile(x, leftRidge, 22);
      const rightGather = lowerDrape * foldProfile(x, rightRidge, 26);
      const hipGather = hipTuck * foldProfile(x, hipRidge, 15);
      const pull = point.across * point.across * armholePull;
      const displacement = bias + 6.4 * leftGather - 7.1 * rightGather + 4.2 * hipGather
        + 3.5 * point.across * pull;
      point.u = bodyOrigin + .5 * halfBody * arc + displacement / stitchWidth;
      // A slight bow from the underarm and unequal lifts at the two side seams
      // keep horizontal color courses seated on the shoulder, belly and hip.
      const pickup = (across < 0 ? 5.5 : 2.7) * edge;
      const drape = pickup * welt - point.across ** 2 * (2.2 + 9 * shoulder) * (1 - welt)
        + 2.4 * across * foldAtWaist + 4.4 * leftGather - 5.2 * rightGather
        + 4 * hipGather - 2.5 * pull;
      point.v = (y - 461 - drape) / rowSize;
      const weltCourse = Math.round(-45 / rowSize);
      const row = point.v - weltCourse;
      point.trim = Math.abs(row) > 1.6 ? row > 0 : bindingCourse(point.u, point.v) >= weltCourse;
      point.weave = point.trim ? 1 : 0;
    };
  };
}

/**
 * A round yoke grows between motifs or inside deliberately shaped wedges.
 * Keep a rectangular motif intact between plain rounds. A wedge drawn with
 * empty shaping cells instead keeps a fixed number of repeats as each wedge
 * gains stitches. See Tin Can Knits' "How to Design a Strange Brew Yoke".
 */
export function makeYokeLayout(project: Project, side: 'front' | 'back') {
  const { rowSize, stitchWidth, yokeRows } = constructionMetrics(project);
  const chart = Array.from({ length: project.height }, (_, i) => {
    const row = project.cells.slice(i * project.width, (i + 1) * project.width);
    return project.shape === 'flat' ? row : row.filter(Boolean);
  });
  const plain = chart.map((row) => row.every((id) => row[0] === id));
  const ringStitches = new Float64Array(yokeRows);
  const collarY = 52;
  const neckX = 55;
  const neckY = side === 'front' ? 62 : 31;
  // Estimate the stitch count along each shared front/back round. Both
  // views use the same counts and meet after half a turn at the shoulders.
  const countAt = (course: number) =>
    (2 * Math.PI * (49 + (course + 2) * rowSize * 1.1)) / stitchWidth;
  if (project.shape !== 'flat') {
    const midRow = Math.floor(yokeRows / 2);
    const mean = chart.reduce((n, row) => n + row.length, 0) / chart.length;
    const repeats = Math.max(1, Math.round(countAt(midRow) / Math.max(1, mean)));
    for (let i = 0; i < yokeRows; i++) ringStitches[i] = repeats * chart[i % chart.length].length;
  } else {
    let first = 0;
    while (first < yokeRows) {
      let end = first + 1;
      while (end < yokeRows && !plain[end % chart.length] && !plain[first % chart.length]) end++;
      const repeats = Math.max(1, Math.round(countAt((first + end - 1) / 2) / project.width));
      ringStitches.fill(repeats * project.width, first, end);
      first = end;
    }
  }
  const depth = Math.min(112, yokeRows * rowSize);
  const neckGap = Math.min(rowSize, 3);
  const bottom = collarY + neckY + neckGap + depth + 3;
  const centerX = 269.5;
  const angularRows = 1024;
  // Tabulate the collar boundary and shoulder spread by angle. The ellipse
  // follows the lower edge of the front or back neckband, leaving its ribbing
  // intact. Rows fan out over the sleeve caps at the ends of the visible arc.
  const radius = new Float64Array(angularRows + 1);
  const spread = new Float64Array(angularRows + 1);
  for (let i = 0; i <= angularRows; i++) {
    const angle = (i / angularRows) * Math.PI;
    const sin = Math.sin(angle),
      cos = Math.cos(angle);
    radius[i] = 1 / Math.hypot(sin / neckX, cos / neckY);
    spread[i] = 1 + 0.43 * sin * sin;
  }
  return {
    chart,
    ringStitches,
    yokeRows,
    bottom,
    top: 47,
    project(x: number, y: number, point: GarmentCoordinate): boolean {
      if (y < 47 || y > bottom) return false;
      const dx = x - centerX,
        dy = y - collarY;
      const angle = Math.atan2(dx, dy);
      const angleIndex = Math.min(
        angularRows,
        Math.round((Math.abs(angle) * angularRows) / Math.PI),
      );
      const distance = (Math.hypot(dx, dy) - radius[angleIndex] - neckGap) / spread[angleIndex];
      if (distance < 0 || distance >= depth) return false;
      const v = distance / rowSize;
      const course = Math.min(yokeRows - 1, Math.floor(v));
      const width = chart[course % chart.length].length;
      if (!width) return false;
      const turns = angle / (2 * Math.PI) + (side === 'back' ? 0.5 : 0);
      point.u = turns * ringStitches[course] + (width - 1) / 2;
      point.v = v;
      point.width = width;
      return true;
    },
  };
}
