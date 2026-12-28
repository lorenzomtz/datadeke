import { useEffect, useState } from 'react';
import AppShell from './components/AppShell';
import { TeamProvider } from './context/TeamContext';
import { applyPageMetadata } from './lib/documentMeta';
import type { PageKey } from './lib/pageMeta';
import { resolveHashRoute } from './lib/router';
import OverviewPage from './pages/OverviewPage';
import ModelHubPage from './pages/ModelHubPage';
import PlaceholderPage from './pages/PlaceholderPage';
import PlayersPage from './pages/PlayersPage';
import ShotLabPage from './pages/ShotLabPage';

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
      {page === 'overview' ? (
        <OverviewPage />
      ) : page === 'shotLab' ? (
        <ShotLabPage />
      ) : page === 'players' ? (
        <PlayersPage />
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
