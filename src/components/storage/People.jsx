import { useEffect, useRef, useState } from 'react';
import Avatar from '../Avatar.jsx';
import LoadingSkeleton from '../LoadingSkeleton.jsx';
import { FolderBack, FolderFront } from '../FileArt.jsx';
import { roleLabel } from '../../data/roles.js';
import { formatBytes, listStoragePeople } from '../../lib/storageApi.js';
import StatusBar from './StatusBar.jsx';

/* Super Admin: everyone's personal storage as folders. Their photo peeks out of the folder. Click selects (the
   details show at the bottom), double click or a tap opens. */

function Person({ person: p, selected, onSelect, onOpen }) {
  const pointer = useRef('mouse');
  return (
    <button type="button" title={p.name} aria-pressed={selected}
      onPointerDown={(e) => { pointer.current = e.pointerType; }}
      onClick={(e) => { if (e.detail === 0 || pointer.current !== 'mouse') onOpen(); else onSelect(); }}
      onDoubleClick={() => { if (pointer.current === 'mouse') onOpen(); }}
      className={`flex w-full select-none flex-col items-center gap-2 rounded-xl border p-2 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${selected ? 'border-accent/60 bg-tint' : 'border-transparent hover:border-accent/30 hover:bg-tint/40'}`}>
      <span className="pointer-events-none relative block h-24 w-24 sm:h-28 sm:w-28">
        <FolderBack />
        <span className="absolute left-[14%] top-[6%] block h-[56%] w-[72%] -rotate-2 overflow-hidden rounded-[3px] bg-white shadow-sm ring-1 ring-black/10">
          <Avatar user={p} path={`/employees/${p.id}/photo`} defer className="grid h-full w-full place-items-center overflow-hidden bg-accent font-display text-2xl font-bold text-white" />
        </span>
        <FolderFront />
      </span>
      <span className="pointer-events-none block w-full">
        <span className="line-clamp-2 break-words text-[13px] font-semibold leading-snug">{p.name}</span>
        <span className="mt-0.5 block truncate text-[11px] text-muted">{roleLabel(p.role)}</span>
      </span>
    </button>
  );
}

export default function People({ query, onPick }) {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  useEffect(() => { listStoragePeople().then(setPeople).catch((err) => setError(err.message)); }, []);
  if (error) return <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>;
  if (!people) return <LoadingSkeleton variant="files" count={6} />;

  const q = query.trim().toLowerCase();
  const shown = people.filter((p) => !q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q));
  const chosen = shown.find((p) => p.id === selected);
  const detail = chosen ? [chosen.name, roleLabel(chosen.role), `${formatBytes(chosen.bytes)} of ${formatBytes(chosen.quota)} used`, `${chosen.files} ${chosen.files === 1 ? 'file' : 'files'}`].join('  ·  ') : '';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="min-h-0 flex-1 overflow-y-auto" onClick={(e) => { if (!e.target.closest('button')) setSelected(''); }}>
        {shown.length === 0
          ? <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">Nobody matches.</p>
          : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {shown.map((p) => (
                <li key={p.id}><Person person={p} selected={selected === p.id} onSelect={() => setSelected(p.id)} onOpen={() => onPick(p.id)} /></li>
              ))}
            </ul>
          )}
      </div>
      <StatusBar count={shown.length} selected={chosen ? 1 : 0} detail={detail} hint="Double click to open." />
    </div>
  );
}
