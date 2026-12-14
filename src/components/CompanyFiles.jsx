import { useEffect, useMemo, useState } from 'react';
import LoadingSkeleton from './LoadingSkeleton.jsx';
import Select from './Select.jsx';
import AttachmentPreviewDialog from './tasks/AttachmentPreview.jsx';
import { useToast } from './Toast.jsx';
import { api, apiBlob } from '../lib/api.js';
import { formatBytes } from '../lib/storageApi.js';

/* Company files (Founder and Co-Founder): everything attached to tasks and standups, and the HR letters sent out.
   View and download only; each file still belongs to the task, standup or letter it came with. */

const TYPES = [['', 'All'], ['task', 'Tasks'], ['standup', 'Standup'], ['hr', 'HR letters']];
const STEP = 60;
const when = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const extension = (name) => (name.includes('.') ? name.split('.').pop() : 'file').slice(0, 4).toUpperCase();

const icon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

async function open(file) {
  const blob = await apiBlob(file.path, { cache: 'no-store' });
  if (!blob) throw new Error('This file is no longer available.');
  return blob;
}

export default function CompanyFiles() {
  const toast = useToast();
  const [files, setFiles] = useState(null);
  const [error, setError] = useState('');
  const [type, setType] = useState('');
  const [person, setPerson] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(STEP);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    let live = true;
    api('/company-files').then((data) => { if (live) setFiles(data.files); }).catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, []);

  const people = useMemo(() => [...new Set((files || []).map((f) => f.person))].sort().map((name) => ({ value: name, label: name })), [files]);
  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (files || []).filter((f) => (!type || f.type === type) && (!person || f.person === person)
      && (!text || `${f.name} ${f.context} ${f.person}`.toLowerCase().includes(text)));
  }, [files, type, person, query]);
  const filter = (set) => (value) => { set(value); setLimit(STEP); };

  async function view(file) {
    setPreview({ name: file.name, type: file.contentType });
    try {
      const blob = await open(file);
      setPreview((p) => p && p.name === file.name ? { ...p, file: blob } : p);
    } catch (err) {
      setPreview((p) => p && p.name === file.name ? { ...p, error: err.message } : p);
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
  if (!files) return <LoadingSkeleton />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map(([value, label]) => (
            <button key={label} type="button" aria-pressed={type === value} onClick={() => filter(setType)(value)}
              className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold transition ${type === value ? 'border-accent bg-accent text-white' : 'border-line text-muted hover:text-ink'}`}>{label}</button>
          ))}
        </div>
        <Select aria-label="Person" className="sm:w-56" value={person} onChange={filter(setPerson)} options={people} clearLabel="Everyone" placeholder="Everyone" />
        <input type="search" aria-label="Search files" className="field sm:max-w-xs" placeholder="Search files" value={query} onChange={(e) => filter(setQuery)(e.target.value)} />
      </div>

      {shown.length === 0 ? <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">No files here yet.</p> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.slice(0, limit).map((file) => (
            <li key={file.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface p-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-11 w-11 flex-none items-center justify-center rounded-lg bg-tint text-[11px] font-extrabold text-accent-dark">{extension(file.name)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold" title={file.name}>{file.name}</span>
                  <span className="block truncate text-[13px] text-muted" title={`${file.person}, ${file.context}`}>{file.person} · {file.context}</span>
                  <span className="block text-xs text-muted">{when(file.date)}{file.size ? `, ${formatBytes(file.size)}` : ''}</span>
                </span>
              </div>
              <div className="mt-auto flex justify-end gap-2">
                <button type="button" className="btn-line !py-1.5 text-[13px]" onClick={() => view(file)}>
                  <svg {...icon}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>View
                </button>
                <button type="button" className="btn-line !py-1.5 text-[13px]" aria-label={`Download ${file.name}`} onClick={() => download(file)}>
                  <svg {...icon}><path d="M12 4v11m-5-4 5 5 5-5M5 20h14" /></svg>Download
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {shown.length > limit && <div className="text-center"><button type="button" className="btn-line !py-2 text-[13px]" onClick={() => setLimit(limit + STEP)}>Show more</button></div>}

      {preview && <AttachmentPreviewDialog file={preview.file} name={preview.name} type={preview.type} error={preview.error} onClose={() => setPreview(null)} />}
    </div>
  );
}
