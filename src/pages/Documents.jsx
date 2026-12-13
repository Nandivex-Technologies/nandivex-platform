import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Checkbox from '../components/Checkbox.jsx';
import DatePicker from '../components/DatePicker.jsx';
import AnswerLetter from '../components/AnswerLetter.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import PdfPreviewDialog from '../components/PdfPreviewDialog.jsx';
import Select from '../components/Select.jsx';
import Dialog from '../components/admin/Dialog.jsx';
import { useToast } from '../components/Toast.jsx';
import { deleteDocument, documentPdf, listDocuments, listMyDocuments, listPeople, listTemplates, previewDocument, saveDocument, sendDocument, withdrawDocument } from '../lib/documentsApi.js';
import { canHandleHr, isManager, isSuperAdmin, useSession } from '../lib/session.jsx';

const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const longDay = (ymd) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

const STATUS = {
  draft: ['Draft', 'bg-soft text-muted'],
  sent: ['Sent', 'bg-tint text-accent-dark'],
  viewed: ['Viewed', 'bg-amber-500/10 text-amber-700'],
  accepted: ['Accepted', 'bg-emerald-500/10 text-emerald-700'],
  declined: ['Declined', 'bg-red-500/10 text-red-600'],
  withdrawn: ['Withdrawn', 'bg-soft text-muted'],
};

function StatusPill({ doc }) {
  const [label, tone] = doc.expired ? ['Date passed', 'bg-soft text-muted'] : STATUS[doc.status] ?? [doc.status, 'bg-soft text-muted'];
  return <span className={`inline-flex flex-none rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{label}</span>;
}

const DOCUMENTS_HEADING = 'Documents to bring on joining';
const pickedKeys = (value) => (value ?? '').split(',').filter(Boolean);

/** The "Documents to bring on joining" section for the chosen documents; '' when none are chosen. */
function documentsBlock(template, value) {
  const chosen = (template.documents ?? []).filter((d) => pickedKeys(value).includes(d.key));
  return chosen.length ? [DOCUMENTS_HEADING, ...chosen.map((d) => `• ${d.label}`)].join('\n') : '';
}

/** Puts a new documents section into a letter the sender has already reworded: where the old one was, or before "Acceptance". */
function swapDocuments(body, block) {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === DOCUMENTS_HEADING.toLowerCase());
  if (start >= 0) {
    const end = lines.findIndex((l, i) => i > start && !l.trim());
    const stop = end < 0 ? lines.length : end;
    // Without a section the blank line after it goes too, so no double gap is left.
    const rest = lines.slice(stop + (block ? 0 : 1));
    return [...lines.slice(0, start), ...(block ? [block] : []), ...rest].join('\n');
  }
  if (!block) return body;
  const at = lines.findIndex((l) => /^acceptance/i.test(l.trim()));
  return at < 0 ? `${body.replace(/\s+$/, '')}\n\n${block}` : [...lines.slice(0, at), block, '', ...lines.slice(at)].join('\n');
}

/** The "Responsibilities" section from one responsibility on each line; '' when none are written. */
function responsibilitiesBlock(value) {
  const items = (value ?? '').split('\n').map((l) => l.replace(/^[•*-]\s*/, '').trim()).filter(Boolean);
  return items.length ? ['Responsibilities', ...items.map((t) => `• ${t}`)].join('\n') : '';
}

/** The template wording with the form's values put in. A value not typed yet stays as {{key}}. */
function fill(template, values) {
  const dates = new Set(template.fields.filter((f) => f.type === 'date').map((f) => f.key));
  const optional = new Set(template.fields.filter((f) => f.optional).map((f) => f.key));
  // A line holding only an optional value that was left empty (the address) is dropped.
  // The {{documents}} line becomes the list of chosen documents, or goes with the blank line after it when none are chosen.
  // The {{responsibilities}} line works the same way, from the lines the sender wrote.
  const blocks = { documents: documentsBlock(template, values.documents), responsibilities: responsibilitiesBlock(values.responsibilities) };
  const lines = template.body.split('\n');
  const kept = lines.filter((line, i) => {
    const only = /^\{\{(\w+)\}\}$/.exec(line.trim());
    if (only && only[1] in blocks) return Boolean(blocks[only[1]]);
    const before = /^\{\{(\w+)\}\}$/.exec((lines[i - 1] ?? '').trim());
    if (!lines[i].trim() && before && before[1] in blocks && !blocks[before[1]]) return false;
    const optionalLine = only ?? /^[^:]+:\s*\{\{(\w+)\}\}$/.exec(line);
    return !(optionalLine && optional.has(optionalLine[1]) && !(values[optionalLine[1]] || '').trim());
  }).join('\n').replace('{{documents}}', blocks.documents).replace('{{responsibilities}}', blocks.responsibilities);
  return kept.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    const value = (values[key] || '').trim();
    if (!value) return match;
    return dates.has(key) ? longDay(value) : value;
  });
}

const TERMS_HEADING = 'terms and conditions';
const MAX_BODY = 12000;

/** A letter is kept as one text. For editing it is shown as two: the wording, and the rules under the "Terms and conditions" heading. */
function splitTerms(body) {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === TERMS_HEADING);
  if (start < 0) return { main: body, terms: '' };
  const end = lines.findIndex((l, i) => i > start && !l.trim());
  const stop = end < 0 ? lines.length : end;
  return { main: [...lines.slice(0, start + 1), ...lines.slice(stop)].join('\n'), terms: lines.slice(start + 1, stop).join('\n') };
}

/** The other way: the rules go back under the heading, or at the end if the heading was removed. */
function joinTerms(main, terms) {
  // One block of lines: a blank line would end the terms early, so blank lines are left out.
  const clean = terms.split('\n').filter((l) => l.trim()).join('\n');
  if (!clean) return main;
  const lines = main.split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === TERMS_HEADING);
  if (start < 0) return `${main.replace(/\s+$/, '')}\n\nTerms and conditions\n${clean}`;
  return [...lines.slice(0, start + 1), clean, ...lines.slice(start + 1)].join('\n');
}

const Label = ({ children }) => <span className="mb-1.5 block text-sm font-semibold">{children}</span>;

function Editor({ doc, seed, templates, people, roles, onSaved, onCancel }) {
  const { user } = useSession();
  const toast = useToast();
  const defaults = (kind) => {
    const t = templates.find((x) => x.kind === kind);
    // Every document is asked for until the sender chooses otherwise.
    return { ...Object.fromEntries(t.fields.map((f) => [f.key, f.default ?? ''])), ...(t.documents ? { documents: t.documents.map((d) => d.key).join(',') } : {}) };
  };
  const [kind, setKind] = useState(doc?.kind ?? seed?.kind ?? templates[0].kind);
  const [personId, setPersonId] = useState(doc?.userId ?? '');
  const [fields, setFields] = useState(() => {
    const start = doc?.fields ?? { ...defaults(seed?.kind ?? templates[0].kind), ...seed?.fields };
    // A draft made before the documents could be chosen: read them from its wording.
    const own = doc && templates.find((t) => t.kind === doc.kind);
    if (own?.documents && start.documents === undefined) {
      const listed = new Set(doc.body.split('\n').map((l) => l.replace(/^•\s*/, '').trim()));
      start.documents = own.documents.filter((d) => listed.has(d.label)).map((d) => d.key).join(',');
    }
    // Drafts made before the two were one field may carry only a designation.
    return start.role || !start.designation ? start : { ...start, role: roles.find((r) => r.toLowerCase() === start.designation.toLowerCase()) ?? (isSuperAdmin(user) ? '' : start.designation) };
  });
  // Someone not added yet (typed name and email) or an employee already on the portal.
  const [isNew, setIsNew] = useState(doc ? !doc.userId : true);
  const [joiner, setJoiner] = useState({ name: (doc && !doc.userId ? doc.name : seed?.name) ?? '', email: (doc && !doc.userId ? doc.email : seed?.email) ?? '' });
  // null means the wording still follows the template; a string is the sender's own wording.
  const [wording, setWording] = useState(() => {
    const saved = doc && templates.find((t) => t.kind === doc.kind);
    return !doc || (saved && fill(saved, { ...doc.fields, name: doc.name }) === doc.body) ? null : doc.body;
  });
  // What is typed in the terms box, so a new line at its end stays; null while it simply follows the letter.
  const [termsDraft, setTermsDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  // What the preview is drawing, taken when the button is pressed; null while it is closed.
  const [shown, setShown] = useState(null);
  const closePreview = useCallback(() => setShown(null), []);

  // HR may type a role that is not in the list yet. The Founder writes only for the HR and admin roles listed.
  const canType = !isSuperAdmin(user);
  const [otherRole, setOtherRole] = useState(() => canType && Boolean(fields.role) && !roles.includes(fields.role));
  // A role already on the draft stays choosable.
  const roleChoices = !canType && fields.role && !roles.includes(fields.role) ? [...roles, fields.role] : roles;

  const template = templates.find((t) => t.kind === kind);
  const person = people.find((p) => p.id === personId);
  const joining = isNew;
  const name = joining ? joiner.name : person?.name ?? '';
  const ready = joining ? joiner.name.trim().length >= 2 && joiner.email.includes('@') && Boolean(fields.role?.trim()) : Boolean(person);
  // One field: the role is also the designation in the letter. Someone on the portal already has theirs.
  const role = ((joining ? fields.role : person?.role) ?? '').trim();
  const body = wording ?? fill(template, { ...fields, designation: role, name });
  const { main, terms: letterTerms } = splitTerms(body);
  const terms = termsDraft ?? letterTerms;
  // The terms a new letter starts with (from the settings), for this person.
  const defaultTerms = splitTerms(fill(template, { ...fields, designation: role, name })).terms;
  const set = (key, value) => setFields((f) => ({ ...f, [key]: value }));
  // Documents to bring: a switch for whether any are asked for, and which. The letter follows, or is edited in place if reworded.
  const picked = pickedKeys(fields.documents);
  const [lastPicked, setLastPicked] = useState(() => (pickedKeys(fields.documents).length ? pickedKeys(fields.documents) : (templates.find((t) => t.kind === kind)?.documents ?? []).map((d) => d.key)));
  function chooseDocuments(keys) {
    const value = keys.join(',');
    set('documents', value);
    if (keys.length) setLastPicked(keys);
    if (wording !== null) setWording(swapDocuments(body, documentsBlock(template, value)));
  }

  function changeKind(next) {
    setKind(next);
    setWording(null);
    setTermsDraft(null);
    setFields((f) => ({ ...defaults(next), ...Object.fromEntries(Object.entries(f).filter(([key, value]) => value && ['location', 'role'].includes(key))) }));
  }

  const values = () => ({ ...Object.fromEntries(template.fields.map((f) => [f.key, fields[f.key] ?? ''])), ...(template.documents ? { documents: fields.documents ?? '' } : {}), role, designation: role });

  function preview() {
    const what = { kind, name: name.trim(), fields: values(), body };
    setShown({ load: () => previewDocument(what) });
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await saveDocument(doc?.id, {
        kind, body,
        ...(joining ? { name: joiner.name.trim(), email: joiner.email.trim() } : { userId: personId }),
        fields: values(),
      });
      toast.success('Draft saved.');
      onSaved(saved);
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
      <header>
        <h1 className="text-2xl">{doc ? 'Edit draft' : 'New document'}</h1>
        <p className="mt-1 text-sm text-muted">Fill in the details, check the wording, then save. Every document carries the Founder’s signature. Nothing is emailed until you press Send.</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <div><Label>Document</Label><Select value={kind} onChange={changeKind} aria-label="Document" options={templates.map((t) => ({ value: t.kind, label: t.label }))} /></div>
        <div><Label>For</Label><Select value={isNew ? 'new' : 'old'} onChange={(v) => setIsNew(v === 'new')} aria-label="For" options={[{ value: 'new', label: 'New joiner (not added yet)' }, { value: 'old', label: 'Registered employee' }]} /></div>
        {joining ? (
          <>
            <label className="block"><Label>Full name</Label><input value={joiner.name} onChange={(e) => setJoiner((j) => ({ ...j, name: e.target.value }))} maxLength={100} autoComplete="off" className="field" /></label>
            <label className="block">
              <Label>Email address</Label>
              <input type="email" value={joiner.email} onChange={(e) => setJoiner((j) => ({ ...j, email: e.target.value }))} maxLength={200} autoComplete="off" className="field" />
              <span className="mt-1.5 block text-[13px] text-muted">Existing letters will link to an account created with this email.</span>
            </label>
            <div>
              <Label>Role</Label>
              <Select
                value={otherRole ? 'other' : fields.role ?? ''} aria-label="Role" placeholder="Choose a role"
                onChange={(v) => { setOtherRole(v === 'other'); set('role', v === 'other' ? '' : v); }}
                options={[...roleChoices.map((r) => ({ value: r, label: r })), ...(canType ? [{ value: 'other', label: 'Other…' }] : [])]}
              />
            </div>
            {otherRole && <label className="block"><Label>New role name</Label><input value={fields.role ?? ''} onChange={(e) => set('role', e.target.value)} maxLength={40} placeholder="e.g. Developer Intern" className="field" /></label>}
          </>
        ) : (
          <div>
            <Label>Employee</Label>
            <Select value={personId} onChange={setPersonId} aria-label="Employee" placeholder="Choose an employee" options={people.map((p) => ({ value: p.id, label: p.name }))} />
            <span className="mt-1.5 block text-[13px] text-muted">
              {person ? `Role: ${person.role}. Will be sent to ${person.email}` : 'Only people registered on the portal are listed. '}
              {!person && isSuperAdmin(user) && <Link to="/admin/employees/new" className="font-semibold text-accent hover:underline">Add employee</Link>}
            </span>
          </div>
        )}
        {template.fields.map((f) => (f.type === 'date' ? (
          <div key={f.key}><Label>{f.label}</Label><DatePicker value={fields[f.key] ?? ''} onChange={(value) => set(f.key, value)} /></div>
        ) : f.type === 'select' ? (
          // A value saved before the list existed stays choosable.
          <div key={f.key}><Label>{f.label}</Label><Select value={fields[f.key] ?? ''} onChange={(value) => set(f.key, value)} aria-label={f.label} placeholder="Choose" options={[...new Set([...f.options, fields[f.key]].filter(Boolean))].map((o) => ({ value: o, label: o }))} /></div>
        ) : f.type === 'textarea' ? (
          <label key={f.key} className="block sm:col-span-2"><Label>{f.label}</Label><textarea value={fields[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} rows={3} maxLength={2000} className="field resize-y" /></label>
        ) : (
          <label key={f.key} className="block"><Label>{f.label}</Label><input value={fields[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} maxLength={120} className="field" /></label>
        )))}
      </div>

      {template.documents && (
        <fieldset className="space-y-3 rounded-xl border border-line p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <legend className="text-sm font-semibold">Documents to bring on joining</legend>
              <p className="mt-0.5 text-[13px] text-muted">{picked.length ? 'The letter lists these, and the email reminds the person to keep them ready.' : 'Off: the letter and the email do not ask for any documents.'}</p>
            </div>
            <button type="button" role="switch" aria-checked={picked.length > 0} aria-label="Ask for documents" onClick={() => chooseDocuments(picked.length ? [] : lastPicked)}
              className={`relative h-6 w-11 flex-none rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${picked.length ? 'bg-accent' : 'bg-line'}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${picked.length ? 'left-[22px]' : 'left-0.5'}`} />
            </button>
          </div>
          {picked.length > 0 && (
            <div className="grid gap-2.5 border-t border-line pt-3 sm:grid-cols-2">
              {template.documents.map((d) => (
                <Checkbox key={d.key} checked={picked.includes(d.key)} onChange={(e) => {
                  const next = template.documents.map((x) => x.key).filter((k) => (k === d.key ? e.target.checked : picked.includes(k)));
                  // Unticking the last one switches the section off.
                  chooseDocuments(next);
                }}>{d.label}</Checkbox>
              ))}
            </div>
          )}
        </fieldset>
      )}

      <label className="block">
        <span className="mb-1.5 flex items-center justify-between gap-3 text-sm font-semibold">
          Letter wording
          {wording !== null && <button type="button" onClick={() => { setWording(null); setTermsDraft(null); }} className="text-[13px] font-semibold text-accent hover:underline">Reset to template</button>}
        </span>
        <textarea value={main} onChange={(e) => setWording(joinTerms(e.target.value, terms))} rows={14} maxLength={Math.max(0, MAX_BODY - terms.length)} className="field resize-y leading-relaxed" />
        <span className="mt-1.5 block text-[13px] text-muted">{wording === null ? 'Follows the details above. Once you type here, the details stop updating it.' : 'You changed the wording, so the details above no longer update it.'} The “Terms and conditions” heading marks where the terms below go.</span>
      </label>

      <label className="block">
        <span className="mb-1.5 flex items-center justify-between gap-3 text-sm font-semibold">
          Terms and conditions
          {terms.trim() !== defaultTerms.trim() && <button type="button" onClick={() => { setTermsDraft(null); if (wording !== null) setWording(joinTerms(main, defaultTerms)); }} className="text-[13px] font-semibold text-accent hover:underline">Use the default terms</button>}
        </span>
        <textarea value={terms} onChange={(e) => { setTermsDraft(e.target.value); setWording(joinTerms(main, e.target.value)); }} rows={11} maxLength={Math.max(0, MAX_BODY - main.length)} className="field resize-y leading-relaxed" />
        <span className="mt-1.5 block text-[13px] text-muted">One term on each line, starting with •. The person agrees to exactly this text when they accept the letter. Changing it here changes this letter only; the default terms are kept under Default terms.</span>
      </label>

      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="btn-line justify-center">Cancel</button>
        <button type="button" onClick={preview} className="btn-line justify-center">Preview PDF</button>
        <button type="submit" disabled={busy || !ready} className="btn-solid">{busy ? 'Saving…' : 'Save draft'}</button>
      </div>
      {shown && <PdfPreviewDialog title={`${template.label} preview`} fileName="Preview.pdf" load={shown.load} onClose={closePreview} />}
    </form>
  );
}

/** One document: its status and what can be done with it. */
function Details({ doc, onClose, onChanged, onRemoved, onEdit, onNext }) {
  const toast = useToast();
  // The action waiting for a second click: 'send', 'withdraw' or 'delete'.
  const [asking, setAsking] = useState('');
  const [busy, setBusy] = useState(false);
  const draft = doc.status === 'draft';
  const [viewing, setViewing] = useState(false);
  const stopViewing = useCallback(() => setViewing(false), []);
  const loadPdf = useCallback(() => documentPdf(doc.id), [doc.id]);
  const open = doc.status === 'sent' || doc.status === 'viewed';

  const actions = {
    send: [`Email this to ${doc.email}?`, 'Send now', async () => { onChanged(await sendDocument(doc.id)); toast.success(`Sent to ${doc.email}.`); }],
    withdraw: ['Withdraw it? The emailed link will stop working.', 'Withdraw', async () => { onChanged(await withdrawDocument(doc.id)); toast.success('Withdrawn.'); }],
    delete: ['Delete this draft?', 'Delete', async () => { await deleteDocument(doc.id); toast.success('Draft deleted.'); onRemoved(doc.id); }],
  };

  async function confirm() {
    setBusy(true);
    try {
      await actions[asking][2]();
      setAsking('');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const history = [['Created', doc.createdAt], ['Sent', doc.sentAt], ['Opened', doc.viewedAt], [doc.status === 'declined' ? 'Declined' : 'Accepted', doc.respondedAt]].filter(([, at]) => at);

  // Shown in place of the details, so Escape closes one thing at a time.
  if (viewing) return <PdfPreviewDialog title={`${doc.label}: ${doc.name}`} fileName={`${doc.label} - ${doc.name}.pdf`} load={loadPdf} onClose={stopViewing} />;

  return (
    <Dialog title={doc.label} description={`${doc.name} · ${doc.email}\n${doc.reference}`} onClose={onClose} wide="xl">
      <div className="space-y-4">
        <StatusPill doc={doc} />
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {history.map(([label, at]) => <div key={label}><dt className="text-[13px] text-muted">{label}</dt><dd className="font-medium">{day(at)}</dd></div>)}
        </dl>
        {doc.locked && <p className="text-sm text-muted">You can read this letter. The Founder writes for HR and admin roles, HR for everyone else.</p>}
        {draft && !doc.userId && <p className="text-sm text-muted">{doc.kind === 'offer' ? 'The candidate can respond using the link in the email.' : 'Add the person before sending their appointment letter.'}</p>}
        {doc.waiting && <p className="text-sm text-muted">This goes out by itself when they accept the offer.</p>}
        {doc.termsAgreedAt && <p className="text-sm">Terms accepted on <strong>{day(doc.termsAgreedAt)}</strong>.</p>}
        {doc.responseName && <p className="text-sm">Answered as <strong>{doc.responseName}</strong>{doc.declineReason ? `: ${doc.declineReason}` : '.'}</p>}

        {asking ? (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
            <p className="mr-auto text-sm font-semibold">{actions[asking][0]}</p>
            <button type="button" className="btn-line" disabled={busy} onClick={() => setAsking('')}>Cancel</button>
            <button type="button" className="btn-solid" disabled={busy} onClick={confirm}>{busy ? 'Please wait…' : actions[asking][1]}</button>
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-4">
            {draft && doc.removable !== false && <button type="button" className="mr-auto text-sm font-semibold text-red-600 hover:underline" onClick={() => setAsking('delete')}>Delete draft</button>}
            {open && doc.removable !== false && <button type="button" className="mr-auto text-sm font-semibold text-red-600 hover:underline" onClick={() => setAsking('withdraw')}>Withdraw</button>}
            <button type="button" className="btn-line" onClick={() => setViewing(true)}>View PDF</button>
            {draft && !doc.locked && <button type="button" className="btn-line" onClick={() => onEdit(doc)}>Edit</button>}
            {draft && !doc.locked && !doc.waiting && (doc.userId || doc.kind === 'offer') && !doc.expired && <button type="button" className="btn-solid" onClick={() => setAsking('send')}>Send</button>}
            {draft && !doc.locked && !doc.userId && doc.kind === 'offer' && <button type="button" className="btn-solid" onClick={() => onNext(doc)}>Prepare appointment letter</button>}
          </div>
        )}
      </div>
    </Dialog>
  );
}

function Empty({ title, text }) {
  return (
    <div className="p-10 text-center">
      <p className="font-display text-lg font-bold">{title}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
    </div>
  );
}

const ErrorNote = ({ children }) => <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{children}</p>;

/** What a person who is not a manager sees: the documents sent to them. */
function MyDocuments({ heading = 'Documents', embedded = false }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [answering, setAnswering] = useState(null);
  const [viewing, setViewing] = useState(null);
  const stopViewing = useCallback(() => setViewing(null), []);
  const load = useCallback(() => listMyDocuments().then(setList).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6">
      <div>
        {embedded ? <h2 className="text-lg">{heading}</h2> : <h1 className="text-2xl">{heading}</h1>}
        <p className="mt-1 text-sm text-muted">Letters the company has sent you.</p>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!list && !error && <LoadingSkeleton />}
      {list && (
        <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {list.length === 0 ? <Empty title="No documents yet" text="They will show here when the company sends you one." /> : (
            <ul className="divide-y divide-line">
              {list.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-6 py-4 sm:px-8">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{d.label}</span>
                    <span className="block text-[13px] text-muted">{d.reference} · {day(d.sentAt)}</span>
                  </span>
                  <StatusPill doc={d} />
                  <button type="button" className="btn-line" onClick={() => setViewing({ title: d.label, fileName: `${d.label} - ${d.reference.replaceAll('/', '-')}.pdf`, load: () => documentPdf(d.id) })}>View PDF</button>
                  {d.needsResponse && !d.expired && (d.status === 'sent' || d.status === 'viewed') && <button type="button" className="btn-solid" onClick={() => setAnswering(d)}>Respond</button>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {viewing && <PdfPreviewDialog {...viewing} onClose={stopViewing} />}
      {answering && (
        <Dialog title={answering.label} description={answering.reference} onClose={() => setAnswering(null)}>
          <AnswerLetter doc={answering} onDone={() => { setAnswering(null); load(); }} />
        </Dialog>
      )}
    </div>
  );
}

function ManageDocuments({ embedded = false }) {
  const { user } = useSession();
  const boss = isSuperAdmin(user);
  const writes = boss || Boolean(user.isHr);
  const [list, setList] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [people, setPeople] = useState([]);
  const [roles, setRoles] = useState([]);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  // undefined: the list. null: a new document. A document: editing that draft.
  const [editing, setEditing] = useState(undefined);
  // Starting values for a new document, e.g. the appointment letter after an offer.
  const [seed, setSeed] = useState(null);

  useEffect(() => {
    Promise.all([listDocuments(), listTemplates(), listPeople()])
      .then(([docs, tpls, found]) => { setTemplates(tpls); setPeople(found.people); setRoles(found.roles); setList(docs); })
      .catch((e) => setError(e.message));
  }, []);

  const put = (doc) => setList((all) => (all.some((d) => d.id === doc.id) ? all.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...all]));
  const close = useCallback(() => setOpenId(null), []);
  const opened = list?.find((d) => d.id === openId);

  if (editing !== undefined) {
    return <Editor doc={editing} seed={seed} templates={templates} people={people} roles={roles} onCancel={() => setEditing(undefined)} onSaved={(doc) => { put(doc); setEditing(undefined); setOpenId(doc.id); }} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {embedded ? <h2 className="text-lg">Manage letters</h2> : <h1 className="text-2xl">HR letters</h1>}
          <p className="mt-1 text-sm text-muted">{boss ? 'Letters for HR and admin roles are yours to write. HR writes the rest.' : writes ? 'Letters for employees and interns. The Founder writes for HR and admin roles.' : 'Letters are written by HR, and by the Founder for HR and admin roles.'}</p>
        </div>
        {writes && (
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/documents/terms" className="btn-line">Default terms</Link>
            <button type="button" className="btn-solid" disabled={!list} onClick={() => { setSeed(null); setEditing(null); }}>New document</button>
          </div>
        )}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!list && !error && <LoadingSkeleton />}
      {list && (
        <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {list.length === 0 ? <Empty title="No documents yet" text="Press New document to write the first one." /> : (
            <ul className="divide-y divide-line">
              {list.map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => setOpenId(d.id)} className="flex w-full items-center gap-3 px-6 py-4 text-left transition hover:bg-soft sm:px-8">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{d.name}{!d.userId && d.status === 'draft' && <span className="ml-2 text-[13px] font-medium text-muted">Not added yet</span>}</span>
                      <span className="block truncate text-[13px] text-muted">{d.label} · {d.reference} · {day(d.sentAt ?? d.createdAt)}</span>
                    </span>
                    <StatusPill doc={d} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {opened && <Details key={opened.id} doc={opened} onClose={close} onChanged={put} onEdit={(doc) => { setOpenId(null); setSeed(null); setEditing(doc); }} onNext={(doc) => { const { joiningDate, location, compensation, role, reportingTo, probation, noticePeriod, address } = doc.fields; setOpenId(null); setSeed({ kind: 'appointment', name: doc.name, email: doc.email, fields: Object.fromEntries(Object.entries({ joiningDate, location, compensation, role, reportingTo, probation, noticePeriod, address }).filter(([, value]) => value)) }); setEditing(null); }} onRemoved={(id) => { setOpenId(null); setList((all) => all.filter((d) => d.id !== id)); }} />}
    </div>
  );
}

/** HR who is not a manager: one title, with their own letters and the ones they manage in two tabs. */
function HrTabs() {
  const [tab, setTab] = useState('manage');
  const tabs = [['manage', 'Manage letters'], ['mine', 'My letters']];
  function onKey(e) {
    const i = tabs.findIndex(([k]) => k === tab);
    const n = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : -1;
    if (n < 0) return;
    e.preventDefault();
    setTab(tabs[n][0]);
    document.getElementById(`hr-tab-${tabs[n][0]}`)?.focus();
  }
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">HR letters</h1>
      <div className="flex gap-6 border-b border-line" role="tablist" aria-label="HR letters" onKeyDown={onKey}>
        {tabs.map(([key, label]) => (
          <button key={key} id={`hr-tab-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls={`hr-panel-${key}`} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)}
            className={`border-b-2 pb-3 text-sm font-semibold transition ${tab === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-accent'}`}>{label}</button>
        ))}
      </div>
      <div role="tabpanel" id="hr-panel-manage" aria-labelledby="hr-tab-manage" hidden={tab !== 'manage'}><ManageDocuments embedded /></div>
      <div role="tabpanel" id="hr-panel-mine" aria-labelledby="hr-tab-mine" hidden={tab !== 'mine'}><MyDocuments heading="My letters" embedded /></div>
    </div>
  );
}

export default function Documents() {
  const { user } = useSession();
  if (isManager(user)) return <ManageDocuments />;
  // HR who is not a manager also has letters of their own.
  return canHandleHr(user) ? <HrTabs /> : <MyDocuments heading="My letters" />;
}
