import { useLayoutEffect, useRef, useState } from 'react';

const GAP = 12;

const VIDEO = 16 / 9;
/** How much of a camera picture is left in a tile of this shape (it is cropped to fill). */
const shown = (ratio) => Math.min(ratio / VIDEO, VIDEO / ratio);

/** How many go in each of `rows` rows: as even as can be, the fuller rows first. */
const share = (count, rows) => Array.from({ length: rows }, (_, row) => Math.floor(count / rows) + (row < count % rows ? 1 : 0));

/** The number of rows that fills the whole space and crops the pictures least. */
export function fit(count, width, height) {
  if (!count || !width || !height) return { rows: [], h: 0, score: 0 };
  let best = null;
  for (let n = 1; n <= count; n += 1) {
    const rows = share(count, n);
    const h = (height - GAP * (n - 1)) / n;
    const widths = rows.map((inRow) => (width - GAP * (inRow - 1)) / inRow);
    if (count > 1 && (h < 90 || widths[0] < 120)) continue;
    const kept = rows.flatMap((inRow, row) => Array(inRow).fill(shown(widths[row] / h)));
    // The average of all pictures and the worst one, less a lot when some cards come out longer than others:
    // equal cards look tidy, a long one under two short ones does not.
    const score = kept.reduce((sum, k) => sum + k, 0) / count + Math.min(...kept) - 1.5 * (1 - Math.min(...widths) / Math.max(...widths));
    if (!best || score > best.score) best = { rows, h, score };
  }
  if (best) return best;
  // A very full room scrolls instead of shrinking faces to dots.
  const across = Math.max(1, Math.floor((width + GAP) / (120 + GAP)));
  return { rows: share(count, Math.ceil(count / across)), h: 90, score: 0, crowded: true };
}

/** Where each tile goes inside its block; every row shares the whole width of the block. */
function place(index, { rows, h }, width) {
  let row = 0;
  let first = 0;
  while (index >= first + rows[row]) first += rows[row++];
  const w = (width - GAP * (rows[row] - 1)) / rows[row];
  return { left: (index - first) * (w + GAP), top: row * (h + GAP), width: w, height: h };
}

const block = (count, x, y, width, height) => {
  const found = fit(count, width, height);
  return { found, rects: Array.from({ length: count }, (_, i) => { const r = place(i, found, width); return { ...r, left: r.left + x, top: r.top + y }; }) };
};
const area = (r) => r.width * r.height;
/** 0 when every card has the same size. */
const uneven = (rects) => 1 - Math.min(...rects.map(area)) / Math.max(...rects.map(area));

/**
 * A rectangle for every person, the first `big` of them larger. Their block goes to the left of the others or above
 * them, whichever fits the space better; both blocks are filled completely.
 */
export function layout(count, big, width, height) {
  if (!count || !width || !height) return { rects: [], crowded: false };
  let best = null;
  if (big > 0 && big < count) {
    for (const side of [true, false]) {
      for (let share = 0.35; share <= 0.801; share += 0.05) {
        const first = Math.floor(((side ? width : height) - GAP) * share);
        const lead = side ? block(big, 0, 0, first, height) : block(big, 0, 0, width, first);
        const rest = side ? block(count - big, first + GAP, 0, width - first - GAP, height) : block(count - big, 0, first + GAP, width, height - first - GAP);
        if (lead.found.crowded || rest.found.crowded) continue;
        // Every card is shaped more or less like a picture, never a long strip.
        if ([...lead.rects, ...rest.rects].some((r) => r.width / r.height > 2.8 || r.width / r.height < 0.6)) continue;
        // Bigger has to be plainly bigger.
        if (Math.min(...lead.rects.map(area)) < 1.4 * Math.max(...rest.rects.map(area))) continue;
        const rects = [...lead.rects, ...rest.rects];
        const kept = rects.map((r) => shown(r.width / r.height));
        const score = kept.reduce((sum, k) => sum + k, 0) / count + Math.min(...kept) + 0.3 * share - 1.5 * (uneven(lead.rects) + uneven(rest.rects));
        if (!best || score > best.score) best = { rects, score, crowded: false };
      }
    }
  }
  if (best) return best;
  const all = block(count, 0, 0, width, height);
  return { rects: all.rects, crowded: !!all.found.crowded };
}

/** Everyone in tiles that fill the space, resized as people come and go. */
export default function MeetingGrid({ items }) {
  const box = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  // The organiser and admins come first, in the order they are already in.
  const ranked = [...items].sort((a, b) => !!b.big - !!a.big);
  const { rects, crowded } = layout(items.length, ranked.filter((item) => item.big).length, size.width, size.height);
  // Each card has its own position and size, so a change of space (the side panel) is one smooth glide, also for a
  // card that moves to another row. The elements stay in one order in the page, or a moved one would jump.
  const order = new Map(ranked.map((item, index) => [item.key, index]));
  const fixed = [...items].sort((a, b) => (a.key > b.key ? 1 : -1));
  const at = (item) => rects[order.get(item.key)];
  return (
    <div ref={box} className="relative min-h-0 min-w-0 flex-1">
      {/* Not clipped unless it scrolls: while the panel slides over, the cards are still a little wider than the space. */}
      <div className={`absolute inset-0 ${crowded ? 'overflow-auto' : ''}`}>
        {rects.length > 0 && (
          <ul className="relative h-full w-full">
            {fixed.map((item) => <li key={item.key} className="meeting-cell absolute" style={at(item)}>{item.tile(Math.min(at(item).width, at(item).height) < 260)}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}
