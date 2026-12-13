/* "Auto shape": what a hand-drawn stroke was meant to be. A wobbly line becomes a straight one, a rough loop a true
   circle, box, triangle or diamond. It answers only when the stroke is close to one of them, so that writing and free
   drawing are left as they were drawn. */

// Sizes are in screen pixels: anything smaller is taken for handwriting.
const SMALLEST_SHAPE = 60;
const SMALLEST_LINE = 80;
// How far, as a part of the drawing's size, a stroke may stray from a shape and still be that shape.
const CLOSE = 0.045;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengthOf = (points) => points.reduce((sum, p, i) => (i ? sum + dist(points[i - 1], p) : 0), 0);

/** `count` points evenly along the path, so that where the hand slowed down does not count for more. */
function even(points, count = 64) {
  const step = lengthOf(points) / (count - 1);
  const out = [points[0]];
  let travelled = 0;
  for (let i = 1; i < points.length; i += 1) {
    let from = points[i - 1];
    let left = dist(from, points[i]);
    while (step > 0 && travelled + left >= step && out.length < count) {
      const t = (step - travelled) / left;
      from = [from[0] + (points[i][0] - from[0]) * t, from[1] + (points[i][1] - from[1]) * t];
      out.push(from);
      left = dist(from, points[i]);
      travelled = 0;
    }
    travelled += left;
  }
  if (out.length < count) out.push(points[points.length - 1]);
  return out;
}

function toSegment(p, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

/** The average distance from each of `points` to the path through `path`. */
const stray = (points, path) => points.reduce((sum, p) => {
  let best = Infinity;
  for (let i = 1; i < path.length; i += 1) best = Math.min(best, toSegment(p, path[i - 1], path[i]));
  return sum + best;
}, 0) / points.length;

/** The outlines a closed stroke may be, each drawn the way the board draws that shape in the box x1..x2, y1..y2. */
function outlines(x1, y1, x2, y2) {
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const round = Array.from({ length: 65 }, (_, i) => [mx + Math.cos((i / 32) * Math.PI) * (x2 - x1) / 2, my + Math.sin((i / 32) * Math.PI) * (y2 - y1) / 2]);
  return [
    ['ellipse', round],
    ['rect', [[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]]],
    ['triangle', [[mx, y1], [x2, y2], [x1, y2], [mx, y1]]],
    ['diamond', [[mx, y1], [x2, my], [mx, y2], [x1, my], [mx, y1]]],
  ];
}

/** The corners of a closed stroke: where it turns, ignoring the wobble in between. */
function cornersOf(path, across) {
  const simplify = (points, from, to, keep) => {
    let far = 0;
    let at = 0;
    for (let i = from + 1; i < to; i += 1) {
      const d = toSegment(points[i], points[from], points[to]);
      if (d > far) [far, at] = [d, i];
    }
    if (far <= across * 0.06) return;
    keep.add(at);
    simplify(points, from, at, keep);
    simplify(points, at, to, keep);
  };
  // Split at the point farthest from the start, so that the two halves each have somewhere to go.
  const half = path.reduce((best, p, i) => (dist(p, path[0]) > dist(path[best], path[0]) ? i : best), 0);
  const keep = new Set([0, half]);
  simplify(path, 0, half, keep);
  simplify(path, half, path.length - 1, keep);
  const corners = [...keep].sort((a, b) => a - b).map((i) => path[i])
    .filter((p, i, all) => dist(p, all[(i + 1) % all.length]) > across * 0.1);
  // A point in the middle of a side, such as where the hand started, is not a corner.
  return corners.filter((p, i) => {
    const [a, b] = [corners[(i + corners.length - 1) % corners.length], corners[(i + 1) % corners.length]];
    const turn = Math.abs(Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]));
    return Math.min(turn, Math.PI * 2 - turn) > (28 * Math.PI) / 180;
  });
}

/** A closed stroke through `corners` with straight sides. The points hugging each corner keep it sharp. */
function straightSides(corners) {
  const out = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const t = Math.min(0.5, 1.5 / (dist(a, b) || 1));
    out.push(a, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [b[0] - (b[0] - a[0]) * t, b[1] - (b[1] - a[1]) * t]);
  });
  out.push(corners[0]);
  return out;
}

/** `points` are in board units; `sx` and `sy` say how the board is stretched on this screen, where the shape has to
    look right. Returns the shape as { type, points } in board units; { points } alone for any other figure with
    straight sides, which stays a stroke of the same pen; or null to keep the stroke as drawn. */
export function snapShape(points, sx, sy) {
  if (points.length < 3 || !(sx > 0) || !(sy > 0)) return null;
  const path = points.map(([x, y]) => [x * sx, y * sy]);
  const length = lengthOf(path);
  const xs = path.map((p) => p[0]);
  const ys = path.map((p) => p[1]);
  let [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const across = Math.hypot(x2 - x1, y2 - y1);
  const board = ([x, y]) => [Math.round(x / sx), Math.round(y / sy)];

  let [a, b] = [path[0], path[path.length - 1]];
  const chord = dist(a, b);
  if (chord >= SMALLEST_LINE && chord / length > 0.9 && path.every((p) => toSegment(p, a, b) <= chord * 0.08) && stray(path, [a, b]) <= chord * 0.035) {
    // Nearly level or nearly upright was meant to be exactly so.
    const slope = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]));
    const near = (angle) => Math.abs(slope - angle) < (6 * Math.PI) / 180;
    if (near(0) || near(Math.PI)) a = [a[0], (a[1] + b[1]) / 2], b = [b[0], a[1]];
    else if (near(Math.PI / 2)) a = [(a[0] + b[0]) / 2, a[1]], b = [a[0], b[1]];
    return { type: 'line', points: [board(a), board(b)] };
  }

  // Anything else has to come back round to where it began.
  if (across < SMALLEST_SHAPE || Math.min(x2 - x1, y2 - y1) < SMALLEST_SHAPE / 3 || chord > across * 0.3 || length < across * 2) return null;
  const drawn = even(path);
  let best = null;
  for (const [type, outline] of outlines(x1, y1, x2, y2)) {
    // Both ways round: the stroke keeps to the shape, and no part of the shape was left undrawn.
    const off = Math.max(stray(drawn, outline), stray(even(outline), drawn)) / across;
    if (off <= CLOSE && (!best || off < best.off)) best = { type, off };
  }
  if (!best) {
    // No shape the board has, such as a leaning triangle: its sides are still made straight.
    const corners = cornersOf(path, across);
    if (corners.length < 3 || corners.length > 6) return null;
    const outline = [...corners, corners[0]];
    if (Math.max(stray(drawn, outline), stray(even(outline), drawn)) / across > CLOSE) return null;
    return { points: straightSides(corners).map(board) };
  }
  // Nearly as wide as tall was meant to be a true circle or square.
  const [w, h] = [x2 - x1, y2 - y1];
  if (Math.abs(w - h) <= Math.max(w, h) * (best.type === 'ellipse' ? 0.2 : 0.12)) {
    const side = (w + h) / 2;
    [x1, x2, y1, y2] = [(x1 + x2 - side) / 2, (x1 + x2 + side) / 2, (y1 + y2 - side) / 2, (y1 + y2 + side) / 2];
  }
  return { type: best.type, points: [board([x1, y1]), board([x2, y2])] };
}
