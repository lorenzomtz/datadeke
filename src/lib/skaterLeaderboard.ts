import { scaleLinear } from 'd3-scale';
import type { SkaterDatasetRow } from './skaterDataset';

export const LEADERBOARD_SORT_KEYS = [
  'player',
  'position',
  'gamesPlayed',
  'goals',
  'assists',
  'points',
  'xg',
  'goalsMinusXg',
  'xgPer60',
  'shotsOnGoal',
  'shootingPct',
] as const;

export type LeaderboardSortKey = (typeof LEADERBOARD_SORT_KEYS)[number];
export type LeaderboardSortDirection = 'ascending' | 'descending';

export interface LeaderboardSort {
  key: LeaderboardSortKey;
  direction: LeaderboardSortDirection;
}

export const LEADERBOARD_DEFAULT_SORT: LeaderboardSort = {
  key: 'goalsMinusXg',
  direction: 'descending',
};

export type LeaderboardBarSide = 'positive' | 'negative' | 'neutral';

export interface LeaderboardBar {
  side: LeaderboardBarSide;
  leftPct: number;
  widthPct: number;
}

export interface LeaderboardRow extends SkaterDatasetRow {
  bar: LeaderboardBar;
}

export interface LeaderboardData {
  rows: LeaderboardRow[];
  totalCount: number;
  filteredCount: number;
  maxAbsGoalsMinusXg: number;
}

export interface LeaderboardOptions {
  query?: string;
  sort?: LeaderboardSort;
}

const TEXT_SORT_KEYS = new Set<LeaderboardSortKey>(['player', 'position']);

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isTextLeaderboardSortKey(key: LeaderboardSortKey): boolean {
  return TEXT_SORT_KEYS.has(key);
}

export function nextLeaderboardSort(
  current: LeaderboardSort,
  key: LeaderboardSortKey,
): LeaderboardSort {
  if (current.key === key) {
    return {
      key,
      direction: current.direction === 'descending' ? 'ascending' : 'descending',
    };
  }
  return {
    key,
    direction: isTextLeaderboardSortKey(key) ? 'ascending' : 'descending',
  };
}

function sortValue(
  row: SkaterDatasetRow,
  key: LeaderboardSortKey,
): string | number | null {
  if (key === 'player') {
    return row.name;
  }
  if (key === 'position') {
    return row.positionCode ?? '';
  }
  return row[key];
}

function tieBreak(left: SkaterDatasetRow, right: SkaterDatasetRow): number {
  return (
    left.name.localeCompare(right.name) ||
    left.playerId - right.playerId
  );
}

export function sortLeaderboardRows(
  rows: readonly SkaterDatasetRow[],
  sort: LeaderboardSort = LEADERBOARD_DEFAULT_SORT,
): SkaterDatasetRow[] {
  return [...rows].sort((left, right) => {
    const leftValue = sortValue(left, sort.key);
    const rightValue = sortValue(right, sort.key);
    if (leftValue === null && rightValue !== null) {
      return 1;
    }
    if (leftValue !== null && rightValue === null) {
      return -1;
    }
    let primary = 0;
    if (leftValue !== null && rightValue !== null) {
      if (typeof leftValue === 'string' || typeof rightValue === 'string') {
        primary = String(leftValue).localeCompare(String(rightValue));
      } else {
        primary = leftValue - rightValue;
      }
      if (sort.direction === 'descending') {
        primary = -primary;
      }
    }
    return primary || tieBreak(left, right);
  });
}

export function filterLeaderboardRows(
  rows: readonly SkaterDatasetRow[],
  query: string,
): SkaterDatasetRow[] {
  const needle = normalizeSearch(query);
  if (!needle) {
    return [...rows];
  }
  return rows.filter((row) => {
    const textMatches =
      normalizeSearch(row.name).includes(needle) ||
      normalizeSearch(row.teamAbbrev).includes(needle) ||
      normalizeSearch(row.positionCode ?? '').includes(needle);
    if (textMatches) {
      return true;
    }
    const positionTerms =
      row.positionGroup === 'forward'
        ? ['forward', 'fwd']
        : ['defense', 'defence', 'def'];
    return positionTerms.some((term) => term.startsWith(needle));
  });
}

function roundPct(value: number): number {
  return Number(value.toFixed(2));
}

export function buildLeaderboardData(
  rows: readonly SkaterDatasetRow[],
  options: LeaderboardOptions = {},
): LeaderboardData {
  const query = options.query ?? '';
  const sort = options.sort ?? LEADERBOARD_DEFAULT_SORT;
  const filtered = filterLeaderboardRows(rows, query);
  const sorted = sortLeaderboardRows(filtered, sort);
  const maxAbsGoalsMinusXg = filtered.reduce(
    (max, row) =>
      row.goalsMinusXg !== null && Number.isFinite(row.goalsMinusXg)
        ? Math.max(max, Math.abs(row.goalsMinusXg))
        : max,
    0,
  );
  const scale =
    maxAbsGoalsMinusXg > 0
      ? scaleLinear()
          .domain([-maxAbsGoalsMinusXg, maxAbsGoalsMinusXg])
          .range([0, 100])
          .clamp(true)
      : null;
  const zeroPct = 50;
  const leaderboardRows: LeaderboardRow[] = sorted.map((row) => {
    const value = row.goalsMinusXg;
    if (value === null || value === 0 || !scale) {
      return {
        ...row,
        bar: { side: 'neutral', leftPct: zeroPct, widthPct: 0 },
      };
    }
    const mapped = scale(value);
    return {
      ...row,
      bar: {
        side: value > 0 ? 'positive' : 'negative',
        leftPct: roundPct(Math.min(zeroPct, mapped)),
        widthPct: roundPct(Math.abs(mapped - zeroPct)),
      },
    };
  });

  return {
    rows: leaderboardRows,
    totalCount: rows.length,
    filteredCount: filtered.length,
    maxAbsGoalsMinusXg,
  };
}
