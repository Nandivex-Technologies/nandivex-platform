/* The handles on a picked item, and what dragging one does to it. Lines and arrows are pulled by their two ends,
   everything else by the corners and sides of the box around it. Text is sized from the toolbar. */

const ENDS = (item) => item.type === 'line' || item.type === 'arrow';

// Which sides of the box each handle moves: -1 the left or top one, 1 the right or bottom one, 0 neither.
const SIDES = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', a: 'move', b: 'move' };

export const cursorFor = (handle) => CURSORS[handle] ?? '';

/** Where the handles of `item` sit on this screen. `box` is the space it takes there. */
export function handlesOf(item, box, sx, sy) {
  if (item.type === 'text') return [];
  if (ENDS(item)) {
    const [a, b = a] = [item.points[0], item.points[item.points.length - 1]];
    return [{ id: 'a', x: a[0] * sx, y: a[1] * sy }, { id: 'b', x: b[0] * sx, y: b[1] * sy }];
  }
  // A picture keeps its shape, so only its corners can be pulled.
  const ids = item.type === 'image' ? ['nw', 'ne', 'se', 'sw'] : Object.keys(SIDES);
  return ids.map((id) => ({ id, x: box.x + (box.w * (SIDES[id][0] + 1)) / 2, y: box.y + (box.h * (SIDES[id][1] + 1)) / 2 }));
}

/** The item's points after `handle` was dragged by `by` (board units). `even` keeps width and height in step. */
export function resized(item, handle, [dx, dy], even = false) {
  if (ENDS(item)) {
    const moved = handle === 'a' ? 0 : item.points.length - 1;
    return item.points.map((p, i) => (i === moved ? [Math.round(p[0] + dx), Math.round(p[1] + dy)] : p));
  }
  const xs = item.points.map((p) => p[0]);
  const ys = item.points.map((p) => p[1]);
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [w, h] = [x2 - x1, y2 - y1];
  const [side, level] = SIDES[handle];
  const [minW, minH] = item.type === 'note' || item.type === 'table' ? [80, 60] : [20, 20];
  // A flat stroke has no height to stretch, and an upright one no width.
  let growX = side && w ? Math.max(Math.min(minW, w), w + dx * side) / w : 1;
  let growY = level && h ? Math.max(Math.min(minH, h), h + dy * level) / h : 1;
  if ((even || item.type === 'image') && side && level) growX = growY = Math.max(growX, growY);
  // The side opposite the handle stays where it is.
  const [fromX, fromY] = [side < 0 ? x2 : x1, level < 0 ? y2 : y1];
  return item.points.map(([x, y]) => [Math.round(fromX + (x - fromX) * growX), Math.round(fromY + (y - fromY) * growY)]);
}
