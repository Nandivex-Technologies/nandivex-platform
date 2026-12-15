/** The search box at the top right of a view. */
export default function SearchBox({ value, onChange, placeholder, label }) {
  return (
    <label className="relative block w-full sm:w-[28rem]">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label ?? placeholder} className="field !w-full !py-3.5 !pl-12 text-base" />
    </label>
  );
}
