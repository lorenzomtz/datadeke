import type { ReactNode } from 'react';
import PageScaffold from '../components/PageScaffold';
import CapabilityGate from '../components/CapabilityGate';
import { StatePanel } from '../components/ui';
import type { PageKey } from '../lib/pageMeta';

type PlaceholderPageKey = Exclude<PageKey, 'overview' | 'modelHub' | 'shotLab'>;

const PAGE_DETAILS: Record<PlaceholderPageKey, string> = {
  players: 'Skater finishing, creation, and shot maps across all 32 teams.',
  standings: 'League-wide standings, pace, and cut-line insights across all 32 teams.',
};

interface PlaceholderPageProps {
  page: PlaceholderPageKey;
  stateTitle?: string;
  stateDescription?: string;
  children?: ReactNode;
}

export default function PlaceholderPage({
  page,
  stateTitle = 'In progress',
  stateDescription,
  children,
}: PlaceholderPageProps) {
  const statePanel = (
    <StatePanel
      className="placeholder-state"
      state="empty"
      title={stateTitle}
      description={stateDescription}
    />
  );

  return (
    <PageScaffold page={page} description={PAGE_DETAILS[page]}>
      {page === 'players' ? (
        <CapabilityGate capability="shotLevel" className="placeholder-state">
          {statePanel}
        </CapabilityGate>
      ) : (
        statePanel
      )}
      {children}
    </PageScaffold>
  );
}
