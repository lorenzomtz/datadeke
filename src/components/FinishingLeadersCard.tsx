import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTeamContext } from '../context/TeamContext';
import {
  buildFinishingLeaders,
  type FinishingLeaderRow,
  type FinishingLeadersData,
} from '../lib/finishingLeaders';
import { hashForPage } from '../lib/router';
import { formatFinishing, formatXgValue } from '../lib/teamOverview';
import type { PlayerRef } from '../types/data';
import ActiveModelCredit from './ActiveModelCredit';
import CapabilityGate from './CapabilityGate';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  MetricValue,
  ProvenanceBadge,
  SectionHeader,
  StatePanel,
} from './ui';

type PlayerIndexStatus = 'idle' | 'loading' | 'ready';

function LeaderRow({
  leader,
  onActivate,
}: {
  leader: FinishingLeaderRow;
  onActivate: (playerId: number) => void;
}) {
  const meta = `${leader.positionCode ?? '—'} · ${
    leader.gamesPlayed === null ? '—' : leader.gamesPlayed
  } GP · ${leader.goals} G · ${formatXgValue(leader.xg)} xG`;

  return (
    <li className="finishing-leaders__item">
      <a
        className="finishing-leader"
        href={hashForPage('players')}
        onClick={(event) => {
          if (
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            event.button !== 0
          ) {
            return;
          }
          event.preventDefault();
          onActivate(leader.playerId);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onActivate(leader.playerId);
          }
        }}
      >
        <span className="finishing-leader__rank" aria-hidden="true">
          {leader.rank}
        </span>
        <Avatar
          name={leader.name}
          src={leader.headshotUrl ?? undefined}
          size="sm"
          className="finishing-leader__avatar"
        />
        <span className="finishing-leader__identity">
          <span className="finishing-leader__name">{leader.name}</span>
          <span className="finishing-leader__meta">{meta}</span>
        </span>
        <span className="finishing-leader__bar" aria-hidden="true">
          <span
            className={`finishing-leader__bar-fill finishing-leader__bar-fill--${leader.bar.side}`}
            style={{ left: `${leader.bar.leftPct}%`, width: `${leader.bar.widthPct}%` }}
          />
        </span>
        <span className={`finishing-leader__value finishing-leader__value--${leader.bar.side}`}>
          {formatFinishing(leader.goalsMinusXg)}
        </span>
        <span className="sr-only"> Open player card.</span>
      </a>
    </li>
  );
}

function LeadersContent({
  data,
  onActivate,
}: {
  data: FinishingLeadersData;
  onActivate: (playerId: number) => void;
}) {
  const { leaders, excludedCount, teamTotal, teamGoalsFor, teamXgFor } = data;
  if (leaders.length === 0) {
    return (
      <StatePanel
        state="empty"
        title="No skater finishing data"
        description="No skaters on this team have available goals and active-model xG values."
      />
    );
  }

  const teamGoalsLabel = teamGoalsFor === null ? '—' : String(teamGoalsFor);
  const teamXgLabel = teamXgFor === null ? '—' : formatXgValue(teamXgFor);

  return (
    <>
      <ol className="finishing-leaders__list" aria-label="Top finishing leaders">
        {leaders.map((leader) => (
          <LeaderRow key={leader.playerId} leader={leader} onActivate={onActivate} />
        ))}
      </ol>
      <div className="finishing-leaders__footer">
        <p className="finishing-leaders__team-total">
          <span>Team total</span>
          <MetricValue
            result={teamTotal}
            format={formatFinishing}
            showMetadata={false}
          />
        </p>
        <p className="finishing-leaders__context">
          {teamGoalsLabel} goals on {teamXgLabel} xG
        </p>
        {excludedCount > 0 && (
          <p className="finishing-leaders__excluded">
            {excludedCount} skater{excludedCount === 1 ? '' : 's'} excluded because xG or goals are
            unavailable.
          </p>
        )}
      </div>
      <p className="finishing-leaders__footnote">
        <ProvenanceBadge provenance="derived" /> G−xG is derived from official goals and
        active-provider xG.
      </p>
    </>
  );
}

export default function FinishingLeadersCard() {
  const {
    leagueStatus,
    selectedTeam,
    activeModel,
    activeModelOption,
    activeModelStatus,
    activeModelError,
    activeProviderSnapshot,
    loadPlayerIndex,
    loadPlayerPayload,
    setSelectedPlayerId,
    retry,
  } = useTeamContext();
  const [playerIndex, setPlayerIndex] = useState<readonly PlayerRef[] | null>(null);
  const [playerIndexStatus, setPlayerIndexStatus] = useState<PlayerIndexStatus>('idle');
  const [gamesPlayedByPlayer, setGamesPlayedByPlayer] = useState<Map<number, number | null>>(
    new Map(),
  );

  useEffect(() => {
    if (leagueStatus !== 'ready') {
      setPlayerIndexStatus('idle');
      return;
    }
    const controller = new AbortController();
    setPlayerIndexStatus('loading');
    loadPlayerIndex(controller.signal)
      .then((index) => {
        if (controller.signal.aborted) {
          return;
        }
        setPlayerIndex(index?.players ?? []);
        setPlayerIndexStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) {
          return;
        }
        setPlayerIndex([]);
        setPlayerIndexStatus('ready');
      });
    return () => controller.abort();
  }, [leagueStatus, loadPlayerIndex]);

  const teamAbbrev = selectedTeam?.team.abbrev ?? null;
  useEffect(() => {
    setGamesPlayedByPlayer(new Map());
  }, [teamAbbrev]);

  const leadersResult = useMemo(() => {
    if (
      leagueStatus !== 'ready' ||
      !selectedTeam ||
      activeModelStatus !== 'ready' ||
      !activeProviderSnapshot ||
      playerIndexStatus !== 'ready'
    ) {
      return null;
    }
    return buildFinishingLeaders(activeProviderSnapshot, selectedTeam.team.abbrev, {
      players: playerIndex,
      gamesPlayedByPlayer,
    });
  }, [
    activeModelStatus,
    activeProviderSnapshot,
    gamesPlayedByPlayer,
    leagueStatus,
    playerIndex,
    playerIndexStatus,
    selectedTeam,
  ]);

  const leaders = leadersResult?.value?.leaders ?? [];
  const missingGamesKey = leaders
    .filter((leader) => leader.gamesPlayed === null)
    .map((leader) => leader.playerId)
    .join(',');

  useEffect(() => {
    if (!missingGamesKey) {
      return;
    }
    const ids = missingGamesKey.split(',').map(Number);
    const controller = new AbortController();
    let active = true;
    Promise.all(
      ids.map(async (playerId) => {
        try {
          const payload = await loadPlayerPayload(playerId, controller.signal);
          const gamesPlayed = payload?.player.seasonStats?.gamesPlayed;
          return [
            playerId,
            typeof gamesPlayed === 'number' && Number.isFinite(gamesPlayed)
              ? gamesPlayed
              : null,
          ] as const;
        } catch {
          return [playerId, null] as const;
        }
      }),
    ).then((entries) => {
      if (!active) {
        return;
      }
      setGamesPlayedByPlayer((previous) => {
        const next = new Map(previous);
        let changed = false;
        for (const [playerId, gamesPlayed] of entries) {
          if (gamesPlayed !== null) {
            next.set(playerId, gamesPlayed);
            changed = true;
          }
        }
        return changed ? next : previous;
      });
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [loadPlayerPayload, missingGamesKey]);

  const activatePlayer = (playerId: number) => {
    setSelectedPlayerId(playerId);
    const target = hashForPage('players');
    window.history.pushState(
      null,
      '',
      `${window.location.pathname}${window.location.search}${target}`,
    );
    window.dispatchEvent(new Event('hashchange'));
  };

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
        title="Loading finishing leaders"
        description="Reading active-model skater xG values and official goals."
      />
    );
  } else if (activeModelStatus === 'error') {
    content = (
      <StatePanel
        state="error"
        title="Finishing leaders unavailable"
        description={activeModelError ?? 'The active model snapshot could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry model data
          </Button>
        }
      />
    );
  } else if (playerIndexStatus !== 'ready') {
    content = (
      <StatePanel
        state="loading"
        title="Loading skater directory"
        description="Reading player identities for the selected team."
      />
    );
  } else if (leadersResult && leadersResult.value === null) {
    content = (
      <StatePanel
        state="unavailable"
        title="Finishing leaders unavailable"
        description={leadersResult.reason ?? 'Skater finishing values are unavailable for this model.'}
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (leadersResult?.value) {
    content = <LeadersContent data={leadersResult.value} onActivate={activatePlayer} />;
  } else {
    content = (
      <StatePanel
        state="loading"
        title="Preparing finishing leaders"
        description="Waiting for active-model skater values."
      />
    );
  }

  return (
    <section className="section finishing-leaders" aria-labelledby="finishing-leaders-title">
      <div className="container">
        <Card className="finishing-leaders__card">
          <SectionHeader
            className="finishing-leaders__section-head"
            eyebrow="Team finishing"
            title="Finishing leaders"
            titleId="finishing-leaders-title"
            description="Top five skaters by goals minus expected goals, using official goals and the active public model’s xG."
            actions={
              <ButtonLink href="#/players" variant="ghost" size="sm">
                All players
              </ButtonLink>
            }
          />
          <CapabilityGate
            capability="team"
            title="Finishing leaders unavailable"
            description={`${activeModelOption?.name ?? 'The active model'} does not publish team data (team capability unavailable). Finishing values are never filled from another model.`}
          >
            <CapabilityGate
              capability="skater"
              title="Finishing leaders unavailable"
              description={`${activeModelOption?.name ?? 'The active model'} does not publish the skater Capability (Skater). Finishing leaders are never filled from another model.`}
            >
              {content}
            </CapabilityGate>
          </CapabilityGate>
          {modelCredit && (
            <ActiveModelCredit
              className="finishing-leaders__credit"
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
