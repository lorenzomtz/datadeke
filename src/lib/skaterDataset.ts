import type {
  Player,
  PlayerRef,
  ProviderPlayerRecord,
  ProviderSnapshot,
  ProviderValueMetadata,
} from '../types/data';
import {
  derivedMetric,
  nonNegativeNumber,
  snapshotMetadata,
  unavailableMetric,
  type MetricResult,
} from './derivedAnalytics';

export const ALL_LEAGUE_MIN_GAMES_PLAYED = 10;

export interface SkaterOfficialStats {
  gamesPlayed: number | null;
  goals: number | null;
  assists: number | null;
  points: number | null;
  shotsOnGoal: number | null;
  shootingPct: number | null;
  avgTimeOnIceSeconds: number | null;
}

export function createEmptySkaterOfficialStats(): SkaterOfficialStats {
  return {
    gamesPlayed: null,
    goals: null,
    assists: null,
    points: null,
    shotsOnGoal: null,
    shootingPct: null,
    avgTimeOnIceSeconds: null,
  };
}

export function parseSkaterOfficialStats(
  seasonStats: Player['seasonStats'] | null | undefined,
): SkaterOfficialStats {
  if (!seasonStats || !('avgTimeOnIcePerGame' in seasonStats)) {
    return createEmptySkaterOfficialStats();
  }
  const stats = seasonStats as unknown as Record<string, unknown>;
  return {
    gamesPlayed: nonNegativeNumber(stats.gamesPlayed),
    goals: nonNegativeNumber(stats.goals),
    assists: nonNegativeNumber(stats.assists),
    points: nonNegativeNumber(stats.points),
    shotsOnGoal: nonNegativeNumber(stats.shots),
    shootingPct: nonNegativeNumber(stats.shootingPctg),
    avgTimeOnIceSeconds: nonNegativeNumber(stats.avgTimeOnIcePerGame),
  };
}

export type SkaterPositionGroup = 'forward' | 'defense';

export interface SkaterDatasetRow {
  playerId: number;
  name: string;
  teamAbbrev: string;
  sweaterNumber: number | null;
  positionCode: string | null;
  positionGroup: SkaterPositionGroup;
  headshotUrl: string | null;
  gamesPlayed: number | null;
  goals: number | null;
  assists: number | null;
  points: number | null;
  xg: number | null;
  goalsMinusXg: number | null;
  xgPer60: number | null;
  finishingPer60: number | null;
  toiSeconds: number | null;
  attempts: number | null;
  shotsOnGoal: number | null;
  shootingPct: number | null;
}

export interface SkaterDatasetData {
  metadata: ProviderValueMetadata;
  rows: SkaterDatasetRow[];
  teamCount: number;
  minimumGamesPlayed: number | null;
  excludedByMinimumGamesPlayed: number;
  excludedMissingXgCount: number;
  excludedMissingToiCount: number;
}

export type SkaterScope = 'selected' | 'all';

export interface SkaterDatasetOptions {
  scope: SkaterScope;
  selectedTeamAbbrev?: string | null;
  minGamesPlayed?: number;
}

export function normalizeSkaterTeamAbbrev(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function numericField(record: ProviderPlayerRecord | undefined, field: string): number | null {
  if (!record) {
    return null;
  }
  return nonNegativeNumber((record as Record<string, unknown>)[field]);
}

function resolveToiSeconds(
  record: ProviderPlayerRecord | undefined,
  official: SkaterOfficialStats,
  gamesPlayed: number | null,
): number | null {
  if (
    official.avgTimeOnIceSeconds !== null &&
    gamesPlayed !== null &&
    gamesPlayed > 0
  ) {
    return official.avgTimeOnIceSeconds * gamesPlayed;
  }
  return numericField(record, 'toiSeconds');
}

function buildRow(
  player: PlayerRef,
  record: ProviderPlayerRecord | undefined,
  official: SkaterOfficialStats,
): SkaterDatasetRow {
  const gamesPlayed =
    official.gamesPlayed ?? numericField(record, 'gamesPlayed');
  const goals = official.goals ?? numericField(record, 'goals');
  const assists = official.assists ?? numericField(record, 'assists');
  const points =
    official.points ??
    numericField(record, 'points') ??
    (goals !== null && assists !== null ? goals + assists : null);
  const xg = numericField(record, 'xg');
  const toiSeconds = resolveToiSeconds(record, official, gamesPlayed);
  const shotsOnGoal =
    official.shotsOnGoal ?? numericField(record, 'shotsOnGoal');
  const shootingPct =
    official.shootingPct ??
    (goals !== null && shotsOnGoal !== null && shotsOnGoal > 0
      ? goals / shotsOnGoal
      : null);
  const goalsMinusXg = goals !== null && xg !== null ? goals - xg : null;
  const toiHours =
    toiSeconds !== null && toiSeconds > 0 ? toiSeconds / 3600 : null;
  const xgPer60 = xg !== null && toiHours !== null ? xg / toiHours : null;
  const finishingPer60 =
    goalsMinusXg !== null && toiHours !== null
      ? goalsMinusXg / toiHours
      : null;

  return {
    playerId: player.playerId,
    name: player.name,
    teamAbbrev: normalizeSkaterTeamAbbrev(player.teamAbbrev) || 'UNK',
    sweaterNumber: player.sweaterNumber,
    positionCode: player.positionCode,
    positionGroup: player.positionGroup === 'defense' ? 'defense' : 'forward',
    headshotUrl: player.headshotUrl,
    gamesPlayed,
    goals,
    assists,
    points,
    xg,
    goalsMinusXg,
    xgPer60,
    finishingPer60,
    toiSeconds,
    attempts: numericField(record, 'attempts'),
    shotsOnGoal,
    shootingPct,
  };
}

export function buildSkaterPlayerRow(
  snapshot: ProviderSnapshot,
  player: PlayerRef,
  officialStats: SkaterOfficialStats | null | undefined,
): SkaterDatasetRow | null {
  if (!snapshot.capabilities.skater || player.positionGroup === 'goalie') {
    return null;
  }
  const record = snapshot.skaters.find(
    (entry) => entry.playerId === player.playerId,
  );
  return buildRow(
    player,
    record,
    officialStats ?? createEmptySkaterOfficialStats(),
  );
}

function compareDefaultPlayerRows(
  left: SkaterDatasetRow,
  right: SkaterDatasetRow,
): number {
  if (left.points === null && right.points !== null) {
    return 1;
  }
  if (left.points !== null && right.points === null) {
    return -1;
  }
  if (left.points !== null && right.points !== null && left.points !== right.points) {
    return right.points - left.points;
  }
  if (left.goals !== null && right.goals !== null && left.goals !== right.goals) {
    return right.goals - left.goals;
  }
  if (left.goals === null && right.goals !== null) {
    return 1;
  }
  if (left.goals !== null && right.goals === null) {
    return -1;
  }
  return (
    left.name.localeCompare(right.name) ||
    left.teamAbbrev.localeCompare(right.teamAbbrev) ||
    left.playerId - right.playerId
  );
}

export function chooseDefaultSkaterRow(
  rows: readonly SkaterDatasetRow[],
): SkaterDatasetRow | null {
  if (rows.length === 0) {
    return null;
  }
  return [...rows].sort(compareDefaultPlayerRows)[0] ?? null;
}

export function buildSkaterDataset(
  snapshot: ProviderSnapshot,
  players: readonly PlayerRef[] | null | undefined,
  officialStatsByPlayer: ReadonlyMap<number, SkaterOfficialStats> | null | undefined,
  options: SkaterDatasetOptions,
): MetricResult<SkaterDatasetData> {
  const metadata = snapshotMetadata(snapshot);
  if (!snapshot.capabilities.skater) {
    return unavailableMetric<SkaterDatasetData>(
      `Provider ${snapshot.providerId} does not publish skater data (skater capability unavailable).`,
      metadata,
    );
  }

  const providerByPlayer = new Map<number, ProviderPlayerRecord>();
  for (const record of snapshot.skaters) {
    if (
      typeof record.playerId === 'number' &&
      Number.isInteger(record.playerId) &&
      record.playerId > 0 &&
      !providerByPlayer.has(record.playerId)
    ) {
      providerByPlayer.set(record.playerId, record);
    }
  }

  const selectedTeam = normalizeSkaterTeamAbbrev(options.selectedTeamAbbrev);
  const allLeague = options.scope === 'all';
  const minGamesPlayed = allLeague
    ? options.minGamesPlayed ?? ALL_LEAGUE_MIN_GAMES_PLAYED
    : null;
  let excludedByMinimumGamesPlayed = 0;
  let excludedMissingXgCount = 0;
  let excludedMissingToiCount = 0;
  const rows: SkaterDatasetRow[] = [];

  for (const player of players ?? []) {
    if (player.positionGroup === 'goalie') {
      continue;
    }
    const teamAbbrev = normalizeSkaterTeamAbbrev(player.teamAbbrev);
    if (!allLeague && teamAbbrev !== selectedTeam) {
      continue;
    }
    const record = providerByPlayer.get(player.playerId);
    const official =
      officialStatsByPlayer?.get(player.playerId) ??
      createEmptySkaterOfficialStats();
    const row = buildRow(player, record, official);
    if (
      minGamesPlayed !== null &&
      (row.gamesPlayed === null || row.gamesPlayed < minGamesPlayed)
    ) {
      excludedByMinimumGamesPlayed += 1;
      continue;
    }
    if (row.xg === null) {
      excludedMissingXgCount += 1;
    } else if (row.toiSeconds === null || row.toiSeconds <= 0) {
      excludedMissingToiCount += 1;
    }
    rows.push(row);
  }

  rows.sort(
    (left, right) =>
      left.name.localeCompare(right.name) ||
      left.teamAbbrev.localeCompare(right.teamAbbrev) ||
      left.playerId - right.playerId,
  );
  const teamCount = new Set(rows.map((row) => row.teamAbbrev)).size;

  return derivedMetric<SkaterDatasetData>(
    {
      metadata,
      rows,
      teamCount,
      minimumGamesPlayed: minGamesPlayed,
      excludedByMinimumGamesPlayed,
      excludedMissingXgCount,
      excludedMissingToiCount,
    },
    metadata,
  );
}
