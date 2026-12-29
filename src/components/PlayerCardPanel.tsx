import {
  useEffect,
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  usePlayersData,
} from '../context/PlayersDataContext';
import { useTeamContext } from '../context/TeamContext';
import { usePlayerIndex } from '../hooks/usePlayerIndex';
import { useActiveProviderSkaters } from '../hooks/useTeamProviderData';
import { useSkaterDataset } from '../hooks/useSkaterDataset';
import {
  SHOT_OUTCOME_LABELS,
  SHOT_OUTCOMES,
  buildShotMapData,
  formatShotXg,
  type ShotOutcome,
} from '../lib/shotMap';
import { snapshotMetadata } from '../lib/derivedAnalytics';
import {
  EMPTY_VALUE,
  formatDecimal,
  formatInteger,
  formatPercent,
  formatSignedNumber,
} from '../lib/numberFormat';
import {
  buildSkaterPlayerRow,
  chooseDefaultSkaterRow,
  type SkaterDatasetRow,
} from '../lib/skaterDataset';
import { SHOT_MAP_RINK_VIEWBOX } from '../lib/rinkGeometry';
import { formatSyncedDate } from '../lib/teamDirectory';
import CapabilityGate from './CapabilityGate';
import ShotRinkBase from './ShotRinkBase';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  Chip,
  Eyebrow,
  ProvenanceBadge,
  SectionHeader,
  StatGrid,
  StatePanel,
  TeamLogo,
  type StatGridItem,
} from './ui';
import { cx } from './ui/cx';
import type { Shot } from '../types/data';

function formatCount(value: number | null): string {
  return value === null ? EMPTY_VALUE : formatInteger(value);
}

function positionGroupLabel(row: SkaterDatasetRow): string {
  return row.positionGroup === 'defense' ? 'Defense' : 'Forward';
}

function PlayerCardShell({ children }: { children: ReactNode }) {
  return (
    <Card
      as="section"
      tone="subtle"
      className="players-panel player-card-panel"
      aria-labelledby="player-card-title"
    >
      <SectionHeader
        className="players-panel__head"
        title="Player card"
        titleId="player-card-title"
      />
      {children}
    </Card>
  );
}

export default function PlayerCardPanel() {
  const {
    leagueStatus,
    league,
    selectedTeam,
    selectedTeamAbbrev,
    activeModelId,
    loadPlayerPayload,
    retry,
    selectedPlayerId,
    setSelectedPlayerId,
  } = useTeamContext();
  const {
    status: providerStatus,
    snapshot: providerSnapshot,
    error: providerError,
    retry: retryProvider,
  } = useActiveProviderSkaters();
  const { players, status: playerIndexStatus } = usePlayerIndex();
  const { officialStatsByPlayer, requestOfficialStats, scope } = usePlayersData();
  const teamDataset = useSkaterDataset({ scope });
  const clipId = useId().replace(/:/g, '');

  const selectedPlayer = useMemo(
    () =>
      players?.find(
        (player) =>
          player.playerId === selectedPlayerId &&
          player.positionGroup !== 'goalie',
      ) ?? null,
    [players, selectedPlayerId],
  );

  useEffect(() => {
    if (selectedPlayer) {
      requestOfficialStats([selectedPlayer.playerId]);
    }
  }, [requestOfficialStats, selectedPlayer]);

  const fallbackRow = useMemo(
    () => chooseDefaultSkaterRow(teamDataset.data?.rows ?? []),
    [teamDataset.data],
  );

  useEffect(() => {
    if (selectedPlayer) {
      return;
    }
    if (
      teamDataset.status === 'ready' &&
      fallbackRow &&
      selectedPlayerId !== fallbackRow.playerId
    ) {
      setSelectedPlayerId(fallbackRow.playerId);
    }
  }, [
    fallbackRow,
    selectedPlayerId,
    selectedPlayer,
    setSelectedPlayerId,
    teamDataset.status,
  ]);

  const metadata = useMemo(
    () => (providerSnapshot ? snapshotMetadata(providerSnapshot) : null),
    [providerSnapshot],
  );

  const selectedRow = useMemo(() => {
    if (!providerSnapshot || !selectedPlayer) {
      return null;
    }
    const official = officialStatsByPlayer.get(selectedPlayer.playerId);
    if (!official) {
      return null;
    }
    return buildSkaterPlayerRow(providerSnapshot, selectedPlayer, official);
  }, [providerSnapshot, officialStatsByPlayer, selectedPlayer]);

  const row = selectedPlayer ? selectedRow : fallbackRow;
  const providerId = activeModelId ?? null;
  const shotKey = row && providerId ? `${providerId}:${row.playerId}` : '';
  const [payloadVersion, setPayloadVersion] = useState(0);
  const [shotState, setShotState] = useState<{
    key: string;
    status: 'idle' | 'loading' | 'ready' | 'error';
    shots: Shot[];
    error: string | null;
  }>({ key: '', status: 'idle', shots: [], error: null });

  useEffect(() => {
    if (!row || !providerId || leagueStatus !== 'ready') {
      setShotState({ key: shotKey, status: 'idle', shots: [], error: null });
      return;
    }
    const controller = new AbortController();
    setShotState({ key: shotKey, status: 'loading', shots: [], error: null });
    loadPlayerPayload(row.playerId, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) {
          return;
        }
        const slice = payload?.providers?.[providerId];
        setShotState({
          key: shotKey,
          status: 'ready',
          shots: slice?.shots ?? [],
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setShotState({
          key: shotKey,
          status: 'error',
          shots: [],
          error: error instanceof Error ? error.message : String(error),
        });
      });
    return () => controller.abort();
  }, [leagueStatus, loadPlayerPayload, payloadVersion, providerId, row, shotKey]);

  const playerShots =
    shotState.key === shotKey && shotState.status === 'ready' ? shotState.shots : [];

  const shotMap = useMemo(() => {
    if (!providerSnapshot || !metadata || !row) {
      return null;
    }
    if (!providerSnapshot.capabilities.shotLevel) {
      return null;
    }
    if (playerShots.length === 0) {
      return null;
    }
    return buildShotMapData(playerShots, metadata);
  }, [providerSnapshot, metadata, playerShots, row]);

  if (leagueStatus !== 'ready') {
    return (
      <PlayerCardShell>
        <StatePanel
                  state={leagueStatus === 'error' ? 'error' : 'loading'}
                  title={leagueStatus === 'error' ? 'Player card unavailable' : 'Loading player card'}
                  description="Reading the selected skater and active-model shot data."
                />
      </PlayerCardShell>
    );
  }

  if (playerIndexStatus !== 'ready' || providerStatus === 'loading') {
    return (
      <PlayerCardShell>
        <StatePanel
                  className="player-card__state"
                  state="loading"
                  title="Loading player card"
                  description="Reading the selected skater, official stats, and active-model shot data."
                />
      </PlayerCardShell>
    );
  }

  if (
    providerStatus === 'error' ||
    providerStatus === 'unavailable' ||
    !providerSnapshot ||
    !metadata
  ) {
    return (
      <PlayerCardShell>
        <StatePanel
                  className="player-card__state"
                  state={providerStatus === 'error' ? 'error' : 'unavailable'}
                  title="Player card unavailable"
                  description={
                    providerError ??
                    'The active model data needed for the player card is unavailable.'
                  }
                  action={
                    providerStatus === 'error' ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          retry();
                          retryProvider();
                        }}
                      >
                        Retry model data
                      </Button>
                    ) : (
                      <ButtonLink href="#/models" size="sm">
                        View supported models
                      </ButtonLink>
                    )
                  }
                />
      </PlayerCardShell>
    );
  }

  if (teamDataset.status === 'loading') {
    return (
      <PlayerCardShell>
        <StatePanel
                  className="player-card__state"
                  state="loading"
                  title="Loading player card"
                  description="Reading the selected skater, official stats, and active-model shot data."
                />
      </PlayerCardShell>
    );
  }

  if (teamDataset.result && teamDataset.result.value === null) {
    return (
      <PlayerCardShell>
        <StatePanel
                  className="player-card__state"
                  state="unavailable"
                  title="Player card unavailable"
                  description={
                    teamDataset.result.reason ??
                    'The active model does not publish skater xG for this view.'
                  }
                  action={
                    <ButtonLink href="#/models" size="sm">
                      View supported models
                    </ButtonLink>
                  }
                />
      </PlayerCardShell>
    );
  }

  if (selectedPlayer && !row) {
    return (
      <PlayerCardShell>
        <StatePanel
                  className="player-card__state"
                  state="loading"
                  title="Loading player card"
                  description={`Reading official stats for ${selectedPlayer.name}.`}
                />
      </PlayerCardShell>
    );
  }

  if (!row) {
    return (
      <PlayerCardShell>
        <StatePanel
                  className="player-card__state"
                  state="empty"
                  title="No skater selected"
                  description="Select a skater from the scatter or leaderboard to view their profile."
                />
      </PlayerCardShell>
    );
  }

  const player = players?.find((entry) => entry.playerId === row.playerId) ?? null;
  const team =
    league?.teams.find((entry) => entry.abbrev === row.teamAbbrev) ??
    selectedTeam?.team ??
    null;
  const teamName = team?.name ?? row.teamAbbrev;
  const teamStyle = {
    '--player-card-team-primary': team?.colors.primary ?? 'var(--dd-accent)',
    '--player-card-team-secondary': team?.colors.secondary ?? 'var(--dd-accent-bright)',
  } as CSSProperties;

  const cardAttempts = providerSnapshot.capabilities.shotLevel
    ? playerShots.length
    : row.attempts;
  const statItems: StatGridItem[] = [
    {
      key: 'xg',
      label: 'xG',
      value: row.xg,
      format: (value) => formatDecimal(value, 2),
      unavailableLabel: EMPTY_VALUE,
      unavailableReason:
        row.xg === null ? 'Active-model xG is unavailable for this player.' : null,
    },
    {
      key: 'goals-minus-xg',
      label: 'G−xG',
      value: row.goalsMinusXg,
      format: (value) => formatSignedNumber(value, 1),
      unavailableLabel: EMPTY_VALUE,
      unavailableReason:
        row.goalsMinusXg === null
          ? 'Goals minus xG is unavailable for this player.'
          : null,
    },
    {
      key: 'xg-per-60',
      label: 'xG/60',
      value: row.xgPer60,
      format: (value) => formatDecimal(value, 2),
      unavailableLabel: EMPTY_VALUE,
      unavailableReason:
        row.xgPer60 === null
          ? 'xG per 60 is unavailable without active-model xG and positive TOI.'
          : null,
    },
    {
      key: 'shooting-pct',
      label: 'Shooting %',
      value: row.shootingPct,
      format: (value) => formatPercent(value, 1),
      unavailableLabel: EMPTY_VALUE,
      unavailableReason:
        row.shootingPct === null
          ? 'Shooting percentage is unavailable for this player.'
          : null,
    },
    {
      key: 'finishing-per-60',
      label: 'Finishing / 60',
      value: row.finishingPer60,
      format: (value) => formatSignedNumber(value, 2),
      unavailableLabel: EMPTY_VALUE,
      unavailableReason:
        row.finishingPer60 === null
          ? 'Finishing per 60 is unavailable without goals, xG, and positive TOI.'
          : null,
    },
    {
      key: 'attempts',
      label: 'Attempts',
      value: cardAttempts,
      format: (value) => formatInteger(value),
      unavailableLabel: EMPTY_VALUE,
      unavailableReason:
        cardAttempts === null
          ? 'Shot attempts are unavailable for this player.'
          : null,
    },
  ];

  const tags = [
    { key: 'gp', label: 'GP', value: row.gamesPlayed },
    { key: 'g', label: 'G', value: row.goals },
    { key: 'a', label: 'A', value: row.assists },
    { key: 'pts', label: 'PTS', value: row.points },
  ];
  const shotOutcomeCounts = {
    goal: 0,
    'shot-on-goal': 0,
    miss: 0,
    blocked: 0,
  } as Record<ShotOutcome, number>;
  for (const marker of shotMap?.markers ?? []) {
    shotOutcomeCounts[marker.outcome] += 1;
  }
  const outcomeSummary = SHOT_OUTCOMES.map(
    (outcome) => `${SHOT_OUTCOME_LABELS[outcome]} ${shotOutcomeCounts[outcome]}`,
  ).join(', ');

  let mapContent;
  if (!providerSnapshot.capabilities.shotLevel) {
    mapContent = (
      <CapabilityGate capability="shotLevel" title="Mini shot map unavailable">
        <div />
      </CapabilityGate>
    );
  } else if (shotState.key === shotKey && shotState.status === 'loading') {
    mapContent = (
      <StatePanel
        className="player-card__map-state"
        state="loading"
        title="Loading player shots"
        description="Reading active-model shot attempts for this player."
      />
    );
  } else if (shotState.key === shotKey && shotState.status === 'error') {
    mapContent = (
      <StatePanel
        className="player-card__map-state"
        state="error"
        title="Player shots unavailable"
        description={shotState.error ?? 'Active-model shot attempts could not be loaded.'}
        action={
          <Button size="sm" onClick={() => setPayloadVersion((version) => version + 1)}>
            Retry player shots
          </Button>
        }
      />
    );
  } else if (playerShots.length === 0) {
    mapContent = (
      <StatePanel
        className="player-card__map-state"
        state="empty"
        title="No shot attempts for this player"
        description="No active-model shot attempts are available for this player."
      />
    );
  } else if (!shotMap || shotMap.markers.length === 0) {
    mapContent = (
      <StatePanel
        className="player-card__map-state"
        state="unavailable"
        title="No mappable shot attempts"
        description={`None of the ${formatInteger(
          playerShots.length,
        )} active-model shot attempts for this player have valid rink coordinates.`}
      />
    );
  } else {
    mapContent = (
      <figure className="player-card__map">
        <svg
          className="player-card__map-svg"
          viewBox={`${SHOT_MAP_RINK_VIEWBOX.x} ${SHOT_MAP_RINK_VIEWBOX.y} ${SHOT_MAP_RINK_VIEWBOX.width} ${SHOT_MAP_RINK_VIEWBOX.height}`}
          role="img"
          aria-label={`Mini shot map for ${row.name}`}
          aria-description={`${formatInteger(shotMap.mappedAttempts)} of ${formatInteger(shotMap.totalAttempts)} active-model shot attempts mapped to the rink. Outcomes: ${outcomeSummary}.`}
        >
          <ShotRinkBase clipId={clipId} />
          <g
            clipPath={`url(#${clipId})`}
            className="player-card__shots"
            aria-hidden="true"
          >
            {shotMap.markers.map((marker) => (
              <g
                key={marker.id}
                className={cx(
                  'player-card__shot',
                  `player-card__shot--${marker.outcome}`,
                  'shot-map__marker',
                  `shot-map__marker--${marker.outcome}`,
                )}
                data-outcome={marker.outcome}
              >
                <circle
                  className="shot-map__marker-shape"
                  cx={marker.x}
                  cy={marker.y}
                  r={marker.radius}
                />
                {marker.outcome === 'goal' && (
                  <circle
                    className="shot-map__marker-core"
                    cx={marker.x}
                    cy={marker.y}
                    r={Math.max(0.2, Number((marker.radius * 0.38).toFixed(3)))}
                  />
                )}
              </g>
            ))}
          </g>
        </svg>
        <div
          className="player-card__map-legend"
          role="group"
          aria-label="Mini shot map legend"
        >
          {SHOT_OUTCOMES.map((outcome) => (
            <span className="player-card__map-legend-item" key={outcome}>
              <svg
                className="shot-map__legend-swatch"
                viewBox="-2.8 -2.8 5.6 5.6"
                aria-hidden="true"
                focusable="false"
              >
                <g className={`shot-map__marker--${outcome}`}>
                  {outcome === 'blocked' ? (
                    <path
                      className="shot-map__marker-shape"
                      d="M0,-1.7L1.7,0L0,1.7L-1.7,0Z"
                    />
                  ) : (
                    <circle className="shot-map__marker-shape" cx="0" cy="0" r="1.7" />
                  )}
                  {outcome === 'goal' && (
                    <circle className="shot-map__marker-core" cx="0" cy="0" r="0.65" />
                  )}
                </g>
              </svg>
              {`${SHOT_OUTCOME_LABELS[outcome]} (${shotOutcomeCounts[outcome]})`}
            </span>
          ))}
        </div>
        <figcaption className="player-card__map-caption">
          {`${formatInteger(shotMap.mappedAttempts)} of ${formatInteger(
            shotMap.totalAttempts,
          )} shot attempts mapped to the offensive-zone rink · active-model xG max ${formatShotXg(
            shotMap.maxXg,
          )}.`}
        </figcaption>
      </figure>
    );
  }

  return (
    <Card
      as="section"
      tone="subtle"
      className="players-panel player-card-panel"
      aria-labelledby="player-card-title"
    >
      <SectionHeader
        className="players-panel__head"
        title="Player card"
        titleId="player-card-title"
        description={`Selected skater profile · ${
          scope === 'all'
            ? 'All 32 teams'
            : selectedTeamAbbrev
              ? `${selectedTeam?.team.name ?? selectedTeamAbbrev} · Selected team`
              : 'Selected team'
        }`}
      />
      <div className="player-card__body">
        <div className="player-card__profile">
          <div className="player-card__hero" style={teamStyle}>
            {row.sweaterNumber !== null && (
              <span className="player-card__watermark" aria-hidden="true">
                {row.sweaterNumber}
              </span>
            )}
            <div className="player-card__hero-main">
              <div className="player-card__identity-visuals">
                <TeamLogo
                  abbr={row.teamAbbrev}
                  name={teamName}
                  src={team?.logos.light ?? undefined}
                  size="lg"
                  className="player-card__team-logo"
                />
                <Avatar
                  name={row.name}
                  src={player?.headshotUrl ?? row.headshotUrl ?? undefined}
                  size="lg"
                  className="player-card__headshot"
                />
              </div>
              <div className="player-card__hero-copy">
                <Eyebrow className="player-card__eyebrow">
                  {`${teamName} · ${positionGroupLabel(row)}`}
                </Eyebrow>
                <h3 className="player-card__name">{row.name}</h3>
                <p className="player-card__meta">
                  {`#${row.sweaterNumber ?? EMPTY_VALUE} · ${
                    row.positionCode ?? EMPTY_VALUE
                  } · ${row.teamAbbrev}`}
                </p>
              </div>
            </div>
            <div
              className="player-card__tags"
              role="group"
              aria-label="Player summary tags"
            >
              {tags.map((tag) => (
                <Chip className="player-card__tag" key={tag.key}>
                  <span className="player-card__tag-label">{tag.label}</span>
                  <span className="player-card__tag-value">
                    {formatCount(tag.value)}
                  </span>
                </Chip>
              ))}
            </div>
          </div>
          <Card tone="subtle" className="player-card__stats-card">
            <StatGrid
              className="player-card__stats"
              label={`Player stats for ${row.name}`}
              items={statItems}
            />
          </Card>
          <p className="dd-provenance-note player-card__source">
            <ProvenanceBadge provenance="derived" variant="text" />
            <span>
              Skater stats combine official NHL games, goals, assists, points,
              shots, and TOI with active-model skater xG · model{' '}
              {metadata.modelVersion} · synced {formatSyncedDate(metadata.syncedAt)}.
            </span>
          </p>
        </div>
        <Card tone="subtle" className="player-card__map-section">
          <h3 className="player-card__map-title">Mini shot map</h3>
          {mapContent}
        </Card>
      </div>
    </Card>
  );
}
