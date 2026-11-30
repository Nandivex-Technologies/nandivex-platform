import { useLocation } from 'react-router-dom';
import LoadingSkeleton, { Skeleton } from './LoadingSkeleton.jsx';

const authRoutes = new Set(['/', '/forgot-password', '/reset-password', '/change-password']);
const standardPath = (pathname) => pathname.toLowerCase().replace(/\/+$/, '') || '/';

export function PageContentLoading() {
  const { pathname } = useLocation();
  const path = standardPath(pathname);
  const variant = path === '/storage' ? 'files'
    : ['/home', '/tasks'].includes(path) ? 'cards'
    : ['/profile', '/settings', '/tasks/new', '/admin/employees/new', '/admin/careers/new'].includes(path) ? 'form'
    : /^\/(?:tasks|admin\/employees|admin\/careers)\/[^/]+/.test(path) ? 'detail'
    : 'rows';

  return (
    <div className="space-y-5">
      <div aria-hidden="true" className="space-y-2">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-56 max-w-full" />
      </div>
      <LoadingSkeleton variant={variant} count={variant === 'files' ? 6 : 3} label="Loading page…" />
    </div>
  );
}

export default function PageLoading() {
  const { pathname } = useLocation();
  const path = standardPath(pathname);
  if (authRoutes.has(path)) {
    const fields = path === '/forgot-password' ? 1 : 2;
    return (
      <div role="status">
        <span className="sr-only">Loading page…</span>
        <div aria-hidden="true" className={`grid min-h-screen animate-pulse bg-paper motion-reduce:animate-none ${path !== '/change-password' ? 'lg:grid-cols-[1.05fr_1fr]' : ''}`}>
          {path !== '/change-password' && (
            <div className="hidden flex-col justify-between bg-night p-12 lg:flex">
              <Skeleton className="h-12 w-44 !bg-white/15" />
              <div className="space-y-4"><Skeleton className="h-10 w-full max-w-md !bg-white/15" /><Skeleton className="h-10 w-2/3 max-w-sm !bg-white/15" /></div>
              <Skeleton className="h-3 w-56 !bg-white/15" />
            </div>
          )}
          <div className="flex flex-col px-5 py-5 sm:px-8">
            <Skeleton className="h-9 w-36 lg:invisible" />
            <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-4 pb-12">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-9 w-2/3" />
              <Skeleton className="mb-4 h-4 w-3/4" />
              {Array.from({ length: fields }, (_, i) => (
                <div className="space-y-2" key={i}><Skeleton className="h-3 w-20" /><Skeleton className="h-11 w-full" /></div>
              ))}
              <Skeleton className="mt-3 h-12 w-full !rounded-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-soft">
      <div aria-hidden="true" className="hidden w-[260px] flex-none space-y-4 border-r border-line bg-surface p-5 lg:block">
        <Skeleton className="mb-8 h-9 w-40" />
        {Array.from({ length: 6 }, (_, i) => <Skeleton className="h-8 w-full" key={i} />)}
      </div>
      <div className="min-w-0 flex-1">
        <div aria-hidden="true" className="flex h-16 items-center gap-4 border-b border-line bg-surface px-[18px]">
          <Skeleton className="size-9" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="ml-auto size-9 !rounded-full" />
        </div>
        <div className="px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
          <PageContentLoading />
        </div>
      </div>
    </div>
  );
}
