import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import { createSuggestion, listSuggestions } from '../lib/teamApi.js';

const label = 'mb-1.5 block text-sm font-semibold';

export default function SuggestionNew() {
  const toast = useToast();
  const navigate = useNavigate();
  const [areas, setAreas] = useState([]);
  const [draft, setDraft] = useState({ area: '', idea: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => { listSuggestions().then((d) => setAreas(d.areas)).catch((e) => toast.error(e.message)); }, [toast]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await createSuggestion(draft);
      toast.success('Suggestion sent');
      navigate('/suggestions', { replace: true });
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
      <header>
        <h1 className="text-2xl">Share an idea</h1>
        <p className="mt-1 text-sm text-muted">Say what it is about and what could be better.</p>
      </header>
      <div className="sm:w-72">
        <label htmlFor="s-area" className={label}>Area</label>
        <Select id="s-area" value={draft.area} onChange={(area) => setDraft((d) => ({ ...d, area }))} placeholder="What is it about?" options={areas.map((a) => ({ value: a, label: a }))} />
      </div>
      <div>
        <label htmlFor="s-idea" className={label}>Your idea</label>
        <textarea id="s-idea" value={draft.idea} onChange={(e) => setDraft((d) => ({ ...d, idea: e.target.value }))} rows={7} maxLength={2000} className="field resize-y" />
      </div>
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
        <Link to="/suggestions" className="btn-line justify-center">Cancel</Link>
        <button type="submit" disabled={busy || !draft.area || draft.idea.trim().length < 5} className="btn-solid">{busy ? 'Sending…' : 'Send suggestion'}</button>
      </div>
    </form>
  );
}
