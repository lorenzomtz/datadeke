import type {
  ProviderGameRecord,
  ProviderPlayerRecord,
  ProviderSnapshot,
  ProviderTeamRecord,
  ProviderValueMetadata,
  Shot,
} from '../types/data';

/**
 * DataDeke's derived-analytics layer.
 *
 * Every value here is one of:
 * - `provider`: published by the active provider and passed through unchanged;
 * - `derived`: transparent arithmetic over provider-published fields;
 * - `unavailable`: hidden behind a missing Capability or field, with a reason.
 *
 * No function in this module fits, trains, tunes, calibrates, or blends an xG
 * model, and no missing value is replaced with zero or another provider's data.
 */

export type Provenance = 'provider' | 'derived' | 'unavailable';

export interface MetricResult<T> {
  value: T | null;
  provenance: Provenance;
  reason: string | null;
  metadata: ProviderValueMetadata;
}

export const HIGH_DANGER_DISTANCE_FEET = 20;
export const SECONDS_PER_HOUR = 3600;
export const EXPECTED_LEAGUE_TEAM_COUNT = 32;

export const GOALIE_GSAX_PUBLISHED_FIELDS = [
  'gsax',
  'goalsSavedAboveExpected',
  'gsaa',
] as const;

export const GOALIE_GSAX_SHOT_FORMULA =
  'xG allowed − goals allowed (shots with goalieInNet = true)';

export function modelMetadata(
  source: Pick<ProviderValueMetadata, 'providerId' | 'modelVersion' | 'syncedAt' | 'attribution'>,
): ProviderValueMetadata {
  return {
    providerId: source.providerId,
    modelVersion: source.modelVersion,
    syncedAt: source.syncedAt,
    attribution: { ...source.attribution },
  };
}

export function snapshotMetadata(snapshot: ProviderSnapshot): ProviderValueMetadata {
  return modelMetadata(snapshot);
}

export function providerMetric<T>(value: T, metadata: ProviderValueMetadata): MetricResult<T> {
  return {
    value,
    provenance: 'provider',
    reason: null,
    metadata: modelMetadata(metadata),
  };
}

export function derivedMetric<T>(value: T, metadata: ProviderValueMetadata): MetricResult<T> {
  return {
    value,
    provenance: 'derived',
    reason: null,
    metadata: modelMetadata(metadata),
  };
}

export function unavailableMetric<T>(
  reason: string,
  metadata: ProviderValueMetadata,
): MetricResult<T> {
  const text = reason.trim();
  if (!text) {
    throw new Error('An unavailable metric requires a non-empty reason.');
  }
  return {
    value: null,
    provenance: 'unavailable',
    reason: text,
    metadata: modelMetadata(metadata),
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function nonNegativeNumber(value: unknown): number | null {
  return isFiniteNumber(value) && value >= 0 ? value : null;
}

type Check = { ok: true; value: number } | { ok: false; reason: string };

function checkNonNegative(value: unknown, label: string): Check {
  const parsed = nonNegativeNumber(value);
  if (parsed === null) {
    return { ok: false, reason: `${label} is missing or not a finite non-negative number.` };
  }
  return { ok: true, value: parsed };
}

function checkFinite(value: unknown, label: string): Check {
  if (!isFiniteNumber(value)) {
    return { ok: false, reason: `${label} is missing or not a finite number.` };
  }
  return { ok: true, value };
}

function providerFieldMetric(
  record: object,
  field: string,
  label: string,
  metadata: ProviderValueMetadata,
): MetricResult<number> {
  const raw = (record as Record<string, unknown>)[field];
  const parsed = nonNegativeNumber(raw);
  if (parsed === null) {
    return unavailableMetric(
      `${label} provider field "${field}" is missing or not a finite non-negative number.`,
      metadata,
    );
  }
  return providerMetric(parsed, metadata);
}

/* Team xG and rate metrics ------------------------------------------------ */

export function deriveTeamXgFor(record: ProviderTeamRecord): MetricResult<number> {
  const metadata = modelMetadata(record);
  return providerFieldMetric(record, 'xgFor', `Team ${record.teamAbbrev} xG for`, metadata);
}

export function deriveTeamXgAgainst(record: ProviderTeamRecord): MetricResult<number> {
  const metadata = modelMetadata(record);
  return providerFieldMetric(record, 'xgAgainst', `Team ${record.teamAbbrev} xG against`, metadata);
}

export function deriveXgTotal(
  xgForValue: number | null | undefined,
  xgAgainstValue: number | null | undefined,
  metadata: ProviderValueMetadata,
): MetricResult<number> {
  const xgFor = checkNonNegative(xgForValue, 'xG for');
  if (!xgFor.ok) {
    return unavailableMetric(`xG total unavailable: ${xgFor.reason}`, metadata);
  }
  const xgAgainst = checkNonNegative(xgAgainstValue, 'xG against');
  if (!xgAgainst.ok) {
    return unavailableMetric(`xG total unavailable: ${xgAgainst.reason}`, metadata);
  }
  return derivedMetric(xgFor.value + xgAgainst.value, metadata);
}

export function deriveTeamXgTotal(record: ProviderTeamRecord): MetricResult<number> {
  return deriveXgTotal(record.xgFor, record.xgAgainst, modelMetadata(record));
}

export function deriveXgShare(
  xgForValue: number | null | undefined,
  xgAgainstValue: number | null | undefined,
  metadata: ProviderValueMetadata,
): MetricResult<number> {
  const xgFor = checkNonNegative(xgForValue, 'xG for');
  if (!xgFor.ok) {
    return unavailableMetric(`xG share unavailable: ${xgFor.reason}`, metadata);
  }
  const xgAgainst = checkNonNegative(xgAgainstValue, 'xG against');
  if (!xgAgainst.ok) {
    return unavailableMetric(`xG share unavailable: ${xgAgainst.reason}`, metadata);
  }
  const total = xgFor.value + xgAgainst.value;
  if (total <= 0) {
    return unavailableMetric(
      'xG share unavailable: xG for and xG against total is zero.',
      metadata,
    );
  }
  return derivedMetric(xgFor.value / total, metadata);
}

export function deriveTeamXgShare(record: ProviderTeamRecord): MetricResult<number> {
  return deriveXgShare(record.xgFor, record.xgAgainst, modelMetadata(record));
}

export function deriveRatePer60(
  value: number | null | undefined,
  toiSecondsValue: number | null | undefined,
  metadata: ProviderValueMetadata,
  label = 'Value',
): MetricResult<number> {
  const stat = checkNonNegative(value, label);
  if (!stat.ok) {
    return unavailableMetric(`${label} per 60 unavailable: ${stat.reason}`, metadata);
  }
  const toi = checkNonNegative(toiSecondsValue, 'Time on ice (toiSeconds)');
  if (!toi.ok) {
    return unavailableMetric(`${label} per 60 unavailable: ${toi.reason}`, metadata);
  }
  if (toi.value <= 0) {
    return unavailableMetric(`${label} per 60 unavailable: time on ice is zero.`, metadata);
  }
  return derivedMetric(stat.value / (toi.value / SECONDS_PER_HOUR), metadata);
}

export function deriveTeamXgForPer60(record: ProviderTeamRecord): MetricResult<number> {
  return deriveRatePer60(
    record.xgFor,
    record.toiSeconds,
    modelMetadata(record),
    `Team ${record.teamAbbrev} xG for`,
  );
}

export function deriveTeamXgAgainstPer60(record: ProviderTeamRecord): MetricResult<number> {
  return deriveRatePer60(
    record.xgAgainst,
    record.toiSeconds,
    modelMetadata(record),
    `Team ${record.teamAbbrev} xG against`,
  );
}

export function deriveGoalsMinusXg(
  goalsValue: number | null | undefined,
  xgValue: number | null | undefined,
  metadata: ProviderValueMetadata,
  labels: { goals?: string; xg?: string } = {},
): MetricResult<number> {
  const goalsLabel = labels.goals ?? 'goals';
  const xgLabel = labels.xg ?? 'xG';
  const goals = checkNonNegative(goalsValue, goalsLabel);
  if (!goals.ok) {
    return unavailableMetric(`Goals minus xG unavailable: ${goals.reason}`, metadata);
  }
  const xg = checkNonNegative(xgValue, xgLabel);
  if (!xg.ok) {
    return unavailableMetric(`Goals minus xG unavailable: ${xg.reason}`, metadata);
  }
  return derivedMetric(goals.value - xg.value, metadata);
}

export function deriveTeamGoalsMinusXg(
  record: ProviderTeamRecord,
  side: 'for' | 'against' = 'for',
): MetricResult<number> {
  const metadata = modelMetadata(record);
  if (side === 'against') {
    return deriveGoalsMinusXg(record.goalsAgainst, record.xgAgainst, metadata, {
      goals: 'goalsAgainst',
      xg: 'xgAgainst',
    });
  }
  return deriveGoalsMinusXg(record.goalsFor, record.xgFor, metadata, {
    goals: 'goalsFor',
    xg: 'xgFor',
  });
}

export function deriveFinishingPer60(
  goalsValue: number | null | undefined,
  xgValue: number | null | undefined,
  toiSecondsValue: number | null | undefined,
  metadata: ProviderValueMetadata,
  labels: { goals?: string; xg?: string } = {},
): MetricResult<number> {
  const goals = checkNonNegative(goalsValue, labels.goals ?? 'goals');
  if (!goals.ok) {
    return unavailableMetric(`Finishing per 60 unavailable: ${goals.reason}`, metadata);
  }
  const xg = checkNonNegative(xgValue, labels.xg ?? 'xG');
  if (!xg.ok) {
    return unavailableMetric(`Finishing per 60 unavailable: ${xg.reason}`, metadata);
  }
  const toi = checkNonNegative(toiSecondsValue, 'Time on ice (toiSeconds)');
  if (!toi.ok) {
    return unavailableMetric(`Finishing per 60 unavailable: ${toi.reason}`, metadata);
  }
  if (toi.value <= 0) {
    return unavailableMetric('Finishing per 60 unavailable: time on ice is zero.', metadata);
  }
  return derivedMetric((goals.value - xg.value) / (toi.value / SECONDS_PER_HOUR), metadata);
}

export function deriveTeamFinishingPer60(record: ProviderTeamRecord): MetricResult<number> {
  return deriveFinishingPer60(record.goalsFor, record.xgFor, record.toiSeconds, modelMetadata(record), {
    goals: 'goalsFor',
    xg: 'xgFor',
  });
}

export function deriveShootingPercentage(
  goalsValue: number | null | undefined,
  shotsOnGoalValue: number | null | undefined,
  metadata: ProviderValueMetadata,
  labels: { goals?: string; shotsOnGoal?: string } = {},
): MetricResult<number> {
  const goals = checkNonNegative(goalsValue, labels.goals ?? 'goals');
  if (!goals.ok) {
    return unavailableMetric(`Shooting percentage unavailable: ${goals.reason}`, metadata);
  }
  const shots = checkNonNegative(shotsOnGoalValue, labels.shotsOnGoal ?? 'shots on goal');
  if (!shots.ok) {
    return unavailableMetric(`Shooting percentage unavailable: ${shots.reason}`, metadata);
  }
  if (shots.value <= 0) {
    return unavailableMetric(
      'Shooting percentage unavailable: shots on goal is zero.',
      metadata,
    );
  }
  return derivedMetric(goals.value / shots.value, metadata);
}

/* Shot-level metrics ------------------------------------------------------ */

export interface ShotMetrics {
  attempts: MetricResult<number>;
  shotsOnGoal: MetricResult<number>;
  averageShotDistanceFeet: MetricResult<number>;
  highDangerAttempts: MetricResult<number>;
}

function shotLabel(shot: Shot, index: number): string {
  return Number.isFinite(shot.gameId) ? `for game ${shot.gameId} (#${index + 1})` : `#${index + 1}`;
}

export function deriveShotMetrics(
  shots: readonly Shot[],
  metadata: ProviderValueMetadata,
): ShotMetrics {
  if (shots.length === 0) {
    const reason = 'No shot attempt records are available.';
    return {
      attempts: unavailableMetric(reason, metadata),
      shotsOnGoal: unavailableMetric(reason, metadata),
      averageShotDistanceFeet: unavailableMetric(reason, metadata),
      highDangerAttempts: unavailableMetric(reason, metadata),
    };
  }

  let onGoalCount = 0;
  let onGoalReason: string | null = null;
  let distanceSum = 0;
  let highDangerCount = 0;
  let distanceReason: string | null = null;

  shots.forEach((shot, index) => {
    const label = shotLabel(shot, index);
    if (typeof shot.onGoal !== 'boolean') {
      onGoalReason ??= `Shot record ${label} is missing a boolean "onGoal" indicator.`;
    } else if (shot.onGoal) {
      onGoalCount += 1;
    }

    const distance = nonNegativeNumber(shot.distanceFeet);
    if (distance === null) {
      distanceReason ??= `Shot record ${label} is missing a finite non-negative "distanceFeet" value.`;
    } else {
      distanceSum += distance;
      if (distance <= HIGH_DANGER_DISTANCE_FEET) {
        highDangerCount += 1;
      }
    }
  });

  return {
    attempts: derivedMetric(shots.length, metadata),
    shotsOnGoal:
      onGoalReason === null
        ? derivedMetric(onGoalCount, metadata)
        : unavailableMetric(`Shots on goal unavailable: ${onGoalReason}`, metadata),
    averageShotDistanceFeet:
      distanceReason === null
        ? derivedMetric(distanceSum / shots.length, metadata)
        : unavailableMetric(`Average shot distance unavailable: ${distanceReason}`, metadata),
    highDangerAttempts:
      distanceReason === null
        ? derivedMetric(highDangerCount, metadata)
        : unavailableMetric(`High-danger attempts unavailable: ${distanceReason}`, metadata),
  };
}

export interface PeriodSplitRow {
  period: number;
  xgFor: number;
  goals: number;
  attempts: number;
  shotsOnGoal: number;
}

export function derivePeriodSplitsFromShots(
  shots: readonly Shot[],
  metadata: ProviderValueMetadata,
): MetricResult<PeriodSplitRow[]> {
  if (shots.length === 0) {
    return unavailableMetric('No shot attempt records are available for period splits.', metadata);
  }

  const buckets = new Map<number, PeriodSplitRow>();
  for (let index = 0; index < shots.length; index += 1) {
    const shot = shots[index];
    const label = shotLabel(shot, index);
    if (!Number.isInteger(shot.period) || (shot.period ?? 0) <= 0) {
      return unavailableMetric(
        `Period splits unavailable: shot record ${label} is missing a positive integer "period".`,
        metadata,
      );
    }
    const xg = nonNegativeNumber(shot.xg);
    if (xg === null) {
      return unavailableMetric(
        `Period splits unavailable: shot record ${label} is missing a finite non-negative "xg" value.`,
        metadata,
      );
    }
    if (typeof shot.goal !== 'boolean') {
      return unavailableMetric(
        `Period splits unavailable: shot record ${label} is missing a boolean "goal" indicator.`,
        metadata,
      );
    }
    if (typeof shot.onGoal !== 'boolean') {
      return unavailableMetric(
        `Period splits unavailable: shot record ${label} is missing a boolean "onGoal" indicator.`,
        metadata,
      );
    }
    const period = shot.period as number;
    const row = buckets.get(period) ?? {
      period,
      xgFor: 0,
      goals: 0,
      attempts: 0,
      shotsOnGoal: 0,
    };
    row.xgFor += xg;
    row.goals += shot.goal ? 1 : 0;
    row.attempts += 1;
    row.shotsOnGoal += shot.onGoal ? 1 : 0;
    buckets.set(period, row);
  }

  const rows = [...buckets.values()].sort((left, right) => left.period - right.period);
  return derivedMetric(rows, metadata);
}

export function deriveTeamPeriodSplits(
  snapshot: ProviderSnapshot,
  teamAbbrev: string,
): MetricResult<PeriodSplitRow[]> {
  const metadata = snapshotMetadata(snapshot);
  if (!snapshot.capabilities.periodSplits) {
    return unavailableMetric(
      `Provider ${snapshot.providerId} does not publish period splits (periodSplits capability unavailable).`,
      metadata,
    );
  }
  if (!snapshot.capabilities.shotLevel) {
    return unavailableMetric(
      `Provider ${snapshot.providerId} does not publish shot-level xG needed to derive period splits (shotLevel capability unavailable).`,
      metadata,
    );
  }
  const shots = snapshot.shots.filter((shot) => shot.teamAbbrev === teamAbbrev);
  return derivePeriodSplitsFromShots(shots, metadata);
}

/* Game logs --------------------------------------------------------------- */

export interface TeamGameLogRow {
  gameId: number;
  isHome: boolean;
  opponentAbbrev: string | null;
  xgFor: MetricResult<number>;
  xgAgainst: MetricResult<number>;
  goalsFor: MetricResult<number>;
  goalsAgainst: MetricResult<number>;
  goalsMinusXgFor: MetricResult<number>;
  goalsMinusXgAgainst: MetricResult<number>;
}

function gameFieldMetric(
  game: ProviderGameRecord,
  field: 'xgHome' | 'xgAway' | 'goalsHome' | 'goalsAway',
  metadata: ProviderValueMetadata,
): MetricResult<number> {
  const raw = (game as Record<string, unknown>)[field];
  const parsed = nonNegativeNumber(raw);
  if (parsed === null) {
    return unavailableMetric(
      `Game ${game.gameId} is missing provider field "${field}" as a finite non-negative number.`,
      metadata,
    );
  }
  return providerMetric(parsed, metadata);
}

function deriveDifferenceFromMetrics(
  goals: MetricResult<number>,
  xg: MetricResult<number>,
  metadata: ProviderValueMetadata,
  label: string,
): MetricResult<number> {
  if (goals.value === null) {
    return unavailableMetric(
      `${label} unavailable: ${goals.reason ?? 'goals are unavailable.'}`,
      metadata,
    );
  }
  if (xg.value === null) {
    return unavailableMetric(`${label} unavailable: ${xg.reason ?? 'xG is unavailable.'}`, metadata);
  }
  return derivedMetric(goals.value - xg.value, metadata);
}

export function deriveTeamGameLogFromGames(
  teamAbbrev: string,
  games: readonly ProviderGameRecord[],
  metadata: ProviderValueMetadata,
): MetricResult<TeamGameLogRow[]> {
  const matching = games
    .filter(
      (game) =>
        game.homeTeamAbbrev === teamAbbrev ||
        game.awayTeamAbbrev === teamAbbrev,
    )
    .sort((left, right) => left.gameId - right.gameId);

  if (matching.length === 0) {
    return unavailableMetric(`No game-log records are available for team ${teamAbbrev}.`, metadata);
  }

  const rows: TeamGameLogRow[] = matching.map((game) => {
    const isHome = game.homeTeamAbbrev === teamAbbrev;
    const opponentAbbrev = isHome
      ? (game.awayTeamAbbrev ?? null)
      : (game.homeTeamAbbrev ?? null);
    const xgHome = gameFieldMetric(game, 'xgHome', metadata);
    const xgAway = gameFieldMetric(game, 'xgAway', metadata);
    const goalsHome = gameFieldMetric(game, 'goalsHome', metadata);
    const goalsAway = gameFieldMetric(game, 'goalsAway', metadata);
    const xgFor = isHome ? xgHome : xgAway;
    const xgAgainst = isHome ? xgAway : xgHome;
    const goalsFor = isHome ? goalsHome : goalsAway;
    const goalsAgainst = isHome ? goalsAway : goalsHome;

    return {
      gameId: game.gameId,
      isHome,
      opponentAbbrev,
      xgFor,
      xgAgainst,
      goalsFor,
      goalsAgainst,
      goalsMinusXgFor: deriveDifferenceFromMetrics(
        goalsFor,
        xgFor,
        metadata,
        `Game ${game.gameId} goals minus xG for`,
      ),
      goalsMinusXgAgainst: deriveDifferenceFromMetrics(
        goalsAgainst,
        xgAgainst,
        metadata,
        `Game ${game.gameId} goals minus xG against`,
      ),
    };
  });

  return derivedMetric(rows, metadata);
}

export function deriveTeamGameLog(
  snapshot: ProviderSnapshot,
  teamAbbrev: string,
): MetricResult<TeamGameLogRow[]> {
  const metadata = snapshotMetadata(snapshot);
  if (!snapshot.capabilities.gameLog) {
    return unavailableMetric(
      `Provider ${snapshot.providerId} does not publish game logs (gameLog capability unavailable).`,
      metadata,
    );
  }
  return deriveTeamGameLogFromGames(teamAbbrev, snapshot.games, metadata);
}

/* Team analytics bundle --------------------------------------------------- */

export const TEAM_METRIC_KEYS = [
  'xgFor',
  'xgAgainst',
  'xgTotal',
  'xgShare',
  'xgForPer60',
  'xgAgainstPer60',
  'goalsFor',
  'goalsAgainst',
  'goalsMinusXgFor',
  'goalsMinusXgAgainst',
  'finishingPer60',
  'shootingPercentage',
  'attempts',
  'shotsOnGoal',
  'averageShotDistanceFeet',
  'highDangerAttempts',
] as const;

export type TeamMetricKey = (typeof TEAM_METRIC_KEYS)[number];
export type TeamMetrics = Record<TeamMetricKey, MetricResult<number>>;

export interface TeamAnalytics {
  metadata: ProviderValueMetadata;
  teamAbbrev: string;
  metrics: TeamMetrics;
  gameLog: MetricResult<TeamGameLogRow[]>;
  periodSplits: MetricResult<PeriodSplitRow[]>;
}

function emptyTeamMetrics(reason: string, metadata: ProviderValueMetadata): TeamMetrics {
  const unavailable = () => unavailableMetric<number>(reason, metadata);
  return {
    xgFor: unavailable(),
    xgAgainst: unavailable(),
    xgTotal: unavailable(),
    xgShare: unavailable(),
    xgForPer60: unavailable(),
    xgAgainstPer60: unavailable(),
    goalsFor: unavailable(),
    goalsAgainst: unavailable(),
    goalsMinusXgFor: unavailable(),
    goalsMinusXgAgainst: unavailable(),
    finishingPer60: unavailable(),
    shootingPercentage: unavailable(),
    attempts: unavailable(),
    shotsOnGoal: unavailable(),
    averageShotDistanceFeet: unavailable(),
    highDangerAttempts: unavailable(),
  };
}

function buildTeamMetrics(
  record: ProviderTeamRecord,
  shots: readonly Shot[],
  shotLevelCapable: boolean,
  metadata: ProviderValueMetadata,
): TeamMetrics {
  const recordMeta = modelMetadata(record);
  const xgFor = deriveTeamXgFor(record);
  const xgAgainst = deriveTeamXgAgainst(record);
  const xgTotal = deriveTeamXgTotal(record);
  const xgShare = deriveTeamXgShare(record);
  const xgForPer60 = deriveTeamXgForPer60(record);
  const xgAgainstPer60 = deriveTeamXgAgainstPer60(record);
  const goalsFor = providerFieldMetric(record, 'goalsFor', `Team ${record.teamAbbrev} goals for`, recordMeta);
  const goalsAgainst = providerFieldMetric(
    record,
    'goalsAgainst',
    `Team ${record.teamAbbrev} goals against`,
    recordMeta,
  );
  const goalsMinusXgFor = deriveTeamGoalsMinusXg(record, 'for');
  const goalsMinusXgAgainst = deriveTeamGoalsMinusXg(record, 'against');
  const finishingPer60 = deriveTeamFinishingPer60(record);

  const shotMetrics =
    shotLevelCapable && shots.length > 0 ? deriveShotMetrics(shots, recordMeta) : null;

  const attempts: MetricResult<number> =
    shotMetrics && shotMetrics.attempts.value !== null
      ? shotMetrics.attempts
      : (() => {
          const fallback = nonNegativeNumber(record.attempts);
          if (fallback !== null) {
            return providerMetric(fallback, recordMeta);
          }
          if (shotMetrics?.attempts.reason) {
            return shotMetrics.attempts;
          }
          return unavailableMetric<number>(
            shotLevelCapable
              ? `Provider field "attempts" is missing for team ${record.teamAbbrev} and no shot attempts are available.`
              : `Provider does not publish shot-level attempts and field "attempts" is missing for team ${record.teamAbbrev}.`,
            recordMeta,
          );
        })();

  const shotsOnGoal: MetricResult<number> =
    shotMetrics && shotMetrics.shotsOnGoal.value !== null
      ? shotMetrics.shotsOnGoal
      : (() => {
          const fallback = nonNegativeNumber(record.shotsOnGoal);
          if (fallback !== null) {
            return providerMetric(fallback, recordMeta);
          }
          if (shotMetrics?.shotsOnGoal.reason) {
            return shotMetrics.shotsOnGoal;
          }
          return unavailableMetric<number>(
            shotLevelCapable
              ? `Provider field "shotsOnGoal" is missing for team ${record.teamAbbrev} and shot-level shots on goal are unavailable.`
              : `Provider does not publish shot-level shots on goal and field "shotsOnGoal" is missing for team ${record.teamAbbrev}.`,
            recordMeta,
          );
        })();

  const shootingPercentage: MetricResult<number> =
    shotsOnGoal.value === null
      ? unavailableMetric(
          `Shooting percentage unavailable: shots on goal are unavailable (${shotsOnGoal.reason ?? 'missing'}).`,
          recordMeta,
        )
      : deriveShootingPercentage(record.goalsFor, shotsOnGoal.value, recordMeta, {
          goals: 'goalsFor',
          shotsOnGoal: 'shotsOnGoal',
        });

  const fallbackShotReason = shotLevelCapable
    ? `No shot attempt records are available for team ${record.teamAbbrev}.`
    : `Provider ${snapshotProviderIdFromMetadata(metadata)} does not publish shot-level data (shotLevel capability unavailable).`;

  return {
    xgFor,
    xgAgainst,
    xgTotal,
    xgShare,
    xgForPer60,
    xgAgainstPer60,
    goalsFor,
    goalsAgainst,
    goalsMinusXgFor,
    goalsMinusXgAgainst,
    finishingPer60,
    shootingPercentage,
    attempts,
    shotsOnGoal,
    averageShotDistanceFeet:
      shotMetrics?.averageShotDistanceFeet ?? unavailableMetric(fallbackShotReason, recordMeta),
    highDangerAttempts:
      shotMetrics?.highDangerAttempts ?? unavailableMetric(fallbackShotReason, recordMeta),
  };
}

function snapshotProviderIdFromMetadata(metadata: ProviderValueMetadata): string {
  return metadata.providerId;
}

export function deriveTeamAnalytics(
  snapshot: ProviderSnapshot,
  teamAbbrev: string,
): TeamAnalytics {
  const metadata = snapshotMetadata(snapshot);
  const normalizedAbbrev = teamAbbrev.trim().toUpperCase();

  if (!snapshot.capabilities.team) {
    const reason = `Provider ${snapshot.providerId} does not publish team data (team capability unavailable).`;
    return {
      metadata,
      teamAbbrev: normalizedAbbrev,
      metrics: emptyTeamMetrics(reason, metadata),
      gameLog: unavailableMetric(reason, metadata),
      periodSplits: unavailableMetric(reason, metadata),
    };
  }

  const record =
    snapshot.teams.find((team) => team.teamAbbrev === normalizedAbbrev) ?? null;
  if (!record) {
    const reason = `Provider ${snapshot.providerId} does not include a team record for ${normalizedAbbrev}.`;
    return {
      metadata,
      teamAbbrev: normalizedAbbrev,
      metrics: emptyTeamMetrics(reason, metadata),
      gameLog: unavailableMetric(reason, metadata),
      periodSplits: unavailableMetric(reason, metadata),
    };
  }

  const shots = snapshot.shots.filter((shot) => shot.teamAbbrev === normalizedAbbrev);
  return {
    metadata,
    teamAbbrev: normalizedAbbrev,
    metrics: buildTeamMetrics(record, shots, snapshot.capabilities.shotLevel, metadata),
    gameLog: deriveTeamGameLog(snapshot, normalizedAbbrev),
    periodSplits: deriveTeamPeriodSplits(snapshot, normalizedAbbrev),
  };
}

/* Skater analytics -------------------------------------------------------- */

export const SKATER_METRIC_KEYS = [
  'xg',
  'goals',
  'goalsMinusXg',
  'xgPer60',
  'finishingPer60',
  'shootingPercentage',
  'attempts',
  'shotsOnGoal',
  'averageShotDistanceFeet',
  'highDangerAttempts',
] as const;

export type SkaterMetricKey = (typeof SKATER_METRIC_KEYS)[number];
export type SkaterMetrics = Record<SkaterMetricKey, MetricResult<number>>;

export interface SkaterAnalytics {
  metadata: ProviderValueMetadata;
  playerId: number;
  metrics: SkaterMetrics;
}

function emptySkaterMetrics(reason: string, metadata: ProviderValueMetadata): SkaterMetrics {
  const unavailable = () => unavailableMetric<number>(reason, metadata);
  return {
    xg: unavailable(),
    goals: unavailable(),
    goalsMinusXg: unavailable(),
    xgPer60: unavailable(),
    finishingPer60: unavailable(),
    shootingPercentage: unavailable(),
    attempts: unavailable(),
    shotsOnGoal: unavailable(),
    averageShotDistanceFeet: unavailable(),
    highDangerAttempts: unavailable(),
  };
}

export function deriveSkaterAnalytics(
  snapshot: ProviderSnapshot,
  playerId: number,
): SkaterAnalytics {
  const metadata = snapshotMetadata(snapshot);
  if (!snapshot.capabilities.skater) {
    return {
      metadata,
      playerId,
      metrics: emptySkaterMetrics(
        `Provider ${snapshot.providerId} does not publish skater data (skater capability unavailable).`,
        metadata,
      ),
    };
  }

  const record = snapshot.skaters.find((skater) => skater.playerId === playerId) ?? null;
  if (!record) {
    return {
      metadata,
      playerId,
      metrics: emptySkaterMetrics(
        `Provider ${snapshot.providerId} does not include a skater record for player ${playerId}.`,
        metadata,
      ),
    };
  }

  const recordMeta = modelMetadata(record);
  const shots = snapshot.shots.filter((shot) => shot.playerId === playerId);
  const shotMetrics =
    snapshot.capabilities.shotLevel && shots.length > 0
      ? deriveShotMetrics(shots, recordMeta)
      : null;

  const xg = providerFieldMetric(record, 'xg', `Player ${playerId} xG`, recordMeta);
  const goals = providerFieldMetric(record, 'goals', `Player ${playerId} goals`, recordMeta);
  const goalsMinusXg = deriveGoalsMinusXg(record.goals, record.xg, recordMeta, {
    goals: 'goals',
    xg: 'xg',
  });
  const xgPer60 = deriveRatePer60(record.xg, record.toiSeconds, recordMeta, `Player ${playerId} xG`);
  const finishingPer60 = deriveFinishingPer60(
    record.goals,
    record.xg,
    record.toiSeconds,
    recordMeta,
    { goals: 'goals', xg: 'xg' },
  );

  const attempts: MetricResult<number> =
    shotMetrics && shotMetrics.attempts.value !== null
      ? shotMetrics.attempts
      : (() => {
          const fallback = nonNegativeNumber(record.attempts);
          if (fallback !== null) {
            return providerMetric(fallback, recordMeta);
          }
          if (shotMetrics?.attempts.reason) {
            return shotMetrics.attempts;
          }
          return unavailableMetric<number>(
            snapshot.capabilities.shotLevel
              ? `Provider field "attempts" is missing for player ${playerId} and no shot attempts are available.`
              : `Provider does not publish shot-level attempts and field "attempts" is missing for player ${playerId}.`,
            recordMeta,
          );
        })();

  const shotsOnGoal: MetricResult<number> =
    shotMetrics && shotMetrics.shotsOnGoal.value !== null
      ? shotMetrics.shotsOnGoal
      : (() => {
          const fallback = nonNegativeNumber(record.shotsOnGoal);
          if (fallback !== null) {
            return providerMetric(fallback, recordMeta);
          }
          if (shotMetrics?.shotsOnGoal.reason) {
            return shotMetrics.shotsOnGoal;
          }
          return unavailableMetric<number>(
            snapshot.capabilities.shotLevel
              ? `Provider field "shotsOnGoal" is missing for player ${playerId} and shot-level shots on goal are unavailable.`
              : `Provider does not publish shot-level shots on goal and field "shotsOnGoal" is missing for player ${playerId}.`,
            recordMeta,
          );
        })();

  const shootingPercentage: MetricResult<number> =
    shotsOnGoal.value === null
      ? unavailableMetric(
          `Shooting percentage unavailable: shots on goal are unavailable (${shotsOnGoal.reason ?? 'missing'}).`,
          recordMeta,
        )
      : deriveShootingPercentage(record.goals, shotsOnGoal.value, recordMeta, {
          goals: 'goals',
          shotsOnGoal: 'shotsOnGoal',
        });

  const fallbackShotReason = snapshot.capabilities.shotLevel
    ? `No shot attempt records are available for player ${playerId}.`
    : `Provider ${snapshot.providerId} does not publish shot-level data (shotLevel capability unavailable).`;

  return {
    metadata,
    playerId,
    metrics: {
      xg,
      goals,
      goalsMinusXg,
      xgPer60,
      finishingPer60,
      shootingPercentage,
      attempts,
      shotsOnGoal,
      averageShotDistanceFeet:
        shotMetrics?.averageShotDistanceFeet ??
        unavailableMetric(fallbackShotReason, recordMeta),
      highDangerAttempts:
        shotMetrics?.highDangerAttempts ?? unavailableMetric(fallbackShotReason, recordMeta),
    },
  };
}

/* Goalie GSAx ------------------------------------------------------------- */

function publishedGsaxField(
  record: ProviderPlayerRecord,
  metadata: ProviderValueMetadata,
): MetricResult<number> | null {
  for (const field of GOALIE_GSAX_PUBLISHED_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(record, field)) {
      continue;
    }
    const raw = (record as Record<string, unknown>)[field];
    if (raw === undefined || raw === null) {
      continue;
    }
    const parsed = checkFinite(raw, `Provider field "${field}"`);
    if (!parsed.ok) {
      return unavailableMetric(`Goalie GSAx unavailable: ${parsed.reason}`, metadata);
    }
    return providerMetric(parsed.value, metadata);
  }
  return null;
}

export function deriveGoalieGsax(
  snapshot: ProviderSnapshot,
  playerId: number,
): MetricResult<number> {
  const metadata = snapshotMetadata(snapshot);
  if (!snapshot.capabilities.goalie) {
    return unavailableMetric(
      `Provider ${snapshot.providerId} does not publish goalie records (goalie capability unavailable).`,
      metadata,
    );
  }

  const record = snapshot.goalies.find((goalie) => goalie.playerId === playerId) ?? null;
  if (!record) {
    return unavailableMetric(
      `Provider ${snapshot.providerId} does not include a goalie record for player ${playerId}.`,
      metadata,
    );
  }

  const published = publishedGsaxField(record, metadata);
  if (published) {
    return published;
  }

  if (!snapshot.capabilities.shotLevel) {
    return unavailableMetric(
      `Provider ${snapshot.providerId} publishes neither a GSAx/GSAA field nor shot-level xG; goalie GSAx unavailable.`,
      metadata,
    );
  }

  const goalieShots = snapshot.shots.filter((shot) => shot.goalieId === playerId);
  if (goalieShots.length === 0) {
    return unavailableMetric(
      `Missing goalie context: no shot-level records identify goalie ${playerId}; goalie GSAx unavailable.`,
      metadata,
    );
  }

  let xgAllowed = 0;
  let goalsAllowed = 0;
  let inNetShots = 0;

  for (const shot of goalieShots) {
    if (typeof shot.goalieInNet !== 'boolean') {
      return unavailableMetric(
        `Missing goalie-in-net context for shot in game ${shot.gameId}; goalie GSAx unavailable.`,
        metadata,
      );
    }
    if (!shot.goalieInNet) {
      continue;
    }
    const xg = nonNegativeNumber(shot.xg);
    if (xg === null) {
      return unavailableMetric(
        `Shot in game ${shot.gameId} has an invalid xG value; goalie GSAx unavailable.`,
        metadata,
      );
    }
    if (typeof shot.goal !== 'boolean') {
      return unavailableMetric(
        `Shot in game ${shot.gameId} is missing a boolean "goal" outcome; goalie GSAx unavailable.`,
        metadata,
      );
    }
    xgAllowed += xg;
    goalsAllowed += shot.goal ? 1 : 0;
    inNetShots += 1;
  }

  if (inNetShots === 0) {
    return unavailableMetric(
      `No shot-level xG with goalie-in-net context exists for goalie ${playerId}; goalie GSAx unavailable.`,
      metadata,
    );
  }

  return derivedMetric(xgAllowed - goalsAllowed, metadata);
}

/* League averages --------------------------------------------------------- */

export const LEAGUE_AVERAGE_METRIC_KEYS = [
  'xgFor',
  'xgAgainst',
  'xgTotal',
  'xgShare',
  'xgForPer60',
  'xgAgainstPer60',
  'goalsMinusXgFor',
  'goalsMinusXgAgainst',
  'finishingPer60',
  'shootingPercentage',
  'attempts',
  'shotsOnGoal',
  'averageShotDistanceFeet',
  'highDangerAttempts',
] as const;

export type LeagueAverageMetricKey = (typeof LEAGUE_AVERAGE_METRIC_KEYS)[number];

export interface LeagueAverageDenominator {
  covered: number;
  expected: number;
  complete: boolean;
  coveredTeamAbbrevs: string[];
  missingTeamAbbrevs: string[] | null;
}

export interface LeagueAverageMetric extends MetricResult<number> {
  denominator: LeagueAverageDenominator;
}

export interface LeagueCoverage {
  expected: number;
  covered: number;
  complete: boolean;
  coveredTeamAbbrevs: string[];
  missingTeamAbbrevs: string[] | null;
}

export interface LeagueAverages {
  metadata: ProviderValueMetadata;
  coverage: LeagueCoverage;
  metrics: Record<LeagueAverageMetricKey, LeagueAverageMetric>;
}

export interface LeagueAveragesOptions {
  /**
   * Optional full league team list (normally all 32 teams). When omitted,
   * expected coverage is the 32-team league count and missing team names are
   * not guessed.
   */
  expectedTeamAbbrevs?: readonly string[];
}

function normalizeTeamList(teamAbbrevs: readonly string[] | undefined): string[] | null {
  if (!teamAbbrevs) {
    return null;
  }
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const abbrev of teamAbbrevs) {
    const value = abbrev.trim().toUpperCase();
    if (!value || seen.has(value)) {
      continue;
    }
    seen.add(value);
    normalized.push(value);
  }
  return normalized;
}

export function deriveLeagueAverages(
  snapshot: ProviderSnapshot,
  options: LeagueAveragesOptions = {},
): LeagueAverages {
  const metadata = snapshotMetadata(snapshot);
  const expectedList = normalizeTeamList(options.expectedTeamAbbrevs);
  const expected = expectedList?.length ?? EXPECTED_LEAGUE_TEAM_COUNT;
  const teamByAbbrev = new Map<string, ProviderTeamRecord>();
  for (const record of snapshot.teams) {
    if (!teamByAbbrev.has(record.teamAbbrev)) {
      teamByAbbrev.set(record.teamAbbrev, record);
    }
  }
  const scopeAbbrevs = expectedList ?? [...teamByAbbrev.keys()];
  const coveredTeamRecords = scopeAbbrevs.filter((abbrev) => teamByAbbrev.has(abbrev));
  const overallCoverage: LeagueCoverage = {
    expected,
    covered: coveredTeamRecords.length,
    complete: coveredTeamRecords.length === expected,
    coveredTeamAbbrevs: coveredTeamRecords,
    missingTeamAbbrevs: expectedList
      ? expectedList.filter((abbrev) => !teamByAbbrev.has(abbrev))
      : null,
  };

  const teamMetricsByAbbrev = new Map<string, TeamMetrics>();
  for (const abbrev of coveredTeamRecords) {
    const record = teamByAbbrev.get(abbrev) as ProviderTeamRecord;
    const shots = snapshot.shots.filter((shot) => shot.teamAbbrev === abbrev);
    teamMetricsByAbbrev.set(
      abbrev,
      buildTeamMetrics(record, shots, snapshot.capabilities.shotLevel, metadata),
    );
  }

  if (!snapshot.capabilities.team) {
    const reason = `Provider ${snapshot.providerId} does not publish team data (team capability unavailable).`;
    const unavailableLeagueMetric = (): LeagueAverageMetric => ({
      ...unavailableMetric<number>(reason, metadata),
      denominator: {
        covered: 0,
        expected,
        complete: false,
        coveredTeamAbbrevs: [],
        missingTeamAbbrevs: expectedList ? [...expectedList] : null,
      },
    });
    const metrics = Object.fromEntries(
      LEAGUE_AVERAGE_METRIC_KEYS.map((key) => [key, unavailableLeagueMetric()]),
    ) as Record<LeagueAverageMetricKey, LeagueAverageMetric>;
    return { metadata, coverage: overallCoverage, metrics };
  }

  const buildLeagueMetric = (key: LeagueAverageMetricKey): LeagueAverageMetric => {
    const coveredEntries: Array<{ abbrev: string; value: number }> = [];
    for (const abbrev of coveredTeamRecords) {
      const result = teamMetricsByAbbrev.get(abbrev)?.[key];
      if (result && result.value !== null) {
        coveredEntries.push({ abbrev, value: result.value });
      }
    }
    const coveredAbbrevs = coveredEntries.map((entry) => entry.abbrev);
    const coveredSet = new Set(coveredAbbrevs);
    const denominator: LeagueAverageDenominator = {
      covered: coveredEntries.length,
      expected,
      complete: coveredEntries.length === expected,
      coveredTeamAbbrevs: coveredAbbrevs,
      missingTeamAbbrevs: expectedList
        ? expectedList.filter((abbrev) => !coveredSet.has(abbrev))
        : null,
    };

    if (coveredEntries.length === 0) {
      return {
        ...unavailableMetric<number>(
          `League average for ${key} unavailable: 0 of ${expected} teams have a value.`,
          metadata,
        ),
        denominator,
      };
    }

    const sum = coveredEntries.reduce((total, entry) => total + entry.value, 0);
    const value = sum / coveredEntries.length;
    const reason = denominator.complete
      ? null
      : `Averaged over ${denominator.covered} of ${denominator.expected} teams with available values${
          denominator.missingTeamAbbrevs && denominator.missingTeamAbbrevs.length > 0
            ? `; missing: ${denominator.missingTeamAbbrevs.join(', ')}`
            : ''
        }.`;

    return {
      value,
      provenance: 'derived',
      reason,
      metadata: modelMetadata(metadata),
      denominator,
    };
  };

  const metrics = Object.fromEntries(
    LEAGUE_AVERAGE_METRIC_KEYS.map((key) => [key, buildLeagueMetric(key)]),
  ) as Record<LeagueAverageMetricKey, LeagueAverageMetric>;

  return { metadata, coverage: overallCoverage, metrics };
}

/* User-facing formula reference ------------------------------------------ */

export interface DerivedFormula {
  key: string;
  metric: string;
  formula: string;
  provenance: readonly Provenance[];
  assumptions: string;
}

export const DERIVED_FORMULAS: readonly DerivedFormula[] = [
  {
    key: 'xg-for-against',
    metric: 'xG for / xG against',
    formula: 'Provider-published xG values passed through unchanged.',
    provenance: ['provider'],
    assumptions:
      'Read from the active provider snapshot only. Missing or invalid fields are unavailable, never zero.',
  },
  {
    key: 'xg-total',
    metric: 'xG total',
    formula: 'xG for + xG against',
    provenance: ['derived'],
    assumptions: 'Requires both provider-published xG values.',
  },
  {
    key: 'xg-share',
    metric: 'xG share',
    formula: 'xG for ÷ (xG for + xG against)',
    provenance: ['derived'],
    assumptions: 'Unavailable when either side is missing or the combined total is zero.',
  },
  {
    key: 'xg-per-60',
    metric: 'xG per 60',
    formula: 'xG ÷ (toiSeconds ÷ 3600)',
    provenance: ['derived'],
    assumptions: 'Unavailable when time on ice is missing or zero.',
  },
  {
    key: 'goals-minus-xg',
    metric: 'Goals minus xG',
    formula: 'goals − xG',
    provenance: ['derived'],
    assumptions:
      'Negative values are allowed. Missing goals or xG makes the result unavailable.',
  },
  {
    key: 'finishing-per-60',
    metric: 'Finishing per 60',
    formula: '(goals − xG) ÷ (toiSeconds ÷ 3600)',
    provenance: ['derived'],
    assumptions: 'Unavailable when goals, xG, or time on ice is missing, and when TOI is zero.',
  },
  {
    key: 'shooting-percentage',
    metric: 'Shooting percentage',
    formula: 'goals ÷ shots on goal',
    provenance: ['derived'],
    assumptions:
      'Displayed as a percentage of the ratio. Unavailable when shots on goal is missing or zero.',
  },
  {
    key: 'attempts',
    metric: 'Attempts',
    formula: 'Count of normalized shot-attempt records',
    provenance: ['derived', 'provider'],
    assumptions:
      'Counted from shot-level records when available; otherwise a provider-published attempts field is shown as provider provenance.',
  },
  {
    key: 'shots-on-goal',
    metric: 'Shots on goal',
    formula: 'Count of shot attempts with onGoal = true',
    provenance: ['derived', 'provider'],
    assumptions:
      'Requires an onGoal indicator on every shot attempt; otherwise unavailable. Falls back to a provider-published shotsOnGoal field with provider provenance.',
  },
  {
    key: 'average-shot-distance',
    metric: 'Average shot distance',
    formula: 'mean(distanceFeet) across shot attempts',
    provenance: ['derived'],
    assumptions:
      'Requires a finite non-negative distanceFeet on every shot attempt; missing distances make the average unavailable.',
  },
  {
    key: 'high-danger-attempts',
    metric: 'High-danger attempts',
    formula: `count(distanceFeet ≤ ${HIGH_DANGER_DISTANCE_FEET}) across shot attempts`,
    provenance: ['derived'],
    assumptions: `DataDeke distance rule: ${HIGH_DANGER_DISTANCE_FEET} feet or closer (inclusive). This is a transparent distance proxy, not a provider's arena or zone classification.`,
  },
  {
    key: 'period-splits',
    metric: 'Period splits',
    formula: 'Group shot attempts by period; sum xG, count goals, attempts, and shots on goal',
    provenance: ['derived'],
    assumptions:
      'Requires periodSplits and shotLevel Capabilities plus a period, xG, onGoal, and goal value on every shot attempt.',
  },
  {
    key: 'game-log',
    metric: 'Game-log values',
    formula: 'Per game: provider xG and goals, plus goals − xG',
    provenance: ['provider', 'derived'],
    assumptions:
      'Partial game logs keep rows visible, with missing fields marked unavailable. Missing values are never interpolated.',
  },
  {
    key: 'league-averages',
    metric: 'League averages',
    formula: 'sum(team values) ÷ covered teams',
    provenance: ['derived'],
    assumptions:
      'Uses all 32 teams when coverage is complete; otherwise averages the covered teams and discloses the denominator (covered, expected, complete, missing teams).',
  },
  {
    key: 'goalie-gsax',
    metric: 'Goalie GSAx',
    formula: `Provider-published gsax / goalsSavedAboveExpected / gsaa, or ${GOALIE_GSAX_SHOT_FORMULA}`,
    provenance: ['provider', 'derived'],
    assumptions:
      'Shot-level derivation requires shotLevel and goalie Capabilities plus goalieId, goalieInNet, xG, and goal on every relevant shot. Missing goalie context is unavailable, never zero.',
  },
];
