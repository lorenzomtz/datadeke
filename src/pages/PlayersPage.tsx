import ActiveModelCredit from '../components/ActiveModelCredit';
import FinishingScatterPanel from '../components/FinishingScatterPanel';
import PageScaffold from '../components/PageScaffold';
import PlayerCardPanel from '../components/PlayerCardPanel';
import SkaterLeaderboardPanel from '../components/SkaterLeaderboardPanel';
import { PlayersDataProvider } from '../context/PlayersDataContext';
import { useTeamContext } from '../context/TeamContext';

export default function PlayersPage() {
  const { activeModel, activeModelStatus } = useTeamContext();
  const creditStatus =
    activeModelStatus === 'loading'
      ? 'loading'
      : activeModelStatus === 'error'
        ? 'error'
        : 'ready';

  return (
    <PageScaffold
      page="players"
      description="Skater finishing, creation, and shot maps across all 32 teams."
    >
      <PlayersDataProvider>
        {activeModel && (
          <ActiveModelCredit
            className="players-workspace__credit"
            name={activeModel.name}
            attribution={activeModel.attribution}
            modelVersion={activeModel.modelVersion}
            syncedAt={activeModel.syncedAt}
            status={creditStatus}
          />
        )}
        <div className="players-workspace">
          <FinishingScatterPanel />
          <PlayerCardPanel />
          <SkaterLeaderboardPanel />
        </div>
      </PlayersDataProvider>
    </PageScaffold>
  );
}
