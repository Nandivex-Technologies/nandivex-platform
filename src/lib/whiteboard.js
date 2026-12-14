import { useConnectionState, useRoomContext } from '@livekit/components-react';
import { useEffect, useRef, useState } from 'react';
import { getMeetingBoard, saveMeetingBoard } from './teamApi.js';

/* One whiteboard for the whole meeting, with pages. One person at a time holds the pen; the others watch the
   same page. Each person holds the whole board and whoever joins later asks the others for it. Whoever draws
   also saves the page, so it can be read after the meeting and is there again if everyone had left. */

// Every screen draws in the same space, so a line lands in the same place for everyone.
export const BOARD = { width: 1600, height: 900 };
const TOPIC = 'nv-board';
const MAX_ITEMS = 3000;
const MAX_PAGES = 30;
const isPage = (n) => Number.isInteger(n) && n >= 0 && n < MAX_PAGES;
// Two people reaching for a free pen at once: every screen picks the same one.
const first = (a, b) => a.at < b.at || (a.at === b.at && a.by < b.by);
const TYPES = ['pen', 'mark', 'erase', 'line', 'arrow', 'rect', 'ellipse', 'diamond', 'triangle', 'text', 'note', 'table', 'image', 'pencil', 'paper'];
export const SHAPES = ['rect', 'ellipse', 'diamond', 'triangle'];
/* Page styles. `rule` is the space between lines in board units, so lines and writing meet on every screen. */
export const PAPERS = [
  { id: 'plain', label: 'Plain' },
  { id: 'narrow', label: 'Narrow lines', rule: 40, lined: true },
  { id: 'college', label: 'Normal lines', rule: 52, lined: true },
  { id: 'wide', label: 'Wide lines', rule: 72, lined: true },
  { id: 'grid', label: 'Small squares', rule: 32, squared: true },
  { id: 'graph', label: 'Large squares', rule: 60, squared: true },
  { id: 'dots', label: 'Dots', rule: 36, dotted: true },
];
export const paperOf = (id) => PAPERS.find((paper) => paper.id === id) ?? PAPERS[0];
const paperId = (page) => `paper-${page}`;
const INK_LINE = '#d9deee';

/** The page style as a CSS background behind the drawing layer, where the eraser cannot reach it. */
export function paperStyle(id, sx, sy) {
  const { rule, lined, squared, dotted } = paperOf(id);
  if (!rule) return {};
  const [w, h] = [rule * Math.min(sx, sy), rule * sy];
  const across = `linear-gradient(to bottom, transparent ${h - 1}px, ${INK_LINE} ${h - 1}px)`;
  if (lined) return { backgroundImage: across, backgroundSize: `100% ${h}px` };
  if (squared) return { backgroundImage: `${across}, linear-gradient(to right, transparent ${w - 1}px, ${INK_LINE} ${w - 1}px)`, backgroundSize: `100% ${h}px, ${w}px 100%` };
  return dotted ? { backgroundImage: 'radial-gradient(#c6c2d6 1.2px, transparent 1.4px)', backgroundSize: `${w}px ${h}px` } : {};
}

/** The same page style painted on a saved picture. */
export function drawPaper(ctx, id) {
  const { rule, lined, squared, dotted } = paperOf(id);
  if (!rule) return;
  ctx.save();
  ctx.fillStyle = dotted ? '#c6c2d6' : INK_LINE;
  if (lined || squared) for (let y = rule; y < BOARD.height; y += rule) ctx.fillRect(0, y - 1, BOARD.width, 1.5);
  if (squared) for (let x = rule; x < BOARD.width; x += rule) ctx.fillRect(x - 1, 0, 1.5, BOARD.height);
  if (dotted) {
    for (let y = rule / 2; y < BOARD.height; y += rule) {
      for (let x = rule / 2; x < BOARD.width; x += rule) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }
  ctx.restore();
}

export const FONTS = [
  { id: 'sans', label: 'Inter', css: 'Inter, system-ui, sans-serif' },
  { id: 'serif', label: 'Georgia', css: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Consolas', css: 'Consolas, "Courier New", monospace' },
  { id: 'hand', label: 'Handwriting', css: '"Segoe Print", "Comic Sans MS", cursive' },
];
/** Ready made looks, as in a word processor. Sizes are in board units. */
export const STYLES = [
  { id: 'title', label: 'Title', size: 72, bold: true },
  { id: 'heading', label: 'Heading', size: 52, bold: true },
  { id: 'sub', label: 'Subheading', size: 40, bold: true },
  { id: 'normal', label: 'Normal', size: 32, bold: false },
];
export const fontFamily = (item) => (FONTS.find((f) => f.id === item.font) ?? FONTS[0]).css;
/** Text saved before there was formatting has no `bold`, and stays semi-bold as it was. */
export const fontWeight = (item) => (item.bold === undefined ? 600 : item.bold ? 700 : 400);
export const fontOf = (item, px) => `${item.italic ? 'italic ' : ''}${fontWeight(item)} ${px}px ${fontFamily(item)}`;

/** The lines under or through a piece of text whose top is at (x, y). */
function decorate(ctx, item, words, x, baseline, size) {
  if (!words || !(item.underline || item.strike)) return;
  const w = ctx.measureText(words).width;
  const thick = Math.max(1, size / 14);
  if (item.underline) ctx.fillRect(x, baseline + size * 0.12, w, thick);
  if (item.strike) ctx.fillRect(x, baseline - size * 0.3, w, thick);
}

/** Letter size and line height of a text on this screen. Text written on ruled paper keeps to its lines. */
export function textSize(item, sx, sy) {
  const board = item.size ?? 22 + item.width * 3;
  const wanted = board * Math.min(sx, sy);
  if (!item.rule) return { size: wanted, step: wanted * 1.25 };
  // Big letters, such as a title, take as many lines as they need.
  const step = Math.ceil((board * 1.2) / item.rule) * item.rule * sy;
  return { size: Math.min(wanted, step * 0.75), step };
}
// What an arrow can hold on to.
export const BINDABLE = [...SHAPES, 'note', 'table', 'text'];
// What the pen holder is doing right now is passed on at most this often.
const LIVE_EVERY_MS = 60;
const IDLE = { by: null, at: null, tool: null, draft: null, laser: null };
export const MAX_IMAGE_CHARS = 450_000;
const SAVE_AFTER_MS = 2000;
// How long to wait for someone in the room to hand over the board before reading the saved one.
const ASK_SAVED_AFTER_MS = 1500;
const inRange = (n) => Number.isInteger(n) && n >= 1 && n <= 8;
const isPoint = (p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]);

const valid = (item) => item && typeof item.id === 'string' && TYPES.includes(item.type) && Array.isArray(item.points) && item.points.length > 0
  && isPage(item.page) && item.points.length <= 6000 && item.points.every((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]))
  && (item.type !== 'image' || (typeof item.src === 'string' && item.src.length <= 600_000 && /^data:image\/(png|jpeg);base64,/.test(item.src)))
  && (item.rule === undefined || (Number.isFinite(item.rule) && item.rule >= 10 && item.rule <= 200))
  && [item.from, item.to].every((end) => end === undefined || (typeof end === 'string' && end.length <= 64))
  && (item.type !== 'table' || (inRange(item.rows) && inRange(item.cols) && Array.isArray(item.cells)));

const pictures = new Map();
/** The picture for a data URL; `redraw` runs once it can be painted. */
function picture(source, redraw) {
  let found = pictures.get(source);
  if (!found) {
    found = { image: new Image(), waiting: new Set() };
    pictures.set(source, found);
    found.image.onload = found.image.onerror = () => { for (const run of found.waiting) run(); found.waiting.clear(); };
    found.image.src = source;
  }
  if (found.image.complete && found.image.naturalWidth) return found.image;
  if (redraw) found.waiting.add(redraw);
  return null;
}

/** Resolves once the pictures among these items can be painted (or have failed to load). */
export const loadPictures = (items) => Promise.all(items.filter((i) => i.type === 'image').map((i) => new Promise((done) => {
  if (picture(i.src, done) || pictures.get(i.src).image.complete) done();
})));

/** The corners of a note, table or picture on this screen. A picture keeps its own shape on every screen. */
export function boxOf(item, sx, sy) {
  const [[x1, y1], [x2, y2] = [x1, y1]] = item.points;
  if (item.type === 'image') {
    const k = Math.min(sx, sy);
    return { x: x1 * sx, y: y1 * sy, w: (x2 - x1) * k, h: (y2 - y1) * k };
  }
  return { x: Math.min(x1, x2) * sx, y: Math.min(y1, y2) * sy, w: Math.abs(x2 - x1) * sx, h: Math.abs(y2 - y1) * sy };
}

/** Writes text inside a box, wrapped; what does not fit is left out. */
function fill(ctx, text, x, y, w, h, size, item) {
  const step = size * 1.25;
  let line = 0;
  const put = (words) => {
    if ((line + 1) * step <= h + 1) {
      ctx.fillText(words, x, y + line * step);
      if (item) decorate(ctx, item, words, x, y + line * step + size * 0.9, size);
    }
    line += 1;
  };
  for (const paragraph of String(text ?? '').split('\n')) {
    let current = '';
    for (let word of paragraph.split(' ')) {
      const next = current ? current + ' ' + word : word;
      if (ctx.measureText(next).width <= w) { current = next; continue; }
      if (current) put(current);
      // A word longer than the box is broken.
      while (word.length > 1 && ctx.measureText(word).width > w) {
        let n = word.length - 1;
        while (n > 1 && ctx.measureText(word.slice(0, n)).width > w) n -= 1;
        put(word.slice(0, n));
        word = word.slice(n);
      }
      current = word;
    }
    put(current);
  }
}

function drawBox(ctx, item, sx, sy, redraw) {
  const k = Math.min(sx, sy);
  const { x, y, w, h } = boxOf(item, sx, sy);
  ctx.textBaseline = 'top';
  if (item.type === 'image') {
    const image = picture(item.src, redraw);
    if (image) ctx.drawImage(image, x, y, w, h);
    else { ctx.fillStyle = '#eceaf2'; ctx.fillRect(x, y, w, h); }
  } else if (item.type === 'note') {
    ctx.shadowColor = 'rgba(22, 18, 31, 0.22)';
    ctx.shadowBlur = 12 * k;
    ctx.shadowOffsetY = 4 * k;
    ctx.fillStyle = item.color;
    ctx.fillRect(x, y, w, h);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#16121f';
    const size = (item.size ?? 30) * k;
    ctx.font = fontOf(item, size);
    fill(ctx, item.text, x + 16 * k, y + 16 * k, w - 32 * k, h - 32 * k, size, item);
  } else {
    const cw = w / item.cols;
    const ch = h / item.rows;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, h);
    // The first row reads as the heading.
    ctx.fillStyle = '#f1eef9';
    ctx.fillRect(x, y, w, ch);
    ctx.lineWidth = Math.max(1, 3 * k);
    ctx.strokeStyle = item.color;
    ctx.beginPath();
    for (let c = 0; c <= item.cols; c += 1) { ctx.moveTo(x + c * cw, y); ctx.lineTo(x + c * cw, y + h); }
    for (let r = 0; r <= item.rows; r += 1) { ctx.moveTo(x, y + r * ch); ctx.lineTo(x + w, y + r * ch); }
    ctx.stroke();
    ctx.fillStyle = '#16121f';
    const size = 26 * k;
    for (let r = 0; r < item.rows; r += 1) {
      for (let c = 0; c < item.cols; c += 1) {
        ctx.font = `${r ? 500 : 700} ${size}px Inter, system-ui, sans-serif`;
        fill(ctx, item.cells[r * item.cols + c], x + c * cw + 8 * k, y + r * ch + 8 * k, cw - 16 * k, ch - 12 * k, size);
      }
    }
  }
}

/** Places follow the board's shape on this screen (sx, sy); thickness and letters keep their own shape. */
export function drawItem(ctx, item, sx = 1, sy = 1, redraw) {
  if (item.type === 'paper') return; // painted behind everything, by its own
  if (item.type === 'note' || item.type === 'table' || item.type === 'image') {
    ctx.save();
    drawBox(ctx, item, sx, sy, redraw);
    ctx.restore();
    return;
  }
  const k = Math.min(sx, sy);
  const points = item.points.map(([x, y]) => [x * sx, y * sy]);
  const [a, b = a] = [points[0], points[points.length - 1]];
  ctx.save();
  ctx.globalCompositeOperation = item.type === 'erase' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = ctx.fillStyle = item.color;
  ctx.lineWidth = item.type === 'pencil' ? Math.max(1, item.width * k * 0.45) : item.width * k;
  ctx.lineCap = ctx.lineJoin = 'round';
  // The highlighter lets what is under it show through.
  if (item.type === 'mark') ctx.globalAlpha = 0.35;
  if (item.type === 'pencil') ctx.globalAlpha = 0.72;
  ctx.beginPath();
  if (['pen', 'pencil', 'mark', 'erase'].includes(item.type)) {
    ctx.moveTo(...a);
    // Curved through the half-way points, so handwriting does not look jagged.
    for (let i = 1; i < points.length - 1; i += 1) {
      const [x, y] = points[i];
      ctx.quadraticCurveTo(x, y, (x + points[i + 1][0]) / 2, (y + points[i + 1][1]) / 2);
    }
    if (points.length > 1) ctx.lineTo(...b);
    else ctx.lineTo(a[0] + 0.1, a[1]);
  } else if (item.type === 'line' || item.type === 'arrow') {
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    if (item.type === 'arrow') {
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const head = (14 + item.width * 2.5) * k;
      for (const side of [-0.45, 0.45]) {
        ctx.moveTo(...b);
        ctx.lineTo(b[0] - head * Math.cos(angle + side), b[1] - head * Math.sin(angle + side));
      }
    }
  } else if (item.type === 'rect') {
    ctx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  } else if (item.type === 'ellipse') {
    ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, Math.PI * 2);
  } else if (item.type === 'diamond') {
    const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    ctx.moveTo(mx, a[1]);
    ctx.lineTo(b[0], my);
    ctx.lineTo(mx, b[1]);
    ctx.lineTo(a[0], my);
    ctx.closePath();
  } else if (item.type === 'triangle') {
    const [top, bottom] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    ctx.moveTo((a[0] + b[0]) / 2, top);
    ctx.lineTo(Math.max(a[0], b[0]), bottom);
    ctx.lineTo(Math.min(a[0], b[0]), bottom);
    ctx.closePath();
  } else {
    const { size, step } = textSize(item, sx, sy);
    ctx.font = fontOf(item, size);
    // On ruled paper the letters stand on the line below, in the same place as while being typed.
    ctx.textBaseline = item.rule ? 'alphabetic' : 'top';
    const drop = item.rule ? step / 2 + size * 0.36 : 0;
    String(item.text ?? '').slice(0, 300).split('\n').forEach((line, i) => {
      const y = a[1] + i * step + drop;
      ctx.fillText(line, a[0], y);
      decorate(ctx, item, line, a[0], item.rule ? y : y + size * 0.9, size);
    });
  }
  if (item.fill && SHAPES.includes(item.type)) {
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (item.type !== 'text') ctx.stroke();
  if (item.type === 'pencil') {
    // A second faint pass, a hair aside, gives the grain of lead.
    ctx.globalAlpha = 0.3;
    ctx.translate(k, k);
    ctx.stroke();
  }
  ctx.restore();
}

const distance = ([x, y], [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
};

/** The space an item takes on this screen. */
export function boundsOf(ctx, item, sx, sy) {
  if (item.type === 'note' || item.type === 'table' || item.type === 'image') return boxOf(item, sx, sy);
  const k = Math.min(sx, sy);
  const xs = item.points.map(([x]) => x * sx);
  const ys = item.points.map(([, y]) => y * sy);
  if (item.type === 'text') {
    const { size, step } = textSize(item, sx, sy);
    const lines = String(item.text ?? '').split('\n');
    ctx.save();
    ctx.font = fontOf(item, size);
    const w = Math.max(...lines.map((line) => ctx.measureText(line).width));
    ctx.restore();
    return { x: xs[0], y: ys[0], w, h: lines.length * step };
  }
  const half = (item.width * k) / 2;
  const [x, y] = [Math.min(...xs) - half, Math.min(...ys) - half];
  return { x, y, w: Math.max(...xs) + half - x, h: Math.max(...ys) + half - y };
}

let ruler = null; // a canvas nobody sees, to measure text with

/** Where a line towards `toward` leaves this item, a little outside its edge. */
function edge(item, { x, y, w, h }, toward) {
  const [cx, cy] = [x + w / 2, y + h / 2];
  const [dx, dy] = [toward[0] - cx, toward[1] - cy];
  if (!dx && !dy) return [cx, cy];
  const [a, b] = [Math.abs(dx) / (w / 2 + 6), Math.abs(dy) / (h / 2 + 6)];
  const reach = item.type === 'ellipse' ? Math.hypot(a, b) : item.type === 'diamond' ? a + b : Math.max(a, b);
  const t = Math.min(1, 1 / reach);
  return [Math.round(cx + dx * t), Math.round(cy + dy * t)];
}

/** An arrow tied to things (`from`, `to`) runs between wherever they are now; so moving a box moves its arrows on
    every screen with nothing more being sent. Anything else comes back unchanged. */
export function resolve(item, byId) {
  if (item.type !== 'arrow' || !(item.from || item.to)) return item;
  const target = (id) => {
    const found = id && byId.get(id);
    return found && found.page === item.page && BINDABLE.includes(found.type) ? found : null;
  };
  const [a, b] = [target(item.from), target(item.to)];
  if (!a && !b) return item;
  ruler ??= document.createElement('canvas').getContext('2d');
  const [boxA, boxB] = [a && boundsOf(ruler, a, 1, 1), b && boundsOf(ruler, b, 1, 1)];
  const centre = ({ x, y, w, h }) => [x + w / 2, y + h / 2];
  const [start, end] = [item.points[0], item.points[item.points.length - 1]];
  return { ...item, points: [a ? edge(a, boxA, b ? centre(boxB) : end) : start, b ? edge(b, boxB, a ? centre(boxA) : start) : end] };
}

/** Whether a point on this screen touches the item. Rubbed-out strokes cannot be picked up. */
export function hits(ctx, item, at, sx, sy) {
  if (item.type === 'erase' || item.type === 'paper') return false;
  const k = Math.min(sx, sy);
  const points = item.points.map(([x, y]) => [x * sx, y * sy]);
  const [a, b = a] = [points[0], points[points.length - 1]];
  const near = 10 + (item.width * k) / 2;
  if (['pen', 'pencil', 'mark'].includes(item.type)) return points.some((p, i) => distance(at, p, points[i + 1] ?? p) <= near);
  if (item.type === 'line' || item.type === 'arrow') return distance(at, a, b) <= near;
  const { x, y, w, h } = boundsOf(ctx, item, sx, sy);
  const slack = SHAPES.includes(item.type) || item.type === 'text' ? 8 : 0;
  return at[0] >= x - slack && at[0] <= x + w + slack && at[1] >= y - slack && at[1] <= y + h + slack;
}

/** `moderators` are the host and co-hosts: they can take the pen from anyone, and close the board for everyone
    (as can whoever opened it). */
export function useWhiteboard(moderators, meetingId, onSaveError, guest) {
  const room = useRoomContext();
  const connected = useConnectionState() === 'connected';
  const [version, setVersion] = useState(0);
  const items = useRef(new Map());
  // Read by the message handler and the screen alike, so it lives in a ref; `version` draws changes.
  const board = useRef({ open: null, pen: null, page: 0, pages: 1 });
  // The pen holder's pointer and half typed words. Kept apart from the items: never saved, and a moving pointer
  // redraws only the board, not the whole meeting.
  const [live] = useState(() => {
    let value = IDLE;
    const listeners = new Set();
    return {
      read: () => value,
      set: (patch) => {
        value = patch ? { ...value, ...patch } : IDLE;
        for (const run of listeners) run();
      },
      subscribe: (run) => { listeners.add(run); return () => listeners.delete(run); },
    };
  });
  const outgoing = useRef({ patch: {}, timer: null, sent: 0 });
  const runs = useRef(moderators);
  runs.current = moderators;
  const changed = () => setVersion((v) => v + 1);
  // What this person did, newest last, so that it can be taken back.
  const history = useRef([]);
  const undone = useRef([]);
  const record = (entry) => { history.current = [...history.current.slice(-199), entry]; };
  const remember = (id, page) => {
    const before = items.current.get(id) ?? null;
    record({ id, page: before?.page ?? page, before });
    undone.current = [];
  };
  const set = (patch) => { Object.assign(board.current, patch); changed(); };
  const me = () => room.localParticipant.identity;
  const here = (identity) => identity === me() || !!room.getParticipantByIdentity(identity);
  // A pen held by someone who has left is free again.
  const holder = () => (board.current.pen && here(board.current.pen.by) ? board.current.pen.by : null);

  const send = (message, to) => room.localParticipant
    .sendText(JSON.stringify(message), { topic: TOPIC, ...(to ? { destinationIdentities: [to] } : {}) })
    .catch(() => {});

  // Pages changed here that are still to be saved.
  const unsaved = useRef(new Set());
  const timer = useRef(null);
  const failed = useRef(onSaveError);
  failed.current = onSaveError;
  const flush = () => {
    clearTimeout(timer.current);
    timer.current = null;
    for (const page of unsaved.current) {
      const list = [...items.current.values()].filter((i) => i.page === page).map(({ by: _, ...i }) => i);
      // A guest saves through the meeting's link instead of a login.
      (guest ? guest.saveBoard(page, list) : saveMeetingBoard(meetingId, page, list))
        .catch(() => failed.current?.());
    }
    unsaved.current.clear();
  };
  const keep = (page) => {
    unsaved.current.add(page);
    timer.current ??= setTimeout(flush, SAVE_AFTER_MS);
  };
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps

  const put = (item) => {
    if (!items.current.has(item.id) && items.current.size >= MAX_ITEMS) return;
    items.current.set(item.id, item);
    changed();
  };
  const toBack = (item) => {
    const rest = [...items.current].filter(([id]) => id !== item.id);
    items.current.clear();
    for (const [id, value] of [[item.id, item], ...rest]) items.current.set(id, value);
    changed();
  };
  const wipe = (page) => {
    // The page keeps its lines when its writing is cleared.
    for (const [id, item] of items.current) if (item.page === page && item.type !== 'paper') items.current.delete(id);
    changed();
  };

  useEffect(() => {
    const receive = async (reader, { identity }) => {
      let m;
      try { m = JSON.parse(await reader.readAll()); } catch { return; }
      const now = board.current;
      const moderator = runs.current.includes(identity);
      const mayWrite = holder() === null || holder() === identity;
      if (m.t === 'open') {
        if (m.on) set({ open: { by: identity } });
        else if (!now.open || now.open.by === identity || moderator) set({ open: null, pen: null });
      } else if (m.t === 'pen') {
        if (m.free) { if (now.pen?.by === identity) { set({ pen: null }); live.set(null); } return; }
        const claim = { by: identity, at: Number(m.at) || 0 };
        if (holder() === null || (m.take && moderator) || first(claim, now.pen)) { set({ pen: claim }); live.set(null); }
      } else if (m.t === 'page') {
        if (mayWrite && isPage(m.page) && isPage(m.pages - 1)) { set({ page: m.page, pages: Math.max(m.pages, m.page + 1) }); live.set(null); }
      } else if (m.t === 'item' && valid(m.item)) {
        // Whoever holds the pen may also move and change what others drew. A moved item goes on top.
        if (!mayWrite) return;
        if (m.back) { toBack({ ...m.item, by: identity }); return; }
        if (m.top) items.current.delete(m.item.id);
        put({ ...m.item, by: identity });
      } else if (m.t === 'live') {
        if (holder() !== identity) return;
        const patch = { by: identity };
        if ('at' in m) patch.at = isPoint(m.at) ? m.at : null;
        if (typeof m.tool === 'string') patch.tool = m.tool.slice(0, 12);
        if ('draft' in m) patch.draft = valid(m.draft?.item) ? m.draft : null;
        if ('laser' in m) patch.laser = Array.isArray(m.laser) && m.laser.length <= 60 && m.laser.every(isPoint) ? m.laser : null;
        live.set(patch);
      } else if (m.t === 'shift') {
        // Moved or resized: only the places are sent, never the picture again.
        const old = items.current.get(m.id);
        if (mayWrite && old && valid({ ...old, points: m.points })) {
          if (m.top) items.current.delete(m.id);
          put({ ...old, points: m.points });
        }
      } else if (m.t === 'del') {
        if (mayWrite && items.current.delete(m.id)) changed();
      } else if (m.t === 'clear' && isPage(m.page) && (mayWrite || moderator)) {
        wipe(m.page);
      } else if (m.t === 'hello') {
        if (now.open || items.current.size || now.pages > 1) send({ t: 'state', ...now, items: [...items.current.values()] }, identity);
      } else if (m.t === 'state') {
        for (const item of Array.isArray(m.items) ? m.items : []) if (valid(item) && !items.current.has(item.id)) put(item);
        if (isPage(m.page) && isPage(m.pages - 1)) set({ page: m.page, pages: m.pages });
        if (m.open?.by) set({ open: { by: String(m.open.by) } });
        if (m.pen?.by) set({ pen: { by: String(m.pen.by), at: Number(m.pen.at) || 0 } });
      }
    };
    room.registerTextStreamHandler(TOPIC, receive);
    return () => room.unregisterTextStreamHandler(TOPIC);
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ask for what is already there, also after a dropped line. If nobody has it, read what was saved.
  useEffect(() => {
    if (!connected) return undefined;
    send({ t: 'hello' });
    const wait = setTimeout(async () => {
      if (items.current.size) return;
      let saved;
      try { saved = await (guest ? guest.board() : getMeetingBoard(meetingId)); } catch { return; }
      for (const { items: list } of saved) for (const item of list) if (valid(item) && !items.current.has(item.id)) put(item);
      const last = Math.max(0, ...saved.map((s) => s.page));
      if (last >= board.current.pages) set({ pages: last + 1 });
    }, ASK_SAVED_AFTER_MS);
    return () => clearTimeout(wait);
  }, [connected]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = () => holder() === me();
  /** Takes the pen; a host or co-host may take it from someone else. */
  const take = () => {
    const force = holder() !== null;
    if (force && !runs.current.includes(me())) return;
    const pen = { by: me(), at: Date.now() };
    set({ pen });
    send({ t: 'pen', at: pen.at, take: force });
  };
  const turn = (page, pages = board.current.pages) => {
    if (!mine() || !isPage(page) || page >= pages) return;
    set({ page, pages });
    send({ t: 'page', page, pages });
  };
  /** Tells the others where the pointer is and what is being typed. Changes close together go as one. */
  const presence = (patch) => {
    if (!mine()) return;
    const out = outgoing.current;
    Object.assign(out.patch, patch);
    out.timer ??= setTimeout(() => {
      const next = out.patch;
      Object.assign(out, { patch: {}, timer: null, sent: Date.now() });
      send({ t: 'live', ...next });
    }, Math.max(0, LIVE_EVERY_MS - (Date.now() - out.sent)));
  };
  const hush = () => { clearTimeout(outgoing.current.timer); Object.assign(outgoing.current, { patch: {}, timer: null }); };
  /** Puts one item back as it was: there, or gone. */
  const restore = (id, value) => {
    if (value) { put(value); send({ t: 'item', item: value }); return; }
    items.current.delete(id);
    changed();
    send({ t: 'del', id });
  };
  /** Takes the newest step on this page off one pile. */
  const step = (pile) => {
    const i = pile.current.findLastIndex((h) => h.page === board.current.page);
    return i < 0 ? null : pile.current.splice(i, 1)[0];
  };

  const { open, page, pages } = board.current;
  const paper = items.current.get(paperId(page))?.text ?? 'plain';
  return {
    open,
    page,
    pages,
    paper,
    live,
    presence,
    setPaper: (next) => {
      if (!mine()) return;
      const sheet = { id: paperId(board.current.page), page: board.current.page, type: 'paper', points: [[0, 0]], text: next };
      put(sheet);
      send({ t: 'item', item: sheet });
      keep(sheet.page);
    },
    version,
    items: items.current,
    holder: holder(),
    holderName: holder() ? (mine() ? room.localParticipant : room.getParticipantByIdentity(holder()))?.name || 'Someone' : null,
    mine: mine(),
    take,
    release: () => { if (mine()) { hush(); flush(); set({ pen: null }); send({ t: 'pen', free: true }); } },
    turn,
    addPage: () => turn(board.current.pages, Math.min(MAX_PAGES, board.current.pages + 1)),
    mayAddPage: pages < MAX_PAGES,
    /** Opens it for everyone, with the pen in the hand of whoever opened it. */
    show: () => {
      set({ open: { by: me() } });
      send({ t: 'open', on: true });
      if (holder() === null) take();
    },
    close: () => { flush(); set({ open: null, pen: null }); send({ t: 'open', on: false }); },
    /** Draws or changes one item here and sends it to the others. `top` puts it above everything else. */
    draw: (item, share = true, top = false) => {
      if (!mine()) return;
      if (!items.current.has(item.id)) remember(item.id, item.page);
      const own = { ...item, by: me() };
      if (top) items.current.delete(item.id);
      put(own);
      if (share) { send({ t: 'item', item: own, ...(top ? { top } : {}) }); keep(item.page); }
    },
    /** Moves or resizes something already there. */
    shift: (id, points, share = true, top = false) => {
      const old = items.current.get(id);
      if (!mine() || !old) return;
      if (top) items.current.delete(id);
      put({ ...old, points });
      if (share) { send({ t: 'shift', id, points, ...(top ? { top } : {}) }); keep(old.page); }
    },
    /** Call once before changing something already there, so that undo brings it back. */
    remember: (id) => { if (mine()) remember(id, board.current.page); },
    remove: (id) => {
      if (!mine() || !items.current.has(id)) return;
      remember(id, board.current.page);
      const { page: from } = items.current.get(id);
      // Arrows tied to it stay where they are now. Undo brings it back and they take hold again.
      for (const arrow of [...items.current.values()]) {
        if (arrow.type !== 'arrow' || (arrow.from !== id && arrow.to !== id)) continue;
        const { points } = resolve(arrow, items.current);
        put({ ...arrow, points });
        send({ t: 'shift', id: arrow.id, points });
      }
      items.current.delete(id);
      changed();
      send({ t: 'del', id });
      keep(from);
    },
    undo: () => {
      if (!mine()) return;
      const h = step(history);
      if (!h) return;
      if (h.cleared) {
        undone.current.push(h);
        for (const item of h.cleared) restore(item.id, item);
      } else {
        undone.current.push({ ...h, after: items.current.get(h.id) ?? null });
        restore(h.id, h.before);
      }
      keep(h.page);
    },
    redo: () => {
      if (!mine()) return;
      const h = step(undone);
      if (!h) return;
      record(h);
      if (h.cleared) { wipe(h.page); send({ t: 'clear', page: h.page }); } else restore(h.id, h.after);
      keep(h.page);
    },
    /** Puts something under everything else. */
    lower: (id) => {
      const item = items.current.get(id);
      if (!mine() || !item) return;
      toBack(item);
      send({ t: 'item', item, back: true });
      keep(item.page);
    },
    clear: () => {
      if (!mine()) return;
      const current = board.current.page;
      const cleared = [...items.current.values()].filter((i) => i.page === current && i.type !== 'paper');
      if (cleared.length) { record({ page: current, cleared }); undone.current = []; }
      wipe(current);
      send({ t: 'clear', page: current });
      keep(current);
    },
  };
}
