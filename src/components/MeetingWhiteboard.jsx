import { useEffect, useRef, useState } from 'react';
import Icon from './meetingIcons.jsx';
import { BOARD, MAX_IMAGE_CHARS, boxOf, drawItem, hits } from '../lib/whiteboard.js';

const TOOLS = [['move', 'move', 'Cursor: drag to move, double-click text to edit'], ['pen', 'pen', 'Pen'], ['line', 'line', 'Line'], ['arrow', 'arrow', 'Arrow'], ['rect', 'rect', 'Box'], ['ellipse', 'ellipse', 'Circle'], ['text', 'text', 'Text'], ['note', 'note', 'Sticky note'], ['table', 'table', 'Table: drag to size it, click a cell to write'], ['erase', 'eraser', 'Eraser']];
const NOTE_COLORS = [['#fde68a', 'Yellow'], ['#fbcfe8', 'Pink'], ['#bfdbfe', 'Blue'], ['#bbf7d0', 'Green']];
const NOTE = [260, 200];
const TABLE = [640, 320];
const MAX_PICTURES = 5;
const isBox = (item) => item.type === 'note' || item.type === 'table' || item.type === 'image';

/** A picture made small enough to hand to everyone in the meeting. */
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const out = document.createElement('canvas');
  for (let side = 1280; side >= 480; side -= 200) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    out.width = Math.max(1, Math.round(bitmap.width * scale));
    out.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(bitmap, 0, 0, out.width, out.height);
    const src = out.toDataURL('image/jpeg', 0.82);
    if (src.length <= MAX_IMAGE_CHARS) return { src, width: out.width, height: out.height };
  }
  throw new Error('too big');
}
const COLORS = [['#16121f', 'Black'], ['#dc2626', 'Red'], ['#2563eb', 'Blue'], ['#16a34a', 'Green'], ['#ea580c', 'Orange'], ['#7c3aed', 'Purple']];
const WIDTHS = [[4, 'Thin'], [8, 'Medium'], [16, 'Thick']];
const SEND_EVERY_MS = 80;

const button = (on) => `grid h-9 w-9 flex-none place-items-center rounded-full transition ${on ? 'bg-accent text-white' : 'text-ink hover:bg-tint hover:text-accent'}`;
const divider = <span aria-hidden="true" className="mx-1 h-6 w-px flex-none bg-muted/30" />;

/** Whether a CSS media query holds right now. */
function useMedia(query) {
  const [holds, setHolds] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const check = () => setHolds(list.matches);
    list.addEventListener('change', check);
    check();
    return () => list.removeEventListener('change', check);
  }, [query]);
  return holds;
}

/** `shot` is a picture chosen outside the board (a phone's screenshot), put on as soon as the pen is in hand. */
export default function MeetingWhiteboard({ board, canTake, canClose, onAway, shot, onShot }) {
  // A phone's board would be tiny inside the meeting, so there it takes the whole screen. Held upright, it is drawn
  // turned a quarter, which gives the wide board the long side of the phone.
  const full = useMedia('(max-width: 639px), (max-height: 500px)');
  const upright = useMedia('(orientation: portrait)');
  const turned = full && upright;
  const [palette, setPalette] = useState(false); // the colours, opened over the full screen board
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState(COLORS[0][0]);
  const [width, setWidth] = useState(WIDTHS[1][0]);
  const [writing, setWriting] = useState(null); // { id, kind: 'text' | 'note' | 'cell', at, box, cell, text, color, width, existing }
  const [noteColor, setNoteColor] = useState(NOTE_COLORS[0][0]);
  const [grid, setGrid] = useState([3, 3]); // rows, columns of the next table
  const [picked, setPicked] = useState(null); // the thing under the cursor tool, which Delete removes
  const [problem, setProblem] = useState('');
  const [loaded, setLoaded] = useState(0); // counts pictures that finished loading
  const file = useRef(null);
  const drag = useRef(null);
  const [asking, setAsking] = useState(false);
  const canvas = useRef(null);
  const stroke = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const area = useRef(null);

  // On a wide screen the board takes all the room. On a tall one (a phone) it keeps its shape, so nothing is squashed.
  useEffect(() => {
    const fit = () => {
      const box = area.current;
      if (!box) return;
      const { clientWidth: w, clientHeight: h } = box;
      const scale = Math.min(w / BOARD.width, h / BOARD.height);
      const wide = full || (w / h >= 1.4 && w / h <= 3);
      setSize(wide ? { width: w, height: h } : { width: Math.floor(BOARD.width * scale), height: Math.floor(BOARD.height * scale) });
    };
    const watch = new ResizeObserver(fit);
    watch.observe(area.current);
    fit();
    return () => watch.disconnect();
  }, [full]);

  useEffect(() => {
    const ctx = canvas.current.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.current.width = Math.max(1, Math.round(size.width * dpr));
    canvas.current.height = Math.max(1, Math.round(size.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sx = size.width / BOARD.width;
    const sy = size.height / BOARD.height;
    const redraw = () => setLoaded((n) => n + 1);
    for (let item of board.items.values()) {
      if (item.page !== board.page) continue;
      // The words being typed are not painted under the box they are typed in.
      if (item.id === writing?.id) {
        if (writing.kind === 'text') continue;
        item = writing.kind === 'note' ? { ...item, text: '' } : { ...item, cells: item.cells.map((c, i) => (i === writing.cell ? '' : c)) };
      }
      drawItem(ctx, item, sx, sy, redraw);
    }
    const chosen = board.mine && board.items.get(picked);
    if (chosen && chosen.page === board.page && isBox(chosen)) {
      const { x, y, w, h } = boxOf(chosen, sx, sy);
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = '#7c3aed';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.fillRect(x + w - 7, y + h - 7, 14, 14);
      ctx.restore();
    }
  }, [board.version, board.page, board.mine, size, writing?.id, writing?.cell, picked, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Whatever was half done is dropped when the pen or the page goes elsewhere.
  useEffect(() => { stroke.current = null; drag.current = null; setWriting(null); setAsking(false); setPicked(null); setProblem(''); }, [board.mine, board.page]);

  const at = (e) => {
    const r = canvas.current.getBoundingClientRect();
    // Turned a quarter, the board's left edge is at the top of the screen and its top edge on the right.
    const [x, y] = turned ? [(e.clientY - r.top) / r.height, (r.right - e.clientX) / r.width] : [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    return [Math.round(x * BOARD.width), Math.round(y * BOARD.height)];
  };

  // A new box left empty simply goes away; emptying an old text removes it (a note or table stays).
  function write() {
    if (!writing) return;
    const text = writing.text.trim();
    const old = board.items.get(writing.id);
    if (writing.kind === 'cell') {
      if (old && text !== (old.cells[writing.cell] ?? '')) {
        const cells = Array.from({ length: old.rows * old.cols }, (_, i) => (i === writing.cell ? text : old.cells[i] ?? ''));
        board.remember(writing.id);
        board.draw({ ...old, cells });
      }
    } else if (writing.existing && !text && writing.kind === 'text') board.remove(writing.id);
    else if (writing.existing) {
      if (old && text !== old.text) { board.remember(writing.id); board.draw({ ...old, text }); }
    } else if (text) {
      const points = writing.kind === 'note' ? [writing.at, [writing.at[0] + NOTE[0], writing.at[1] + NOTE[1]]] : [writing.at];
      board.draw({ id: writing.id, page: board.page, type: writing.kind, color: writing.color, width: writing.width, points, text });
    }
    setWriting(null);
  }

  /** The top-most thing under the pointer. */
  function found(e) {
    const point = at(e);
    const sx = size.width / BOARD.width;
    const sy = size.height / BOARD.height;
    const ctx = canvas.current.getContext('2d');
    return [...board.items.values()].reverse().find((item) => item.page === board.page && hits(ctx, item, [point[0] * sx, point[1] * sy], sx, sy));
  }

  /** Opens what was pointed at for typing: a text, a note, or one cell of a table. */
  function rewrite(item, point) {
    const common = { id: item.id, color: item.color, width: item.width, existing: true };
    if (item.type === 'text') setWriting({ ...common, kind: 'text', at: item.points[0], text: item.text });
    if (item.type !== 'note' && item.type !== 'table') return;
    const { x, y, w, h } = boxOf(item, 1, 1);
    if (item.type === 'note') { setWriting({ ...common, kind: 'note', at: [x, y], box: [w, h], text: item.text }); return; }
    const col = Math.min(item.cols - 1, Math.max(0, Math.floor(((point[0] - x) / w) * item.cols)));
    const row = Math.min(item.rows - 1, Math.max(0, Math.floor(((point[1] - y) / h) * item.rows)));
    const cell = row * item.cols + col;
    setWriting({ ...common, kind: 'cell', cell, at: [x + (col * w) / item.cols, y + (row * h) / item.rows], box: [w / item.cols, h / item.rows], text: item.cells[cell] ?? '' });
  }

  async function addPicture(chosen) {
    if (!chosen || !board.mine) return;
    setProblem('');
    if ([...board.items.values()].filter((i) => i.page === board.page && i.type === 'image').length >= MAX_PICTURES) {
      setProblem(`A page holds ${MAX_PICTURES} pictures. Use a new page.`);
      return;
    }
    try {
      const { src, width: w, height: h } = await shrink(chosen);
      // In the middle, taking up to about two thirds of the board.
      const scale = Math.min((BOARD.width * 0.65) / w, (BOARD.height * 0.7) / h, 1.5);
      const box = [Math.round(w * scale), Math.round(h * scale)];
      const from = [Math.round((BOARD.width - box[0]) / 2), Math.round((BOARD.height - box[1]) / 2)];
      const id = crypto.randomUUID();
      write();
      board.draw({ id, page: board.page, type: 'image', color: '#000000', width: 0, points: [from, [from[0] + box[0], from[1] + box[1]]], src });
      setTool('move');
      setPicked(id);
    } catch {
      setProblem('That picture could not be added.');
    }
  }

  const remove = (id) => { board.remove(id); setPicked(null); };

  // A turned page slides in from the side it was turned to, also for those who are only watching.
  const lastPage = useRef(board.page);
  useEffect(() => {
    const was = lastPage.current;
    lastPage.current = board.page;
    if (was === board.page || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    canvas.current.animate([{ transform: `translateX(${board.page > was ? 22 : -22}%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, [board.page]);

  useEffect(() => {
    if (!shot || !board.mine) return;
    addPicture(shot);
    onShot();
  }, [shot, board.mine]); // eslint-disable-line react-hooks/exhaustive-deps

  // A screenshot can be pasted straight on to the board, and Delete removes what is picked.
  const keys = useRef({});
  keys.current = { addPicture, remove, picked, mine: board.mine };
  useEffect(() => {
    const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
    const paste = (e) => {
      const image = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (!image || typing(e) || !keys.current.mine) return;
      e.preventDefault();
      keys.current.addPicture(image);
    };
    const press = (e) => { if ((e.key === 'Delete' || e.key === 'Backspace') && keys.current.picked && !typing(e)) { e.preventDefault(); keys.current.remove(keys.current.picked); } };
    window.addEventListener('paste', paste);
    window.addEventListener('keydown', press);
    return () => { window.removeEventListener('paste', paste); window.removeEventListener('keydown', press); };
  }, []);

  function down(e) {
    if (!board.mine || e.button > 0) return;
    e.preventDefault();
    if (tool === 'text') {
      // A filled box is kept first; an empty one just moves to the new place.
      if (writing?.text.trim()) { write(); return; }
      const item = found(e);
      if (item?.type === 'text') rewrite(item);
      else { if (writing) write(); setWriting({ id: crypto.randomUUID(), kind: 'text', at: at(e), text: '', color, width }); }
      return;
    }
    // Pointing at a note or table that is there writes in it instead of making another.
    if (tool === 'note' || tool === 'table') {
      if (writing) { write(); return; }
      const item = found(e);
      if (item?.type === tool) { rewrite(item, at(e)); return; }
      if (tool === 'note') {
        const [x, y] = at(e);
        const from = [Math.max(0, Math.min(BOARD.width - NOTE[0], x)), Math.max(0, Math.min(BOARD.height - NOTE[1], y))];
        setWriting({ id: crypto.randomUUID(), kind: 'note', at: from, box: NOTE, text: '', color: noteColor, width });
        return;
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === 'move') {
      write();
      const point = at(e);
      const sx = size.width / BOARD.width;
      const sy = size.height / BOARD.height;
      // The corner of what is picked resizes it.
      const chosen = board.items.get(picked);
      const corner = chosen && isBox(chosen) && boxOf(chosen, sx, sy);
      const resize = !!corner && Math.hypot(point[0] * sx - corner.x - corner.w, point[1] * sy - corner.y - corner.h) <= 18;
      const item = resize ? chosen : found(e);
      setPicked(item?.id ?? null);
      if (item) drag.current = { item, resize, from: point, moved: false, sent: 0 };
      return;
    }
    if (tool === 'table') {
      stroke.current = { id: crypto.randomUUID(), page: board.page, type: 'table', color, width, rows: grid[0], cols: grid[1], cells: [], points: [at(e), at(e)] };
      return;
    }
    stroke.current = { id: crypto.randomUUID(), page: board.page, type: tool, color, width: tool === 'erase' ? width * 5 : width, points: [at(e)], sent: Date.now() };
    const { sent: _, ...item } = stroke.current;
    board.draw(item);
  }

  function drop(e, done) {
    const d = drag.current;
    const [x, y] = at(e);
    const by = [x - d.from[0], y - d.from[1]];
    // A plain click is not a move.
    if (!d.moved && Math.hypot(...by) < 6) { if (done) drag.current = null; return; }
    if (!d.moved) { board.remember(d.item.id); d.moved = true; }
    const share = done || Date.now() - d.sent >= SEND_EVERY_MS;
    if (share) d.sent = Date.now();
    if (d.resize) {
      const [[x1, y1], [x2, y2]] = d.item.points;
      let w = Math.max(80, x2 - x1 + by[0]);
      let h = Math.max(60, y2 - y1 + by[1]);
      // A picture keeps its shape.
      if (d.item.type === 'image') { const grow = Math.max(w / (x2 - x1), h / (y2 - y1)); w = Math.round((x2 - x1) * grow); h = Math.round((y2 - y1) * grow); }
      board.shift(d.item.id, [[x1, y1], [x1 + w, y1 + h]], share);
    } else {
      // Pictures stay under what was drawn on them; everything else comes to the top.
      board.shift(d.item.id, d.item.points.map(([px, py]) => [px + by[0], py + by[1]]), share, d.item.type !== 'image');
    }
    if (done) drag.current = null;
  }

  function move(e, done) {
    if (drag.current) { drop(e, done); return; }
    const s = stroke.current;
    if (!s) return;
    const point = at(e);
    if (s.type === 'table') {
      // The table is put down when the pointer lifts: a plain click gives the usual size.
      if (!done) { s.points = [s.points[0], point]; return; }
      const [x1, y1] = s.points[0];
      const [x2, y2] = point;
      const small = Math.abs(x2 - x1) < 80 || Math.abs(y2 - y1) < 60;
      board.draw({ ...s, points: small ? [[x1, y1], [x1 + TABLE[0], y1 + TABLE[1]]] : [[Math.min(x1, x2), Math.min(y1, y2)], [Math.max(x1, x2), Math.max(y1, y2)]] });
      stroke.current = null;
      return;
    }
    if (s.type === 'pen' || s.type === 'erase') { if (s.points.length < 5999) s.points = [...s.points, point]; }
    else s.points = [s.points[0], point];
    const share = done || Date.now() - s.sent >= SEND_EVERY_MS;
    if (share) s.sent = Date.now();
    const { sent: _, ...item } = s;
    board.draw(item, share);
    if (done) stroke.current = null;
  }

  function download() {
    const out = document.createElement('canvas');
    out.width = canvas.current.width;
    out.height = canvas.current.height;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.scale(out.width / BOARD.width, out.height / BOARD.height);
    // Drawn afresh, so that the dashed frame of what is picked is not part of the picture.
    const page = document.createElement('canvas');
    page.width = BOARD.width;
    page.height = BOARD.height;
    for (const item of board.items.values()) if (item.page === board.page) drawItem(page.getContext('2d'), item);
    ctx.drawImage(page, 0, 0);
    const link = document.createElement('a');
    link.href = out.toDataURL('image/png');
    link.download = `whiteboard-page-${board.page + 1}.png`;
    link.click();
  }

  // The drawing tools: in the toolbar on a wide screen, down the side of a phone.
  const toolButtons = (
    <>
      {TOOLS.map(([value, icon, label]) => (
        <button key={value} type="button" onClick={() => { write(); setPicked(null); setTool(value); }} aria-pressed={tool === value} aria-label={label} title={label} className={button(tool === value)}><Icon name={icon} size={18} /></button>
      ))}
      <button type="button" onClick={() => file.current.click()} aria-label="Add a picture" title="Add a picture or screenshot (or paste it with Ctrl+V)" className={button(false)}><Icon name="image" size={18} /></button>
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { addPicture(e.target.files[0]); e.target.value = ''; }} />
    </>
  );
  const done = <button type="button" onClick={() => { write(); board.release(); }} title="Let someone else use the board" className="rounded-full border border-accent px-3 py-1.5 text-[12px] font-semibold text-accent hover:bg-tint">Done</button>;
  const pageTools = (
    <div className="flex flex-none items-center gap-1">
        {board.mine && <button type="button" onClick={() => { write(); board.turn(board.page - 1); }} disabled={board.page === 0} aria-label="Previous page" title="Previous page" className={`${button(false)} disabled:opacity-30`}><Icon name="back" size={16} /></button>}
        <span className="whitespace-nowrap px-1 text-[12.5px] font-semibold tabular-nums">{full ? `${board.page + 1}/${board.pages}` : `Page ${board.page + 1} of ${board.pages}`}</span>
        {board.mine && (
          <>
            <button type="button" onClick={() => { write(); board.turn(board.page + 1); }} disabled={board.page >= board.pages - 1} aria-label="Next page" title="Next page" className={`${button(false)} rotate-180 disabled:opacity-30`}><Icon name="back" size={16} /></button>
            <button type="button" onClick={() => { write(); board.addPage(); }} disabled={!board.mayAddPage} aria-label="New page" title="New page" className={`${button(false)} text-lg font-semibold disabled:opacity-30`}>+</button>
          </>
        )}
        {divider}
        <button type="button" onClick={download} aria-label="Save this page as a picture" title="Save this page as a picture" className={button(false)}><Icon name="download" size={18} /></button>
        {canClose && <button type="button" onClick={board.close} aria-label="Close the whiteboard for everyone" title="Close for everyone" className={button(false)}><Icon name="close" size={18} /></button>}
    </div>
  );

  const sx = size.width / BOARD.width;
  const sy = size.height / BOARD.height;
  return (
    <section aria-label="Whiteboard" className={`flex min-h-0 min-w-0 overflow-hidden bg-soft ${full ? 'board-full fixed z-[60]' : 'flex-1 flex-col rounded-2xl border border-line'}`}
      style={turned ? { top: 0, left: '100vw', width: '100dvh', height: '100vw', transform: 'rotate(90deg)', transformOrigin: '0 0' } : full ? { inset: 0 } : undefined}>
      <div className={`flex flex-none items-center gap-1 border-b border-line bg-surface px-2 py-1.5 ${full ? 'board-row' : 'flex-wrap justify-center'}`}>
        {full && <button type="button" onClick={() => { write(); onAway(); }} aria-label="Back to the meeting" title="Back to the meeting" className={button(false)}><Icon name="back" size={16} /></button>}
        <p role="status" className={`${full && board.mine ? 'sr-only ' : ''}mr-1 flex min-w-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold ${board.holder ? 'bg-tint text-accent-dark' : 'text-muted'}`}>
          <Icon name="pen" size={13} />
          <span className="truncate">{!board.holder ? 'The board is free' : board.mine ? `${board.holderName} (you) is using the board` : `${board.holderName} is using the board`}</span>
        </p>
        {board.mine ? (
          <>
            {!full && toolButtons}
            {!full && divider}
            {full && (
              <button type="button" onClick={() => setPalette((v) => !v)} aria-expanded={palette} aria-label="Colour" title="Colour" className={button(false)}>
                <span className="h-5 w-5 rounded-full ring-1 ring-line" style={{ background: tool === 'note' ? noteColor : color }} />
              </button>
            )}
            {!full && (tool === 'note' ? NOTE_COLORS : COLORS).map(([value, label]) => {
              const on = (tool === 'note' ? noteColor : color) === value;
              return (
                <button key={value} type="button" onClick={() => (tool === 'note' ? setNoteColor(value) : setColor(value))} aria-pressed={on} aria-label={label} title={label}
                  className={`h-6 w-6 flex-none rounded-full border-2 border-surface transition ${on ? 'ring-2 ring-accent' : 'ring-1 ring-line'}`} style={{ background: value }} />
              );
            })}
            {tool === 'table' && ['Rows', 'Columns'].map((name, i) => (
              <label key={name} className="ml-1 flex items-center gap-1 text-[12px] font-semibold text-muted">
                {name}
                <select value={grid[i]} onChange={(e) => setGrid(i ? [grid[0], Number(e.target.value)] : [Number(e.target.value), grid[1]])} className="rounded-lg border border-line bg-surface px-1.5 py-1 text-ink">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
            ))}
            {divider}
            <div className="flex flex-none items-center gap-1">
            {full && (
              <button type="button" onClick={() => setWidth(WIDTHS[(WIDTHS.findIndex(([v]) => v === width) + 1) % WIDTHS.length][0])} aria-label="Line thickness" title="Line thickness" className={button(false)}>
                <span className="rounded-full bg-ink" style={{ width, height: width }} />
              </button>
            )}
            {!full && WIDTHS.map(([value, label]) => (
              <button key={value} type="button" onClick={() => setWidth(value)} aria-pressed={width === value} aria-label={label} title={label}
                className={`grid h-9 w-9 flex-none place-items-center rounded-full ${width === value ? 'bg-tint' : 'hover:bg-tint'}`}><span className="rounded-full bg-ink" style={{ width: value, height: value }} /></button>
            ))}
            </div>
            {divider}
            <div className="flex flex-none items-center gap-1">
            {picked && board.items.has(picked) && <button type="button" onClick={() => remove(picked)} className="rounded-full bg-red-600 px-3 py-1.5 text-[12px] font-semibold text-white">Delete this</button>}
            <button type="button" onClick={board.undo} aria-label="Undo my last" title="Undo my last" className={button(false)}><Icon name="undo" size={18} /></button>
            {!asking && <button type="button" onClick={() => setAsking(true)} aria-label="Clear this page" title="Clear this page" className={button(false)}><Icon name="trash" size={18} /></button>}
            {asking && (
              <>
                <button type="button" onClick={() => { board.clear(); setAsking(false); }} className="rounded-full bg-red-600 px-3 py-1.5 text-[12px] font-semibold text-white">Clear this page</button>
                <button type="button" onClick={() => setAsking(false)} className="rounded-full px-2 py-1.5 text-[12px] font-semibold text-muted">Keep</button>
              </>
            )}
            {done}
            </div>
          </>
        ) : (
          <>
            {!board.holder && <button type="button" onClick={board.take} className="rounded-full bg-accent px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark">Use the board</button>}
            {board.holder && canTake && <button type="button" onClick={board.take} className="rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold text-accent hover:border-accent">Take over</button>}
          </>
        )}
        {divider}
        {pageTools}
      </div>
      {full && palette && board.mine && (
        <div role="menu" aria-label="Colours" className="absolute left-1/2 top-12 z-10 flex -translate-x-1/2 gap-3 rounded-full border border-line bg-surface px-4 py-2 shadow-lift">
          {(tool === 'note' ? NOTE_COLORS : COLORS).map(([value, label]) => (
            <button key={value} type="button" role="menuitem" onClick={() => { (tool === 'note' ? setNoteColor : setColor)(value); setPalette(false); }} aria-label={label}
              className={`h-8 w-8 rounded-full border-2 border-surface ${(tool === 'note' ? noteColor : color) === value ? 'ring-2 ring-accent' : 'ring-1 ring-line'}`} style={{ background: value }} />
          ))}
        </div>
      )}
      <div className={full ? 'contents' : 'flex min-h-0 min-w-0 flex-1'}>
      {full && board.mine && <div className="board-col">{toolButtons}</div>}
      <div ref={area} className={`relative min-h-0 min-w-0 flex-1 ${full ? 'board-area' : 'm-1.5'}`}>
        <div className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden bg-white ${full ? '' : 'rounded-xl shadow-card'}`} style={size}>
          <canvas ref={canvas} onPointerDown={down} onPointerMove={(e) => move(e)} onPointerUp={(e) => move(e, true)} onPointerCancel={(e) => move(e, true)}
            onDoubleClick={(e) => { const item = board.mine && tool === 'move' && found(e); if (item) rewrite(item, at(e)); }}
            className={`h-full w-full ${!board.mine ? 'cursor-default' : tool === 'text' || tool === 'note' ? 'touch-none cursor-text' : tool === 'move' ? 'touch-none cursor-default' : 'touch-none cursor-crosshair'}`} />
          {problem && <p role="alert" className="absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-red-600 px-3 py-1.5 text-[12px] font-semibold text-white">{problem}</p>}
          {writing && writing.kind !== 'text' && (
            <textarea key={writing.id + (writing.cell ?? '')} autoFocus value={writing.text} maxLength={writing.kind === 'cell' ? 200 : 600} aria-label={writing.kind === 'cell' ? 'Text in this cell' : 'Text on this note'} placeholder={writing.kind === 'cell' ? '' : 'Type here'}
              onChange={(e) => setWriting({ ...writing, text: e.target.value })} onBlur={write}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); write(); } if (e.key === 'Escape') setWriting(null); }}
              className="absolute resize-none overflow-hidden border-2 border-accent font-semibold leading-tight text-ink outline-none"
              style={{ left: writing.at[0] * sx, top: writing.at[1] * sy, width: writing.box[0] * sx, height: writing.box[1] * sy, padding: (writing.kind === 'cell' ? 6 : 14) * Math.min(sx, sy), fontSize: Math.max(12, (writing.kind === 'cell' ? 26 : 30) * Math.min(sx, sy)), background: writing.kind === 'cell' ? '#fff' : writing.color }} />
          )}
          {writing?.kind === 'text' && (
            <input autoFocus value={writing.text} maxLength={300} aria-label="Text on the board" placeholder="Type, then Enter" onChange={(e) => setWriting({ ...writing, text: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') write(); if (e.key === 'Escape') setWriting(null); }} onBlur={write}
              className="absolute min-w-[12rem] max-w-full border-b-2 border-accent bg-transparent font-semibold leading-tight outline-none placeholder:font-normal placeholder:text-muted/60"
              style={{ left: writing.at[0] * sx, top: writing.at[1] * sy, color: writing.color, fontSize: Math.max(12, (22 + writing.width * 3) * Math.min(sx, sy)) }} />
          )}
        </div>
      </div>
      </div>
    </section>
  );
}
