import { useState } from 'react';
import { Labelled, plain, lit, popup, round, useDismiss } from './MeetingControls.jsx';
import Icon from './meetingIcons.jsx';

export const LAYOUTS = [['auto', 'Auto'], ['tiles', 'Tiles'], ['spotlight', 'Spotlight']];
const SHORTCUTS = [['Ctrl + D', 'Microphone'], ['Ctrl + E', 'Camera'], ['Hold Space', 'Talk while muted']];

/** The rest of the controls: layout, full screen, small window, own video and the keyboard shortcuts. */
export default function MoreMenu({ layout, onLayout, items }) {
  const [open, setOpen] = useState(false);
  const [close] = useState(() => () => setOpen(false));
  const box = useDismiss(open, close);
  return (
    <Labelled text="More">
      <div ref={box} className="static sm:relative">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="More options" title="More options" className={`${round} ${open ? lit : plain}`}><Icon name="more" /></button>
        {open && (
          <div role="menu" className={`${popup} right-2 max-h-[70vh] w-64 overflow-y-auto sm:right-0`}>
            <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-muted">Layout</p>
            <div className="mx-1.5 flex rounded-full bg-soft p-1">
              {LAYOUTS.map(([value, label]) => (
                <button key={value} type="button" role="menuitemradio" aria-checked={layout === value} onClick={() => { close(); onLayout(value); }}
                  className={`flex-1 rounded-full py-1.5 text-[12.5px] font-semibold ${layout === value ? 'bg-surface text-accent shadow-card' : 'text-muted hover:text-accent'}`}>{label}</button>
              ))}
            </div>
            <div className="mt-1.5 border-t border-line pt-1.5">
              {items.filter(Boolean).map((item) => (
                <button key={item.label} type="button" role="menuitem" onClick={() => { close(); item.run(); }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13.5px] font-medium text-ink hover:bg-soft ${item.phoneOnly ? 'sm:hidden' : ''}`}>
                  <span className="text-accent"><Icon name={item.icon} size={17} /></span>{item.label}
                </button>
              ))}
            </div>
            <dl className="mt-1.5 space-y-1 border-t border-line px-3 py-2 text-[12px] text-muted max-sm:hidden">
              {SHORTCUTS.map(([keys, what]) => <div key={keys} className="flex justify-between gap-3"><dt>{what}</dt><dd className="font-semibold">{keys}</dd></div>)}
            </dl>
          </div>
        )}
      </div>
    </Labelled>
  );
}
