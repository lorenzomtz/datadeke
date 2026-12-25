import { useEffect, useState } from 'react';
import AppShell from './components/AppShell';
import TeamContextBar from './components/TeamContextBar';
import { TeamProvider } from './context/TeamContext';
import { applyPageMetadata } from './lib/documentMeta';
import type { PageKey } from './lib/pageMeta';
import { resolveHashRoute } from './lib/router';
import OverviewPage from './pages/OverviewPage';
import ModelHubPage from './pages/ModelHubPage';
import PlaceholderPage from './pages/PlaceholderPage';
import ShotLabPage from './pages/ShotLabPage';

const TEAM_CONTEXT_PAGES: ReadonlySet<PageKey> = new Set(['overview', 'shotLab', 'players']);

function AppRoutes() {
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
      {TEAM_CONTEXT_PAGES.has(page) && <TeamContextBar />}
      {page === 'overview' ? (
        <OverviewPage />
      ) : page === 'shotLab' ? (
        <ShotLabPage />
      ) : page === 'modelHub' ? (
        <ModelHubPage />
      ) : (
        <PlaceholderPage page={page} />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <TeamProvider>
      <AppRoutes />
    </TeamProvider>
  );
}
