import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import Dialog from '../components/admin/Dialog.jsx';
import Avatar from '../components/Avatar.jsx';
import AttachmentPreviewDialog from '../components/tasks/AttachmentPreview.jsx';
import { useToast } from '../components/Toast.jsx';
import { isManager, useSession } from '../lib/session.jsx';
import {
  MAX_UPLOAD_BYTES, browseStorage, createFolder, deleteFile, deleteFolder, fetchStorageFile, formatBytes,
  listStoragePeople, renameFile, renameFolder, uploadStorageFile,
} from '../lib/storageApi.js';

/* Storage: "My storage" is private to you (managers can look into it, nobody else), "Shared" is for everyone.
   Managers also get "Employees" to open someone's personal space, read only. The rules are enforced by the API. */

const ico = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const FolderIcon = () => <svg {...ico} width="26" height="26"><path d="M3.5 7.5a2 2 0 0 1 2-2H10l2 2.5h6.5a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></svg>;
const FileIcon = () => <svg {...ico} width="26" height="26"><path d="M7 3.5h6.5L18.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" /><path d="M13.5 3.5v5h5" /></svg>;
const PencilIcon = () => <svg {...ico} width="16" height="16"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>;
const TrashIcon = () => <svg {...ico} width="16" height="16"><path d="M5 7h14M10 11v6M14 11v6M6.5 7l1 12.5h9l1-12.5M9.5 7V4.5h5V7" /></svg>;
const PlusIcon = () => <svg {...ico} width="16" height="16" strokeWidth="2.5"><path d="M12 5v14M5 12h14" /></svg>;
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

/** One folder or file. The rename and delete buttons live inside the card. */
function ItemCard({ item, onOpen, onRename, onDelete }) {
  return (
    <div className="flex items-center gap-1 rounded-2xl border border-line bg-surface shadow-card transition hover:border-accent/60 hover:bg-tint/30">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3.5 p-4 text-left">
        <span className={`grid h-11 w-11 flex-none place-items-center rounded-xl ${item.isFolder ? 'bg-tint text-accent' : 'bg-soft text-muted'}`}>{item.isFolder ? <FolderIcon /> : <FileIcon />}</span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{item.name}</span>
          <span className="block truncate text-xs text-muted">
            {item.isFolder ? 'Folder' : formatBytes(item.size)}{item.createdBy || item.uploadedBy ? ` · ${item.createdBy || item.uploadedBy}` : ''}{!item.isFolder && ` · ${when(item.createdAt)}`}
          </span>
        </span>
      </button>
      {item.canChange && (
        <div className="flex flex-none gap-0.5 pr-3">
          <button type="button" onClick={onRename} aria-label={`Rename ${item.name}`} className="grid h-9 w-9 place-items-center rounded-full text-muted transition hover:bg-tint hover:text-accent"><PencilIcon /></button>
          <button type="button" onClick={onDelete} aria-label={`Delete ${item.name}`} className="grid h-9 w-9 place-items-center rounded-full text-muted transition hover:bg-red-500/10 hover:text-red-600"><TrashIcon /></button>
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
  const [uploading, setUploading] = useState('');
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
      setUploading(`Uploading ${i + 1} of ${list.length}: ${file.name}`);
      try { await uploadStorageFile(file, { scope, folderId: data?.folder?.id }); } catch (err) { toast.error(`${file.name}: ${err.message}`); }
    }
    setUploading('');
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
  if (!data) return <p className="p-8 text-center text-sm text-muted">Loading…</p>;

  const rootLabel = data.scope === 'shared' ? 'Shared' : data.owner && userId ? `${data.owner.name}'s storage` : 'My storage';
  const pct = data.usage ? Math.min(100, Math.round((data.usage.bytes / data.usage.quota) * 100)) : 0;
  return (
    <div className="space-y-5"
      onDragOver={(e) => { if (data.canAdd) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); if (data.canAdd) upload(e.dataTransfer.files); }}>
      {!data.canAdd && <p className="rounded-xl bg-amber-500/10 px-4 py-2.5 text-[13px] font-semibold text-amber-800">You are looking at {data.owner?.name}&apos;s personal storage. You can open and download files, but not change them.</p>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          <button type="button" onClick={() => onFolder('')} className={`font-semibold ${data.path.length ? 'text-accent hover:underline' : ''}`}>{rootLabel}</button>
          {data.path.map((p, i) => (
            <span key={p.id} className="flex items-center gap-1 text-muted">/
              <button type="button" onClick={() => onFolder(p.id)} className={`max-w-[12rem] truncate font-semibold ${i === data.path.length - 1 ? 'text-ink' : 'text-accent hover:underline'}`}>{p.name}</button>
            </span>
          ))}
        </nav>
        {data.canAdd && (
          <div className="flex flex-none gap-2">
            <button type="button" className="btn-line !py-2.5 text-[13px]" onClick={() => setDialog({ kind: 'new' })}><PlusIcon /> New folder</button>
            <button type="button" className="btn-solid !py-2.5 text-[13px]" disabled={!!uploading} onClick={() => input.current?.click()}><UploadIcon /> Upload</button>
            <input ref={input} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
          </div>
        )}
      </div>

      {data.usage && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Personal storage used">
            <div className={`h-full rounded-full ${pct > 90 ? 'bg-red-500' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">{formatBytes(data.usage.bytes)} of {formatBytes(data.usage.quota)} used</p>
        </div>
      )}
      {uploading && <p role="status" className="text-[13px] font-semibold text-accent-dark">{uploading}</p>}

      {items.length === 0 ? (
        <div className={`rounded-2xl border border-dashed p-10 text-center ${dragging ? 'border-accent bg-tint/40' : 'border-line bg-surface'}`}>
          <p className="font-display text-lg font-bold">{data.folder ? 'This folder is empty' : 'Nothing here yet'}</p>
          <p className="mt-1 text-sm text-muted">{data.canAdd ? 'Drop files here, or use Upload and New folder.' : 'There is nothing to show.'}</p>
        </div>
      ) : (
        <ul className={`grid gap-3 sm:grid-cols-2 xl:grid-cols-3 ${dragging ? 'rounded-2xl outline-dashed outline-2 outline-accent' : ''}`}>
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

/** Managers: pick a person to look into their personal storage. */
function People({ onPick }) {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => { listStoragePeople().then(setPeople).catch((err) => setError(err.message)); }, []);
  if (error) return <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>;
  if (!people) return <p className="p-8 text-center text-sm text-muted">Loading…</p>;
  const q = query.trim().toLowerCase();
  const shown = people.filter((p) => !q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q));
  return (
    <div className="space-y-4">
      <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or role" aria-label="Search people" className="field sm:max-w-sm" />
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(p.id)} className="flex w-full items-center gap-3.5 rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition hover:border-accent/60 hover:bg-tint/30">
              <Avatar user={p} path={`/employees/${p.id}/photo`} className="grid h-12 w-12 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display font-bold text-white" />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="block truncate text-xs text-muted">{p.role}</span>
                <span className="block text-xs text-muted">{p.files} {p.files === 1 ? 'file' : 'files'} · {formatBytes(p.bytes)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Storage() {
  const { user } = useSession();
  const manager = isManager(user);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'shared' ? 'shared' : params.get('tab') === 'people' && manager ? 'people' : 'mine';
  const folder = params.get('folder') || '';
  const person = tab === 'people' ? params.get('user') || '' : '';
  const go = (next) => setParams(next, { replace: false });
  const tabs = [['mine', 'My storage'], ['shared', 'Shared'], ...(manager ? [['people', 'Employees']] : [])];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl">Storage</h1>
          <p className="mt-1 text-sm text-muted">Keep important files here. My storage is private to you, Shared is for everyone.</p>
        </div>
        <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => go(key === 'mine' ? {} : { tab: key })}
              className={`-mb-px flex-none border-b-2 px-4 py-2.5 text-sm font-semibold transition ${tab === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink'}`}>{label}</button>
          ))}
        </div>
        {tab === 'people' && !person
          ? <People onPick={(id) => go({ tab: 'people', user: id })} />
          : <Browser key={`${tab}:${person}`} scope={tab === 'shared' ? 'shared' : 'personal'} userId={person} folderId={folder}
              onFolder={(id) => go({ ...(tab === 'mine' ? {} : { tab }), ...(person ? { user: person } : {}), ...(id ? { folder: id } : {}) })} />}
      </div>
    </AdminLayout>
  );
}
