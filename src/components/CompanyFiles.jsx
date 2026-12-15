import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import LoadingSkeleton from './LoadingSkeleton.jsx';
import AttachmentPreviewDialog from './tasks/AttachmentPreview.jsx';
import { FileArt, FolderBack, FolderFront } from './FileArt.jsx';
import { useToast } from './Toast.jsx';
import { api, apiBlob } from '../lib/api.js';
import { formatBytes } from '../lib/storageApi.js';
import { useNearViewport } from '../lib/useNearViewport.js';
import AddressBar from './storage/AddressBar.jsx';
import SearchBox from './storage/SearchBox.jsx';
import StatusBar from './storage/StatusBar.jsx';

/* Company files (Founder and Co-Founder): a folder for each person, and inside it their tasks, standup images and
   HR letters. Files removed from a task or standup are still here. View and download only.
   Like Explorer: click selects (details at the bottom), double click or a tap opens. */

const KINDS = [['task', 'Tasks'], ['standup', 'Standup'], ['hr', 'HR letters']];
const GRID = 'grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6';
const STEP = 60;
const when = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const hasThumb = (file) => /^image\/(png|jpe?g|gif|webp|avif|bmp)/.test(file.contentType) && (file.size || 0) <= 8 * 1024 * 1024;
const count = (n) => `${n} ${n === 1 ? 'file' : 'files'}`;

async function open(file) {
  const blob = await apiBlob(file.path, { cache: 'no-store' });
  if (!blob) throw new Error('This file is no longer available.');
  return blob;
}

/** A small picture of an image file, loaded when it scrolls near. The file page shows while loading or if it fails. */
function Thumb({ file }) {
  const [ref, ready] = useNearViewport(true);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    let made = '';
    open(file).then((blob) => {
      if (!live) return;
      made = URL.createObjectURL(blob.type === file.contentType ? blob : blob.slice(0, blob.size, file.contentType));
      setUrl(made);
    }).catch(() => {});
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [file.path, file.contentType, ready]);
  return (
    <span ref={ref} className="block h-full w-full">
      {url ? <img src={url} alt="" decoding="async" onError={() => setUrl('')} className="h-full w-full rounded-md object-cover shadow-sm" /> : <FileArt name={file.name} />}
    </span>
  );
}

/** Click selects, double click opens; on touch a tap opens. */
function usePick(onSelect, onOpen) {
  const pointer = useRef('mouse');
  return {
    onPointerDown: (e) => { pointer.current = e.pointerType; },
    onClick: (e) => { if (e.detail === 0 || pointer.current !== 'mouse') onOpen(); else onSelect(); },
    onDoubleClick: () => { if (pointer.current === 'mouse') onOpen(); },
  };
}
const TILE = (on) => `relative rounded-xl border p-2 transition ${on ? 'border-accent/60 bg-tint' : 'border-transparent hover:border-accent/30 hover:bg-tint/40'}`;

function Folder({ name, files, selected, onSelect, onOpen }) {
  const peek = files.find(hasThumb) || files[0];
  const pick = usePick(onSelect, onOpen);
  return (
    <li className={TILE(selected)}>
      <button type="button" {...pick} title={name} aria-pressed={selected} className="flex w-full select-none flex-col items-center gap-2 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <span className="pointer-events-none relative block h-24 w-24 sm:h-28 sm:w-28">
          <FolderBack />
          {peek && (
            <span className="absolute left-[14%] top-[6%] block h-[56%] w-[72%] -rotate-2 overflow-hidden rounded-[3px] bg-white shadow-sm ring-1 ring-black/10">
              {hasThumb(peek) ? <Thumb file={peek} /> : <span className="grid h-full w-full place-items-start justify-center pt-1.5 text-[13px] font-extrabold text-accent-dark">{(peek.name.split('.').pop() || 'file').slice(0, 4).toUpperCase()}</span>}
            </span>
          )}
          <FolderFront />
        </span>
        <span className="pointer-events-none block w-full">
          <span className="line-clamp-2 break-words text-[13px] font-semibold leading-snug">{name}</span>
          <span className="mt-0.5 block text-[11px] text-muted">{count(files.length)}</span>
        </span>
      </button>
    </li>
  );
}

function FileTile({ file, selected, onSelect, onView, onDownload }) {
  const pick = usePick(onSelect, onView);
  return (
    <li className={TILE(selected)}>
      <button type="button" {...pick} title={file.name} aria-pressed={selected} className="flex w-full select-none flex-col items-center gap-2 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <span className="pointer-events-none block h-24 w-24 sm:h-28 sm:w-28">{hasThumb(file) ? <Thumb file={file} /> : <FileArt name={file.name} />}</span>
        <span className="pointer-events-none block w-full">
          <span className="line-clamp-2 break-words text-[13px] font-semibold leading-snug">{file.name}</span>
          <span className="mt-0.5 block truncate text-[11px] text-muted">{when(file.date)}{file.size ? `, ${formatBytes(file.size)}` : ''}</span>
          {(file.proof || file.removed) && (
            <span className="mt-1 flex flex-wrap justify-center gap-1">
              {file.proof && <span className="rounded-full bg-tint px-2 py-0.5 text-[10px] font-semibold text-accent-dark">Proof</span>}
              {file.removed && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Removed, kept here</span>}
            </span>
          )}
        </span>
      </button>
      <button type="button" onClick={onDownload} aria-label={`Download ${file.name}`} title="Download"
        className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-surface/90 text-muted shadow-sm transition hover:bg-tint hover:text-accent">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11m-5-4 5 5 5-5M5 20h14" /></svg>
      </button>
    </li>
  );
}

/** Files gathered under a key, keeping the newest-first order they arrived in. */
function groups(files, key) {
  const map = new Map();
  for (const file of files) {
    const k = key(file);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(file);
  }
  return [...map];
}

export default function CompanyFiles({ onHome }) {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(STEP);
  const [preview, setPreview] = useState(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');

  useEffect(() => {
    let live = true;
    api('/company-files').then((d) => { if (live) setData(d); }).catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, []);

  const files = useMemo(() => [...(data?.files || [])].sort((a, b) => b.date.localeCompare(a.date)), [data]);
  const personId = params.get('person') || '';
  const kind = params.get('kind') || '';
  const taskId = params.get('task') || '';
  const mine = files.filter((f) => f.personId === personId);
  const inKind = mine.filter((f) => f.type === kind);
  const inTask = inKind.filter((f) => f.taskId === taskId);
  const go = (next) => { setLimit(STEP); setSelected(''); setQuery(''); setParams({ tab: 'company', ...next }); };

  async function view(file) {
    setPreview({ id: file.id, name: file.name, type: file.contentType });
    try {
      const blob = await open(file);
      setPreview((p) => (p?.id === file.id ? { ...p, file: blob.type === file.contentType ? blob : blob.slice(0, blob.size, file.contentType) } : p));
    } catch (err) {
      setPreview((p) => (p?.id === file.id ? { ...p, error: err.message } : p));
    }
  }

  async function download(file) {
    try {
      const url = URL.createObjectURL(await open(file));
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(err.message);
    }
  }

  if (error) return <p role="alert" className="text-sm text-red-600">{error}</p>;
  if (!data) return <LoadingSkeleton />;

  const q = query.trim().toLowerCase();
  const tiles = (list) => (
    <>
      <ul className={GRID}>{list.slice(0, limit).map((f) => <FileTile key={f.id} file={f} selected={selected === f.id} onSelect={() => setSelected(f.id)} onView={() => view(f)} onDownload={() => download(f)} />)}</ul>
      {list.length > limit && <div className="text-center"><button type="button" className="btn-line !py-2 text-[13px]" onClick={() => setLimit(limit + STEP)}>Show more</button></div>}
    </>
  );
  const empty = <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">{q ? 'Nothing matches.' : 'No files here yet.'}</p>;

  const crumbs = [{ key: 'home', label: 'Storage', onClick: onHome }, { key: 'company', label: 'Company files', onClick: () => go({}) }];
  if (mine.length) crumbs.push({ key: 'p', label: mine[0].person, onClick: () => go({ person: personId }) });
  if (inKind.length) crumbs.push({ key: 'k', label: KINDS.find(([k]) => k === kind)?.[1] || kind, onClick: () => go({ person: personId, kind }) });
  if (kind === 'task' && inTask.length) crumbs.push({ key: 't', label: inTask[0].task, onClick: () => go({ person: personId, kind, task: taskId }) });

  // What is listed here: folders as [id, name, files, open], or files.
  let folders = null;
  let list = [];
  if (!mine.length) {
    folders = groups(files, (f) => f.personId).sort((a, b) => a[1][0].person.localeCompare(b[1][0].person))
      .map(([id, l]) => [id, l[0].person, l, () => go({ person: id })]);
  } else if (!inKind.length) {
    folders = KINDS.map(([k, label]) => [k, label, mine.filter((f) => f.type === k), () => go({ person: personId, kind: k })]).filter(([, , l]) => l.length);
  } else if (kind === 'task' && !inTask.length) {
    folders = groups(inKind, (f) => f.taskId).map(([id, l]) => [id, l[0].task, l, () => go({ person: personId, kind, task: id })]);
  } else {
    list = (kind === 'task' ? inTask : inKind).filter((f) => !q || f.name.toLowerCase().includes(q));
  }
  if (folders) folders = folders.filter(([, name]) => !q || name.toLowerCase().includes(q));
  const total = folders ? folders.length : list.length;
  const chosenFolder = folders?.find(([id]) => id === selected);
  const chosenFile = list.find((f) => f.id === selected);
  const detail = chosenFolder ? `${chosenFolder[1]}  ·  Folder  ·  ${count(chosenFolder[2].length)}`
    : chosenFile ? [chosenFile.name, chosenFile.contentType, chosenFile.size ? formatBytes(chosenFile.size) : '', when(chosenFile.date)].filter(Boolean).join('  ·  ') : '';

  let body;
  if (folders) body = folders.length ? <ul className={GRID}>{folders.map(([id, name, l, openIt]) => <Folder key={id} name={name} files={l} selected={selected === id} onSelect={() => setSelected(id)} onOpen={openIt} />)}</ul> : empty;
  else body = list.length ? tiles(list) : empty;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
        <AddressBar crumbs={crumbs} />
        <SearchBox value={query} onChange={(v) => { setQuery(v); setSelected(''); }} placeholder="Search this folder" />
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto" onClick={(e) => { if (!e.target.closest('button')) setSelected(''); }}>{body}</div>
      <StatusBar count={total} selected={chosenFolder || chosenFile ? 1 : 0} detail={detail} hint="Double click to open." />
      {preview && <AttachmentPreviewDialog file={preview.file} name={preview.name} type={preview.type} error={preview.error} onClose={() => setPreview(null)} />}
    </div>
  );
}
