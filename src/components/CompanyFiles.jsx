import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import LoadingSkeleton from './LoadingSkeleton.jsx';
import AttachmentPreviewDialog from './tasks/AttachmentPreview.jsx';
import { FileArt, FolderBack, FolderFront } from './FileArt.jsx';
import { useToast } from './Toast.jsx';
import { api, apiBlob } from '../lib/api.js';
import { formatBytes } from '../lib/storageApi.js';
import { useNearViewport } from '../lib/useNearViewport.js';

/* Company files (Founder and Co-Founder): a folder for each person, and inside it their tasks, standup images and
   HR letters. Files removed from a task or standup are still here. View and download only. */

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

function Folder({ name, files, onOpen }) {
  const peek = files.find(hasThumb) || files[0];
  return (
    <li className="rounded-xl border border-transparent p-2 transition hover:border-accent/30 hover:bg-tint/40">
      <button type="button" onClick={onOpen} title={name} className="flex w-full flex-col items-center gap-2 text-center">
        <span className="relative block h-24 w-24 sm:h-28 sm:w-28">
          <FolderBack />
          {peek && (
            <span className="absolute left-[14%] top-[6%] block h-[56%] w-[72%] -rotate-2 overflow-hidden rounded-[3px] bg-white shadow-sm ring-1 ring-black/10">
              {hasThumb(peek) ? <Thumb file={peek} /> : <span className="grid h-full w-full place-items-start justify-center pt-1.5 text-[13px] font-extrabold text-accent-dark">{(peek.name.split('.').pop() || 'file').slice(0, 4).toUpperCase()}</span>}
            </span>
          )}
          <FolderFront />
        </span>
        <span className="block w-full">
          <span className="line-clamp-2 break-words text-[13px] font-semibold leading-snug">{name}</span>
          <span className="mt-0.5 block text-[11px] text-muted">{count(files.length)}</span>
        </span>
      </button>
    </li>
  );
}

function FileTile({ file, note, onView, onDownload }) {
  return (
    <li className="relative rounded-xl border border-transparent p-2 transition hover:border-accent/30 hover:bg-tint/40">
      <button type="button" onClick={onView} title={file.name} className="flex w-full flex-col items-center gap-2 text-center">
        <span className="block h-24 w-24 sm:h-28 sm:w-28">{hasThumb(file) ? <Thumb file={file} /> : <FileArt name={file.name} />}</span>
        <span className="block w-full">
          <span className="line-clamp-2 break-words text-[13px] font-semibold leading-snug">{file.name}</span>
          <span className="mt-0.5 block truncate text-[11px] text-muted">{note || `${when(file.date)}${file.size ? `, ${formatBytes(file.size)}` : ''}`}</span>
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

export default function CompanyFiles() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(STEP);
  const [preview, setPreview] = useState(null);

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
  const go = (next) => { setLimit(STEP); setParams({ tab: 'company', ...next }); };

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

  const { bytes, quota } = data.usage;
  const pct = Math.min(100, Math.round((bytes / quota) * 100));
  const tiles = (list, note) => (
    <>
      <ul className={GRID}>{list.slice(0, limit).map((f) => <FileTile key={f.id} file={f} note={note?.(f)} onView={() => view(f)} onDownload={() => download(f)} />)}</ul>
      {list.length > limit && <div className="text-center"><button type="button" className="btn-line !py-2 text-[13px]" onClick={() => setLimit(limit + STEP)}>Show more</button></div>}
    </>
  );
  const empty = <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">No files here yet.</p>;

  const text = query.trim().toLowerCase();
  const crumbs = [['Company files', {}]];
  if (mine.length) crumbs.push([mine[0].person, { person: personId }]);
  if (inKind.length) crumbs.push([KINDS.find(([k]) => k === kind)?.[1] || kind, { person: personId, kind }]);
  if (kind === 'task' && inTask.length) crumbs.push([inTask[0].task, { person: personId, kind, task: taskId }]);

  let body;
  if (text) {
    const found = files.filter((f) => `${f.name} ${f.person} ${f.task || ''}`.toLowerCase().includes(text));
    body = found.length ? tiles(found, (f) => `${f.person}, ${when(f.date)}`) : empty;
  } else if (!mine.length) {
    const people = groups(files, (f) => f.personId).sort((a, b) => a[1][0].person.localeCompare(b[1][0].person));
    body = people.length ? <ul className={GRID}>{people.map(([id, list]) => <Folder key={id} name={list[0].person} files={list} onOpen={() => go({ person: id })} />)}</ul> : empty;
  } else if (!inKind.length) {
    body = (
      <ul className={GRID}>
        {KINDS.map(([k, label]) => [k, label, mine.filter((f) => f.type === k)]).filter(([, , list]) => list.length)
          .map(([k, label, list]) => <Folder key={k} name={label} files={list} onOpen={() => go({ person: personId, kind: k })} />)}
      </ul>
    );
  } else if (kind === 'task' && !inTask.length) {
    body = <ul className={GRID}>{groups(inKind, (f) => f.taskId).map(([id, list]) => <Folder key={id} name={list[0].task} files={list} onOpen={() => go({ person: personId, kind, task: id })} />)}</ul>;
  } else {
    body = tiles(kind === 'task' ? inTask : inKind);
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Company file space used">
          <div className={`h-full rounded-full ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
        </div>
        <p className={`mt-1 text-xs ${pct >= 90 ? 'font-semibold text-red-600' : pct >= 70 ? 'font-semibold text-amber-700' : 'text-muted'}`}>{formatBytes(bytes)} of {formatBytes(quota)} used</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          {!text && crumbs.map(([label, next], i) => (
            <span key={label + i} className="flex min-w-0 items-center gap-1">
              {i > 0 && <span aria-hidden="true" className="text-muted">/</span>}
              {i < crumbs.length - 1
                ? <button type="button" onClick={() => go(next)} className="max-w-[14rem] truncate rounded px-1 font-semibold text-accent hover:underline">{label}</button>
                : <span aria-current="page" className="max-w-[18rem] truncate px-1 font-semibold">{label}</span>}
            </span>
          ))}
        </nav>
        <input type="search" aria-label="Search files" className="field sm:max-w-xs" placeholder="Search all files" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(STEP); }} />
      </div>
      {body}
      {preview && <AttachmentPreviewDialog file={preview.file} name={preview.name} type={preview.type} error={preview.error} onClose={() => setPreview(null)} />}
    </div>
  );
}
