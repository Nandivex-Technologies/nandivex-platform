export function Skeleton({ className = '' }) {
  return <div className={`rounded-lg bg-line ${className}`} />;
}

const layouts = {
  rows: 'grid gap-2',
  cards: 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3',
  files: 'grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6',
  detail: 'grid grid-cols-1 gap-4',
  form: 'grid grid-cols-1 gap-4 sm:grid-cols-2',
};

export default function LoadingSkeleton({ variant = 'rows', count = 3, label = 'Loading…', className = '' }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className={`animate-pulse motion-reduce:animate-none ${layouts[variant]}`}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className={`flex min-w-0 gap-3 rounded-xl border border-line bg-surface p-4 ${variant === 'files' ? 'flex-col items-center' : 'items-center'}`}>
            {variant === 'files' && <Skeleton className="h-24 w-full max-w-28 sm:h-28" />}
            {(variant === 'cards' || variant === 'rows') && <Skeleton className="size-9 flex-none !rounded-full" />}
            <div className={`grid w-full gap-2 ${variant === 'detail' ? 'py-4' : ''}`}>
              <Skeleton className={`h-4 ${variant === 'files' ? 'mx-auto w-3/4' : 'w-1/2'}`} />
              <Skeleton className={variant === 'form' ? 'h-10' : `h-3 ${variant === 'files' ? 'mx-auto w-1/2' : 'w-2/3'}`} />
              {variant === 'detail' && <Skeleton className="h-3 w-5/6" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
