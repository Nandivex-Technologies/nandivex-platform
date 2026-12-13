import { useState } from 'react';
import { plain, lit, useDismiss } from './MeetingControls.jsx';
import Icon from './meetingIcons.jsx';

/** The link button in the header. Those who may invite guests choose which link; everyone else just copies. */
export default function InviteMenu({ onTeam, onGuest }) {
  const [open, setOpen] = useState(false);
  const [close] = useState(() => () => setOpen(false));
  const box = useDismiss(open, close);
  const items = onGuest && [
    { label: 'Team link', note: 'For people with a portal login', run: onTeam },
    { label: 'Guest link', note: 'For someone outside the company, no login', run: () => onGuest(false) },
    { label: 'New guest link', note: 'Stops the one you shared before', run: () => onGuest(true) },
  ];
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={onGuest ? () => setOpen((v) => !v) : onTeam} aria-expanded={onGuest ? open : undefined}
        aria-label={onGuest ? 'Invite' : 'Copy meeting link'} title={onGuest ? 'Invite' : 'Copy meeting link'} className={`grid h-9 w-9 place-items-center rounded-full border ${open ? lit : plain}`}><Icon name="link" size={16} /></button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-64 max-w-[80vw] rounded-2xl border border-line bg-surface p-1.5 shadow-lift max-sm:-right-24">
          {items.map((item) => (
            <button key={item.label} type="button" role="menuitem" onClick={() => { close(); item.run(); }} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-soft">
              <span className="block text-[13.5px] font-semibold">{item.label}</span>
              <span className="block text-[11.5px] text-muted">{item.note}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
