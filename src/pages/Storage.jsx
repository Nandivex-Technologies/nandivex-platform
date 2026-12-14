import { roleLabel, seesCompanyFiles } from '../data/roles.js';
import CompanyFiles from '../components/CompanyFiles.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { useSearchParams } from 'react-router-dom';
import Dialog from '../components/admin/Dialog.jsx';
import Avatar from '../components/Avatar.jsx';
import AttachmentPreviewDialog from '../components/tasks/AttachmentPreview.jsx';
import { useToast } from '../components/Toast.jsx';
import { isSuperAdmin, useSession } from '../lib/session.jsx';
import { useNearViewport } from '../lib/useNearViewport.js';
import {
  MAX_UPLOAD_BYTES, browseStorage, createFolder, deleteFile, deleteFolder, fetchStorageFile, formatBytes,
  listMyUploads, listStoragePeople, renameFile, renameFolder, replaceStorageFile, uploadStorageFile,
} from '../lib/storageApi.js';

/* Storage: "My storage" is private to you (managers can look into it, nobody else), "Shared" is for everyone.
   Managers also get "Employees" to open someone's personal space, read only. The rules are enforced by the API. */

const ico = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const FileIcon = () => <svg {...ico} width="26" height="26"><path d="M7 3.5h6.5L18.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" /><path d="M13.5 3.5v5h5" /></svg>;
const PencilIcon = () => <svg {...ico} width="16" height="16"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>;
const TrashIcon = () => <svg {...ico} width="16" height="16"><path d="M5 7h14M10 11v6M14 11v6M6.5 7l1 12.5h9l1-12.5M9.5 7V4.5h5V7" /></svg>;
const PlusIcon = () => <svg {...ico} width="16" height="16" strokeWidth="2.5"><path d="M12 5v14M5 12h14" /></svg>;
const ReplaceIcon = () => <svg {...ico} width="16" height="16"><path d="M4 11a8 8 0 0 1 14-4.5L20 9M20 4v5h-5M20 13a8 8 0 0 1-14 4.5L4 15M4 20v-5h5" /></svg>;
const UploadIcon = () => <svg {...ico} width="16" height="16"><path d="M12 16V5m-5 5 5-5 5 5M5 20h14" /></svg>;

const when = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function NameDialog({ title, label, initial = '', action, onSave, onClose }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await onSave(name.trim()); onClose(); } catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">{label}
          <input className="field mt-1.5" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} />
        </label>
        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-line !py-2.5 text-[13px]" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-solid !py-2.5 text-[13px]" disabled={busy || !name.trim()}>{action}</button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmDelete({ item, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function go() {
    setBusy(true);
    try { await onConfirm(); onClose(); } catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <Dialog title={`Delete ${item.isFolder ? 'folder' : 'file'}?`} description={item.isFolder ? `"${item.name}" and everything inside it will be deleted for good.` : `"${item.name}" will be deleted for good.`} onClose={onClose}>
      {error && <p role="alert" className="mb-3 text-[13px] text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-line !py-2.5 text-[13px]" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-solid !border-red-600 !bg-red-600 !py-2.5 text-[13px] hover:!bg-red-700" disabled={busy} onClick={go}>Delete</button>
      </div>
    </Dialog>
  );
}

/* Like a file explorer: a big icon with the name under it. Folders look like folders, images show a preview,
   other files show a page with its type. The rename and delete buttons sit inside the tile. */
const FolderBack = () => (
  <svg viewBox="0 0 96 80" className="absolute inset-0 h-full w-full" aria-hidden="true">
    <path d="M6 14a6 6 0 0 1 6-6h22l8 9h42a6 6 0 0 1 6 6v8H6z" className="fill-accent-dark" />
    <path d="M6 24a6 6 0 0 1 6-6h72a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" className="fill-accent-dark" />
  </svg>
);
const FolderFront = () => (
  <svg viewBox="0 0 96 80" className="absolute inset-0 h-full w-full" aria-hidden="true">
    <path d="M6 42a6 6 0 0 1 6-6h72a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" className="fill-accent" />
    <path d="M6 42a6 6 0 0 1 6-6h72a6 6 0 0 1 6 6v4H6z" fill="#fff" fillOpacity="0.22" />
  </svg>
);

/* A folder that shows what is inside: the newest image (or file) peeks out of the top, like Windows. Empty folders show nothing. */
function FolderArt({ peek }) {
  const isImage = !!peek && peek.size <= 8 * 1024 * 1024 && /^image\/(png|jpe?g|gif|webp|avif|bmp)/.test(peek.type || '');
  return (
    <span className="relative block h-full w-full">
      <FolderBack />
      {peek && (
        <span className="absolute left-[14%] top-[6%] block h-[56%] w-[72%] -rotate-2 overflow-hidden rounded-[3px] bg-white shadow-sm ring-1 ring-black/10">
          {isImage
            ? <Thumb item={peek} />
            : (
              <span className="flex h-full w-full flex-col items-center gap-1 px-2 pt-1.5">
                <span className="text-[13px] font-extrabold leading-none text-accent-dark">{(peek.name.includes('.') ? peek.name.split('.').pop() : 'FILE').slice(0, 4).toUpperCase()}</span>
                <span className="mt-0.5 h-[2px] w-full rounded bg-line" /><span className="h-[2px] w-4/5 self-start rounded bg-line" /><span className="h-[2px] w-3/5 self-start rounded bg-line" />
              </span>
            )}
        </span>
      )}
      <FolderFront />
    </span>
  );
}

function FileArt({ name }) {
  const ext = name.includes('.') ? name.split('.').pop().slice(0, 4).toUpperCase() : '';
  return (
    <svg viewBox="0 0 80 96" className="h-full w-full" aria-hidden="true">
      <path d="M12 4h40l18 18v66a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" fill="#fff" stroke="#cfd3dc" strokeWidth="2" />
      <path d="M52 4v14a4 4 0 0 0 4 4h14z" fill="#e4e7ee" />
      {ext && <text x="40" y="66" textAnchor="middle" fontSize="16" fontWeight="700" fill="#7c3aed" fontFamily="sans-serif">{ext}</text>}
    </svg>
  );
}

/** A small preview picture for an image file; falls back to the file icon while loading or if it fails. */
function Thumb({ item }) {
  const canPreview = item.size <= 8 * 1024 * 1024;
  const [ref, ready] = useNearViewport(canPreview);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!canPreview || !ready) return;
    let live = true;
    let made = '';
    setUrl('');
    fetchStorageFile(item.id).then((blob) => { if (live && blob) { made = URL.createObjectURL(blob); setUrl(made); } }).catch(() => {});
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [item.id, item.size, canPreview, ready]);
  return (
    <span ref={ref} className="block h-full w-full">
      {canPreview && url
        ? <img src={url} alt="" decoding="async" onError={() => setUrl('')} className="h-full w-full rounded-md object-cover shadow-sm" />
        : <FileArt name={item.name} />}
    </span>
  );
}

function ItemCard({ item, onOpen, onRename, onDelete }) {
  const isImage = !item.isFolder && /^image\/(png|jpe?g|gif|webp|avif|bmp)/.test(item.type || '');
  const detail = item.isFolder ? (item.createdBy || '') : `${formatBytes(item.size)}, ${when(item.createdAt)}`;
  return (
    <div className="group relative rounded-xl border border-transparent p-2 transition hover:border-accent/30 hover:bg-tint/40 focus-within:border-accent/40 focus-within:bg-tint/40">
      <button type="button" onClick={onOpen} title={item.name} className="flex w-full flex-col items-center gap-2 text-center focus:outline-none">
        <span className="block h-24 w-24 sm:h-28 sm:w-28">{item.isFolder ? <FolderArt peek={item.peek} /> : isImage ? <Thumb item={item} /> : <FileArt name={item.name} />}</span>
        <span className="block w-full">
          <span className="line-clamp-2 break-words text-[13px] font-semibold leading-snug">{item.name}</span>
          {detail && <span className="mt-0.5 block truncate text-[11px] text-muted">{detail}</span>}
        </span>
      </button>
      {item.canChange && (
        <div className="absolute right-1.5 top-1.5 hidden gap-0.5 rounded-full sm:flex bg-surface/90 p-0.5 opacity-100 shadow-sm opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
          <button type="button" onClick={onRename} aria-label={`Rename ${item.name}`} className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-tint hover:text-accent"><PencilIcon /></button>
          <button type="button" onClick={onDelete} aria-label={`Delete ${item.name}`} className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-red-500/10 hover:text-red-600"><TrashIcon /></button>
        </div>
      )}
      {item.canChange && (
        <div className="mt-1 flex justify-center gap-1 sm:hidden">
          <button type="button" onClick={onRename} aria-label={`Rename ${item.name}`} className="grid h-9 w-9 place-items-center rounded-full bg-soft text-muted active:bg-tint active:text-accent"><PencilIcon /></button>
          <button type="button" onClick={onDelete} aria-label={`Delete ${item.name}`} className="grid h-9 w-9 place-items-center rounded-full bg-soft text-muted active:bg-red-500/10 active:text-red-600"><TrashIcon /></button>
        </div>
      )}
    </div>
  );
}

function Browser({ scope, userId, folderId, onFolder }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [preview, setPreview] = useState(null);
  const [uploading, setUploading] = useState(null); // { text, pct }
  const [dragging, setDragging] = useState(false);
  const input = useRef(null);

  const load = useCallback(() => browseStorage({ scope, userId, folderId })
    .then((d) => { setData(d); setError(''); })
    .catch((err) => { setData(null); setError(err.message); }), [scope, userId, folderId]);
  useEffect(() => { setData(null); load(); }, [load]);

  async function upload(files) {
    const list = [...files];
    for (let i = 0; i < list.length; i += 1) {
      const file = list[i];
      if (file.size > MAX_UPLOAD_BYTES) { toast.error(`${file.name} is over 25 MB.`); continue; }
      if (data?.files.some((f) => f.name.toLowerCase() === file.name.toLowerCase())) { toast.error(`${file.name} already exists in this folder.`); continue; }
      const text = `Uploading ${i + 1} of ${list.length}: ${file.name}`;
      setUploading({ text, pct: Math.round((i / list.length) * 100) });
      const onProgress = (f) => setUploading({ text, pct: Math.round(((i + f) / list.length) * 100) });
      try { await uploadStorageFile(file, { scope, folderId: data?.folder?.id, onProgress }); } catch (err) { toast.error(`${file.name}: ${err.message}`); }
    }
    setUploading(null);
    load();
  }

  async function open(file) {
    setPreview({ name: file.name, type: file.type, file: null, error: '' });
    try {
      const blob = await fetchStorageFile(file.id);
      setPreview({ name: file.name, type: file.type, file: blob ? new File([blob], file.name, { type: file.type }) : null, error: blob ? '' : 'This file is no longer available.' });
    } catch (err) { setPreview({ name: file.name, type: file.type, file: null, error: err.message }); }
  }

  const items = useMemo(() => data ? [
    ...data.folders.map((f) => ({ ...f, isFolder: true })),
    ...data.files.map((f) => ({ ...f, isFolder: false })),
  ] : [], [data]);

  if (error) return <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>;
  if (!data) return <LoadingSkeleton variant="files" count={6} />;

  const rootLabel = data.scope === 'shared' ? 'Shared' : data.owner && userId ? `${data.owner.name}'s storage` : 'My storage';
  const pct = data.usage ? Math.min(100, Math.round((data.usage.bytes / data.usage.quota) * 100)) : 0;
  return (
    <div className="space-y-5"
      onDragOver={(e) => { if (data.canAdd && data.folder) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); if (data.canAdd && data.folder) upload(e.dataTransfer.files); }}>
      {!data.canAdd && <p className="rounded-xl bg-amber-500/10 px-4 py-2.5 text-[13px] font-semibold text-amber-800">You are looking at {data.owner?.name}&apos;s personal storage. You can open and download files, but not change them.</p>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {data.path.length > 0 && <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center gap-0.5 text-sm">
          {[{ id: '', name: rootLabel }, ...data.path].map((p, i, all) => {
            const current = i === all.length - 1;
            return (
              <span key={p.id || 'root'} className="flex min-w-0 items-center gap-1">
                {i > 0 && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none text-muted/60" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>}
                <button type="button" onClick={() => onFolder(p.id)} aria-current={current ? 'page' : undefined}
                  className={`max-w-[12rem] truncate rounded-lg px-2 py-1 font-semibold transition ${current ? 'text-ink' : 'text-muted hover:bg-tint hover:text-accent'}`}>{p.name}</button>
              </span>
            );
          })}
        </nav>}
        {data.canAdd && (
          <div className="flex w-full gap-2 sm:ml-auto sm:w-auto sm:flex-none">
            <button type="button" className="btn-line flex-1 !py-2.5 text-[13px] sm:flex-none" onClick={() => setDialog({ kind: 'new' })}><PlusIcon /> New folder</button>
            <button type="button" className="btn-solid flex-1 !py-2.5 text-[13px] sm:flex-none" disabled={!!uploading || !data.folder} title={data.folder ? undefined : 'Open or create a folder first'} onClick={() => input.current?.click()}><UploadIcon /> Upload</button>
            <input ref={input} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
          </div>
        )}
      </div>

      {data.usage && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
            <div className={`h-full rounded-full ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className={`mt-1 text-xs ${pct >= 90 ? 'font-semibold text-red-600' : pct >= 70 ? 'font-semibold text-amber-700' : 'text-muted'}`}>{formatBytes(data.usage.bytes)} of {formatBytes(data.usage.quota)} used</p>
        </div>
      )}
      {uploading && (
        <div role="status" className="space-y-1.5">
          <p className="text-[13px] font-semibold text-accent-dark">{uploading.text}</p>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploading.pct} className="h-2 overflow-hidden rounded-full bg-soft">
            <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${uploading.pct}%` }} />
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className={`rounded-3xl border border-dashed p-12 text-center ${dragging ? 'border-accent bg-tint/40' : 'border-line bg-surface'}`}>
          <span className="mx-auto mb-3 block h-20 w-20 opacity-90"><FolderArt /></span>
          <p className="font-display text-lg font-bold">{data.folder ? 'This folder is empty' : 'Nothing here yet'}</p>
          <p className="mt-1 text-sm text-muted">{data.canAdd ? (data.folder ? 'Drop files here, or use Upload and New folder.' : 'Create a folder first, then open it to upload files.') : 'There is nothing to show.'}</p>
        </div>
      ) : (
        <ul className={`grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 ${dragging ? 'rounded-2xl outline-dashed outline-2 outline-accent' : ''}`}>
          {items.map((item) => (
            <li key={`${item.isFolder ? 'd' : 'f'}${item.id}`}>
              <ItemCard item={item} onOpen={() => (item.isFolder ? onFolder(item.id) : open(item))}
                onRename={() => setDialog({ kind: 'rename', item })} onDelete={() => setDialog({ kind: 'delete', item })} />
            </li>
          ))}
        </ul>
      )}

      {dialog?.kind === 'new' && (
        <NameDialog title="New folder" label="Folder name" action="Create" onClose={() => setDialog(null)}
          onSave={async (name) => { await createFolder({ name, scope, parentId: data.folder?.id }); load(); }} />
      )}
      {dialog?.kind === 'rename' && (
        <NameDialog title={`Rename ${dialog.item.isFolder ? 'folder' : 'file'}`} label="New name" initial={dialog.item.name} action="Save" onClose={() => setDialog(null)}
          onSave={async (name) => { await (dialog.item.isFolder ? renameFolder : renameFile)(dialog.item.id, name); load(); }} />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDelete item={dialog.item} onClose={() => setDialog(null)}
          onConfirm={async () => { await (dialog.item.isFolder ? deleteFolder : deleteFile)(dialog.item.id); load(); }} />
      )}
      {preview && <AttachmentPreviewDialog file={preview.file} name={preview.name} type={preview.type} error={preview.error} onClose={() => setPreview(null)} />}
    </div>
  );
}

/** Everything you uploaded, as one flat list. Replace a file with a newer version instead of keeping copies. */
function MyUploads() {
  const toast = useToast();
  const [files, setFiles] = useState(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const input = useRef(null);
  const target = useRef(null);
  const load = useCallback(() => listMyUploads().then((f) => { setFiles(f); setError(''); }).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);

  async function replace(file, picked) {
    if (!picked) return;
    if (picked.size > MAX_UPLOAD_BYTES) { toast.error(`${picked.name} is over 25 MB.`); return; }
    setBusy(file.id);
    try { await replaceStorageFile(file.id, picked); toast.success(`${file.name} was replaced with the new version.`); await load(); }
    catch (err) { toast.error(err.message); }
    setBusy('');
  }
  async function open(file) {
    setPreview({ name: file.name, type: file.type, file: null, error: '' });
    try {
      const blob = await fetchStorageFile(file.id);
      setPreview({ name: file.name, type: file.type, file: blob ? new File([blob], file.name, { type: file.type }) : null, error: blob ? '' : 'This file is no longer available.' });
    } catch (err) { setPreview({ name: file.name, type: file.type, file: null, error: err.message }); }
  }

  if (error) return <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>;
  if (!files) return <LoadingSkeleton variant="files" count={6} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Files you uploaded. Use Replace to swap in a newer version. Only one copy is kept.</p>
      <input ref={input} type="file" hidden onChange={(e) => { const f = target.current; const picked = e.target.files?.[0]; e.target.value = ''; if (f) replace(f, picked); }} />
      {files.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center">
          <p className="font-display text-lg font-bold">You have not uploaded anything yet</p>
          <p className="mt-1 text-sm text-muted">Files you upload in My storage or Shared will show up here.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {files.map((f) => {
            const isImage = /^image\/(png|jpe?g|gif|webp|avif|bmp)/.test(f.type || '');
            const updated = new Date(f.updatedAt).getTime() - new Date(f.createdAt).getTime() > 1000;
            return (
              <li key={f.id} className="group relative min-w-0 rounded-xl border border-transparent p-2 transition hover:border-accent/30 hover:bg-tint/40 focus-within:border-accent/40 focus-within:bg-tint/40">
                <button type="button" onClick={() => open(f)} title={f.name} className="flex w-full min-w-0 flex-col items-center gap-2 text-center focus:outline-none">
                  <span className="block h-24 w-24 sm:h-28 sm:w-28">{isImage ? <Thumb item={f} /> : <FileArt name={f.name} />}</span>
                  <span className="block w-full min-w-0">
                    <span className="line-clamp-2 break-all text-[13px] font-semibold leading-snug">{f.name}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted">{formatBytes(f.size)}, {updated ? `Updated ${when(f.updatedAt)}` : when(f.createdAt)}</span>
                    <span className="block truncate text-[11px] text-muted">{f.place}</span>
                  </span>
                </button>
                <button type="button" disabled={busy === f.id} onClick={() => { target.current = f; input.current?.click(); }} aria-label={`Replace ${f.name} with a new version`} title="Replace with a new version"
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-full border border-accent/40 bg-surface px-3 py-2 text-[13px] font-semibold text-accent shadow-card transition hover:border-accent hover:bg-accent hover:text-white disabled:opacity-50"><ReplaceIcon /> {busy === f.id ? 'Replacing…' : 'Replace'}</button>
              </li>
            );
          })}
        </ul>
      )}
      {preview && <AttachmentPreviewDialog file={preview.file} name={preview.name} type={preview.type} error={preview.error} onClose={() => setPreview(null)} />}
    </div>
  );
}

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
  const tab = params.get('tab') === 'company' && company ? 'company' : params.get('tab') === 'mine' ? 'mine' : params.get('tab') === 'uploads' ? 'uploads' : params.get('tab') === 'people' && boss ? 'people' : 'shared';
  const folder = params.get('folder') || '';
  const person = tab === 'people' ? params.get('user') || '' : '';
  const go = (next) => setParams(next, { replace: false });
  const tabs = [['shared', 'Shared', 'Shared'], ['mine', 'My storage', 'Mine'], ['uploads', 'My uploads', 'Uploads'], ...(boss ? [['people', 'Employees', 'People']] : []), ...(company ? [['company', 'Company files', 'Company']] : [])];

  return (
    <>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl">Storage</h1>
          <p className="mt-1 text-sm text-muted">Keep important files here. My storage is private to you, Shared is for everyone.</p>
        </div>
        <div role="tablist" className="max-w-full overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"><div className="flex gap-1 rounded-full border border-line bg-soft p-1 sm:inline-flex">
          {tabs.map(([key, label, short]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => go(key === 'shared' ? {} : { tab: key })}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-2 text-[13px] font-semibold transition sm:flex-none sm:px-4 sm:text-sm ${tab === key ? 'bg-accent text-white shadow-lift' : 'text-muted hover:bg-surface hover:text-ink'}`}><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span></button>
          ))}
        </div></div>
        {tab === 'company' ? <CompanyFiles />
          : tab === 'uploads' ? <MyUploads />
          : tab === 'people' && !person
          ? <People onPick={(id) => go({ tab: 'people', user: id })} />
          : <Browser key={`${tab}:${person}`} scope={tab === 'shared' ? 'shared' : 'personal'} userId={person} folderId={folder}
              onFolder={(id) => go({ ...(tab === 'shared' ? {} : { tab }), ...(person ? { user: person } : {}), ...(id ? { folder: id } : {}) })} />}
      </div>
    </>
  );
}
