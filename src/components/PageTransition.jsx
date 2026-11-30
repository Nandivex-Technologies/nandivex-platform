import { Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import PageLoading, { PageContentLoading } from './PageLoading.jsx';

const MINIMUM_PAGE_LOADING_MS = 300;

export default function PageTransition({ children, workspace = false }) {
  const { pathname } = useLocation();
  const [loading, setLoading] = useState({ pathname, elapsed: false });
  if (loading.pathname !== pathname) setLoading({ pathname, elapsed: false });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    const timer = setTimeout(() => setLoading({ pathname, elapsed: true }), MINIMUM_PAGE_LOADING_MS);
    return () => clearTimeout(timer);
  }, [pathname]);

  const elapsed = loading.pathname === pathname && loading.elapsed;
  const skeleton = workspace ? <PageContentLoading /> : <PageLoading />;
  return (
    <>
      {!elapsed && skeleton}
      <div hidden={!elapsed}>
        <Suspense fallback={skeleton}>
          <div className={workspace ? 'workspace-page-in' : undefined}>{children}</div>
        </Suspense>
      </div>
    </>
  );
}
