/* An on/off switch, like the ones in phone settings. A real button with role="switch" so keyboards and screen readers work. */
export default function Switch({ checked, onChange, label, disabled = false, id }) {
  return (
    <button type="button" role="switch" id={id} aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 flex-none rounded-full transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50 ${checked ? 'bg-accent' : 'bg-line'}`}>
      <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow-card transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  );
}
