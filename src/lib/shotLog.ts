import type { PlayerRef, Shot } from '../types/data';
import { nonNegativeNumber } from './derivedAnalytics';
import { EMPTY_VALUE, formatDecimal, formatInteger } from './numberFormat';
import {
  formatShotClock,
  formatShotDistance,
  formatShotSituation,
  formatShotType,
  resolveShotOutcome,
  type ShotOutcome,
} from './shotMap';
import { resolveShotShooterIdentity } from './shotIdentity';

export const SHOT_LOG_LIMIT = 8;

export type ShotLogResult = ShotOutcome;

export const SHOT_LOG_RESULT_LABELS: Record<ShotLogResult, string> = {
  goal: 'Goal',
  'shot-on-goal': 'On goal',
  miss: 'Missed',
  blocked: 'Blocked',
};

export interface ShotLogRow {
  id: string;
  shotId: number | null;
  gameId: number;
  index: number;
  playerId: number | null;
  shooterName: string;
  teamAbbrev: string;
  positionCode: string | null;
  periodLabel: string;
  situationLabel: string;
  shotTypeLabel: string;
  distanceLabel: string;
  xg: number | null;
  xgLabel: string;
  result: ShotLogResult;
  resultLabel: string;
  emptyNet: boolean;
}

export interface ShotLogData {
  rows: ShotLogRow[];
  shownCount: number;
  eligibleCount: number;
  totalAttempts: number;
  excludedEmptyNetCount: number;
  emptyNetOnly: boolean;
}

export interface ShotLogOptions {
  players?: readonly PlayerRef[] | null;
  limit?: number;
}

export function formatShotLogPeriod(
  period: number | null | undefined,
  timeSeconds: number | null | undefined,
): string {
  return formatShotClock(period, timeSeconds).replace(/ elapsed$/, '');
}

export function formatShotLogXg(xg: number | null): string {
  return xg === null ? EMPTY_VALUE : formatDecimal(xg, 3);
}

export function formatShotLogEmptyNetNote(excludedEmptyNetCount: number): string | null {
  if (!Number.isFinite(excludedEmptyNetCount) || excludedEmptyNetCount <= 0) {
    return null;
  }
  const count = Math.floor(excludedEmptyNetCount);
  return `${formatInteger(count)} empty-net ${
    count === 1 ? 'attempt' : 'attempts'
  } excluded from the ranking.`;
}

interface PendingShotRow {
  index: number;
  shot: Shot;
  xg: number | null;
}

function buildRow(
  pending: PendingShotRow,
  playersById: ReadonlyMap<number, PlayerRef>,
): ShotLogRow {
  const { index, shot, xg } = pending;
  const identity = resolveShotShooterIdentity(shot, playersById);
  const result = resolveShotOutcome(shot);
  const gameId = Number.isFinite(shot.gameId) ? shot.gameId : 0;
  const shotId =
    typeof shot.shotId === 'number' && Number.isInteger(shot.shotId)
      ? shot.shotId
      : null;

  return {
    id: `${gameId}:${shotId ?? `idx-${index}`}:${index}`,
    shotId,
    gameId,
    index,
    playerId: identity.playerId,
    shooterName: identity.name,
    teamAbbrev: identity.teamAbbrev,
    positionCode: identity.positionCode,
    periodLabel: formatShotLogPeriod(shot.period, shot.timeSeconds),
    situationLabel: formatShotSituation(shot.situation),
    shotTypeLabel: formatShotType(shot.shotType),
    distanceLabel: formatShotDistance(shot.distanceFeet, shot.shotDistance),
    xg,
    xgLabel: formatShotLogXg(xg),
    result,
    resultLabel: SHOT_LOG_RESULT_LABELS[result],
    emptyNet: shot.emptyNet === true,
  };
}

function comparePendingShots(left: PendingShotRow, right: PendingShotRow): number {
  if (left.xg === null && right.xg !== null) {
    return 1;
  }
  if (left.xg !== null && right.xg === null) {
    return -1;
  }
  if (left.xg !== null && right.xg !== null && left.xg !== right.xg) {
    return right.xg - left.xg;
  }
  return left.index - right.index;
}

export function buildShotLog(
  shots: readonly Shot[],
  options: ShotLogOptions = {},
): ShotLogData {
  const limit =
    typeof options.limit === 'number' &&
    Number.isInteger(options.limit) &&
    options.limit > 0
      ? options.limit
      : SHOT_LOG_LIMIT;
  const emptyNetCount = shots.filter((shot) => shot.emptyNet === true).length;
  const hasNonEmptyNet = shots.some((shot) => shot.emptyNet !== true);
  const excludedEmptyNetCount = hasNonEmptyNet ? emptyNetCount : 0;
  const emptyNetOnly = shots.length > 0 && emptyNetCount === shots.length;
  const pool = hasNonEmptyNet
    ? shots.filter((shot) => shot.emptyNet !== true)
    : [...shots];
  const playersById = new Map(
    (options.players ?? []).map((player) => [player.playerId, player] as const),
  );
  const pending: PendingShotRow[] = pool.map((shot, index) => ({
    index,
    shot,
    xg: nonNegativeNumber(shot.xg),
  }));
  pending.sort(comparePendingShots);
  const rows = pending
    .slice(0, limit)
    .map((entry) => buildRow(entry, playersById));

  return {
    rows,
    shownCount: rows.length,
    eligibleCount: pool.length,
    totalAttempts: shots.length,
    excludedEmptyNetCount,
    emptyNetOnly,
  };
}
