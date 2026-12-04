import { useId } from 'react';
import DatePicker from '../DatePicker.jsx';
import TimePicker from '../TimePicker.jsx';
import { assignmentFields } from '../../lib/taskRules.js';

export default function AssignmentTiming({ value, onChange, error, disabled }) {
  const id = useId();
  const today = assignmentFields(new Date()).date;
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded-xl border border-line bg-soft/40 px-4 pb-4 pt-1">
      <legend className="px-1 text-sm font-semibold">Assignment timing</legend>
      <div className="flex flex-wrap gap-2">
        {[[false, 'Assign now'], [true, 'Schedule assignment']].map(([scheduled, label]) => (
          <label key={label} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${value.scheduled === scheduled ? 'border-accent/50 bg-tint font-semibold text-accent-dark' : 'border-line bg-surface text-muted'}`}>
            <input type="radio" name={id} checked={value.scheduled === scheduled} onChange={() => onChange({ ...value, scheduled })} className="accent-[var(--accent,#7c3aed)]" />
            {label}
          </label>
        ))}
      </div>
      {value.scheduled && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-date`} className="mb-1.5 block text-sm font-semibold">Assignment date</label>
            <DatePicker id={`${id}-date`} value={value.date} min={today} referenceDate={today} max="2100-12-31"
              placeholder="Choose a date" onChange={(date) => onChange({ ...value, date })} />
          </div>
          <div>
            <label htmlFor={`${id}-time`} className="mb-1.5 block text-sm font-semibold">Assignment time (IST)</label>
            <TimePicker id={`${id}-time`} value={value.time} disabled={disabled} onChange={(time) => onChange({ ...value, time })} />
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </fieldset>
  );
}
