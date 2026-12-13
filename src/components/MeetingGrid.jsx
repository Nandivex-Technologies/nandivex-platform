import { useEffect, useRef, useState } from 'react';

const GAP = 12;

/** The tile size that gives everyone the most room, for this many people in this space. */
export function fit(count, width, height) {
  if (!count || !width || !height) return { w: 0, h: 0 };
  if (count === 1) return { w: width, h: height };
  const widest = 16 / 9;
  const narrowest = width < 640 ? 3 / 4 : 1;
  let best = { w: 0, h: 0 };
  for (let cols = 1; cols <= count; cols += 1) {
    const rows = Math.ceil(count / cols);
    const cellW = (width - GAP * (cols - 1)) / cols;
    const cellH = (height - GAP * (rows - 1)) / rows;
    const w = Math.min(cellW, cellH * widest);
    const h = Math.min(cellH, w / narrowest);
    if (w * h > best.w * best.h) best = { w: Math.floor(w), h: Math.floor(h) };
  }
  // A very full room scrolls instead of shrinking faces to dots.
  return { w: Math.max(best.w, 120), h: Math.max(best.h, 90), crowded: best.w < 120 || best.h < 90 };
}

/** Everyone in equal tiles, resized as people come and go; an incomplete last row is centred. */
export default function MeetingGrid({ items }) {
  const box = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const { w, h, crowded } = fit(items.length, size.width, size.height);
  // The space is measured on a box that never scrolls. A scroll bar that came and went used to change the measure,
  // which changed the tiles, which brought the bar back: the cards shook while the side panel slid.
  return (
    <div ref={box} className="relative min-h-0 min-w-0 flex-1">
      <div className={`absolute inset-0 ${crowded ? 'overflow-auto' : 'overflow-hidden'}`}>
        <ul className="flex min-h-full flex-wrap content-center justify-center" style={{ gap: GAP }}>
          {items.map((item) => <li key={item.key} className="meeting-cell" style={{ width: w, height: h }}>{item.tile(Math.min(w, h) < 260)}</li>)}
        </ul>
      </div>
    </div>
  );
}
