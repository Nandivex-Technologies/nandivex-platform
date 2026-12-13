import { useEffect, useRef, useState } from 'react';
import { getMeetingBoard } from '../lib/teamApi.js';
import { BOARD, drawItem } from '../lib/whiteboard.js';

/** One saved page, painted as it was left. */
function Page({ items, number, title }) {
  const canvas = useRef(null);
  useEffect(() => {
    const draw = () => {
      if (!canvas.current) return;
      // Drawn on a clear layer first, so that the eraser rubs out ink and not the white paper.
      const layer = document.createElement('canvas');
      layer.width = BOARD.width;
      layer.height = BOARD.height;
      for (const item of items) drawItem(layer.getContext('2d'), item, 1, 1, draw);
      const ctx = canvas.current.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, BOARD.width, BOARD.height);
      ctx.drawImage(layer, 0, 0);
    };
    draw();
  }, [items]);
  function download() {
    const link = document.createElement('a');
    link.href = canvas.current.toDataURL('image/png');
    link.download = `${title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'meeting'}-board-page-${number}.png`;
    link.click();
  }
  return (
    <li>
      <canvas ref={canvas} width={BOARD.width} height={BOARD.height} aria-label={`Whiteboard page ${number}`} role="img" className="w-full rounded-lg border border-line bg-white" />
      <div className="mt-1 flex items-center justify-between gap-3 text-[12px]">
        <span className="text-muted">Page {number}</span>
        <button type="button" onClick={download} className="font-semibold text-accent hover:text-accent-dark">Download</button>
      </div>
    </li>
  );
}

/** The meeting's whiteboard, fetched when its tab is opened. */
export default function MeetingBoardLog({ meetingId, title }) {
  const [pages, setPages] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getMeetingBoard(meetingId).then(setPages).catch((e) => setError(e.message)); }, [meetingId]);
  if (error) return <p role="alert" className="text-[13px] text-red-600">{error}</p>;
  if (!pages) return <p className="text-[13px] text-muted">Loading…</p>;
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {pages.map((p) => <Page key={p.page} items={p.items} number={p.page + 1} title={title} />)}
    </ul>
  );
}
