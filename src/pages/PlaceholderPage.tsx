import { Eyebrow, StatePanel } from '../components/ui';
import { getPageMetadata, type PageKey } from '../lib/pageMeta';

type NonOverviewPageKey = Exclude<PageKey, 'overview'>;

const PAGE_DETAILS: Record<NonOverviewPageKey, string> = {
  shotLab: 'Shot-level filters, rink maps, and expected-goals tools will live here once the league data pipeline lands.',
  players: 'Skater finishing, creation, and shot-map cards will live here across all 32 teams.',
  standings: 'League-wide standings, pace, and cut-line insights across all 32 teams will live here.',
  modelHub: 'Provider setup, attribution, capability gating, and cross-model comparison will live here.',
};

interface PlaceholderPageProps {
  page: NonOverviewPageKey;
}

export default function PlaceholderPage({ page }: PlaceholderPageProps) {
  const metadata = getPageMetadata(page);

  return (
    <section className="placeholder-page" aria-labelledby="page-title">
      <div className="container">
        <Eyebrow>{metadata.name} workspace</Eyebrow>
        <h1 id="page-title">{metadata.name}</h1>
        <p className="lead placeholder-lead">{metadata.description}</p>
        <StatePanel
          className="placeholder-state"
          state="empty"
          title="In progress"
          description={`${PAGE_DETAILS[page]} The application shell is ready; this page’s analysis tools arrive in its milestone.`}
        />
      </div>
    </section>
  );
}
