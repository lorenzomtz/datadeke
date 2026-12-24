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
  type FinishingOfficialStats,
} from '../lib/finishingLeaders';
import { hashForPage } from '../lib/router';
import { formatFinishing, formatXgValue } from '../lib/teamOverview';
import type { PlayerRef } from '../types/data';
import ActiveModelCredit from './ActiveModelCredit';
import CapabilityGate from './CapabilityGate';
import {
  Avatar,
  ButtonLink,
  Card,
  MetricValue,
  ProvenanceBadge,
  RowLink,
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
      <RowLink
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
      </RowLink>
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
    activeProviderSnapshot,
    loadPlayerIndex,
    loadPlayerPayload,
    setSelectedPlayerId,
  } = useTeamContext();
  const [playerIndex, setPlayerIndex] = useState<readonly PlayerRef[] | null>(null);
  const [playerIndexStatus, setPlayerIndexStatus] = useState<PlayerIndexStatus>('idle');
  const [officialStatsByPlayer, setOfficialStatsByPlayer] = useState<
    Map<number, FinishingOfficialStats>
  >(new Map());
  const [officialStatsStatus, setOfficialStatsStatus] = useState<PlayerIndexStatus>('idle');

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

  const teamSkatersKey = useMemo(() => {
    if (!selectedTeam || activeModelStatus !== 'ready' || !activeProviderSnapshot) {
      return '';
    }
    const abbrev = selectedTeam.team.abbrev.trim().toUpperCase();
    const ids = new Set<number>();
    for (const record of activeProviderSnapshot.skaters) {
      if (
        record.teamAbbrev.trim().toUpperCase() === abbrev &&
        Number.isInteger(record.playerId) &&
        record.playerId > 0
      ) {
        ids.add(record.playerId);
      }
    }
    return [...ids].sort((left, right) => left - right).join(',');
  }, [activeModelStatus, activeProviderSnapshot, selectedTeam]);

  useEffect(() => {
    if (activeModelStatus !== 'ready') {
      setOfficialStatsByPlayer(new Map());
      setOfficialStatsStatus('idle');
      return;
    }
    if (!teamSkatersKey) {
      setOfficialStatsByPlayer(new Map());
      setOfficialStatsStatus('ready');
      return;
    }
    const ids = teamSkatersKey.split(',').map(Number);
    const controller = new AbortController();
    setOfficialStatsByPlayer(new Map());
    setOfficialStatsStatus('loading');
    Promise.all(
      ids.map(async (playerId) => {
        try {
          const payload = await loadPlayerPayload(playerId, controller.signal);
          const stats = payload?.player.seasonStats;
          const goals = stats && typeof stats.goals === 'number' && Number.isFinite(stats.goals)
            ? stats.goals
            : null;
          const gamesPlayed =
            stats && typeof stats.gamesPlayed === 'number' && Number.isFinite(stats.gamesPlayed)
              ? stats.gamesPlayed
              : null;
          return [playerId, { goals, gamesPlayed }] as const;
        } catch {
          return [playerId, { goals: null, gamesPlayed: null }] as const;
        }
      }),
    ).then((entries) => {
      if (controller.signal.aborted) {
        return;
      }
      setOfficialStatsByPlayer(new Map(entries));
      setOfficialStatsStatus('ready');
    });
    return () => controller.abort();
  }, [activeModelStatus, loadPlayerPayload, teamSkatersKey]);

  const leadersResult = useMemo(() => {
    if (
      leagueStatus !== 'ready' ||
      !selectedTeam ||
      activeModelStatus !== 'ready' ||
      !activeProviderSnapshot ||
      playerIndexStatus !== 'ready' ||
      officialStatsStatus !== 'ready'
    ) {
      return null;
    }
    return buildFinishingLeaders(activeProviderSnapshot, selectedTeam.team.abbrev, {
      players: playerIndex,
      officialStatsByPlayer,
      officialTeamGoalsFor: selectedTeam.standings.goalsFor,
    });
  }, [
    activeModelStatus,
    activeProviderSnapshot,
    leagueStatus,
    officialStatsByPlayer,
    officialStatsStatus,
    playerIndex,
    playerIndexStatus,
    selectedTeam,
  ]);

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

  if (playerIndexStatus !== 'ready') {
    content = (
      <StatePanel
        state="loading"
        title="Loading skater directory"
        description="Reading player identities for the selected team."
      />
    );
  } else if (officialStatsStatus !== 'ready') {
    content = (
      <StatePanel
        state="loading"
        title="Loading official skater goals"
        description="Reading official NHL goals and games played for the selected team."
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
          <CapabilityGate capability="team" title="Finishing leaders unavailable">
            <CapabilityGate capability="skater" title="Finishing leaders unavailable">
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
