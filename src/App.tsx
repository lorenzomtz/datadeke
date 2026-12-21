import { useEffect, useState } from 'react';
import AppShell from './components/AppShell';
import { applyPageMetadata } from './lib/documentMeta';
import type { PageKey } from './lib/pageMeta';
import { resolveHashRoute } from './lib/router';
import OverviewPage from './pages/OverviewPage';
import PlaceholderPage from './pages/PlaceholderPage';

export default function App() {
  const [page, setPage] = useState<PageKey>(() => resolveHashRoute(window.location.hash).page);

  useEffect(() => {
    const syncRoute = () => {
      const resolved = resolveHashRoute(window.location.hash);
      if (resolved.needsNormalization) {
        window.history.replaceState(null, '', resolved.canonicalHash);
      }
      setPage(resolved.page);
    };

    syncRoute();
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  useEffect(() => {
    applyPageMetadata(page);
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [page]);

  return (
    <AppShell page={page}>
      {page === 'overview' ? <OverviewPage /> : <PlaceholderPage page={page} />}
    </AppShell>
  );
}
