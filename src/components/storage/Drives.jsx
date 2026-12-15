import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import StatusBar from './StatusBar.jsx';
import { browseStorage, formatBytes, listStoragePeople } from '../../lib/storageApi.js';

/* The Storage sections drawn like "Devices and drives" in Windows: an icon, a name, how full it is and what is
   still free. As in Explorer: click selects, double click (or a tap) opens. */

/** One drive. usage { bytes, quota } draws the bar; detail is the line under it (or alone, when there is no limit). */
export function driveLine(name, { usage, detail } = {}) {
  if (detail) return `${name}  ·  ${detail}`;
  if (!usage) return name;
  return `${name}  ·  ${formatBytes(usage.bytes)} used, ${formatBytes(Math.max(0, usage.quota - usage.bytes))} free of ${formatBytes(usage.quota)}`;
}

function Drive({ name, usage, detail, selected, onSelect, onOpen }) {
  const pct = usage ? Math.min(100, Math.round((usage.bytes / usage.quota) * 100)) : 0;
  const line = detail ?? (usage ? `${formatBytes(Math.max(0, usage.quota - usage.bytes))} free of ${formatBytes(usage.quota)}` : ' ');
  const pointer = useRef('mouse');
  return (
    <button type="button" aria-pressed={selected}
      onPointerDown={(e) => { pointer.current = e.pointerType; }}
      onClick={(e) => { if (e.detail === 0 || pointer.current !== 'mouse') onOpen(); else onSelect(); }}
      onDoubleClick={() => { if (pointer.current === 'mouse') onOpen(); }}
      className={`flex w-full min-w-0 select-none items-center gap-2 rounded-lg border p-2 text-left transition sm:gap-3 ${selected ? 'border-accent bg-tint' : 'border-transparent hover:border-accent/30 hover:bg-tint/40'}`}>
      <svg width="56" height="56" viewBox="0 0 64 64" className="h-9 w-9 flex-none sm:h-14 sm:w-14" aria-hidden="true">
        <path d="M14 20h36l8 18H6z" fill="#e4e4ea" />
        <rect x="6" y="37" width="52" height="14" rx="2" fill="#8b8b96" />
        <circle cx="15" cy="44" r="2.5" fill="#22c55e" />
      </svg>
      <span className="block min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold sm:text-sm">{name}</span>
        {usage && (
          <span className="my-1 block h-3.5 overflow-hidden border border-black/15 bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${name} used`}>
            <span className={`block h-full ${pct >= 90 ? 'bg-red-500' : 'bg-accent'}`} style={{ width: `${usage.bytes ? Math.max(pct, 1) : 0}%` }} />
          </span>
        )}
        <span className={`block truncate text-[11px] sm:text-xs ${pct >= 90 ? 'font-semibold text-red-600' : 'text-muted'}`}>{line}</span>
      </span>
    </button>
  );
}

/** drives: [key, label]. */
export default function Drives({ drives, onOpen }) {
  const [stats, setStats] = useState({});
  const [selected, setSelected] = useState('');
  const keys = drives.map(([key]) => key).join();

  // Read every time the drives are shown, so moves, uploads and deletes show up. A drive that fails to load just has no numbers.
  useEffect(() => {
    let on = true;
    const put = (key, value) => { if (on) setStats((s) => ({ ...s, [key]: value })); };
    const load = {
      shared: () => browseStorage({ scope: 'shared' }).then((d) => ({ usage: d.usage })),
      mine: () => browseStorage({ scope: 'personal' }).then((d) => ({ usage: d.usage })),
      people: () => listStoragePeople().then((people) => ({ usage: { bytes: people.reduce((sum, p) => sum + p.bytes, 0), quota: people.reduce((sum, p) => sum + p.quota, 0) || 1 } })),
      company: () => api('/company-files').then((d) => ({ usage: d.usage })),
    };
    for (const key of keys.split(',')) load[key]().then((value) => put(key, value)).catch(() => {});
    return () => { on = false; };
  }, [keys]);

  const chosen = drives.find(([key]) => key === selected);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
    <nav aria-label="Storage drives" className="min-h-0 flex-1 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget || e.target.tagName === 'UL') setSelected(''); }}>
      <ul className="grid grid-cols-2 gap-1 sm:gap-2 lg:grid-cols-3 2xl:grid-cols-5">
        {drives.map(([key, label]) => (
          <li key={key} className="min-w-0">
            <Drive name={label} usage={stats[key]?.usage} detail={stats[key]?.detail} selected={selected === key} onSelect={() => setSelected(key)} onOpen={() => onOpen(key)} />
          </li>
        ))}
      </ul>
    </nav>
    <StatusBar count={drives.length} selected={chosen ? 1 : 0} detail={chosen ? driveLine(chosen[1], stats[chosen[0]]) : ''} hint="Double click to open." />
    </div>
  );
}
