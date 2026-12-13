import { useState } from 'react';
import { Labelled, plain, lit, popup, round, useDismiss } from './MeetingControls.jsx';
import Icon from './meetingIcons.jsx';

export const LAYOUTS = [['auto', 'Auto'], ['tiles', 'Tiles'], ['spotlight', 'Spotlight']];
const SHORTCUTS = [['Ctrl + D', 'Microphone'], ['Ctrl + E', 'Camera'], ['Hold Space', 'Talk while muted']];

/** One of the menu's things as a button. */
export function BarButton({ text, label, icon, run, active }) {
  return (
    <Labelled text={text}>
      <button type="button" onClick={run} aria-pressed={active} aria-label={label} title={label} className={`${round} ${active ? lit : plain}`}><Icon name={icon} /></button>
    </Labelled>
  );
}

const SECTIONS = [['view', 'View'], ['meeting', 'Meeting'], ['host', 'Host controls']];

/** Everything that is not needed all the time: the view, meeting tools and the host's controls. */
export default function MoreMenu({ layout, onLayout, items }) {
  const [open, setOpen] = useState(false);
  const [close] = useState(() => () => setOpen(false));
  const box = useDismiss(open, close);
  const shown = items.filter(Boolean);
  const heading = 'px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-muted';
  return (
    <Labelled text="More">
      <div ref={box} className="static sm:relative">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="More options" title="More options" className={`${round} ${open ? lit : plain}`}><Icon name="more" /></button>
        {open && (
          <div role="menu" className={`${popup} right-2 max-h-[70vh] w-72 overflow-y-auto sm:left-1/2 sm:right-auto sm:-translate-x-1/2`}>
            <p className={heading}>Layout</p>
            <div className="mx-1.5 flex rounded-full bg-soft p-1">
              {LAYOUTS.map(([value, label]) => (
                <button key={value} type="button" role="menuitemradio" aria-checked={layout === value} onClick={() => { close(); onLayout(value); }}
                  className={`flex-1 rounded-full py-1.5 text-[12.5px] font-semibold ${layout === value ? 'bg-surface text-accent shadow-card' : 'text-muted hover:text-accent'}`}>{label}</button>
              ))}
            </div>
            {SECTIONS.map(([group, name]) => {
              const own = shown.filter((item) => item.group === group);
              // A section whose only things are already on the bar is not shown on wider screens.
              return own.length > 0 && (
                <div key={group} role="group" aria-label={name} className={`mt-1.5 border-t border-line pt-0.5 ${own.every((item) => item.phoneOnly) ? 'sm:hidden' : ''}`}>
                  <p className={heading}>{name}</p>
                  {own.map((item) => (
                    <button key={item.label} type="button" role="menuitem" onClick={() => { close(); item.run(); }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13.5px] font-medium hover:bg-soft ${item.active ? 'text-accent' : 'text-ink'} ${item.phoneOnly ? 'sm:hidden' : ''}`}>
                      <span className="text-accent"><Icon name={item.icon} size={17} /></span>
                      <span className="min-w-0 flex-1">{item.label}</span>
                      {item.active && <span className="rounded-full bg-tint px-2 py-0.5 text-[10.5px] font-bold uppercase text-accent-dark">On</span>}
                    </button>
                  ))}
                </div>
              );
            })}
            <dl className="mt-1.5 space-y-1 border-t border-line px-3 py-2 text-[12px] text-muted max-sm:hidden">
              {SHORTCUTS.map(([keys, what]) => <div key={keys} className="flex justify-between gap-3"><dt>{what}</dt><dd className="font-semibold">{keys}</dd></div>)}
            </dl>
          </div>
        )}
      </div>
    </Labelled>
  );
}
