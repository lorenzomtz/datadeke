import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTeamContext } from '../context/TeamContext';
import { GOALIE_GSAX_SHOT_FORMULA } from '../lib/derivedAnalytics';
import {
  buildGoaltendingCard,
  createEmptyGoalieOfficialStats,
  formatGoalieCount,
  formatGoalieGaa,
  formatGoalieSavePct,
  formatGoalieXgAgainst,
  formatGsax,
  gsaxSourceLabel,
  gsaxTone,
  parseGoalieOfficialStats,
  type GoalieOfficialStats,
  type GoaltendingCardData,
  type GoaltendingRow,
} from '../lib/goaltendingCard';
import type { PlayerRef } from '../types/data';
import ActiveModelCredit from './ActiveModelCredit';
import CapabilityGate from './CapabilityGate';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  MetricValue,
  SectionHeader,
  StatePanel,
} from './ui';

type RosterLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface RosterLoadState {
  status: RosterLoadStatus;
  roster: readonly PlayerRef[];
  officialStatsByPlayer: ReadonlyMap<number, GoalieOfficialStats>;
  error: string | null;
}

const INITIAL_ROSTER_STATE: RosterLoadState = {
  status: 'idle',
  roster: [],
  officialStatsByPlayer: new Map(),
  error: null,
};

function formatOfficialValue(
  value: number | null,
  format: (value: number) => string,
): ReactNode {
  if (value === null) {
    return <span className="goaltending-goalie__unavailable">Unavailable</span>;
  }
  return format(value);
}

function GoaliePanel({ row }: { row: GoaltendingRow }) {
  const tone = gsaxTone(row.gsax.value);
  const officialStats = [
    {
      key: 'gaa',
      label: 'GAA',
      value: row.official.goalsAgainstAverage,
      format: formatGoalieGaa,
    },
    {
      key: 'sv-pct',
      label: 'SV%',
      value: row.official.savePercentage,
      format: formatGoalieSavePct,
    },
    {
      key: 'goals-allowed',
      label: 'Goals allowed',
      value: row.official.goalsAgainst,
      format: formatGoalieCount,
    },
    {
      key: 'saves',
      label: 'Saves',
      value: row.official.saves,
      format: formatGoalieCount,
    },
    {
      key: 'shutouts',
      label: 'Shutouts',
      value: row.official.shutouts,
      format: formatGoalieCount,
    },
  ];
  const workload =
    row.official.gamesPlayed === null
      ? 'GP unavailable'
      : `${formatGoalieCount(row.official.gamesPlayed)} GP`;

  return (
    <Card as="li" tone="subtle" className="goaltending-goalie">
      <header className="goaltending-goalie__header">
        <Avatar
          name={row.name}
          src={row.headshotUrl ?? undefined}
          size="md"
          className="goaltending-goalie__avatar"
        />
        <div className="goaltending-goalie__identity">
          <div className="goaltending-goalie__name-line">
            <h3 className="goaltending-goalie__name">{row.name}</h3>
            <Badge tone={row.role === 'Starter' ? 'info' : 'neutral'}>{row.role}</Badge>
          </div>
          <p className="goaltending-goalie__meta">
            {row.sweaterNumber === null ? '' : `#${row.sweaterNumber} · `}
            {workload}
          </p>
        </div>
      </header>

      <div className="goaltending-goalie__headline">
        <div className="goaltending-goalie__primary">
          <span className="goaltending-goalie__stat-label">GSAx</span>
          <MetricValue
            result={row.gsax}
            format={formatGsax}
            showMetadata={false}
            size={row.gsax.value === null ? 'default' : 'display'}
            className={`goaltending-goalie__gsax goaltending-goalie__gsax--${tone}`}
          />
          <span className="goaltending-goalie__source">{gsaxSourceLabel(row.gsax)}</span>
        </div>
        <div className="goaltending-goalie__secondary">
          <span className="goaltending-goalie__stat-label">xGA faced</span>
          <MetricValue
            result={row.xgAgainst}
            format={formatGoalieXgAgainst}
            showMetadata={false}
            className="goaltending-goalie__xga"
          />
        </div>
      </div>

      <dl
        className="goaltending-goalie__stats"
        aria-label={`Official NHL stats for ${row.name}`}
      >
        {officialStats.map((stat) => (
          <div className="goaltending-goalie__stat" key={stat.key}>
            <dt>{stat.label}</dt>
            <dd>{formatOfficialValue(stat.value, stat.format)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function GoaltendingContent({
  data,
  teamName,
}: {
  data: GoaltendingCardData;
  teamName: string;
}) {
  return (
    <>
      <ul className="goaltending__list" aria-label={`Goaltenders for ${teamName}`}>
        {data.rows.map((row) => (
          <GoaliePanel key={row.playerId} row={row} />
        ))}
      </ul>
      <div className="goaltending__footer">
        <p className="goaltending__note">
          <strong>GSAx (goals saved above expected):</strong> positive is good; negative is below
          expected. Provider-published values use the active model’s GSAx/GSAA field; DataDeke
          derived values use {GOALIE_GSAX_SHOT_FORMULA}. Missing sources are shown as unavailable,
          never zero or inferred from team totals.
        </p>
        <p className="goaltending__sources">
          Traditional stats (GP, GAA, SV%, goals allowed, saves, shutouts): official NHL season
          stats · xGA faced and GSAx: active public model.
        </p>
        {data.activeGoalieCount > data.rows.length && (
          <p className="goaltending__roster-note">
            Showing the top {data.rows.length} of {data.activeGoalieCount} active roster goalies
            by games played.
          </p>
        )}
      </div>
    </>
  );
}

export default function GoaltendingCard() {
  const {
    leagueStatus,
    selectedTeam,
    activeModel,
    activeModelOption,
    activeModelStatus,
    activeModelError,
    activeProviderSnapshot,
    loadTeamPayload,
    loadPlayerPayload,
    retry,
  } = useTeamContext();
  const [rosterState, setRosterState] = useState<RosterLoadState>(INITIAL_ROSTER_STATE);
  const [rosterReload, setRosterReload] = useState(0);
  const teamAbbrev = selectedTeam?.team.abbrev ?? null;

  useEffect(() => {
    if (!teamAbbrev || leagueStatus !== 'ready') {
      setRosterState(INITIAL_ROSTER_STATE);
      return;
    }
    const controller = new AbortController();
    setRosterState({
      status: 'loading',
      roster: [],
      officialStatsByPlayer: new Map(),
      error: null,
    });

    loadTeamPayload(teamAbbrev, controller.signal)
      .then(async (teamPayload) => {
        if (controller.signal.aborted) {
          return;
        }
        if (!teamPayload) {
          setRosterState({
            status: 'ready',
            roster: [],
            officialStatsByPlayer: new Map(),
            error: null,
          });
          return;
        }
        const activeGoalies = teamPayload.roster.filter(
          (player) => player.positionGroup === 'goalie' && player.active !== false,
        );
        const entries = await Promise.all(
          activeGoalies.map(async (goalie) => {
            try {
              const playerPayload = await loadPlayerPayload(goalie.playerId, controller.signal);
              return [
                goalie.playerId,
                parseGoalieOfficialStats(playerPayload?.player.seasonStats),
              ] as const;
            } catch {
              return [goalie.playerId, createEmptyGoalieOfficialStats()] as const;
            }
          }),
        );
        if (controller.signal.aborted) {
          return;
        }
        setRosterState({
          status: 'ready',
          roster: teamPayload.roster,
          officialStatsByPlayer: new Map(entries),
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setRosterState({
          status: 'error',
          roster: [],
          officialStatsByPlayer: new Map(),
          error: error instanceof Error ? error.message : String(error),
        });
      });

    return () => controller.abort();
  }, [leagueStatus, loadPlayerPayload, loadTeamPayload, rosterReload, teamAbbrev]);

  const goaltendingResult = useMemo(() => {
    if (
      leagueStatus !== 'ready' ||
      !selectedTeam ||
      activeModelStatus !== 'ready' ||
      !activeProviderSnapshot ||
      rosterState.status !== 'ready'
    ) {
      return null;
    }
    return buildGoaltendingCard(activeProviderSnapshot, selectedTeam.team.abbrev, {
      roster: rosterState.roster,
      officialStatsByPlayer: rosterState.officialStatsByPlayer,
    });
  }, [
    activeModelStatus,
    activeProviderSnapshot,
    leagueStatus,
    rosterState,
    selectedTeam,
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
  let content: ReactNode;

  if (activeModelStatus === 'loading') {
    content = (
      <StatePanel
        state="loading"
        title="Loading goaltending"
        description="Reading active-model goalie records and shot-level context."
      />
    );
  } else if (activeModelStatus === 'error') {
    content = (
      <StatePanel
        state="error"
        title="Goaltending unavailable"
        description={activeModelError ?? 'The active model snapshot could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry model data
          </Button>
        }
      />
    );
  } else if (rosterState.status === 'idle' || rosterState.status === 'loading') {
    content = (
      <StatePanel
        state="loading"
        title="Loading goalie roster"
        description="Reading active roster goalies and official NHL season stats for the selected team."
      />
    );
  } else if (rosterState.status === 'error') {
    content = (
      <StatePanel
        state="error"
        title="Goalie roster unavailable"
        description={rosterState.error ?? 'The official roster and goalie stats could not be loaded.'}
        action={
          <Button size="sm" onClick={() => setRosterReload((version) => version + 1)}>
            Retry goalie roster
          </Button>
        }
      />
    );
  } else if (goaltendingResult && goaltendingResult.value === null) {
    content = (
      <StatePanel
        state="unavailable"
        title="Goaltending unavailable"
        description={
          goaltendingResult.reason ?? 'Goalie values are unavailable for this model.'
        }
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (goaltendingResult?.value) {
    content = (
      <GoaltendingContent
        data={goaltendingResult.value}
        teamName={selectedTeam.team.name}
      />
    );
  } else {
    content = (
      <StatePanel
        state="loading"
        title="Preparing goaltending"
        description="Waiting for active-model goalie records and official roster stats."
      />
    );
  }

  return (
    <section className="section goaltending" aria-labelledby="goaltending-title">
      <div className="container">
        <Card className="goaltending__card">
          <SectionHeader
            className="goaltending__section-head"
            eyebrow="Between the pipes"
            title="Goaltending (GSAx)"
            titleId="goaltending-title"
            description="Starter and backup goalies with GSAx, xGA faced, and traditional official stats from the active public model."
          />
          <CapabilityGate capability="team" title="Goaltending unavailable">
            <CapabilityGate capability="goalie" title="Goaltending unavailable">
              {content}
            </CapabilityGate>
          </CapabilityGate>
          {modelCredit && (
            <ActiveModelCredit
              className="goaltending__credit"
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
