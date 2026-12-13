import { useEffect, useRef, useState } from 'react';
import Icon from './meetingIcons.jsx';
import Select from './Select.jsx';

/* The whiteboard's one row of tools on a wide screen. `ui` is what the board lets the buttons read and do. */

// Tool, icon, keyboard key, label.
export const TOOLS = [['move', 'move', 'v', 'Select, move and resize'], ['pen', 'pen', 'p', 'Draw with pen'], ['pencil', 'pencil', 'i', 'Draw a fine pencil line'], ['mark', 'mark', 'h', 'Highlight over text or drawings'], ['erase', 'eraser', 'e', 'Erase by rubbing over drawings'], ['line', 'line', 'l', 'Draw a straight line; hold Shift for exact angles'], ['arrow', 'arrow', 'a', 'Draw an arrow; end it on a shape to connect them'], ['rect', 'rect', 'r', 'Draw a rectangle; hold Shift for a square'], ['ellipse', 'ellipse', 'o', 'Draw an oval; hold Shift for a circle'], ['diamond', 'diamond', 'd', 'Draw a diamond for a decision step'], ['triangle', 'triangle', 'g', 'Draw a triangle'], ['text', 'text', 't', 'Write text on the board'], ['note', 'note', 'n', 'Add a sticky note'], ['table', 'table', 'b', 'Insert a table; drag to set its size'], ['laser', 'laser', 'k', 'Point with a laser; it leaves no mark']];
const SIZES = [20, 24, 32, 40, 52, 72];

// A click on the toolbar must not take the cursor out of the words being typed.
const hold = (e) => e.preventDefault();

function Group({ name, children }) {
  return <div role="group" aria-label={name} className="flex flex-none items-center gap-0.5 rounded-xl bg-soft p-1">{children}</div>;
}

function Button({ icon, label, on, run }) {
  return (
    <button type="button" onMouseDown={hold} onClick={run} aria-pressed={on === undefined ? undefined : !!on} aria-label={label} title={label}
      className={`grid h-9 w-9 flex-none place-items-center rounded-lg transition ${on ? 'bg-accent text-white shadow-card' : 'text-ink hover:bg-surface hover:text-accent hover:shadow-card'}`}>
      <Icon name={icon} size={18} />
    </button>
  );
}

const MOST = 8;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The table's size, picked by pointing at a square of a small grid. It opens as soon as the table tool is taken up. */
function TableSize({ grid: [rows, cols], setGrid, up }) {
  const [open, setOpen] = useState(true);
  const [over, setOver] = useState(null); // the square under the pointer
  const wrap = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape); };
  }, [open]);
  const [r, c] = over ?? [rows, cols];
  return (
    <div ref={wrap} className="relative flex-none">
      <button type="button" onMouseDown={hold} onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open} title="Choose how many rows and columns the table gets"
        className={`flex h-11 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-[12.5px] font-semibold text-ink transition ${open ? 'bg-tint text-accent-dark' : 'bg-soft hover:text-accent'}`}>
        <Icon name="grid" size={17} />{rows} × {cols}
      </button>
      {open && (
        <div role="dialog" aria-label="Table size" className={`select-pop absolute right-0 z-40 w-max rounded-2xl border border-line bg-surface p-3 shadow-lift ${up ? 'bottom-full mb-2' : 'top-full mt-2'}`}>
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${MOST}, 1.25rem)` }} onPointerLeave={() => setOver(null)}>
            {Array.from({ length: MOST * MOST }, (_, i) => {
              const at = [Math.floor(i / MOST) + 1, (i % MOST) + 1];
              const on = at[0] <= r && at[1] <= c;
              return (
                <button key={i} type="button" aria-label={`${count(at[0], 'row')}, ${count(at[1], 'column')}`} onMouseDown={hold}
                  onPointerEnter={() => setOver(at)} onFocus={() => setOver(at)} onClick={() => { setGrid(at); setOpen(false); }}
                  className={`h-5 w-5 rounded-[5px] border transition-colors ${on ? 'border-accent bg-accent/80' : 'border-line bg-soft'}`} />
              );
            })}
          </div>
          <p className="mt-2 text-center text-[12px] font-semibold text-muted">{count(r, 'row')} × {count(c, 'column')}</p>
        </div>
      )}
    </div>
  );
}

/** What only matters for the thing in hand (text, table, selection) floats over the board, so that showing it takes
    no room from the board. It sits at the bottom, or at the top while the thing in hand is low down. */
export function BoardContextBar({ ui }) {
  const { look } = ui;
  if (!ui.words && ui.tool !== 'table' && !ui.picked && !ui.asking) return null;
  return (
    <div data-keep role="toolbar" aria-label="Options" className={`absolute left-1/2 z-30 flex w-max -translate-x-1/2 items-center gap-2 rounded-2xl border border-line bg-surface p-1 shadow-lift ${ui.atTop ? 'top-2' : 'bottom-2'}`}>
      {ui.words && (
        <Group name="Text">
          <Select compact drop={ui.atTop ? 'down' : 'up'} aria-label="Text size" className="w-[4.6rem]" value={look.size ?? 32} onChange={(size) => ui.restyle({ size })}
            options={[...new Set([...SIZES, look.size ?? 32])].sort((x, y) => x - y).map((n) => ({ value: n, label: String(n) }))} />
          <Button icon="bold" label="Bold text (Ctrl+B)" on={look.bold} run={() => ui.restyle({ bold: !look.bold })} />
          <Button icon="italic" label="Italic text (Ctrl+I)" on={look.italic} run={() => ui.restyle({ italic: !look.italic })} />
        </Group>
      )}
      {ui.tool === 'table' && <TableSize grid={ui.grid} setGrid={ui.setGrid} up={!ui.atTop} />}
      {ui.picked && (
        <Group name="Selection">
          <Button icon="copy" label="Make a copy of the selected item (C)" run={ui.picked.copy} />
          <Button icon="front" label="Move the selected item in front of others" run={ui.picked.raise} />
          <Button icon="toBack" label="Move the selected item behind others" run={ui.picked.lower} />
          <button type="button" onMouseDown={hold} onClick={ui.picked.remove} aria-label="Delete the selected item (Del)" title="Delete the selected item (Del)" className="grid h-9 w-9 flex-none place-items-center rounded-lg text-red-600 transition hover:bg-red-600 hover:text-white">
            <Icon name="trash" size={18} />
          </button>
        </Group>
      )}
      {ui.asking && (
        <Group name="Clear the page">
          <span className="whitespace-nowrap px-2 text-[12px] font-semibold text-ink">Erase everything on this page?</span>
          <button type="button" onClick={ui.clear} className="h-9 whitespace-nowrap rounded-lg bg-red-600 px-3 text-[12px] font-semibold text-white">Yes, clear all</button>
          <button type="button" onClick={() => ui.setAsking(false)} className="h-9 rounded-lg px-2 text-[12px] font-semibold text-muted">Cancel</button>
        </Group>
      )}
    </div>
  );
}

export default function BoardToolbar({ ui }) {
  const tools = (...values) => values.map((value) => {
    const [, icon, short, label] = TOOLS.find(([id]) => id === value);
    return <Button key={value} icon={icon} label={`${label} (${short.toUpperCase()})`} on={ui.tool === value} run={() => ui.pick(value)} />;
  });
  return (
    <div data-keep role="toolbar" aria-label="Whiteboard tools" className="w-full flex-none overflow-x-auto border-b border-line bg-surface [scrollbar-width:thin]">
      <div className="mx-auto flex w-max items-center gap-2 px-2 py-1.5">
      <Group name="Draw">{tools('move', 'pen', 'pencil', 'mark', 'erase', 'laser')}</Group>
      <button type="button" onMouseDown={hold} onClick={() => ui.setAuto(!ui.auto)} aria-pressed={ui.auto} aria-label="Auto shape" title="Make hand-drawn lines and shapes neat (Ctrl+Z brings back your drawing)"
        className={`flex h-11 flex-none items-center gap-1.5 rounded-xl px-3 text-[12px] font-semibold transition ${ui.auto ? 'bg-accent text-white shadow-card' : 'bg-soft text-muted hover:text-accent'}`}>
        <Icon name="auto" size={17} />Auto shape
      </button>
      <Group name="Shapes">
        {tools('line', 'arrow', 'rect', 'ellipse', 'diamond', 'triangle')}
        <Button icon="fill" label="Fill new shapes with a light colour" on={ui.filled} run={() => ui.setFilled(!ui.filled)} />
      </Group>
      <Group name="Insert">
        {tools('text', 'note', 'table')}
        <Button icon="image" label="Insert a picture or screenshot (Ctrl+V)" run={ui.addPicture} />
      </Group>
      <Group name="Colour">
        {ui.colors.map(([value, label]) => (
          <button key={value} type="button" onMouseDown={hold} onClick={() => ui.setColor(value)} aria-pressed={ui.color === value} aria-label={label} title={`${label} colour`} className="grid h-9 w-8 flex-none place-items-center">
            <span className={`h-6 w-6 rounded-full border-2 border-surface transition ${ui.color === value ? 'ring-2 ring-accent' : 'ring-1 ring-line'}`} style={{ background: value }} />
          </button>
        ))}
      </Group>
      <Group name="Thickness">
        {ui.widths.map(([value, label]) => (
          <button key={value} type="button" onMouseDown={hold} onClick={() => ui.setWidth(value)} aria-pressed={ui.width === value} aria-label={label} title={`${label} line`}
            className={`grid h-9 w-8 flex-none place-items-center rounded-lg ${ui.width === value ? 'bg-surface ring-2 ring-accent' : 'hover:bg-surface'}`}><span className="rounded-full bg-ink" style={{ width: value, height: value }} /></button>
        ))}
      </Group>
      <Group name="Page">
        <button type="button" onMouseDown={hold} onClick={() => ui.setAsking(true)} title="Erase everything on this page" className="h-9 flex-none whitespace-nowrap rounded-lg px-3 text-[12px] font-semibold text-muted transition hover:bg-surface hover:text-red-600">Clear page</button>
      </Group>
      </div>
    </div>
  );
}
