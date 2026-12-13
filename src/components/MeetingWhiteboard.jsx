import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Icon from './meetingIcons.jsx';
import { BINDABLE, BOARD, MAX_IMAGE_CHARS, SHAPES, boundsOf, boxOf, STYLES, drawItem, fontFamily, fontOf, fontWeight, hits, resolve, textSize } from '../lib/whiteboard.js';
import { renderPage, saveFile, savePdf } from '../lib/boardExport.js';
import BoardToolbar, { BoardContextBar, TOOLS } from './BoardToolbar.jsx';
import { snapShape } from '../lib/shapeSnap.js';
import { cursorFor, handlesOf, resized } from '../lib/boardResize.js';

// What the others read beside the pen holder's pointer.
const DOING = { move: 'moving', pen: 'drawing', pencil: 'drawing', mark: 'highlighting', erase: 'erasing', line: 'drawing a line', arrow: 'drawing an arrow', rect: 'drawing a box', ellipse: 'drawing a circle', diamond: 'drawing a diamond', triangle: 'drawing a triangle', text: 'writing', note: 'writing a note', table: 'making a table', laser: 'pointing' };
const LASER_MS = 900;
const MAX_ZOOM = 4;
const within = (n, limit) => Math.max(-limit, Math.min(limit, n));
/** An arrow taken off what it was tied to. */
const untied = ({ from: _, to: __, ...item }) => item;
const HINT = 'Type, then Enter';
const MARKER = '#facc15'; // a black highlighter would only grey the words out
const NOTE_COLORS = [['#fde68a', 'Yellow'], ['#fbcfe8', 'Pink'], ['#bfdbfe', 'Blue'], ['#bbf7d0', 'Green']];
const NOTE = [260, 200];
const TABLE = [640, 320];
const MAX_PICTURES = 5;
const FORMAT = ['size', 'bold', 'italic', 'underline', 'strike', 'font'];
/** The formatting an item or a box being typed in carries, and nothing else. */
const formatOf = (from) => Object.fromEntries(FORMAT.filter((key) => from[key] !== undefined).map((key) => [key, from[key]]));
const BULLET = /^(•|\d+\.)\s*/;
const listOf = (text) => (/^•\s/.test(text) ? 'bullet' : /^\d+\.\s/.test(text) ? 'number' : null);
/** Whether there is nothing here but bullets or numbers. */
const blank = (text) => text.split('\n').every((line) => !line.replace(BULLET, '').trim());
const relist = (text, list, from = 1) => text.split('\n').map((line, i) => `${list === 'bullet' ? '• ' : list === 'number' ? `${from + i}. ` : ''}${line.replace(BULLET, '')}`).join('\n');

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
// The whole board, not zoomed.
const HOME = { zoom: 1, x: 0, y: 0 };

export default function MeetingWhiteboard({ board, canTake, canClose, onAway, shot, onShot }) {
  // A phone's board would be tiny inside the meeting, so there it takes the whole screen. Held upright, it is drawn
  // turned a quarter, which gives the wide board the long side of the phone.
  const full = useMedia('(max-width: 639px), (max-height: 500px)');
  const upright = useMedia('(orientation: portrait)');
  const turned = full && upright;
  const [palette, setPalette] = useState(false); // the colours, opened over the full screen board
  const [format, setFormat] = useState({ size: 32, bold: false, italic: false, underline: false, strike: false, font: 'sans', list: null }); // for the next words
  const field = useRef(null); // the box being typed in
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
  const [filled, setFilled] = useState(false); // shapes get a light fill
  const [auto, setAuto] = useState(true); // tidy up hand-drawn lines and shapes
  const [view, setView] = useState(HOME); // how close this person is looking, and where; theirs alone
  const [frame, setFrame] = useState({ width: 0, height: 0 }); // the room the page is seen through
  const pan = useRef(null);
  const trail = useRef([]); // where the laser has just been
  const laserTimer = useRef(null);
  const [laser, setLaser] = useState([]);
  const live = useSyncExternalStore(board.live.subscribe, board.live.read);
  // What the pen holder is doing, as the others see it.
  const theirs = !board.mine && board.holder && live.by === board.holder ? live : null;
  const draft = theirs?.draft?.item.page === board.page ? theirs.draft : null;

  // Every keystroke reaches the others, not only the finished words.
  useEffect(() => {
    const item = writing && draftOf(writing);
    board.presence({ draft: item ? { item, ...(writing.kind === 'cell' ? { cell: writing.cell } : {}) } : null });
  }, [writing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { board.presence({ tool }); }, [tool, board.mine]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(laserTimer.current), []);
  useEffect(() => { setView(HOME); }, [board.page]);
  // How far the page can be moved each way from the middle, at a given zoom.
  const reach = (zoom) => [Math.max(0, (size.width * zoom - frame.width) / 2), Math.max(0, (size.height * zoom - frame.height) / 2)];
  const [reachX, reachY] = reach(view.zoom);
  const offX = within(view.x, reachX);
  const offY = within(view.y, reachY);
  const movable = reachX > 0 || reachY > 0;

  /** A movement on the screen, in the board's own directions (a turned phone board is a quarter round). */
  const along = (dx, dy) => (turned ? [dy, -dx] : [dx, dy]);

  /** Looks closer or further, keeping what is at (px, py), measured from the middle, where it is. */
  function zoomBy(factor, px = 0, py = 0) {
    setView((v) => {
      const zoom = Math.max(1, Math.min(MAX_ZOOM, v.zoom * factor));
      const grown = zoom / v.zoom;
      const [was, now] = [reach(v.zoom), reach(zoom)];
      return {
        zoom,
        x: within(px - (px - within(v.x, was[0])) * grown, now[0]),
        y: within(py - (py - within(v.y, was[1])) * grown, now[1]),
      };
    });
  }
  const slide = (dx, dy) => setView((v) => {
    const [x, y] = reach(v.zoom);
    return { ...v, x: within(within(v.x, x) + dx, x), y: within(within(v.y, y) + dy, y) };
  });

  // Ctrl with the wheel (or a pinch on a touchpad) zooms; the wheel alone moves around once zoomed in.
  const wheel = useRef(null);
  wheel.current = (e) => {
    const zooming = e.ctrlKey || e.metaKey;
    if (!zooming && !movable) return;
    e.preventDefault();
    const r = area.current.getBoundingClientRect();
    if (zooming) zoomBy(Math.exp(within(-e.deltaY, 100) * 0.0035), ...along(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2));
    else slide(...along(-e.deltaX, -e.deltaY));
  };
  useEffect(() => {
    const box = area.current;
    const turn = (e) => wheel.current(e);
    box.addEventListener('wheel', turn, { passive: false });
    return () => box.removeEventListener('wheel', turn);
  }, []);

  // On a wide screen the board takes all the room. On a tall one (a phone) it keeps its shape, so nothing is squashed.
  useEffect(() => {
    const fit = () => {
      const box = area.current;
      if (!box) return;
      const { clientWidth: w, clientHeight: h } = box;
      const scale = Math.min(w / BOARD.width, h / BOARD.height);
      setFrame({ width: w, height: h });
      if (full || w / h >= 1.4) setSize({ width: w, height: h });
      else setSize({ width: Math.floor(BOARD.width * scale), height: Math.floor(BOARD.height * scale) });
    };
    const watch = new ResizeObserver(fit);
    watch.observe(area.current);
    fit();
    return () => watch.disconnect();
  }, [full]);

  useEffect(() => {
    const ctx = canvas.current.getContext('2d');
    // Sharper while zoomed in.
    const dpr = Math.min(3, (window.devicePixelRatio || 1) * view.zoom);
    canvas.current.width = Math.max(1, Math.round(size.width * dpr));
    canvas.current.height = Math.max(1, Math.round(size.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sx = size.width / BOARD.width;
    const sy = size.height / BOARD.height;
    const redraw = () => setLoaded((n) => n + 1);
    // What the pen holder is still typing takes the place of the saved item, with a caret at its end.
    let shown = [...board.items.values()];
    if (draft) {
      const caret = (words) => `${words ?? ''}▏`;
      const item = draft.item.type === 'table'
        ? { ...draft.item, cells: Array.from({ length: draft.item.rows * draft.item.cols }, (_, i) => (i === draft.cell ? caret(draft.item.cells[i]) : draft.item.cells[i] ?? '')) }
        : { ...draft.item, text: caret(draft.item.text) };
      shown = board.items.has(item.id) ? shown.map((other) => (other.id === item.id ? item : other)) : [...shown, item];
    }
    const byId = new Map(shown.map((item) => [item.id, item]));
    for (let item of shown) {
      if (item.page !== board.page) continue;
      // The words being typed are not painted under the box they are typed in.
      if (item.id === writing?.id) {
        if (writing.kind === 'text') continue;
        item = writing.kind === 'note' ? { ...item, text: '' } : { ...item, cells: item.cells.map((c, i) => (i === writing.cell ? '' : c)) };
      }
      drawItem(ctx, resolve(item, byId), sx, sy, redraw);
    }
    const chosen = board.mine && board.items.get(picked);
    if (chosen && chosen.page === board.page) {
      const { x, y, w, h } = boundsOf(ctx, resolve(chosen, board.items), sx, sy);
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = '#7c3aed';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff';
      for (const handle of handlesOf(resolve(chosen, board.items), { x, y, w, h }, sx, sy)) {
        ctx.fillRect(handle.x - 6, handle.y - 6, 12, 12);
        ctx.strokeRect(handle.x - 6, handle.y - 6, 12, 12);
      }
      ctx.restore();
    }
  }, [board.version, board.page, board.mine, size, writing?.id, writing?.cell, picked, loaded, draft, view.zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // Whatever was half done is dropped when the pen or the page goes elsewhere.
  useEffect(() => { stroke.current = null; drag.current = null; setWriting(null); setAsking(false); setPicked(null); setProblem(''); trail.current = []; setLaser([]); }, [board.mine, board.page]);

  const at = (e) => {
    const r = canvas.current.getBoundingClientRect();
    // Turned a quarter, the board's left edge is at the top of the screen and its top edge on the right.
    const [x, y] = turned ? [(e.clientY - r.top) / r.height, (r.right - e.clientX) / r.width] : [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    return [Math.round(x * BOARD.width), Math.round(y * BOARD.height)];
  };

  /** The item as it would be if the typing ended now. */
  function draftOf(w) {
    const old = board.items.get(w.id);
    if (w.kind === 'cell') {
      if (!old) return null;
      return { ...old, cells: Array.from({ length: old.rows * old.cols }, (_, i) => (i === w.cell ? w.text : old.cells[i] ?? '')) };
    }
    if (old) return { ...old, text: w.text, color: w.color, points: w.kind === 'text' ? [w.at] : old.points, ...formatOf(w) };
    const points = w.kind === 'note' ? [w.at, [w.at[0] + NOTE[0], w.at[1] + NOTE[1]]] : [w.at];
    return { id: w.id, page: board.page, type: w.kind, color: w.color, width: w.width, points, text: w.text, ...formatOf(w), ...(w.rule ? { rule: w.rule } : {}) };
  }

  /** With Shift held: lines keep to 45 degrees, shapes keep equal sides, as seen on this screen. */
  function snap(from, to, type) {
    const sx = size.width / BOARD.width;
    const sy = size.height / BOARD.height;
    const dx = (to[0] - from[0]) * sx;
    const dy = (to[1] - from[1]) * sy;
    if (type === 'line' || type === 'arrow') {
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const length = Math.hypot(dx, dy);
      return [Math.round(from[0] + (Math.cos(angle) * length) / sx), Math.round(from[1] + (Math.sin(angle) * length) / sy)];
    }
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return [Math.round(from[0] + ((Math.sign(dx) || 1) * side) / sx), Math.round(from[1] + ((Math.sign(dy) || 1) * side) / sy)];
  }

  /** The laser leaves a short trail that fades by itself. */
  function shine(next) {
    const now = Date.now();
    trail.current = [...trail.current.filter((p) => now - p[2] < LASER_MS).slice(-39), [...next, now]];
    const path = trail.current.map(([x, y]) => [x, y]);
    setLaser(path);
    board.presence({ laser: path });
    clearTimeout(laserTimer.current);
    laserTimer.current = setTimeout(() => { trail.current = []; setLaser([]); board.presence({ laser: null }); }, LASER_MS);
  }

  function copy(id) {
    const item = board.items.get(id);
    if (!item) return;
    if (item.type === 'image' && [...board.items.values()].filter((i) => i.page === board.page && i.type === 'image').length >= MAX_PICTURES) {
      setProblem(`A page holds ${MAX_PICTURES} pictures. Use a new page.`);
      return;
    }
    const next = { ...untied(resolve(item, board.items)), id: crypto.randomUUID(), points: resolve(item, board.items).points.map(([x, y]) => [x + 30, y + 30]) };
    board.draw(next);
    setTool('move');
    setPicked(next.id);
  }

  const raise = (id) => { const item = board.items.get(id); if (item) board.draw(item, true, true); };

  function nudge(id, dx, dy) {
    const item = board.items.get(id);
    if (!item) return;
    board.remember(id);
    const { points } = resolve(item, board.items);
    if (item.from || item.to) board.draw({ ...untied(item), points });
    board.shift(id, points.map(([x, y]) => [x + dx, y + dy]));
  }

  // A new box left empty simply goes away; emptying an old text removes it (a note or table stays).
  function write() {
    if (!writing) return;
    const text = writing.kind === 'text' && blank(writing.text) ? '' : writing.text.replace(/(\n(•|\d+\.)?[ \t]*)+$/, '').trimEnd();
    const old = board.items.get(writing.id);
    if (writing.kind === 'cell') {
      if (old && text !== (old.cells[writing.cell] ?? '')) {
        const cells = Array.from({ length: old.rows * old.cols }, (_, i) => (i === writing.cell ? text : old.cells[i] ?? ''));
        board.remember(writing.id);
        board.draw({ ...old, cells });
      }
    } else if (writing.existing && !text && writing.kind === 'text') board.remove(writing.id);
    else if (writing.existing) {
      const next = old && { ...draftOf(writing), text };
      if (next && JSON.stringify(next) !== JSON.stringify(old)) { board.remember(writing.id); board.draw(next); }
    } else if (text) {
      const points = writing.kind === 'note' ? [writing.at, [writing.at[0] + NOTE[0], writing.at[1] + NOTE[1]]] : [writing.at];
      board.draw({ id: writing.id, page: board.page, type: writing.kind, color: writing.color, width: writing.width, points, text, ...formatOf(writing), ...(writing.rule ? { rule: writing.rule } : {}) });
    }
    setWriting(null);
  }

  /** A new line of text, where the board was clicked. */
  function startText([x, y], extra) {
    const { list: _, ...look } = { ...format, ...extra };
    const list = extra?.list ?? null;
    setWriting({ id: crypto.randomUUID(), kind: 'text', at: [Math.max(0, Math.min(x, BOARD.width - 420)), Math.min(y, BOARD.height - Math.round((look.size ?? 32) * 1.4))], text: list ? relist('', list) : '', list, color, width, ...look });
  }

  /** What a box opened by clicking elsewhere takes over from the one being written. */
  function carried() {
    const w = writing;
    if (!w || w.kind !== 'text' || w.existing) return undefined;
    if (blank(w.text)) return { list: w.list }; // nothing typed yet: the box only moves
    const plain = STYLES.find((s) => s.id === 'normal');
    if (!(w.bold && w.size > plain.size)) return undefined;
    const look = { size: plain.size, bold: false };
    setFormat((f) => ({ ...f, ...look }));
    return look;
  }

  /** Enter keeps the words. In a list the writing carries on below. */
  function enter() {
    const w = writing;
    // Enter on an empty bullet ends the list and leaves the cursor where it is.
    if (w.list && !w.text.replace(BULLET, '').trim()) { setWriting({ ...w, list: null, text: '' }); return; }
    write();
    if (w.existing || !w.text.trim()) return;
    // After a title or heading the next words are ordinary ones again.
    const plain = STYLES.find((s) => s.id === 'normal');
    const look = w.bold && w.size > plain.size ? { size: plain.size, bold: false } : {};
    if (look.size) setFormat((f) => ({ ...f, ...look }));
    if (!(w.rule || w.list)) return;
    const lines = w.text.split('\n').length;
    const y = w.at[1] + Math.round(textSize(w, 1, 1).step) * lines;
    const number = Number.parseInt(w.text.split('\n').at(-1), 10) || lines;
    if (y + (w.rule ?? 40) <= BOARD.height) setWriting({ ...w, ...look, id: crypto.randomUUID(), at: [w.at[0], y], text: w.list ? relist('', w.list, number + 1) : '' });
  }

  /** What the formatting buttons act on: the words being typed, or the text or note picked with the cursor. */
  const typingWords = writing && writing.kind !== 'cell' ? writing : null;
  const chosenItem = board.mine && picked ? board.items.get(picked) : null;
  const chosenWords = !writing && chosenItem && (chosenItem.type === 'text' || chosenItem.type === 'note') ? chosenItem : null;
  const look = typingWords ?? (chosenWords ? { ...chosenWords, list: listOf(chosenWords.text) } : { ...format, color });
  const refocus = () => setTimeout(() => field.current?.focus(), 0);

  function restyle(patch) {
    if (!chosenWords) setFormat((f) => ({ ...f, ...patch }));
    if (typingWords) { setWriting({ ...typingWords, ...patch }); refocus(); }
    else if (chosenWords) { board.remember(chosenWords.id); board.draw({ ...chosenWords, ...patch }); }
    else if (tool !== 'note') { setPicked(null); setTool('text'); } // the next click on the board types like this
  }

  /** Font colour; a note keeps its paper and black ink. */
  function ink(value) {
    setColor(value);
    if (typingWords?.kind === 'text') { setWriting({ ...typingWords, color: value }); refocus(); }
    else if (chosenWords?.type === 'text') { board.remember(chosenWords.id); board.draw({ ...chosenWords, color: value }); }
  }

  /** The handle of the picked item under this point of the board, if there is one. */
  function handleAt([px, py]) {
    const chosen = board.items.get(picked);
    if (!chosen || chosen.page !== board.page) return null;
    const sx = size.width / BOARD.width;
    const sy = size.height / BOARD.height;
    const item = resolve(chosen, board.items);
    const box = boundsOf(canvas.current.getContext('2d'), item, sx, sy);
    return handlesOf(item, box, sx, sy).find((h) => Math.hypot(px * sx - h.x, py * sy - h.y) <= 14)?.id ?? null;
  }

  /** The top-most thing under the pointer. */
  function found(e) {
    const point = at(e);
    const sx = size.width / BOARD.width;
    const sy = size.height / BOARD.height;
    const ctx = canvas.current.getContext('2d');
    return [...board.items.values()].reverse().find((item) => item.page === board.page && hits(ctx, resolve(item, board.items), [point[0] * sx, point[1] * sy], sx, sy));
  }

  /** The id of what an arrow's end at this point would tie to. */
  function tieAt([px, py]) {
    const sx = size.width / BOARD.width;
    const sy = size.height / BOARD.height;
    const ctx = canvas.current.getContext('2d');
    return [...board.items.values()].reverse().find((item) => {
      if (item.page !== board.page || !BINDABLE.includes(item.type)) return false;
      const { x, y, w, h } = boundsOf(ctx, item, sx, sy);
      return px * sx >= x && px * sx <= x + w && py * sy >= y && py * sy <= y + h;
    })?.id;
  }

  /** Opens what was pointed at for typing: a text, a note, or one cell of a table. */
  function rewrite(item, point) {
    const common = { id: item.id, color: item.color, width: item.width, existing: true, ...formatOf(item), list: listOf(item.text ?? '') };
    if (item.type === 'text') setWriting({ ...common, kind: 'text', at: item.points[0], text: item.text, rule: item.rule });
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
  keys.current = {
    addPicture,
    mine: board.mine,
    // Ctrl+D and Ctrl+E belong to the microphone and camera, so the board leaves them alone.
    press: (e) => {
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (key === 'z') { if (e.shiftKey) board.redo(); else board.undo(); return true; }
        if (key === 'y') { board.redo(); return true; }
        return false;
      }
      if (e.altKey) return false;
      if (key === '0') { setView(HOME); return true; }
      if (picked && (e.key === 'Delete' || e.key === 'Backspace')) { remove(picked); return true; }
      if (picked && key === 'c') { copy(picked); return true; }
      if (picked && e.key.startsWith('Arrow')) {
        const far = e.shiftKey ? 30 : 5;
        nudge(picked, { ArrowLeft: -far, ArrowRight: far }[e.key] ?? 0, { ArrowUp: -far, ArrowDown: far }[e.key] ?? 0);
        return true;
      }
      const named = TOOLS.find(([, , short]) => short === key);
      if (!named) return false;
      write();
      setPicked(null);
      setTool(named[0]);
      return true;
    },
  };
  useEffect(() => {
    const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
    const paste = (e) => {
      const image = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (!image || typing(e) || !keys.current.mine) return;
      e.preventDefault();
      keys.current.addPicture(image);
    };
    const press = (e) => { if (keys.current.mine && !typing(e) && keys.current.press(e)) e.preventDefault(); };
    window.addEventListener('paste', paste);
    window.addEventListener('keydown', press);
    return () => { window.removeEventListener('paste', paste); window.removeEventListener('keydown', press); };
  }, []);

  /** Starts dragging the view itself. */
  function grab(e) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pan.current = [e.clientX, e.clientY];
  }

  function down(e) {
    // Zoomed in, those watching drag to look around; the pen holder uses the middle button.
    if (movable && (e.button === 1 || (!board.mine && e.button === 0))) { grab(e); return; }
    if (!board.mine || e.button > 0) return;
    e.preventDefault();
    if (tool === 'laser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      stroke.current = { type: 'laser' };
      shine(at(e));
      return;
    }
    if (tool === 'text') {
      // One click keeps what was being typed and carries on where it was clicked.
      const extra = carried();
      if (writing) write();
      const item = found(e);
      if (item?.type === 'text') rewrite(item);
      else startText(at(e), extra);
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
        const { list: _, ...words } = format;
        setWriting({ id: crypto.randomUUID(), kind: 'note', at: from, box: NOTE, text: '', color: noteColor, width, ...words, size: 30 });
        return;
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === 'move') {
      write();
      const point = at(e);
      // A handle of what is picked resizes it.
      const handle = handleAt(point);
      const item = handle ? board.items.get(picked) : found(e);
      setPicked(item?.id ?? null);
      if (!item && movable) grab(e);
      if (item) drag.current = { item, handle, from: point, moved: false, sent: 0 };
      return;
    }
    if (tool === 'table') {
      stroke.current = { id: crypto.randomUUID(), page: board.page, type: 'table', color, width, rows: grid[0], cols: grid[1], cells: [], points: [at(e), at(e)] };
      return;
    }
    stroke.current = { id: crypto.randomUUID(), page: board.page, type: tool, color: tool === 'mark' && color === COLORS[0][0] ? MARKER : color, width: width * ({ erase: 5, mark: 4 }[tool] ?? 1), points: [at(e)], sent: Date.now(), ...(filled && SHAPES.includes(tool) ? { fill: true } : {}), ...(tool === 'arrow' && tieAt(at(e)) ? { from: tieAt(at(e)) } : {}) };
    const { sent: _, ...item } = stroke.current;
    board.draw(item);
  }

  function drop(e, done) {
    const d = drag.current;
    const [x, y] = at(e);
    const by = [x - d.from[0], y - d.from[1]];
    // A plain click is not a move.
    if (!d.moved && Math.hypot(...by) < 6) { if (done) drag.current = null; return; }
    if (!d.moved) {
      board.remember(d.item.id);
      d.moved = true;
      // Dragging a tied arrow pulls it off what it held.
      if (d.item.from || d.item.to) { d.item = untied(resolve(d.item, board.items)); board.draw(d.item); }
    }
    const share = done || Date.now() - d.sent >= SEND_EVERY_MS;
    if (share) d.sent = Date.now();
    if (d.handle) board.shift(d.item.id, resized(d.item, d.handle, by, e.shiftKey), share);
    else {
      // Pictures stay under what was drawn on them; everything else comes to the top.
      board.shift(d.item.id, d.item.points.map(([px, py]) => [px + by[0], py + by[1]]), share, d.item.type !== 'image');
    }
    if (done) drag.current = null;
  }

  function move(e, done) {
    if (pan.current) {
      slide(...along(e.clientX - pan.current[0], e.clientY - pan.current[1]));
      pan.current = done ? null : [e.clientX, e.clientY];
      return;
    }
    board.presence({ at: at(e) });
    if (drag.current) { drop(e, done); return; }
    // Over a handle the pointer says which way it pulls.
    canvas.current.style.cursor = board.mine && tool === 'move' ? cursorFor(handleAt(at(e))) : '';
    const s = stroke.current;
    if (!s) return;
    let next = at(e);
    if (s.type === 'laser') {
      if (done) stroke.current = null;
      else shine(next);
      return;
    }
    if (e.shiftKey && !['pen', 'pencil', 'mark', 'erase'].includes(s.type)) next = snap(s.points[0], next, s.type);
    if (s.type === 'table') {
      // The table is put down when the pointer lifts: a plain click gives the usual size.
      if (!done) {
        s.points = [s.points[0], next];
        board.presence({ draft: { item: s } });
        return;
      }
      board.presence({ draft: null });
      const [x1, y1] = s.points[0];
      const [x2, y2] = next;
      const small = Math.abs(x2 - x1) < 80 || Math.abs(y2 - y1) < 60;
      board.draw({ ...s, points: small ? [[x1, y1], [x1 + TABLE[0], y1 + TABLE[1]]] : [[Math.min(x1, x2), Math.min(y1, y2)], [Math.max(x1, x2), Math.max(y1, y2)]] });
      stroke.current = null;
      return;
    }
    if (['pen', 'pencil', 'mark', 'erase'].includes(s.type)) { if (s.points.length < 5999) s.points = [...s.points, next]; }
    else s.points = [s.points[0], next];
    const share = done || Date.now() - s.sent >= SEND_EVERY_MS;
    if (share) s.sent = Date.now();
    if (s.type === 'arrow') {
      const to = tieAt(next);
      if (to && to !== s.from) s.to = to;
      else delete s.to;
    }
    let { sent: _, ...item } = s;
    // Once put down, the saved ends are the ones on the edges, should what it holds ever be missing.
    if (done) item = { ...item, points: resolve(item, board.items).points };
    const shape = done && auto && (s.type === 'pen' || s.type === 'pencil') && snapShape(s.points, size.width / BOARD.width, size.height / BOARD.height);
    if (shape) {
      // Two steps for undo: the first gives back the hand-drawn stroke, the second takes it away.
      board.draw(item, false);
      board.remember(item.id);
      board.draw({ ...item, ...shape, width: s.width, ...(filled && SHAPES.includes(shape.type) ? { fill: true } : {}) });
    } else board.draw(item, share);
    if (done) stroke.current = null;
  }

  const onPage = (n) => [...board.items.values()].filter((item) => item.page === n);

  async function download() {
    saveFile((await renderPage(onPage(board.page))).toDataURL('image/png'), `whiteboard-page-${board.page + 1}.png`);
  }

  async function downloadAll() {
    try { await savePdf(Array.from({ length: board.pages }, (_, n) => onPage(n)), 'whiteboard.pdf'); }
    catch { setProblem('The PDF could not be made.'); }
  }

  // The drawing tools down the side of a phone; a wide screen has them in the toolbar.
  const toolButtons = (
    <>
      {TOOLS.map(([value, icon, short, label]) => (
        <button key={value} type="button" onClick={() => { write(); setPicked(null); setTool(value); }} aria-pressed={tool === value} aria-label={label} title={`${label} (${short.toUpperCase()})`} className={button(tool === value)}><Icon name={icon} size={18} /></button>
      ))}
      <button type="button" onClick={() => setFilled((v) => !v)} aria-pressed={filled} aria-label="Fill shapes" title="Fill new shapes with a light colour" className={button(filled)}><Icon name="fill" size={18} /></button>
      <button type="button" onClick={() => setAuto((v) => !v)} aria-pressed={auto} aria-label="Auto shape" title="Make hand-drawn lines and shapes neat" className={button(auto)}><Icon name="auto" size={18} /></button>
      <button type="button" onClick={() => file.current.click()} aria-label="Add a picture" title="Insert a picture or screenshot (Ctrl+V)" className={button(false)}><Icon name="image" size={18} /></button>
    </>
  );
  const done = <button type="button" onClick={() => { write(); board.release(); }} title="Finish, so that someone else can use the board" className={full ? 'rounded-full border border-accent px-3 py-1.5 text-[12px] font-semibold text-accent hover:bg-tint' : 'h-9 flex-none rounded-full bg-accent px-5 text-[12.5px] font-semibold text-white shadow-card transition hover:bg-accent-dark'}>Done</button>;
  // On a wide screen related buttons share a pill; a phone's strip has no room for that.
  const pill = full ? 'contents' : 'flex flex-none items-center gap-0.5 rounded-full bg-soft p-0.5';
  // A wide screen's page switcher: arrows only once there is somewhere to go, and adding a page says what it does.
  const turner = (to, label, off, flip) => (
    <button type="button" onClick={() => { write(); board.turn(to); }} disabled={off} aria-label={label} title={label}
      className={`grid h-8 w-7 place-items-center rounded-full text-ink transition hover:text-accent disabled:opacity-25 disabled:hover:text-ink ${flip ? 'rotate-180' : ''}`}><Icon name="back" size={14} /></button>
  );
  const many = board.pages > 1;
  const pager = (
    <div role="group" aria-label="Pages" className="flex h-9 flex-none items-center rounded-full border border-line bg-surface px-1">
      {board.mine && many && turner(board.page - 1, 'Previous page', board.page === 0)}
      <span className={`whitespace-nowrap text-[12.5px] font-semibold tabular-nums ${board.mine && many ? 'px-1' : 'px-2.5'}`}>
        {many ? <>Page {board.page + 1} <span className="text-muted">/ {board.pages}</span></> : 'Page 1'}
      </span>
      {board.mine && many && turner(board.page + 1, 'Next page', board.page >= board.pages - 1, true)}
      {board.mine && (
        <button type="button" onClick={() => { write(); board.addPage(); }} disabled={!board.mayAddPage} aria-label="New page" title={board.mayAddPage ? 'Add a blank page' : 'No more pages can be added'}
          className="ml-0.5 flex h-7 items-center gap-1 rounded-full bg-tint pl-2 pr-2.5 text-[12px] font-semibold text-accent-dark transition hover:bg-accent hover:text-white disabled:opacity-30">
          <span aria-hidden="true" className="text-base leading-none">+</span>New
        </button>
      )}
    </div>
  );
  const pageTools = (
    <div className={`flex flex-none items-center ${full ? 'gap-1' : 'gap-2'}`}>
      {full ? (
        <div className="contents">
        {board.mine && <button type="button" onClick={() => { write(); board.turn(board.page - 1); }} disabled={board.page === 0} aria-label="Previous page" title="Previous page" className={`${button(false)} disabled:opacity-30`}><Icon name="back" size={16} /></button>}
        <span className="whitespace-nowrap px-1 text-[12.5px] font-semibold tabular-nums">{full ? `${board.page + 1}/${board.pages}` : `Page ${board.page + 1} of ${board.pages}`}</span>
        {board.mine && (
          <>
            <button type="button" onClick={() => { write(); board.turn(board.page + 1); }} disabled={board.page >= board.pages - 1} aria-label="Next page" title="Next page" className={`${button(false)} rotate-180 disabled:opacity-30`}><Icon name="back" size={16} /></button>
            <button type="button" onClick={() => { write(); board.addPage(); }} disabled={!board.mayAddPage} aria-label="New page" title="New page" className={`${button(false)} text-lg font-semibold disabled:opacity-30`}>+</button>
          </>
        )}
        </div>
      ) : pager}
        {full && divider}
      <div className={pill}>
        <button type="button" onClick={download} aria-label="Save this page as a picture" title="Download this page as an image" className={button(false)}><Icon name="download" size={18} /></button>
        <button type="button" onClick={downloadAll} aria-label="Save all pages as a PDF" title="Download all pages as a PDF" className={button(false)}><Icon name="pdf" size={18} /></button>
      </div>
        {!full && board.mine && done}
        {canClose && <button type="button" onClick={board.close} aria-label="Close the whiteboard for everyone" title="Close the whiteboard for everyone" className={full ? button(false) : 'grid h-9 w-9 flex-none place-items-center rounded-full text-muted transition hover:bg-red-600 hover:text-white'}><Icon name="close" size={18} /></button>}
    </div>
  );

  /** Ctrl+B, I and U while typing, and Enter. */
  function boxKeys(e) {
    const key = e.key.toLowerCase();
    const mark = (e.ctrlKey || e.metaKey) && { b: 'bold', i: 'italic', u: 'underline' }[key];
    if (mark) { e.preventDefault(); restyle({ [mark]: !writing[mark] }); return; }
    if (e.key === 'Escape') { setWriting(null); return; }
    if (e.key === 'Backspace' && writing.list && writing.text.replace(BULLET, '') === '') {
      e.preventDefault();
      setWriting({ ...writing, list: null, text: '' });
      return;
    }
    if (e.key !== 'Enter') return;
    if (!e.shiftKey) { e.preventDefault(); if (writing.kind === 'text') enter(); else write(); return; }
    if (writing.list) {
      e.preventDefault();
      const { selectionStart: from, selectionEnd: to } = e.target;
      const before = writing.text.slice(0, from);
      const prefix = relist('', writing.list, (Number.parseInt(before.split('\n').at(-1), 10) || 0) + 1);
      setWriting({ ...writing, text: `${before}\n${prefix}${writing.text.slice(to)}` });
    }
  }
  function typed(value) {
    const began = !writing.list && ((value === '- ' || value === '* ') ? 'bullet' : value === '1. ' ? 'number' : null);
    if (!began) { setWriting({ ...writing, text: value }); return; }
    setWriting({ ...writing, list: began, text: relist('', began) });
  }
  // Going to the ribbon does not end the typing.
  const boxLeft = (e) => { if (!e.relatedTarget?.closest?.('[data-keep]')) write(); };
  const boxLook = (w) => ({ fontFamily: fontFamily(w), fontWeight: fontWeight(w), fontStyle: w.italic ? 'italic' : 'normal', textDecoration: [w.underline && 'underline', w.strike && 'line-through'].filter(Boolean).join(' ') || 'none' });

  // What the toolbar and the options floating over the board read and do.
  const lowest = writing ? writing.at[1] : chosenItem ? Math.max(...chosenItem.points.map(([, y]) => y)) : 0;
  const toolbar = {
    atTop: lowest > BOARD.height * 0.7,
    tool, pick: (value) => { write(); setPicked(null); setTool(value); },
    look, restyle, words: !!(typingWords || chosenWords),
    colors: tool === 'note' ? NOTE_COLORS : COLORS, color: tool === 'note' ? noteColor : color, setColor: tool === 'note' ? setNoteColor : ink,
    widths: WIDTHS, width, setWidth, filled, setFilled, auto, setAuto, grid, setGrid,
    picked: chosenItem && { copy: () => copy(picked), raise: () => raise(picked), lower: () => board.lower(picked), remove: () => remove(picked) },
    addPicture: () => file.current.click(), asking, setAsking, clear: () => { board.clear(); setAsking(false); },
  };
  const sx = size.width / BOARD.width;
  const sy = size.height / BOARD.height;
  // Words being typed below (or above) what is showing are brought into sight, for the writer and for those watching.
  const typingAt = board.mine ? (writing ? writing.at[1] + (writing.text.split('\n').length - 1) * 50 : null) : (theirs?.draft?.item.points[0][1] ?? null);
  useEffect(() => {
    if (typingAt === null || !reachY) return;
    const seen = frame.height / 2 + (typingAt * sy - size.height / 2) * view.zoom + offY;
    if (seen >= 0 && seen <= frame.height - 80 * view.zoom) return;
    setView((v) => ({ ...v, y: within((size.height / 2 - typingAt * sy) * v.zoom, reachY) }));
  }, [typingAt]); // eslint-disable-line react-hooks/exhaustive-deps
  /** As wide as the longest line at this letter size (or the hint), and never past the board's edge. */
  function fieldWidth(w, fontSize) {
    const ctx = canvas.current.getContext('2d');
    ctx.save();
    ctx.font = fontOf(w, fontSize);
    const widest = Math.max(...[HINT, ...w.text.split('\n')].map((line) => ctx.measureText(line).width));
    ctx.restore();
    return Math.min(Math.ceil(widest + fontSize), size.width - w.at[0] * sx);
  }
  const letters = writing?.kind === 'text' ? textSize(writing, sx, sy) : null;
  const fontSize = letters && (writing.rule ? letters.size : Math.max(12, letters.size));
  return (
    <section aria-label="Whiteboard" className={`flex min-h-0 min-w-0 overflow-clip bg-soft ${full ? 'board-full fixed z-[60]' : 'relative flex-1 flex-col rounded-2xl border border-line'}`}
      style={turned ? { top: 0, left: '100vw', width: '100dvh', height: '100vw', transform: 'rotate(90deg)', transformOrigin: '0 0' } : full ? { inset: 0 } : undefined}>
      <div className={`flex flex-none items-center gap-1 border-b border-line bg-surface px-2 py-1.5 ${full ? 'board-row' : 'justify-center overflow-x-auto [scrollbar-width:thin]'}`}>
        {full && <button type="button" onClick={() => { write(); onAway(); }} aria-label="Back to the meeting" title="Back to the meeting" className={button(false)}><Icon name="back" size={16} /></button>}
        <p role="status" className={`${full && board.mine ? 'sr-only ' : ''}mr-1 flex min-w-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold ${board.holder ? 'bg-tint text-accent-dark' : 'text-muted'}`}>
          <Icon name="pen" size={13} />
          <span className="truncate">{!board.holder ? 'The board is free' : board.mine ? `${board.holderName} (you) is using the board` : `${board.holderName} is ${theirs?.draft ? 'typing…' : 'using the board'}`}</span>
        </p>
        {board.mine && !full && <span className="flex-1" />}
        {board.mine ? (
          <>
            {full && (
              <button type="button" onClick={() => setPalette((v) => !v)} aria-expanded={palette} aria-label="Colour" title="Colour" className={button(false)}>
                <span className="h-5 w-5 rounded-full ring-1 ring-line" style={{ background: tool === 'note' ? noteColor : color }} />
              </button>
            )}
            {full && divider}
            <div className="flex flex-none items-center gap-1">
            {full && (
              <button type="button" onClick={() => setWidth(WIDTHS[(WIDTHS.findIndex(([v]) => v === width) + 1) % WIDTHS.length][0])} aria-label="Line thickness" title="Line thickness" className={button(false)}>
                <span className="rounded-full bg-ink" style={{ width, height: width }} />
              </button>
            )}
            </div>
            {full && divider}
            <div className={pill}>
            {full && picked && board.items.has(picked) && (
              <>
                <button type="button" onClick={() => copy(picked)} aria-label="Duplicate" title="Make a copy of the selected item (C)" className={button(false)}><Icon name="copy" size={18} /></button>
                <button type="button" onClick={() => raise(picked)} aria-label="Bring to front" title="Move the selected item in front of others" className={button(false)}><Icon name="front" size={18} /></button>
                <button type="button" onClick={() => board.lower(picked)} aria-label="Send to back" title="Move the selected item behind others" className={button(false)}><Icon name="toBack" size={18} /></button>
                <button type="button" onClick={() => remove(picked)} className="rounded-full bg-red-600 px-3 py-1.5 text-[12px] font-semibold text-white">Delete this</button>
              </>
            )}
            <button type="button" onClick={board.undo} aria-label="Undo" title="Undo your last change (Ctrl+Z)" className={button(false)}><Icon name="undo" size={18} /></button>
            <button type="button" onClick={board.redo} aria-label="Redo" title="Redo what you undid (Ctrl+Y)" className={button(false)}><Icon name="redo" size={18} /></button>
            {full && !asking && <button type="button" onClick={() => setAsking(true)} aria-label="Clear this page" title="Erase everything on this page" className={button(false)}><Icon name="trash" size={18} /></button>}
            {full && asking && (
              <>
                <button type="button" onClick={() => { board.clear(); setAsking(false); }} className="rounded-full bg-red-600 px-3 py-1.5 text-[12px] font-semibold text-white">Clear this page</button>
                <button type="button" onClick={() => setAsking(false)} className="rounded-full px-2 py-1.5 text-[12px] font-semibold text-muted">Keep</button>
              </>
            )}
            {full && done}
            </div>
          </>
        ) : (
          <>
            {!board.holder && <button type="button" onClick={board.take} className="rounded-full bg-accent px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark">Use the board</button>}
            {board.holder && canTake && <button type="button" onClick={board.take} className="rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold text-accent hover:border-accent">Take over</button>}
          </>
        )}
        {full && divider}
        {pageTools}
      </div>
      {board.mine && !full && (
        <BoardToolbar ui={toolbar} />
      )}
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { addPicture(e.target.files[0]); e.target.value = ''; }} />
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
      <div ref={area} className={`relative min-h-0 min-w-0 flex-1 overflow-clip ${full ? 'board-area' : ''}`}>
        <div className={`absolute left-1/2 top-1/2 overflow-clip bg-white`} style={{ ...size, transform: `translate(-50%, -50%) translate(${offX}px, ${offY}px) scale(${view.zoom})` }}>
          <canvas ref={canvas} onPointerDown={down} onPointerMove={(e) => move(e)} onPointerLeave={() => { if (!stroke.current) board.presence({ at: null }); }} onPointerUp={(e) => move(e, true)} onPointerCancel={(e) => move(e, true)}
            onDoubleClick={(e) => {
              if (!board.mine || tool !== 'move') return;
              const item = found(e);
              if (item) rewrite(item, at(e));
              else { setTool('text'); startText(at(e)); }
            }}
            className={`h-full w-full ${!board.mine ? (movable ? 'touch-none cursor-grab' : 'cursor-default') : tool === 'text' || tool === 'note' ? 'touch-none cursor-text' : tool === 'move' ? 'touch-none cursor-default' : 'touch-none cursor-crosshair'}`} />
          {[laser, theirs?.laser].map((path, i) => path?.length > 0 && (
            <svg key={i} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
              <polyline points={path.map(([x, y]) => `${x * sx},${y * sy}`).join(' ')} fill="none" stroke="#ef4444" strokeOpacity="0.55" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={path[path.length - 1][0] * sx} cy={path[path.length - 1][1] * sy} r="7" fill="#ef4444" style={{ filter: 'drop-shadow(0 0 6px #ef4444)' }} />
            </svg>
          ))}
          {theirs?.at && (
            <div data-testid="their-pointer" className="pointer-events-none absolute z-10 transition-[left,top] duration-75 ease-linear" style={{ left: theirs.at[0] * sx, top: theirs.at[1] * sy }}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="drop-shadow"><path d="M1 1l6 16 2.5-7L16 7.5z" fill="#7c3aed" stroke="#fff" strokeWidth="1.5" /></svg>
              <span className="absolute left-3.5 top-3.5 whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white shadow">{board.holderName}{DOING[theirs.tool] ? ` · ${theirs.draft ? 'typing' : DOING[theirs.tool]}` : ''}</span>
            </div>
          )}
          {problem && <p role="alert" className="absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-red-600 px-3 py-1.5 text-[12px] font-semibold text-white">{problem}</p>}
          {writing && writing.kind !== 'text' && (
            <textarea key={writing.id + (writing.cell ?? '')} ref={field} autoFocus value={writing.text} maxLength={writing.kind === 'cell' ? 200 : 600} aria-label={writing.kind === 'cell' ? 'Text in this cell' : 'Text on this note'} placeholder={writing.kind === 'cell' ? '' : 'Type here'}
              onChange={(e) => setWriting({ ...writing, text: e.target.value })} onBlur={boxLeft}
              onKeyDown={boxKeys}
              className="absolute resize-none overflow-hidden border-2 border-accent font-semibold leading-tight text-ink outline-none"
              style={{ left: writing.at[0] * sx, top: writing.at[1] * sy, width: writing.box[0] * sx, height: writing.box[1] * sy, padding: (writing.kind === 'cell' ? 6 : 14) * Math.min(sx, sy), fontSize: Math.max(12, (writing.kind === 'cell' ? 26 : writing.size ?? 30) * Math.min(sx, sy)), background: writing.kind === 'cell' ? '#fff' : writing.color, ...(writing.kind === 'note' ? boxLook(writing) : {}) }} />
          )}
          {writing?.kind === 'text' && (
            <textarea ref={field} autoFocus onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)} value={writing.text} maxLength={300} wrap="off" rows={writing.text.split('\n').length} aria-label="Text on the board" placeholder={HINT} onChange={(e) => typed(e.target.value)}
              onKeyDown={boxKeys} onBlur={boxLeft}
              className={`absolute resize-none overflow-hidden border-0 border-accent ${writing.rule ? '' : 'border-b-2'} bg-transparent p-0 font-semibold outline-none placeholder:font-normal placeholder:text-muted/60`}
              style={{ left: writing.at[0] * sx, top: writing.at[1] * sy, width: fieldWidth(writing, fontSize), color: writing.color, fontSize, lineHeight: writing.rule ? `${letters.step}px` : 1.25, ...boxLook(writing) }} />
          )}
        </div>
        {board.mine && !full && <BoardContextBar ui={toolbar} />}
        <div className="absolute bottom-2 right-3 z-20 flex items-center rounded-full border border-line bg-surface text-[13px] font-semibold text-ink shadow-card">
          <button type="button" onClick={() => zoomBy(1 / 1.25)} disabled={view.zoom <= 1} aria-label="Zoom out" title="Zoom out" className="h-8 w-8 rounded-full hover:bg-tint disabled:opacity-30">−</button>
          <button type="button" onClick={() => setView(HOME)} aria-label="Fit the whole board" title="Show the whole board again (0)" className="min-w-[3.2rem] text-[11.5px] tabular-nums hover:text-accent">{Math.round(view.zoom * 100)}%</button>
          <button type="button" onClick={() => zoomBy(1.25)} disabled={view.zoom >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in (Ctrl + mouse wheel)" className="h-8 w-8 rounded-full hover:bg-tint disabled:opacity-30">+</button>
        </div>
      </div>
      </div>
    </section>
  );
}
