import { useEffect, useRef, useState } from 'react';
import { getMeetingBoard } from '../lib/teamApi.js';
import { renderPage, savePdf } from '../lib/boardExport.js';
import { BOARD } from '../lib/whiteboard.js';

/** One saved page, painted as it was left. */
function Page({ items, number, title }) {
  const canvas = useRef(null);
  useEffect(() => {
    renderPage(items).then((page) => canvas.current?.getContext('2d').drawImage(page, 0, 0));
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
  const name = `${title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'meeting'}-board.pdf`;
  return (
    <>
      {pages.length > 0 && <button type="button" onClick={() => savePdf(pages.map((p) => p.items), name).catch(() => setError('The PDF could not be made.'))} className="mb-3 text-[12.5px] font-semibold text-accent hover:text-accent-dark">Download all pages (PDF)</button>}
      <ul className="grid gap-4 md:grid-cols-2">
        {pages.map((p) => <Page key={p.page} items={p.items} number={p.page + 1} title={title} />)}
      </ul>
    </>
  );
}
