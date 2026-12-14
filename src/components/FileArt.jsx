/* The folder and file pictures used by the Storage screens. */

export const FolderBack = () => (
  <svg viewBox="0 0 96 80" className="absolute inset-0 h-full w-full" aria-hidden="true">
    <path d="M6 14a6 6 0 0 1 6-6h22l8 9h42a6 6 0 0 1 6 6v8H6z" className="fill-accent-dark" />
    <path d="M6 24a6 6 0 0 1 6-6h72a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" className="fill-accent-dark" />
  </svg>
);
export const FolderFront = () => (
  <svg viewBox="0 0 96 80" className="absolute inset-0 h-full w-full" aria-hidden="true">
    <path d="M6 42a6 6 0 0 1 6-6h72a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" className="fill-accent" />
    <path d="M6 42a6 6 0 0 1 6-6h72a6 6 0 0 1 6 6v4H6z" fill="#fff" fillOpacity="0.22" />
  </svg>
);

export function FileArt({ name }) {
  const ext = name.includes('.') ? name.split('.').pop().slice(0, 4).toUpperCase() : '';
  return (
    <svg viewBox="0 0 80 96" className="h-full w-full" aria-hidden="true">
      <path d="M12 4h40l18 18v66a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" fill="#fff" stroke="#cfd3dc" strokeWidth="2" />
      <path d="M52 4v14a4 4 0 0 0 4 4h14z" fill="#e4e7ee" />
      {ext && <text x="40" y="66" textAnchor="middle" fontSize="16" fontWeight="700" fill="#7c3aed" fontFamily="sans-serif">{ext}</text>}
    </svg>
  );
}
