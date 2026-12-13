import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, CaretDown, CheckCircle, Eye, FileText, ListChecks, MagnifyingGlass, PenNib, Plus, UploadSimple } from '@phosphor-icons/react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import Checkbox from '../components/Checkbox.jsx';
import DatePicker from '../components/DatePicker.jsx';
import AnswerLetter from '../components/AnswerLetter.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import PdfPreviewDialog from '../components/PdfPreviewDialog.jsx';
import PolicyTerms, { readPolicyTerms, writePolicyTerms } from '../components/PolicyTerms.jsx';
import Select from '../components/Select.jsx';
import Dialog from '../components/admin/Dialog.jsx';
import { useToast } from '../components/Toast.jsx';
import { deleteDocument, documentPdf, getSignature, listDocuments, listMyDocuments, listPeople, listRoleResponsibilities, listTemplates, previewDocument, responsibilityRoleKey, saveDocument, sendDocument, uploadSignature, withdrawDocument } from '../lib/documentsApi.js';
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

/** Replace a generated section inside an otherwise customized letter. */
function swapLetterSection(body, heading, block, before) {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === heading.toLowerCase());
  if (start >= 0) {
    const end = lines.findIndex((l, i) => i > start && !l.trim());
    const stop = end < 0 ? lines.length : end;
    // Without a section the blank line after it goes too, so no double gap is left.
    const rest = lines.slice(stop + (block ? 0 : 1));
    return [...lines.slice(0, start), ...(block ? [block] : []), ...rest].join('\n');
  }
  if (!block) return body;
  const at = lines.findIndex((l) => before.test(l.trim()));
  return at < 0 ? `${body.replace(/\s+$/, '')}\n\n${block}` : [...lines.slice(0, at), block, '', ...lines.slice(at)].join('\n');
}

const swapDocuments = (body, block) => swapLetterSection(body, DOCUMENTS_HEADING, block, /^acceptance/i);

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

const previewSection = /^(key terms\b.*|terms and conditions|responsibilities|documents to bring on joining|duties|place of work|acceptance(?: of this offer)?)$/i;
const previewField = /^([^:]{1,35}):\s+(.+)$/;
const missingPreviewValue = '…';

function LetterPreviewBlock({ block }) {
  const [first, ...rest] = block.split('\n').map((line) => line.trim());
  if (first === 'To,') return <address className="space-y-0.5 not-italic"><p className="text-xs font-semibold text-muted">To</p>{rest.map((line, index) => <p key={index} className={index === 0 ? 'font-semibold text-ink' : undefined}>{line}</p>)}</address>;
  if (first.startsWith('Subject:')) return (
    <div className="space-y-2">
      <h3 className="text-lg font-bold leading-snug text-ink">{first.slice('Subject:'.length).trim()}</h3>
      {rest.map((line, index) => <p key={index}>{line}</p>)}
    </div>
  );

  const heading = previewSection.test(first) ? first : '';
  const lines = heading ? rest : [first, ...rest];
  if (/^key terms\b/i.test(heading) && lines.length && previewField.test(lines[0])) {
    const rows = [];
    for (const line of lines) {
      const match = previewField.exec(line);
      if (match) rows.push({ label: match[1], value: match[2] });
      else rows[rows.length - 1].value += `\n${line}`;
    }
    return (
      <div className="overflow-hidden rounded-lg border border-line">
        <table className="w-full table-fixed border-collapse text-left text-[13px] leading-5">
          <caption className="border-b border-line bg-tint px-4 py-2.5 text-left font-bold text-accent-dark">{heading}</caption>
          <tbody className="divide-y divide-line">
            {rows.map(({ label, value }, index) => (
              <tr key={index}>
                <th scope="row" className="w-[39%] border-r border-line bg-soft px-3 py-2 align-top font-medium text-muted sm:px-4">{label}</th>
                <td className={`whitespace-pre-line break-words px-3 py-2 align-top sm:px-4 ${value === missingPreviewValue ? 'text-muted' : 'font-semibold text-ink'}`}>{value === missingPreviewValue ? 'Not entered' : value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {heading && <h4 className="border-b border-line pb-1.5 text-sm font-bold text-ink">{heading}</h4>}
      {lines.length > 0 && lines.every((line) => line.startsWith('•'))
        ? <ul className="list-disc space-y-1.5 pl-4 marker:text-accent">{lines.map((line, index) => <li key={index} className="pl-0.5">{line.slice(1).trim()}</li>)}</ul>
        : lines.map((line, index) => <p key={index}>{line}</p>)}
    </div>
  );
}

function LetterPreview({ body, title, preparer, onPreview }) {
  const blocks = body.replace(/\{\{(\w+)\}\}/g, missingPreviewValue).trim().split(/\n\s*\n/);
  const hasSubject = blocks.some((block) => block.startsWith('Subject:'));
  return (
    <aside className="min-w-0 overflow-hidden rounded-2xl border border-line bg-soft shadow-card xl:sticky xl:top-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-5 py-4">
        <h2 className="flex items-center gap-2 text-sm"><Eye size={18} className="text-accent" /> Live preview</h2>
        <button type="button" onClick={onPreview} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:bg-tint">Open PDF <ArrowUpRight size={14} /></button>
      </div>
      <div className="max-h-[38rem] overflow-auto p-4 sm:p-5">
        <article className="rounded-lg border border-line bg-surface px-5 py-6 text-ink shadow-sm sm:px-7">
          <header className="border-b-2 border-accent pb-4">
            <img src="/brand/logo-horizontal.png" alt="NandiVex Technologies" className="h-8 w-auto object-contain" />
          </header>
          <div className="mt-5 space-y-4 break-words text-[13px] leading-[1.65]">
            {!hasSubject && <h3 className="text-lg font-bold text-ink">{title}</h3>}
            {blocks.map((block, index) => <LetterPreviewBlock key={index} block={block} />)}
          </div>
          {preparer && <footer className="mt-6 border-t border-line pt-4 text-[13px]"><p className="text-muted">For NandiVex Technologies</p><p className="mt-1 font-semibold text-ink">{preparer}</p></footer>}
        </article>
      </div>
    </aside>
  );
}

function Editor({ doc, seed, templates, people, roles, responsibilityPresets, onSaved }) {
  const { user } = useSession();
  const toast = useToast();
  const defaults = (kind) => {
    const t = templates.find((x) => x.kind === kind);
    return Object.fromEntries(t.fields.map((f) => [f.key, f.default ?? '']));
  };
  const [kind, setKind] = useState(doc?.kind ?? seed?.kind ?? templates[0].kind);
  const [personId, setPersonId] = useState(doc?.userId ?? '');
  const [fields, setFields] = useState(() => {
    const start = doc ? { ...doc.fields } : { ...defaults(seed?.kind ?? templates[0].kind), ...seed?.fields };
    // A draft made before the documents could be chosen: read them from its wording.
    const own = doc && templates.find((t) => t.kind === doc.kind);
    if (own?.documents && start.documents === undefined) {
      const listed = new Set(doc.body.split('\n').map((l) => l.replace(/^•\s*/, '').trim()));
      start.documents = own.documents.filter((d) => listed.has(d.label)).map((d) => d.key).join(',');
    }
    if (own?.documents) start.documents = own.documents.filter((d) => pickedKeys(start.documents).includes(d.key)).map((d) => d.key).join(',');
    // Drafts made before the two were one field may carry only a designation.
    return start.role || !start.designation ? start : { ...start, role: roles.find((r) => r.toLowerCase() === start.designation.toLowerCase()) ?? (isSuperAdmin(user) ? '' : start.designation) };
  });
  // Someone not added yet (typed name and email) or an employee already on the portal.
  const [isNew, setIsNew] = useState(doc ? !doc.userId : true);
  const [joiner, setJoiner] = useState({ name: (doc && !doc.userId ? doc.name : seed?.name) ?? '', email: (doc && !doc.userId ? doc.email : seed?.email) ?? '' });
  // Wording and terms are separate so a personal exception does not freeze the other form fields.
  const [wording, setWording] = useState(() => {
    if (!doc) return null;
    const saved = templates.find((t) => t.kind === doc.kind);
    const main = splitTerms(doc.body).main;
    const cleaned = saved?.documents ? swapDocuments(main, documentsBlock(saved, fields.documents)) : main;
    const generated = saved && splitTerms(fill(saved, { ...fields, designation: fields.role, name: doc.name })).main;
    return cleaned === generated ? null : cleaned;
  });
  // Saved drafts keep their own terms even when the company defaults change.
  const [termsDraft, setTermsDraft] = useState(() => doc ? readPolicyTerms(splitTerms(doc.body).terms) : null);
  const [responsibilitiesDraft, setResponsibilitiesDraft] = useState(() => doc ? (doc.fields.responsibilities ?? '') : (seed?.fields?.responsibilities ?? null));
  const [editingTerms, setEditingTerms] = useState(false);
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
  const defaultResponsibilities = responsibilityPresets.get(responsibilityRoleKey(role)) ?? '';
  const responsibilities = responsibilitiesDraft ?? defaultResponsibilities;
  const letterFields = { ...fields, responsibilities, role, designation: role };
  const { main: templateWording, terms: defaultTerms } = splitTerms(fill(template, { ...letterFields, name }));
  const main = wording ?? templateWording;
  const terms = termsDraft === null ? defaultTerms : writePolicyTerms(termsDraft);
  const body = joinTerms(main, terms);
  const usesDefaults = terms.trim() === defaultTerms.trim();
  const tooLong = body.length > MAX_BODY;
  const canSave = !busy && ready && Boolean(terms) && !tooLong;
  const set = (key, value) => setFields((f) => ({ ...f, [key]: value }));
  function updateResponsibilities(value) {
    setResponsibilitiesDraft(value);
    if (wording !== null) {
      setWording(swapLetterSection(main, 'Responsibilities', responsibilitiesBlock(value ?? defaultResponsibilities), /^terms and conditions$/i));
    }
  }
  // Documents to bring: a switch for whether any are asked for, and which. The letter follows, or is edited in place if reworded.
  const picked = pickedKeys(fields.documents);
  const [lastPicked, setLastPicked] = useState(() => (pickedKeys(fields.documents).length ? pickedKeys(fields.documents) : (templates.find((t) => t.kind === kind)?.documents ?? []).map((d) => d.key)));
  function chooseDocuments(keys) {
    const value = keys.join(',');
    set('documents', value);
    if (keys.length) setLastPicked(keys);
    if (wording !== null) setWording(swapDocuments(main, documentsBlock(template, value)));
  }

  function changeKind(next) {
    setKind(next);
    setWording(null);
    setTermsDraft(null);
    setEditingTerms(false);
    setFields((f) => ({ ...defaults(next), ...Object.fromEntries(Object.entries(f).filter(([key, value]) => value && ['location', 'role'].includes(key))) }));
  }

  const values = () => ({ ...Object.fromEntries(template.fields.map((f) => [f.key, letterFields[f.key] ?? ''])), ...(template.documents ? { documents: fields.documents ?? '' } : {}), role, designation: role });

  function preview() {
    const what = { kind, draftId: doc?.id, body };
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
    <form onSubmit={submit} className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">{doc ? 'Edit draft' : 'New letter'}</h1>
          <p className="mt-1.5 text-sm text-muted">The issued letter uses {doc ? (doc.preparer ? `${doc.preparer}’s` : 'the draft author’s') : 'your'} signature.</p>
        </div>
        <button type="submit" disabled={!canSave} className="btn-solid">{busy ? 'Saving…' : 'Save draft'}</button>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <section className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
            <h2 className="flex items-center gap-2 text-lg"><FileText size={20} className="text-accent" /> Letter details</h2>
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
              {template.fields.map((f) => (f.key === 'responsibilities' ? (
                <div key={f.key} className="space-y-2 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="letter-responsibilities" className="text-sm font-semibold">Responsibilities (optional)</label>
                    {defaultResponsibilities && responsibilitiesDraft !== null && responsibilities !== defaultResponsibilities && (
                      <button type="button" onClick={() => updateResponsibilities(null)} className="text-[13px] font-semibold text-accent hover:underline">Use role defaults</button>
                    )}
                  </div>
                  <textarea id="letter-responsibilities" value={responsibilities} onChange={(event) => updateResponsibilities(event.target.value)} rows={4} maxLength={2000}
                    placeholder="Write one responsibility per line" className="field resize-y" />
                  <p className="text-xs text-muted">{responsibilitiesDraft === null && defaultResponsibilities ? `Filled from the ${role} role. Edits apply to this letter only.` : 'One responsibility per line. Edits apply to this letter only.'}</p>
                </div>
              ) : f.type === 'date' ? (
                <div key={f.key}><label htmlFor={`letter-${f.key}`} className="mb-1.5 block text-sm font-semibold">{f.label}</label><DatePicker id={`letter-${f.key}`} value={fields[f.key] ?? ''} onChange={(value) => set(f.key, value)} /></div>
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
          </section>
          <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg">Terms and conditions</h2>
                <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-muted">{usesDefaults ? <><CheckCircle size={15} className="text-accent" /> Using company defaults</> : 'Customized for this letter'}</p>
              </div>
              {!editingTerms && <button type="button" onClick={() => setEditingTerms(true)} className="btn-line">Customize for this letter</button>}
              {!usesDefaults && <button type="button" onClick={() => { setTermsDraft(null); setEditingTerms(false); }} className="text-[13px] font-semibold text-accent hover:underline">Apply company defaults</button>}
            </div>
            {editingTerms
              ? <PolicyTerms value={termsDraft ?? readPolicyTerms(defaultTerms)} onChange={setTermsDraft} disabled={busy} label="Terms for this letter" />
              : <details className="rounded-xl border border-line bg-soft p-3 text-sm text-muted"><summary className="cursor-pointer font-semibold text-ink">View letter terms</summary><p className="mt-3 whitespace-pre-wrap leading-relaxed">{terms}</p></details>}
          </section>
          <details className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
            <summary className="cursor-pointer font-display text-lg font-bold">Edit letter wording</summary>
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <p>{wording === null ? 'Wording follows the letter details until edited here.' : 'This draft uses your wording.'}</p>
                {wording !== null && <button type="button" onClick={() => setWording(null)} className="font-semibold text-accent hover:underline">Reset wording</button>}
              </div>
              <textarea aria-label="Letter wording" value={main} onChange={(e) => setWording(e.target.value)} rows={12} maxLength={Math.max(0, MAX_BODY - terms.length)} className="field resize-y leading-relaxed" />
            </div>
          </details>
          <div className="flex flex-wrap justify-end gap-3">
            {tooLong && <p role="alert" className="self-center text-sm text-red-600">Shorten the letter to 12,000 characters.</p>}
            <button type="submit" disabled={!canSave} className="btn-solid">{busy ? 'Saving…' : 'Save draft'}</button>
          </div>
        </div>
        <LetterPreview body={body} title={template.title} preparer={doc?.preparer ?? user.name} onPreview={preview} />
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

function SignatureDialog({ onClose }) {
  const toast = useToast();
  const [image, setImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getSignature().then((saved) => { if (active) setImage(saved); })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const preview = useRef(null);
  const source = file ?? image;
  const [decoded, setDecoded] = useState(null);
  useEffect(() => {
    if (!source) return;
    preview.current.width = 0;
    let active = true;
    createImageBitmap(source).then((bitmap) => {
      try {
        const canvas = preview.current;
        if (!active || !canvas) return;
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        setDecoded(source);
      } finally {
        bitmap.close();
      }
    }).catch(() => {
      if (active) setError('Could not preview this signature. Choose a valid PNG image.');
    });
    return () => { active = false; };
  }, [source]);

  async function save(event) {
    event.preventDefault();
    if (!file || decoded !== file || busy) return;
    setBusy(true);
    setError('');
    try {
      await uploadSignature(file);
      toast.success('Your signature was saved.');
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title="My letter signature" description="Your signature is used when a draft you prepared is issued." onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex min-h-36 flex-col items-center justify-center rounded-2xl border border-line bg-soft p-4">
          {source
            ? <canvas ref={preview} role="img" aria-label={file ? 'New signature preview' : 'Saved signature'} className="h-24 w-full rounded-xl border border-line bg-white object-contain p-3" />
            : <><PenNib size={29} weight="duotone" className="text-accent" /><p className="mt-2 text-sm text-muted">{loading ? 'Loading signature…' : 'No signature uploaded yet.'}</p></>}
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-line p-4 text-muted transition hover:border-accent hover:text-accent focus-within:border-accent">
          <UploadSimple size={23} className="shrink-0 text-accent" />
          <span className="min-w-0"><span className="block truncate text-sm font-semibold">{file?.name ?? (image ? 'Replace signature' : 'Choose signature image')}</span><span className="text-xs text-muted">PNG up to 512 KB</span></span>
          <input aria-label="Signature image" type="file" accept="image/png,.png" className="sr-only" disabled={busy} onChange={(event) => {
            const selected = event.target.files?.[0];
            const invalid = selected && (selected.type !== 'image/png' || selected.size > 512 * 1024);
            setError(invalid ? 'Choose a PNG up to 512 KB.' : '');
            setFile(invalid ? null : selected ?? null);
          }} />
        </label>
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-line" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-solid" disabled={!file || decoded !== file || busy}>{busy ? 'Saving…' : 'Save signature'}</button>
        </div>
      </form>
    </Dialog>
  );
}

function LetterEditorPage({ mode }) {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const [editor, setEditor] = useState(null);
  const [error, setError] = useState('');
  const editing = mode === 'edit';

  useEffect(() => {
    let active = true;
    setEditor(null);
    setError('');
    Promise.all([listTemplates(), listPeople(), listRoleResponsibilities(), editing ? listDocuments() : []])
      .then(([templates, { people, roles }, presets, documents]) => {
        if (!active) return;
        const doc = editing ? documents.find((letter) => letter.id === id && letter.status === 'draft' && !letter.locked) : null;
        if (editing && !doc) {
          setError('This draft is unavailable for editing.');
          return;
        }
        const responsibilityPresets = new Map(presets.map(({ role, responsibilities }) => [responsibilityRoleKey(role), responsibilities]));
        setEditor({ doc, templates, people, roles, responsibilityPresets });
      })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [editing, id]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!editor) return <LoadingSkeleton />;
  return <Editor key={id ?? 'new'} {...editor} seed={editing ? null : state?.seed} onSaved={(doc) => {
    navigate('/documents', { replace: true, state: { openLetterId: doc.id } });
  }} />;
}

const actionLinks = [
  { to: '/documents/new', label: 'New letter', Icon: Plus },
  { to: '/documents/terms', label: 'Company terms', Icon: FileText },
  { to: '/documents/role-responsibilities', label: 'Role responsibilities', Icon: ListChecks },
];

function LetterActions({ openSignature }) {
  const id = useId();
  const box = useRef(null);
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  const itemClass = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-soft focus:bg-tint focus:text-accent-dark focus:outline-none';

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector('[role="menuitem"]')?.focus();
    function dismiss(event) {
      if (!box.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function onMenuKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      trigger.current?.focus();
      setOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(box.current.querySelectorAll('[role="menuitem"]'));
    const index = items.indexOf(event.target);
    const next = { Home: 0, End: items.length - 1, ArrowDown: (index + 1) % items.length, ArrowUp: index <= 0 ? items.length - 1 : index - 1 };
    items[next[event.key]]?.focus();
  }

  return (
    <div ref={box} className="relative ml-auto" onKeyDown={open ? onMenuKey : undefined} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={trigger} type="button" id={id} className="btn-solid" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => setOpen((value) => !value)} onKeyDown={(event) => { if (!open && event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); } }}>
        Actions <CaretDown size={16} weight="bold" aria-hidden="true" />
      </button>
      {open && (
        <div id={`${id}-menu`} role="menu" aria-labelledby={id}
          className="select-pop absolute right-0 top-full z-40 mt-2 w-60 max-w-[calc(100vw-2.5rem)] rounded-2xl border border-line bg-surface p-1.5 shadow-lift">
          {actionLinks.map(({ to, label, Icon }) => (
            <Link key={to} to={to} role="menuitem" tabIndex={-1} className={itemClass} onClick={() => setOpen(false)}>
              <Icon size={17} className="text-accent" aria-hidden="true" /> {label}
            </Link>
          ))}
          <button type="button" role="menuitem" tabIndex={-1} className={itemClass} onClick={() => {
            trigger.current?.focus();
            setOpen(false);
            openSignature();
          }}>
            <PenNib size={17} className="text-accent" aria-hidden="true" /> My signature
          </button>
        </div>
      )}
    </div>
  );
}

function ManageDocuments({ embedded = false }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const { state } = useLocation();
  const boss = isSuperAdmin(user);
  const writes = boss || Boolean(user.isHr);
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(state?.openLetterId ?? null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [signatureOpen, setSignatureOpen] = useState(false);
  const closeSignature = useCallback(() => setSignatureOpen(false), []);

  useEffect(() => {
    listDocuments().then(setList).catch((e) => setError(e.message));
  }, []);

  const put = (doc) => setList((all) => (all.some((d) => d.id === doc.id) ? all.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...all]));
  const close = useCallback(() => setOpenId(null), []);
  const opened = list?.find((d) => d.id === openId);
  const search = query.trim().toLowerCase();
  const visible = list?.filter((doc) => (status === 'all' || doc.status === status) &&
    (!search || [doc.name, doc.email, doc.label, doc.reference].some((value) => value?.toLowerCase().includes(search))));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {embedded ? <h2 className="text-xl">Manage letters</h2> : <h1 className="text-2xl">HR letters</h1>}
          <p className="mt-1.5 text-sm text-muted">Prepare offers and appointment letters, then track responses.</p>
        </div>
        {writes && <LetterActions openSignature={() => setSignatureOpen(true)} />}
      </header>
      {signatureOpen && <SignatureDialog onClose={closeSignature} />}
      {error && <ErrorNote>{error}</ErrorNote>}
      {!list && !error && <LoadingSkeleton />}
      {list && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative sm:w-full sm:max-w-sm">
              <MagnifyingGlass size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
              <input type="search" aria-label="Search letters" placeholder="Search name, email or reference" value={query} onChange={(event) => setQuery(event.target.value)} className="field !pl-11" />
            </div>
            <Select aria-label="Filter by status" value={status} onChange={setStatus} options={[{ value: 'all', label: 'All statuses' }, ...Object.entries(STATUS).map(([value, [label]]) => ({ value, label }))]} className="sm:w-[220px]" />
          </div>
          <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {visible.length === 0 ? <Empty title={list.length ? 'No matching letters' : 'No letters yet'} text={list.length ? 'Try another search or status.' : 'New drafts and issued letters will appear here.'} /> : (
              <ul className="divide-y divide-line">
                {visible.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={() => setOpenId(d.id)} className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-tint/50 sm:px-6">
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
        </>
      )}
      {opened && <Details key={opened.id} doc={opened} onClose={close} onChanged={put} onEdit={(doc) => navigate(`/documents/${doc.id}/edit`)} onNext={(doc) => {
        const { joiningDate, location, compensation, role, reportingTo, probation, noticePeriod, address, responsibilities } = doc.fields;
        const fields = Object.fromEntries(Object.entries({ joiningDate, location, compensation, role, reportingTo, probation, noticePeriod, address, responsibilities }).filter(([, value]) => value));
        navigate('/documents/new', { state: { seed: { kind: 'appointment', name: doc.name, email: doc.email, fields } } });
      }} onRemoved={(id) => { setOpenId(null); setList((all) => all.filter((d) => d.id !== id)); }} />}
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

export default function Documents({ editorMode }) {
  const { user } = useSession();
  if (editorMode) {
    return isSuperAdmin(user) || user.isHr ? <LetterEditorPage mode={editorMode} /> : <Navigate to="/documents" replace />;
  }
  if (isManager(user)) return <ManageDocuments />;
  // HR who is not a manager also has letters of their own.
  return canHandleHr(user) ? <HrTabs /> : <MyDocuments heading="My letters" />;
}
