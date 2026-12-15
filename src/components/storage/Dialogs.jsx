import { useEffect, useState } from 'react';
import Dialog from '../admin/Dialog.jsx';
import { browseStorage, formatBytes } from '../../lib/storageApi.js';
import { walkItems } from '../../lib/storageDownload.js';

const errorText = 'text-[13px] text-red-600';

export function NameDialog({ title, label, initial = '', action, onSave, onClose }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await onSave(name.trim()); onClose(); } catch (err) { setError(err.message); setBusy(false); }
  }
  // Like Explorer, renaming selects the name but not the extension.
  const select = (e) => {
    const dot = initial.lastIndexOf('.');
    e.target.setSelectionRange(0, dot > 0 ? dot : initial.length);
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">{label}
          <input className="field mt-1.5" value={name} maxLength={120} autoFocus onChange={(e) => setName(e.target.value)} onFocus={select} />
        </label>
        {error && <p role="alert" className={errorText}>{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-line !py-2.5 text-[13px]" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-solid !py-2.5 text-[13px]" disabled={busy || !name.trim()}>{action}</button>
        </div>
      </form>
    </Dialog>
  );
}

export function ConfirmDelete({ items, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const one = items.length === 1 ? items[0] : null;
  async function go() {
    setBusy(true);
    try { await onConfirm(); onClose(); } catch (err) { setError(err.message); setBusy(false); }
  }
  const title = one ? `Delete ${one.isFolder ? 'folder' : 'file'}?` : `Delete ${items.length} items?`;
  const description = one
    ? (one.isFolder ? `"${one.name}" and everything inside it will be deleted for good.` : `"${one.name}" will be deleted for good.`)
    : `These ${items.length} items${items.some((i) => i.isFolder) ? ', with everything inside the folders,' : ''} will be deleted for good.`;
  return (
    <Dialog title={title} description={description} onClose={onClose}>
      {error && <p role="alert" className={`mb-3 ${errorText}`}>{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-line !py-2.5 text-[13px]" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-solid !border-red-600 !bg-red-600 !py-2.5 text-[13px] hover:!bg-red-700" disabled={busy} onClick={go}>Delete</button>
      </div>
    </Dialog>
  );
}

/** Pick where to move or copy to: browse folders in My storage or Shared. */
export function DestinationDialog({ mode, items, onPick, onClose }) {
  const [scope, setScope] = useState('personal');
  const [folderId, setFolderId] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const moving = new Set(items.filter((i) => i.isFolder).map((i) => i.id));
  const hasFiles = items.some((i) => !i.isFolder);

  useEffect(() => {
    let live = true;
    setData(null);
    browseStorage({ scope, folderId })
      .then((d) => { if (live) { setData(d); setError(''); } })
      .catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [scope, folderId]);

  async function go() {
    setBusy(true);
    try { await onPick(folderId ? { folderId } : { scope }); onClose(); } catch (err) { setError(err.message); setBusy(false); }
  }

  const verb = mode === 'move' ? 'Move' : 'Copy';
  const rootLabel = scope === 'shared' ? 'Shared' : 'My storage';
  const folders = data?.folders.filter((f) => !moving.has(f.id)) ?? [];
  const needFolder = !folderId && hasFiles;
  return (
    <Dialog title={`${verb} ${items.length === 1 ? `"${items[0].name}"` : `${items.length} items`}`} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="flex gap-1 rounded-full border border-line bg-soft p-1">
          {[['personal', 'My storage'], ['shared', 'Shared']].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={scope === key} onClick={() => { setScope(key); setFolderId(''); }}
              className={`flex-1 rounded-full px-3 py-2 text-[13px] font-semibold transition ${scope === key ? 'bg-accent text-white' : 'text-muted hover:bg-surface hover:text-ink'}`}>{label}</button>
          ))}
        </div>
        <nav aria-label="Destination path" className="flex flex-wrap items-center gap-1 text-[13px]">
          {[{ id: '', name: rootLabel }, ...(data?.path ?? [])].map((p, i) => (
            <span key={p.id || 'root'} className="flex items-center gap-1">
              {i > 0 && <span className="text-muted/60" aria-hidden="true">›</span>}
              <button type="button" onClick={() => setFolderId(p.id)} className="max-w-[10rem] truncate rounded-lg px-2 py-1 font-semibold hover:bg-tint hover:text-accent">{p.name}</button>
            </span>
          ))}
        </nav>
        <ul className="h-52 overflow-y-auto rounded-xl border border-line p-1">
          {!data && !error && <li className="p-3 text-[13px] text-muted">Loading…</li>}
          {data && folders.length === 0 && <li className="p-3 text-[13px] text-muted">No folders here.</li>}
          {folders.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => setFolderId(f.id)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-semibold hover:bg-tint">
                <span aria-hidden="true">📁</span><span className="truncate">{f.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {needFolder && <p className="text-xs text-muted">Files live inside folders. Open a folder to {verb.toLowerCase()} there.</p>}
        {error && <p role="alert" className={errorText}>{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-line !py-2.5 text-[13px]" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-solid !py-2.5 text-[13px]" disabled={busy || !data || needFolder} onClick={go}>{busy ? `${mode === 'move' ? 'Moving' : 'Copying'}…` : `${verb} here`}</button>
        </div>
      </div>
    </Dialog>
  );
}

export function PropertiesDialog({ item, place, onClose }) {
  const [inside, setInside] = useState(null);
  useEffect(() => {
    if (!item.isFolder) return undefined;
    let live = true;
    walkItems([item]).then(({ files, folders }) => {
      if (live) setInside({ files: files.length, folders: folders.length - 1, bytes: files.reduce((s, f) => s + f.size, 0) });
    }).catch(() => { if (live) setInside({ failed: true }); });
    return () => { live = false; };
  }, [item]);

  const by = item.isFolder ? item.createdBy : item.uploadedBy;
  const rows = [
    ['Name', item.name],
    ['Type', item.isFolder ? 'Folder' : item.type],
    ['Location', place],
    ['Size', !item.isFolder ? formatBytes(item.size) : inside ? (inside.failed ? 'Unknown' : formatBytes(inside.bytes)) : 'Counting…'],
    ...(item.isFolder && inside && !inside.failed ? [['Contains', `${inside.files} files, ${inside.folders} folders`]] : []),
    ['Created', new Date(item.createdAt).toLocaleString()],
    ...(by ? [['Added by', by]] : []),
  ];
  return (
    <Dialog title="Properties" onClose={onClose}>
      <dl className="space-y-2.5 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-3">
            <dt className="w-20 flex-none text-muted">{k}</dt>
            <dd className="min-w-0 break-words font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
