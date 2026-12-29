import { useMemo } from 'react';
import ConferenceStandingsTables from '../components/ConferenceStandingsTables';
import LeagueInsightsRail from '../components/LeagueInsightsRail';
import PaceMapPanel from '../components/PaceMapPanel';
import PageScaffold from '../components/PageScaffold';
import { Button, Chip, StatePanel } from '../components/ui';
import { useTeamContext } from '../context/TeamContext';
import { buildStandings } from '../lib/standings';

const STANDINGS_DESCRIPTION =
  'League-wide standings, pace, and cut-line insights across all 32 teams.';

export default function StandingsPage() {
  const { leagueStatus, leagueError, league, retry } = useTeamContext();
  const standings = useMemo(
    () => (league ? buildStandings(league) : null),
    [league],
  );

  let content;
  if (leagueStatus === 'loading') {
    content = (
      <StatePanel
        state="loading"
        title="Loading league standings"
        description="Reading the all-32-team NHL standings snapshot."
      />
    );
  } else if (leagueStatus === 'error' || !league) {
    content = (
      <StatePanel
        state="error"
        title="League standings unavailable"
        description={leagueError ?? 'The league snapshot could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry snapshot
          </Button>
        }
      />
    );
  } else if (league.standings.length === 0 || !standings || standings.teams.length === 0) {
    content = (
      <StatePanel
        state="empty"
        title="No standings data"
        description="The league snapshot does not contain any standings rows. Sync the NHL snapshot to populate this Page."
      />
    );
  } else {
    content = (
      <>
        <div className="standings-page__meta">
          <Chip dot tone="accent">
            {`NHL standings snapshot · ${league.snapshotDate}`}
          </Chip>
          <p className="standings-page__note">
            Official NHL goals and standings. This Page is model-agnostic and does
            not change with the active xG provider.
          </p>
        </div>
        <div className="standings-page__workspace">
          <div className="standings-page__top">
            <PaceMapPanel standings={standings} />
            <LeagueInsightsRail standings={standings} />
          </div>
          <ConferenceStandingsTables standings={standings} />
        </div>
      </>
    );
  }

  return (
    <PageScaffold page="standings" description={STANDINGS_DESCRIPTION}>
      {content}
    </PageScaffold>
  );
}
