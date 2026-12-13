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
const TYPES = ['pen', 'erase', 'line', 'arrow', 'rect', 'ellipse', 'text', 'note', 'table', 'image'];
export const MAX_IMAGE_CHARS = 450_000;
const SAVE_AFTER_MS = 2000;
// How long to wait for someone in the room to hand over the board before reading the saved one.
const ASK_SAVED_AFTER_MS = 1500;
const inRange = (n) => Number.isInteger(n) && n >= 1 && n <= 8;

const valid = (item) => item && typeof item.id === 'string' && TYPES.includes(item.type) && Array.isArray(item.points) && item.points.length > 0
  && isPage(item.page) && item.points.length <= 6000 && item.points.every((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]))
  && (item.type !== 'image' || (typeof item.src === 'string' && item.src.length <= 600_000 && /^data:image\/(png|jpeg);base64,/.test(item.src)))
  && (item.type !== 'table' || (inRange(item.rows) && inRange(item.cols) && Array.isArray(item.cells)));

const pictures = new Map();
/** The picture for a data URL; `redraw` runs once it can be painted. */
function picture(source, redraw) {
  let found = pictures.get(source);
  if (!found) {
    found = { image: new Image(), waiting: new Set() };
    pictures.set(source, found);
    found.image.onload = () => { for (const run of found.waiting) run(); found.waiting.clear(); };
    found.image.src = source;
  }
  if (found.image.complete && found.image.naturalWidth) return found.image;
  if (redraw) found.waiting.add(redraw);
  return null;
}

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
function fill(ctx, text, x, y, w, h, size) {
  const step = size * 1.25;
  let line = 0;
  const put = (words) => { if ((line + 1) * step <= h + 1) ctx.fillText(words, x, y + line * step); line += 1; };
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
    const size = 30 * k;
    ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
    fill(ctx, item.text, x + 16 * k, y + 16 * k, w - 32 * k, h - 32 * k, size);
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
  ctx.lineWidth = item.width * k;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (item.type === 'pen' || item.type === 'erase') {
    ctx.moveTo(...a);
    for (const p of points.slice(1)) ctx.lineTo(...p);
    if (points.length === 1) ctx.lineTo(a[0] + 0.1, a[1]);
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
  } else {
    const size = (22 + item.width * 3) * k;
    ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    String(item.text ?? '').slice(0, 300).split('\n').forEach((line, i) => ctx.fillText(line, a[0], a[1] + i * size * 1.25));
  }
  if (item.type !== 'text') ctx.stroke();
  ctx.restore();
}

const distance = ([x, y], [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
};

/** Whether a point on this screen touches the item. Rubbed-out strokes cannot be picked up. */
export function hits(ctx, item, at, sx, sy) {
  if (item.type === 'erase') return false;
  const k = Math.min(sx, sy);
  const points = item.points.map(([x, y]) => [x * sx, y * sy]);
  const [a, b = a] = [points[0], points[points.length - 1]];
  if (item.type === 'note' || item.type === 'table' || item.type === 'image') {
    const { x, y, w, h } = boxOf(item, sx, sy);
    return at[0] >= x && at[0] <= x + w && at[1] >= y && at[1] <= y + h;
  }
  const near = 10 + (item.width * k) / 2;
  if (item.type === 'text') {
    const size = (22 + item.width * 3) * k;
    const lines = String(item.text ?? '').split('\n');
    ctx.save();
    ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
    const width = Math.max(...lines.map((line) => ctx.measureText(line).width));
    ctx.restore();
    return at[0] >= a[0] - 6 && at[0] <= a[0] + width + 6 && at[1] >= a[1] - 6 && at[1] <= a[1] + lines.length * size * 1.25 + 6;
  }
  if (item.type === 'rect' || item.type === 'ellipse') {
    return at[0] >= Math.min(a[0], b[0]) - near && at[0] <= Math.max(a[0], b[0]) + near && at[1] >= Math.min(a[1], b[1]) - near && at[1] <= Math.max(a[1], b[1]) + near;
  }
  if (item.type === 'pen') return points.some((p, i) => distance(at, p, points[i + 1] ?? p) <= near);
  return distance(at, a, b) <= near;
}

/** `moderators` are the host and co-hosts: they can take the pen from anyone, and close the board for everyone
    (as can whoever opened it). */
export function useWhiteboard(moderators, meetingId, onSaveError) {
  const room = useRoomContext();
  const connected = useConnectionState() === 'connected';
  const [version, setVersion] = useState(0);
  const items = useRef(new Map());
  // Read by the message handler and the screen alike, so it lives in a ref; `version` draws changes.
  const board = useRef({ open: null, pen: null, page: 0, pages: 1 });
  const runs = useRef(moderators);
  runs.current = moderators;
  const changed = () => setVersion((v) => v + 1);
  // What this person did, newest last, so that it can be taken back.
  const history = useRef([]);
  const remember = (id, page) => {
    const before = items.current.get(id) ?? null;
    history.current = [...history.current.slice(-199), { id, page: before?.page ?? page, before }];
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
      saveMeetingBoard(meetingId, page, [...items.current.values()].filter((i) => i.page === page).map(({ by: _, ...i }) => i))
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
  const wipe = (page) => {
    for (const [id, item] of items.current) if (item.page === page) items.current.delete(id);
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
        if (m.free) { if (now.pen?.by === identity) set({ pen: null }); return; }
        const claim = { by: identity, at: Number(m.at) || 0 };
        if (holder() === null || (m.take && moderator) || first(claim, now.pen)) set({ pen: claim });
      } else if (m.t === 'page') {
        if (mayWrite && isPage(m.page) && isPage(m.pages - 1)) set({ page: m.page, pages: Math.max(m.pages, m.page + 1) });
      } else if (m.t === 'item' && valid(m.item)) {
        // Whoever holds the pen may also move and change what others drew. A moved item goes on top.
        if (mayWrite) { if (m.top) items.current.delete(m.item.id); put({ ...m.item, by: identity }); }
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
      try { saved = await getMeetingBoard(meetingId); } catch { return; }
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
  const { open, page, pages } = board.current;
  return {
    open,
    page,
    pages,
    version,
    items: items.current,
    holder: holder(),
    holderName: holder() ? (mine() ? room.localParticipant : room.getParticipantByIdentity(holder()))?.name || 'Someone' : null,
    mine: mine(),
    take,
    release: () => { if (mine()) { flush(); set({ pen: null }); send({ t: 'pen', free: true }); } },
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
      items.current.delete(id);
      changed();
      send({ t: 'del', id });
      keep(from);
    },
    undo: () => {
      if (!mine()) return;
      const i = history.current.findLastIndex((h) => h.page === board.current.page);
      if (i < 0) return;
      const [{ id, before }] = history.current.splice(i, 1);
      keep(board.current.page);
      if (before) { put(before); send({ t: 'item', item: before }); return; }
      items.current.delete(id);
      changed();
      send({ t: 'del', id });
    },
    clear: () => { if (mine()) { wipe(board.current.page); send({ t: 'clear', page: board.current.page }); keep(board.current.page); } },
  };
}
