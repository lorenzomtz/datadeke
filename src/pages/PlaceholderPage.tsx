import type { ReactNode } from 'react';
import PageScaffold from '../components/PageScaffold';
import CapabilityGate from '../components/CapabilityGate';
import { StatePanel } from '../components/ui';
import { getPageMetadata, type PageKey } from '../lib/pageMeta';

type PlaceholderPageKey = Exclude<PageKey, 'overview' | 'modelHub'>;

const PAGE_DETAILS: Record<PlaceholderPageKey, string> = {
  shotLab: 'Shot-level filters, rink maps, and expected-goals tools will live here once the league data pipeline lands.',
  players: 'Skater finishing, creation, and shot-map cards will live here across all 32 teams.',
  standings: 'League-wide standings, pace, and cut-line insights across all 32 teams will live here.',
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
  const metadata = getPageMetadata(page);

  const statePanel = (
    <StatePanel
      className="placeholder-state"
      state="empty"
      title={stateTitle}
      description={
        stateDescription ??
        `${PAGE_DETAILS[page]} The application shell is ready; this page’s analysis tools arrive in its milestone.`
      }
    />
  );

  return (
    <PageScaffold page={page} eyebrow={`${metadata.name} workspace`}>
      {page === 'shotLab' || page === 'players' ? (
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
