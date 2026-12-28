import FinishingScatterPanel from '../components/FinishingScatterPanel';
import PageScaffold from '../components/PageScaffold';
import { PlayersDataProvider } from '../context/PlayersDataContext';

export default function PlayersPage() {
  return (
    <PageScaffold
      page="players"
      description="Skater finishing, creation, and shot maps across all 32 teams."
    >
      <PlayersDataProvider>
        <div className="players-workspace">
          <FinishingScatterPanel />
        </div>
      </PlayersDataProvider>
    </PageScaffold>
  );
}
