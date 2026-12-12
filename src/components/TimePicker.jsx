import { useEffect, useRef, useState } from 'react';

const MINUTE_PRESETS = ['00', '15', '30', '45'];
const pad = (value) => String(value).padStart(2, '0');

// The time now in India, as HH:MM.
const nowIst = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(11, 16);

function timeParts(value) {
  const [hours, minute] = (value || nowIst()).split(':');
  const hour = Number(hours);
  return { hour: pad(hour % 12 || 12), minute, period: hour < 12 ? 'AM' : 'PM' };
}

export default function TimePicker({ id, value, onChange, disabled, label = 'Assignment time' }) {
  const wrap = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const [draft, setDraft] = useState(() => timeParts(value));
  const hourValid = Number(draft.hour) >= 1 && Number(draft.hour) <= 12;
  const minuteValid = draft.minute !== '' && Number(draft.minute) <= 59;
  const current = timeParts(value);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function apply() {
    if (!hourValid || !minuteValid) return;
    const hours = Number(draft.hour) % 12 + (draft.period === 'PM' ? 12 : 0);
    onChange(`${pad(hours)}:${pad(Number(draft.minute))}`);
    close();
  }

  function toggle() {
    if (open) return close();
    const rect = trigger.current.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom;
    setAbove(below < 285 && rect.top > below);
    setDraft(timeParts(value));
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    panel.current?.focus({ preventScroll: true });
    const outside = (event) => { if (!wrap.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function onKeyDown(event) {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      close();
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      apply();
    }
  }

  function setDigits(part, value) {
    setDraft((current) => ({ ...current, [part]: value.replace(/\D/g, '').slice(0, 2) }));
  }

  return (
    <div ref={wrap} className="relative" onKeyDown={onKeyDown} onBlur={(event) => {
      if (open && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={trigger} type="button" id={id} onClick={toggle} disabled={disabled} aria-haspopup="dialog" aria-expanded={open}
        className={`field flex items-center justify-between gap-3 text-left ${open ? '!border-accent !ring-4 !ring-accent/15' : ''}`}>
        <span className={value ? 'tabular-nums' : 'text-muted/70'}>{value ? `${current.hour}:${current.minute} ${current.period}` : 'Choose a time'}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-muted">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </button>
      {open && (
        <div ref={panel} role="dialog" aria-label={`Choose ${label.toLowerCase()}`} tabIndex={-1}
          className={`select-pop absolute -left-2 z-40 w-[calc(100%+1rem)] max-w-xs rounded-2xl border border-line bg-surface p-4 shadow-lift outline-none sm:left-auto sm:right-0 sm:w-80 ${above ? 'bottom-full mb-2' : 'top-full mt-2'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-ink">{label}</span>
            <span className="rounded-md bg-tint px-2 py-1 text-xs font-semibold text-accent-dark">IST</span>
          </div>
          <div className="mt-3 flex items-end gap-2">
            <label className="min-w-0 flex-1 space-y-1 text-xs font-semibold text-muted">
              <span>Hour</span>
              <input value={draft.hour} onChange={(event) => setDigits('hour', event.target.value)} inputMode="numeric" placeholder="hh" aria-invalid={!hourValid && draft.hour !== ''}
                className="field !px-1 !py-2 text-center !text-lg font-semibold tabular-nums" />
            </label>
            <span aria-hidden="true" className="pb-2 font-semibold text-muted">:</span>
            <label className="min-w-0 flex-1 space-y-1 text-xs font-semibold text-muted">
              <span>Minute</span>
              <input value={draft.minute} onChange={(event) => setDigits('minute', event.target.value)} inputMode="numeric" placeholder="mm" aria-invalid={!minuteValid && draft.minute !== ''}
                className="field !px-1 !py-2 text-center !text-lg font-semibold tabular-nums" />
            </label>
            <div role="group" aria-label="AM or PM" className="flex shrink-0 rounded-xl bg-soft p-1">
              {['AM', 'PM'].map((period) => (
                <button key={period} type="button" aria-pressed={draft.period === period} onClick={() => setDraft((current) => ({ ...current, period }))}
                  className={`rounded-lg px-2 py-2 text-xs font-semibold transition ${draft.period === period ? 'bg-accent text-white' : 'text-muted hover:bg-tint hover:text-accent'}`}>{period}</button>
              ))}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label="Quarter-hour shortcuts">
            {MINUTE_PRESETS.map((minute) => (
              <button key={minute} type="button" aria-pressed={draft.minute === minute} onClick={() => setDraft((current) => ({ ...current, minute }))}
                className={`rounded-lg border py-1.5 text-xs font-semibold tabular-nums transition ${draft.minute === minute ? 'border-accent/40 bg-tint text-accent-dark' : 'border-line text-muted hover:bg-soft'}`}>:{minute}</button>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
            <button type="button" onClick={() => { onChange(''); close(); }} className="text-sm font-semibold text-muted hover:text-accent">Clear</button>
            <button type="button" onClick={apply} disabled={!hourValid || !minuteValid} className="btn-solid !py-2 text-[13px]">Set time</button>
          </div>
        </div>
      )}
    </div>
  );
}
