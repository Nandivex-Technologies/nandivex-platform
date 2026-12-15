import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadingSkeleton from '../LoadingSkeleton.jsx';
import AttachmentPreviewDialog from '../tasks/AttachmentPreview.jsx';
import { FileArt } from '../FileArt.jsx';
import { useToast } from '../Toast.jsx';
import {
  MAX_UPLOAD_BYTES, browseStorage, createFolder, deleteFile, deleteFolder, fetchStorageFile, formatBytes,
  renameFile, renameFolder, transferItems, uploadStorageFile,
} from '../../lib/storageApi.js';
import { downloadItems } from '../../lib/storageDownload.js';
import { FolderArt, Thumb, isImageType } from './Art.jsx';
import ContextMenu from './ContextMenu.jsx';
import AddressBar from './AddressBar.jsx';
import StatusBar from './StatusBar.jsx';
import { ConfirmDelete, DestinationDialog, NameDialog, PropertiesDialog } from './Dialogs.jsx';

/* One folder, behaving like a file explorer: click selects, double click opens, right click (press and hold on a
   phone) shows what you can do. Cut, copy and paste, drag onto a folder to move, and the usual keyboard shortcuts.
   What is allowed is decided by the API; the menu only offers what will work. */

const when = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const kindOf = (item) => (item.isFolder ? 'Folder' : item.name.includes('.') ? `${item.name.split('.').pop().toUpperCase()} file` : 'File');

/** The details of what is selected, for the status bar. */
function describe(list) {
  if (list.length === 0) return '';
  if (list.length > 1) {
    const files = list.filter((i) => !i.isFolder);
    return files.length ? formatBytes(files.reduce((sum, f) => sum + f.size, 0)) : '';
  }
  const [one] = list;
  const by = one.isFolder ? one.createdBy : one.uploadedBy;
  return [one.name, kindOf(one), one.isFolder ? '' : formatBytes(one.size), `Added ${when(one.createdAt)}${by ? ` by ${by}` : ''}`].filter(Boolean).join('  ·  ');
}

const keyOf = (item) => `${item.isFolder ? 'd' : 'f'}${item.id}`;
const DRAG_TYPE = 'application/x-nandivex-storage';
const SORTS = {
  name: ['Name', (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })],
  date: ['Newest', (a, b) => b.createdAt.localeCompare(a.createdAt)],
  size: ['Size', (a, b) => (b.size ?? 0) - (a.size ?? 0)],
};

function Item({ item, selected, faded, dropTarget, onClick, onOpen, onMenu, drag }) {
  const detail = item.isFolder ? (item.createdBy || '') : `${formatBytes(item.size)}, ${when(item.createdAt)}`;
  const press = useRef(null);
  const held = useRef(false);
  const pointer = useRef('mouse');
  const cancel = () => clearTimeout(press.current);
  useEffect(() => cancel, []);

  function down(e) {
    pointer.current = e.pointerType;
    held.current = false;
    if (e.pointerType === 'mouse') return;
    // Phones have no right click: holding does the same.
    const { clientX: x, clientY: y } = e;
    press.current = setTimeout(() => { held.current = true; onMenu(x, y); }, 500);
  }

  return (
    <button type="button" data-item title={item.name} aria-pressed={selected} {...drag}
      onPointerDown={down} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel}
      onClick={(e) => {
        if (held.current) { held.current = false; return; }
        if (e.detail === 0 || pointer.current !== 'mouse') onClick(e, true);
        else onClick(e, false);
      }}
      onDoubleClick={() => { if (pointer.current === 'mouse') onOpen(); }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
        const box = e.currentTarget.getBoundingClientRect();
        onMenu(e.clientX || box.left + 24, e.clientY || box.top + 24);
      }}
      className={`flex w-full select-none flex-col items-center gap-2 rounded-xl border p-2 text-center transition [-webkit-touch-callout:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${dropTarget ? 'border-accent bg-tint' : selected ? 'border-accent/60 bg-tint' : 'border-transparent hover:border-accent/30 hover:bg-tint/40'} ${faded ? 'opacity-50' : ''}`}>
      <span className="pointer-events-none block h-24 w-24 sm:h-28 sm:w-28">{item.isFolder ? <FolderArt peek={item.peek} /> : isImageType(item.type) ? <Thumb item={item} /> : <FileArt name={item.name} />}</span>
      <span className="pointer-events-none block w-full">
        <span className="line-clamp-2 break-words text-[13px] font-semibold leading-snug">{item.name}</span>
        {detail && <span className="mt-0.5 block truncate text-[11px] text-muted">{detail}</span>}
      </span>
    </button>
  );
}

export default function Browser({ scope, userId, folderId, onFolder, clipboard, setClipboard, onHome, onPeople }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [menu, setMenu] = useState(null);
  const [preview, setPreview] = useState(null);
  const [selection, setSelection] = useState(() => new Set());
  const [sort, setSort] = useState('name');
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(null); // { text, pct }
  const [working, setWorking] = useState('');
  const [dragging, setDragging] = useState(false);
  const [dropOn, setDropOn] = useState(null);
  const input = useRef(null);
  const anchor = useRef(null);
  const hold = useRef(null);
  const endHold = () => clearTimeout(hold.current);
  useEffect(() => endHold, []);
  const closeMenu = useCallback(() => setMenu(null), []);

  const load = useCallback(() => browseStorage({ scope, userId, folderId })
    .then((d) => { setData(d); setError(''); })
    .catch((err) => { setData(null); setError(err.message); }), [scope, userId, folderId]);
  useEffect(() => { setData(null); setSelection(new Set()); setQuery(''); setMenu(null); load(); }, [load]);

  const items = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = (rows, isFolder) => rows.map((r) => ({ ...r, isFolder }))
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort(SORTS[sort][1]);
    // Folders stay on top, as in Explorer.
    return [...list(data.folders, true), ...list(data.files, false)];
  }, [data, query, sort]);
  const chosen = useMemo(() => items.filter((i) => selection.has(keyOf(i))), [items, selection]);

  const readOnly = !!data && !data.canAdd; // a manager looking at someone's personal storage
  const canPaste = !!clipboard && !!data?.canAdd && !(clipboard.files.length && !data.folder);
  const mayChange = (list) => list.length > 0 && list.every((i) => i.canChange);
  const idsOf = (list) => ({ folders: list.filter((i) => i.isFolder).map((i) => i.id), files: list.filter((i) => !i.isFolder).map((i) => i.id) });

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

  async function open(item) {
    if (item.isFolder) { onFolder(item.id); return; }
    setPreview({ name: item.name, type: item.type, file: null, error: '' });
    try {
      const blob = await fetchStorageFile(item.id);
      setPreview({ name: item.name, type: item.type, file: blob ? new File([blob], item.name, { type: item.type }) : null, error: blob ? '' : 'This file is no longer available.' });
    } catch (err) { setPreview({ name: item.name, type: item.type, file: null, error: err.message }); }
  }

  /** Move or copy, then say what did not work. */
  async function transfer(mode, ids, to) {
    const count = ids.folders.length + ids.files.length;
    setWorking(`${mode === 'move' ? 'Moving' : 'Copying'} ${count} ${count === 1 ? 'item' : 'items'}…`);
    try {
      const { done, failed } = await transferItems({ mode, ...ids, to });
      if (failed.length) toast.error(failed.length === 1 ? failed[0].error : `${failed.length} items were not ${mode === 'move' ? 'moved' : 'copied'}. ${failed[0].error}`);
      if (done) toast.success(`${done} ${done === 1 ? 'item' : 'items'} ${mode === 'move' ? 'moved' : 'copied'}.`);
      setSelection(new Set());
      await load();
      return failed.length === 0;
    } finally { setWorking(''); }
  }

  const here = () => (data?.folder ? { folderId: data.folder.id } : { scope });
  const cutOrCopy = (mode, list) => setClipboard({ mode, ...idsOf(list) });
  async function paste(to = here()) {
    if (!clipboard) return;
    const { mode, folders, files } = clipboard;
    try {
      const all = await transfer(mode === 'cut' ? 'move' : 'copy', { folders, files }, to);
      if (mode === 'cut' && all) setClipboard(null);
    } catch (err) { toast.error(err.message); }
  }

  async function download(list) {
    setWorking('Preparing download…');
    try { await downloadItems(list); } catch (err) { toast.error(err.message); }
    setWorking('');
  }

  async function remove(list) {
    let failure = null;
    for (const item of list) {
      try { await (item.isFolder ? deleteFolder : deleteFile)(item.id); } catch (err) { failure = err; }
    }
    setSelection(new Set());
    await load();
    if (failure) throw failure;
  }

  const rootLabel = !data ? '' : data.scope === 'shared' ? 'Shared' : data.owner && userId ? `${data.owner.name}'s storage` : 'My storage';
  const location = data ? [rootLabel, ...data.path.map((p) => p.name)].join(' / ') : '';

  function itemMenu(list) {
    const one = list.length === 1 ? list[0] : null;
    const changeable = !readOnly && mayChange(list);
    const groups = [
      [one && { label: 'Open', hint: 'Enter', onSelect: () => open(one) }, { label: one && !one.isFolder ? 'Download' : 'Download as zip', onSelect: () => download(list) }],
      [
        changeable && { label: 'Cut', hint: 'Ctrl+X', onSelect: () => cutOrCopy('cut', list) },
        !readOnly && { label: 'Copy', hint: 'Ctrl+C', onSelect: () => cutOrCopy('copy', list) },
        one?.isFolder && !readOnly && clipboard && { label: 'Paste into folder', onSelect: () => paste({ folderId: one.id }) },
      ],
      [
        changeable && { label: 'Move to…', onSelect: () => setDialog({ kind: 'move', items: list }) },
        !readOnly && { label: 'Copy to…', onSelect: () => setDialog({ kind: 'copy', items: list }) },
        !readOnly && data.canAdd && (data.folder || list.every((i) => i.isFolder)) && { label: 'Duplicate', onSelect: () => transfer('copy', idsOf(list), here()).catch((err) => toast.error(err.message)) },
      ],
      [
        changeable && one && { label: 'Rename', hint: 'F2', onSelect: () => setDialog({ kind: 'rename', item: one }) },
        changeable && { label: 'Delete', hint: 'Del', danger: true, onSelect: () => setDialog({ kind: 'delete', items: list }) },
      ],
      [one && { label: 'Properties', onSelect: () => setDialog({ kind: 'properties', item: one }) }],
    ];
    return groups.map((g) => g.filter(Boolean)).filter((g) => g.length).flatMap((g, i) => (i ? ['sep', ...g] : g));
  }

  function spaceMenu() {
    const groups = [
      data.canAdd ? [
        { label: 'New folder', onSelect: () => setDialog({ kind: 'new' }) },
        { label: 'Upload files', hint: data.folder ? '' : 'Open a folder', disabled: !data.folder || !!uploading, onSelect: () => input.current?.click() },
        { label: 'Paste', hint: 'Ctrl+V', disabled: !canPaste, onSelect: () => paste() },
      ] : [],
      [{ label: 'Select all', hint: 'Ctrl+A', disabled: !items.length, onSelect: () => setSelection(new Set(items.map(keyOf))) }, { label: 'Refresh', onSelect: load }],
      Object.entries(SORTS).map(([key, [label]]) => ({ label: `Sort by ${label.toLowerCase()}`, hint: sort === key ? '✓' : '', onSelect: () => setSort(key) })),
    ];
    return groups.filter((g) => g.length).flatMap((g, i) => (i ? ['sep', ...g] : g));
  }

  function select(e, item, index, activate) {
    const key = keyOf(item);
    if (activate) { setSelection(new Set()); open(item); return; }
    if (e.shiftKey && anchor.current !== null) {
      const [a, b] = [anchor.current, index].sort((x, y) => x - y);
      setSelection(new Set(items.slice(a, b + 1).map(keyOf)));
      return;
    }
    anchor.current = index;
    if (e.ctrlKey || e.metaKey) {
      setSelection((s) => { const next = new Set(s); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    } else setSelection(new Set([key]));
  }

  /** Right click on an item: it joins the selection if it is not already part of it. */
  function openItemMenu(item, x, y) {
    const list = selection.has(keyOf(item)) && chosen.length ? chosen : [item];
    setSelection(new Set(list.map(keyOf)));
    setMenu({ x, y, list });
  }

  /** One level up: the parent folder, then the drive, then the list of drives. */
  const goUp = () => {
    if (data.path.length) onFolder(data.path[data.path.length - 2]?.id ?? '');
    else if (userId) onPeople();
    else onHome();
  };

  // Keyboard shortcuts, when nothing else (a dialog, a menu, a text box) wants the keys.
  useEffect(() => {
    if (!data || dialog || preview || menu) return undefined;
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'a') { e.preventDefault(); setSelection(new Set(items.map(keyOf))); }
      else if (mod && key === 'c' && chosen.length && !readOnly) { e.preventDefault(); cutOrCopy('copy', chosen); }
      else if (mod && key === 'x' && !readOnly && mayChange(chosen)) { e.preventDefault(); cutOrCopy('cut', chosen); }
      else if (mod && key === 'v' && canPaste) { e.preventDefault(); paste(); }
      else if (e.key === 'F2' && chosen.length === 1 && chosen[0].canChange && !readOnly) { e.preventDefault(); setDialog({ kind: 'rename', item: chosen[0] }); }
      else if (e.key === 'Delete' && !readOnly && mayChange(chosen)) { e.preventDefault(); setDialog({ kind: 'delete', items: chosen }); }
      else if (e.key === 'Backspace') { e.preventDefault(); goUp(); }
      else if (e.key === 'Escape') { setSelection(new Set()); setClipboard(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** Drag the selection onto a folder (or a step of the path) to move it there. */
  const dropProps = (target) => ({
    onDragOver: (e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); e.stopPropagation(); setDropOn(target.folderId || 'root'); } },
    onDragLeave: () => setDropOn(null),
    onDrop: (e) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropOn(null);
      const ids = JSON.parse(e.dataTransfer.getData(DRAG_TYPE));
      if (target.folderId && ids.folders.includes(target.folderId)) return;
      transfer('move', ids, target).catch((err) => toast.error(err.message));
    },
  });

  if (error) return <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>;
  if (!data) return <LoadingSkeleton variant="files" count={6} />;

  const osFiles = (e) => e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes(DRAG_TYPE);
  const faded = new Set(clipboard?.mode === 'cut' ? [...clipboard.folders.map((id) => `d${id}`), ...clipboard.files.map((id) => `f${id}`)] : []);

  const step = (id) => ({
    key: id || 'root',
    onClick: () => onFolder(id),
    drop: readOnly ? {} : dropProps(id ? { folderId: id } : { scope }),
    over: dropOn === (id || 'root'),
  });
  const crumbs = [
    { key: 'home', label: 'Storage', onClick: onHome },
    ...(userId ? [{ key: 'people', label: 'Employees', onClick: onPeople }] : []),
    { ...step(''), label: rootLabel },
    ...data.path.map((p) => ({ ...step(p.id), label: p.name })),
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 max-sm:select-none max-sm:[-webkit-touch-callout:none]"
      onPointerDown={(e) => {
        endHold();
        if (e.pointerType === 'mouse' || e.target.closest('button, input, label, [role="dialog"], [role="menu"]')) return;
        const { clientX: x, clientY: y } = e;
        hold.current = setTimeout(() => { setSelection(new Set()); setMenu({ x, y, list: null }); }, 500);
      }}
      onPointerUp={endHold} onPointerCancel={endHold} onPointerLeave={endHold}
      onDragOver={(e) => { if (data.canAdd && data.folder && osFiles(e)) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { if (!osFiles(e)) return; e.preventDefault(); setDragging(false); if (data.canAdd && data.folder) upload(e.dataTransfer.files); }}
      onClick={(e) => { if (!e.target.closest('button, input, select, label, [role="dialog"], [role="menu"]')) setSelection(new Set()); }}
      onContextMenu={(e) => {
        if (e.target.closest('input, select, [role="dialog"]')) return;
        e.preventDefault();
        setSelection(new Set());
        setMenu({ x: e.clientX, y: e.clientY, list: null });
      }}>
      {readOnly && <p className="rounded-xl bg-amber-500/10 px-4 py-2.5 text-[13px] font-semibold text-amber-800">You are looking at {data.owner?.name}&apos;s personal storage. You can open and download files, but not change them.</p>}

      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
        <AddressBar crumbs={crumbs} />
        <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto sm:flex-none sm:flex-nowrap">
          <input ref={input} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
          <label className="relative block w-full sm:w-[28rem]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setSelection(new Set()); }} placeholder="Search this folder" aria-label="Search this folder" className="field !w-full !py-3.5 !pl-12 text-base" />
          </label>
        </div>
      </div>

      {uploading && (
        <div role="status" className="space-y-1.5">
          <p className="text-[13px] font-semibold text-accent-dark">{uploading.text}</p>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploading.pct} className="h-2 overflow-hidden rounded-full bg-soft">
            <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${uploading.pct}%` }} />
          </div>
        </div>
      )}
      {working && <p role="status" className="text-[13px] font-semibold text-accent-dark">{working}</p>}

      <div className="min-h-0 flex-1 overflow-y-auto">
      {items.length === 0 ? (
        <div className={`rounded-3xl border border-dashed p-12 text-center ${dragging ? 'border-accent bg-tint/40' : 'border-line bg-surface'}`}>
          <span className="mx-auto mb-3 block h-20 w-20 opacity-90"><FolderArt /></span>
          <p className="font-display text-lg font-bold">{query ? 'Nothing matches' : data.folder ? 'This folder is empty' : 'Nothing here yet'}</p>
          <p className="mt-1 text-sm text-muted">{query ? 'Try another name.' : data.canAdd ? (data.folder ? 'Drop files here, or right click (press and hold on a phone) to upload or add a folder.' : 'Right click (press and hold on a phone) to make a folder, then open it to upload files.') : 'There is nothing to show.'}</p>
        </div>
      ) : (
        <>
          <ul className={`grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 ${dragging ? 'rounded-2xl outline-dashed outline-2 outline-accent' : ''}`}>
            {items.map((item, index) => (
              <li key={keyOf(item)} onClick={(e) => e.stopPropagation()}>
                <Item item={item} selected={selection.has(keyOf(item))} faded={faded.has(keyOf(item))} dropTarget={dropOn === item.id}
                  onClick={(e, activate) => select(e, item, index, activate)} onOpen={() => open(item)} onMenu={(x, y) => openItemMenu(item, x, y)}
                  drag={readOnly ? {} : {
                    draggable: true,
                    onDragStart: (e) => {
                      const list = selection.has(keyOf(item)) ? chosen : [item];
                      if (!mayChange(list)) { e.preventDefault(); return; }
                      setSelection(new Set(list.map(keyOf)));
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(idsOf(list)));
                    },
                    ...(item.isFolder ? dropProps({ folderId: item.id }) : {}),
                  }} />
              </li>
            ))}
          </ul>
        </>
      )}
      </div>

      <StatusBar count={items.length} selected={chosen.length} detail={describe(chosen)}
        hint={data.canAdd ? 'Double click to open. Right click for options.' : 'Double click to open.'} />

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.list ? itemMenu(menu.list) : spaceMenu()} onClose={closeMenu} />}
      {dialog?.kind === 'new' && (
        <NameDialog title="New folder" label="Folder name" action="Create" onClose={() => setDialog(null)}
          onSave={async (name) => { await createFolder({ name, scope, parentId: data.folder?.id }); load(); }} />
      )}
      {dialog?.kind === 'rename' && (
        <NameDialog title={`Rename ${dialog.item.isFolder ? 'folder' : 'file'}`} label="New name" initial={dialog.item.name} action="Save" onClose={() => setDialog(null)}
          onSave={async (name) => { await (dialog.item.isFolder ? renameFolder : renameFile)(dialog.item.id, name); load(); }} />
      )}
      {dialog?.kind === 'delete' && <ConfirmDelete items={dialog.items} onClose={() => setDialog(null)} onConfirm={() => remove(dialog.items)} />}
      {(dialog?.kind === 'move' || dialog?.kind === 'copy') && (
        <DestinationDialog mode={dialog.kind} items={dialog.items} onClose={() => setDialog(null)}
          onPick={(to) => transfer(dialog.kind, idsOf(dialog.items), to)} />
      )}
      {dialog?.kind === 'properties' && <PropertiesDialog item={dialog.item} place={location} onClose={() => setDialog(null)} />}
      {preview && <AttachmentPreviewDialog file={preview.file} name={preview.name} type={preview.type} error={preview.error} onClose={() => setPreview(null)} />}
    </div>
  );
}
