import { roleLabel, seesCompanyFiles } from '../data/roles.js';
import CompanyFiles from '../components/CompanyFiles.jsx';
import Browser from '../components/storage/Browser.jsx';
import Drives from '../components/storage/Drives.jsx';
import AddressBar from '../components/storage/AddressBar.jsx';
import { useEffect, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { useSearchParams } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import { isSuperAdmin, useSession } from '../lib/session.jsx';
import { formatBytes, listStoragePeople } from '../lib/storageApi.js';

/* Storage: "My storage" is private to you (managers can look into it, nobody else), "Shared" is for everyone.
   Managers also get "Employees" to open someone's personal space, read only. The rules are enforced by the API. */

/** One person: photo, name, role, and how much of their personal space is used. */
function PersonCard({ person: p, onPick }) {
  const pct = p.quota ? Math.min(100, Math.round((p.bytes / p.quota) * 100)) : 0;
  const bar = pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <button type="button" onClick={() => onPick(p.id)} className="group w-full rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-lift">
      <span className="flex items-center gap-3.5">
        <Avatar user={p} path={`/employees/${p.id}/photo`} defer className="grid h-12 w-12 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display font-bold text-white ring-4 ring-tint" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-base font-bold">{p.name}</span>
          <span className="mt-0.5 inline-block max-w-full truncate rounded-full bg-tint px-2.5 py-0.5 text-[11px] font-semibold text-accent-dark">{roleLabel(p.role)}</span>
        </span>
        <span aria-hidden="true" className="text-lg text-muted/60 transition group-hover:translate-x-0.5 group-hover:text-accent">→</span>
      </span>
      <span className="mt-3.5 block h-1.5 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${p.name} personal space used`}>
        <span className={`block h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="mt-1.5 flex justify-between text-xs text-muted">
        <span>{formatBytes(p.bytes)} of {formatBytes(p.quota)}</span>
        <span>{p.files} {p.files === 1 ? 'file' : 'files'}</span>
      </span>
    </button>
  );
}

/** Managers: pick a person to look into their personal storage. */
function People({ onPick }) {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => { listStoragePeople().then(setPeople).catch((err) => setError(err.message)); }, []);
  if (error) return <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>;
  if (!people) return <LoadingSkeleton variant="cards" />;
  const q = query.trim().toLowerCase();
  const shown = people.filter((p) => !q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q));
  return (
    <div className="space-y-4">
      <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or role" aria-label="Search people" className="field sm:max-w-sm" />
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((p) => (
          <li key={p.id}>
            <PersonCard person={p} onPick={onPick} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Storage() {
  const { user } = useSession();
  const boss = isSuperAdmin(user);
  const company = seesCompanyFiles(user?.role);
  const [params, setParams] = useSearchParams();
  // Cut or copied items. Kept here so they can be pasted into another folder or tab.
  const [clipboard, setClipboard] = useState(null);
  const folder = params.get('folder') || '';
  // No tab is the list of drives. Older links to a Shared folder carry only the folder.
  const asked = params.get('tab') || (folder ? 'shared' : '');
  const tab = asked === 'shared' || asked === 'mine' || (asked === 'company' && company) || (asked === 'people' && boss) ? asked : 'home';
  const person = tab === 'people' ? params.get('user') || '' : '';
  const go = (next) => setParams(next, { replace: false });
  const goHome = () => go({});
  const drives = [['shared', 'Shared'], ['mine', 'My storage'], ...(boss ? [['people', 'Employees']] : []), ...(company ? [['company', 'Company files']] : [])];

  return (
    <>
      <div className="flex h-[calc(100dvh-var(--bar)-4rem)] min-h-[28rem] flex-col gap-4 lg:h-[calc(100dvh-var(--bar)-5rem)]">
        {tab === 'home' && (
          <div>
            <h1 className="text-2xl">Storage</h1>
            <p className="mt-1 text-sm text-muted">Keep important files here. My storage is private to you, Shared is for everyone.</p>
          </div>
        )}
        {/* Folders draw their own address bar, with the full path. */}
        {(tab === 'company' || (tab === 'people' && !person)) && (
          <AddressBar crumbs={[{ key: 'home', label: 'Storage', onClick: goHome }, { key: tab, label: drives.find(([k]) => k === tab)?.[1], onClick: () => go({ tab }) }]} />
        )}
        {tab === 'home' ? <Drives drives={drives} onOpen={(key) => go({ tab: key })} />
          : tab === 'company' ? <div className="min-h-0 flex-1 overflow-y-auto"><CompanyFiles /></div>
          : tab === 'people' && !person
          ? <div className="min-h-0 flex-1 overflow-y-auto"><People onPick={(id) => go({ tab: 'people', user: id })} /></div>
          : <Browser key={`${tab}:${person}`} scope={tab === 'shared' ? 'shared' : 'personal'} userId={person} folderId={folder} clipboard={clipboard} setClipboard={setClipboard} onHome={goHome} onPeople={() => go({ tab: 'people' })}
              onFolder={(id) => go({ tab, ...(person ? { user: person } : {}), ...(id ? { folder: id } : {}) })} />}
      </div>
    </>
  );
}
