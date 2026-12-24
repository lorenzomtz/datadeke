import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTeamContext } from '../context/TeamContext';
import {
  buildRecentForm,
  type RecentFormData,
  type RecentFormGame,
  type RecentFormResult,
} from '../lib/recentForm';
import { formatPerGame } from '../lib/teamOverview';
import { formatTrendDate } from '../lib/teamTrends';
import type { TeamPayload } from '../types/data';
import ActiveModelCredit from './ActiveModelCredit';
import CapabilityGate from './CapabilityGate';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Chip,
  InlineAlert,
  SectionHeader,
  StatGrid,
  StatePanel,
  TeamLogo,
  type BadgeTone,
} from './ui';

type TeamLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface TeamLoadState {
  status: TeamLoadStatus;
  payload: TeamPayload | null;
  error: string | null;
}

const INITIAL_TEAM_STATE: TeamLoadState = {
  status: 'idle',
  payload: null,
  error: null,
};

const RESULT_TONES: Record<Exclude<RecentFormResult, null>, BadgeTone> = {
  W: 'success',
  L: 'danger',
  OTL: 'warning',
  T: 'neutral',
};

function RecentGameRow({
  game,
  teamName,
}: {
  game: RecentFormGame;
  teamName: string;
}) {
  const result = game.result;
  const tone = result === null ? 'neutral' : RESULT_TONES[result];
  const hasScore = game.teamScore !== null && game.opponentScore !== null;
  const xgFor = game.xgFor;
  const xgAgainst = game.xgAgainst;
  const dateLabel = formatTrendDate(game.date);
  const scoreLabel = hasScore
    ? `Final score: ${teamName} ${game.teamScore}, ${game.opponentName} ${game.opponentScore}`
    : `Score unavailable for ${teamName} against ${game.opponentName}`;

  return (
    <li className="recent-form-game">
      <div className="recent-form-game__result">
        <Badge tone={tone}>{result ?? '—'}</Badge>
        <time className="recent-form-game__date" dateTime={game.date}>
          {dateLabel}
        </time>
      </div>
      <div className="recent-form-game__matchup">
        <TeamLogo
          abbr={game.opponentAbbrev}
          name={game.opponentName}
          src={game.opponentLogoUrl ?? undefined}
          size="sm"
          className="recent-form-game__logo"
        />
        <span className="recent-form-game__opponent">
          <span className="recent-form-game__venue">{game.isHome ? 'vs' : '@'}</span>{' '}
          <span className="recent-form-game__opponent-name">{game.opponentName}</span>
        </span>
      </div>
      <div className="recent-form-game__score" aria-label={scoreLabel}>
        {hasScore ? (
          `${game.teamScore}–${game.opponentScore}`
        ) : (
          <span className="recent-form-game__unavailable">Unavailable</span>
        )}
      </div>
      <div className="recent-form-game__xg">
        {xgFor !== null && xgAgainst !== null ? (
          <span className="recent-form-game__xg-values">
            <span>xGF {formatPerGame(xgFor)}</span>
            <span>xGA {formatPerGame(xgAgainst)}</span>
          </span>
        ) : (
          <span className="recent-form-game__xg-unavailable">xG unavailable</span>
        )}
      </div>
    </li>
  );
}

function RecentFormContent({
  data,
  teamName,
}: {
  data: RecentFormData;
  teamName: string;
}) {
  return (
    <>
      {data.xgStatus !== 'available' && (
        <div className="recent-form__notices">
          {data.xgStatus === 'unavailable' && (
            <InlineAlert
              tone="warning"
              role="status"
              title="xG unavailable for this model"
              action={
                <ButtonLink href="#/models" size="sm" variant="ghost">
                  View supported models
                </ButtonLink>
              }
            >
              {data.xgUnavailableReason ??
                'Active-model game-log expected goals are unavailable for these games.'}{' '}
              Official results and scores are still shown.
            </InlineAlert>
          )}
          {data.xgStatus === 'partial' && (
            <InlineAlert
              tone="warning"
              role="status"
              title="xG unavailable for some games"
            >
              One or more of these games lack active-model game-log expected goals. Missing
              games are marked xG unavailable.
            </InlineAlert>
          )}
        </div>
      )}

      <ol
        className="recent-form__list"
        aria-label={`Last five completed games for ${teamName}`}
      >
        {data.games.map((game) => (
          <RecentGameRow key={game.gameId} game={game} teamName={teamName} />
        ))}
      </ol>

      <StatGrid
        className="recent-form__summary"
        label={`Recent form standings for ${teamName}`}
        items={[
          { key: 'streak', label: 'Current streak', value: data.streak },
          { key: 'last10', label: 'Last 10', value: data.last10 },
          { key: 'division', label: 'Division rank', value: data.divisionRank },
        ]}
      />

      <p className="recent-form__note">
        Official results, dates, and standings: NHL snapshot · {data.snapshotDate}.
        {data.xgStatus === 'available' && ' xGF–xGA: active model game log.'}
        {data.xgStatus === 'partial' && ' xGF–xGA missing for some games.'}
        {data.xgStatus === 'unavailable' && ' xG unavailable for this model.'}
      </p>
    </>
  );
}

export default function RecentFormCard() {
  const {
    leagueStatus,
    selectedTeam,
    activeModel,
    activeModelOption,
    activeModelStatus,
    activeProviderSnapshot,
    loadTeamPayload,
  } = useTeamContext();
  const [teamState, setTeamState] = useState<TeamLoadState>(INITIAL_TEAM_STATE);
  const [teamReload, setTeamReload] = useState(0);
  const teamAbbrev = selectedTeam?.team.abbrev ?? null;

  useEffect(() => {
    if (!teamAbbrev || leagueStatus !== 'ready') {
      setTeamState(INITIAL_TEAM_STATE);
      return;
    }
    const controller = new AbortController();
    setTeamState({ status: 'loading', payload: null, error: null });

    loadTeamPayload(teamAbbrev, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) {
          return;
        }
        setTeamState({ status: 'ready', payload, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setTeamState({
          status: 'error',
          payload: null,
          error: error instanceof Error ? error.message : String(error),
        });
      });

    return () => controller.abort();
  }, [leagueStatus, loadTeamPayload, teamAbbrev, teamReload]);

  const recentResult = useMemo(() => {
    if (
      leagueStatus !== 'ready' ||
      !selectedTeam ||
      activeModelStatus !== 'ready' ||
      !activeProviderSnapshot ||
      teamState.status !== 'ready'
    ) {
      return null;
    }
    if (
      teamState.payload &&
      teamState.payload.team.abbrev.toUpperCase() !==
        selectedTeam.team.abbrev.toUpperCase()
    ) {
      return null;
    }
    return buildRecentForm(
      activeProviderSnapshot,
      selectedTeam.team.abbrev,
      teamState.payload,
    );
  }, [
    activeModelStatus,
    activeProviderSnapshot,
    leagueStatus,
    selectedTeam,
    teamState,
  ]);

  if (leagueStatus !== 'ready' || !selectedTeam) {
    return null;
  }

  const modelCredit = activeModel ?? activeModelOption;
  const modelCreditStatus =
    activeModelStatus === 'loading'
      ? 'loading'
      : activeModelStatus === 'error'
        ? 'error'
        : 'ready';
  const recentData = recentResult?.value ?? null;
  let content: ReactNode;

  if (teamState.status === 'idle' || teamState.status === 'loading') {
    content = (
      <StatePanel
        state="loading"
        title="Loading recent form"
        description="Reading the selected team’s official results, standings context, and active-model game log."
      />
    );
  } else if (teamState.status === 'error') {
    content = (
      <StatePanel
        state="error"
        title="Recent form unavailable"
        description={teamState.error ?? 'Official team results and standings could not be loaded.'}
        action={
          <Button size="sm" onClick={() => setTeamReload((version) => version + 1)}>
            Retry game results
          </Button>
        }
      />
    );
  } else if (recentResult && recentResult.value === null) {
    content = (
      <StatePanel
        state="unavailable"
        title="Recent form unavailable"
        description={recentResult.reason ?? 'Official completed games are unavailable for this team.'}
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (recentData) {
    content = <RecentFormContent data={recentData} teamName={selectedTeam.team.name} />;
  } else {
    content = (
      <StatePanel
        state="loading"
        title="Preparing recent form"
        description="Waiting for official results and active-model game logs."
      />
    );
  }

  return (
    <section className="section recent-form" aria-labelledby="recent-form-title">
      <div className="container">
        <Card className="recent-form__card">
          <SectionHeader
            className="recent-form__section-head"
            eyebrow="Form guide"
            title="Recent form"
            titleId="recent-form-title"
            description="Last five completed games with results, opponent context, final scores, and active-model expected goals."
            actions={
              recentData ? (
                <Chip dot>Last 5 · {recentData.recordLabel}</Chip>
              ) : undefined
            }
          />
          <CapabilityGate capability="team" title="Recent form unavailable">
            {content}
          </CapabilityGate>
          {modelCredit && (
            <ActiveModelCredit
              className="recent-form__credit"
              name={modelCredit.name}
              attribution={modelCredit.attribution}
              modelVersion={modelCredit.modelVersion}
              syncedAt={modelCredit.syncedAt}
              status={modelCreditStatus}
            />
          )}
        </Card>
      </div>
    </section>
  );
}
