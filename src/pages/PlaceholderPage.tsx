import type { ReactNode } from 'react';
import PageScaffold from '../components/PageScaffold';
import { StatePanel } from '../components/ui';
import type { PageKey } from '../lib/pageMeta';

type PlaceholderPageKey = Exclude<PageKey, 'overview' | 'modelHub' | 'shotLab' | 'players'>;

const PAGE_DETAILS: Record<PlaceholderPageKey, string> = {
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
      {statePanel}
      {children}
    </PageScaffold>
  );
}
