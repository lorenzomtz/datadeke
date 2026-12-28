import type { Shot } from '../types/data';
import { nonNegativeNumber } from './derivedAnalytics';
import { EMPTY_VALUE, formatDecimal } from './numberFormat';
import type { ShotLabPeriod } from './shotLabFilters';

export const SHOT_PERIOD_NUMBERS = [1, 2, 3, 4] as const;
export type ShotPeriodNumber = (typeof SHOT_PERIOD_NUMBERS)[number];

export const SHOT_PERIOD_LABELS: Record<ShotPeriodNumber, string> = {
  1: '1st',
  2: '2nd',
  3: '3rd',
  4: 'OT',
};

export interface ShotPeriodRow {
  period: ShotPeriodNumber;
  label: string;
  attempts: number;
  goals: number;
  xg: number | null;
  hasMissingXg: boolean;
}

export interface ShotPeriodData {
  rows: ShotPeriodRow[];
  totalAttempts: number;
  totalGoals: number;
  maxXg: number;
  includesOvertime: boolean;
  hasMissingXg: boolean;
}

export interface ShotPeriodOptions {
  periodFilter?: ShotLabPeriod;
}

interface PeriodBucket {
  attempts: number;
  goals: number;
  xgSum: number;
  missingXg: boolean;
}

function normalizePeriod(value: unknown): ShotPeriodNumber | null {
  return value === 1 || value === 2 || value === 3 || value === 4 ? value : null;
}

export function buildShotPeriodData(
  shots: readonly Shot[],
  options: ShotPeriodOptions = {},
): ShotPeriodData {
  const buckets = new Map<ShotPeriodNumber, PeriodBucket>();
  let includesOvertime = options.periodFilter === 'ot';

  for (const shot of shots) {
    const period = normalizePeriod(shot.period);
    if (period === null) {
      continue;
    }
    if (period === 4) {
      includesOvertime = true;
    }
    const bucket = buckets.get(period) ?? {
      attempts: 0,
      goals: 0,
      xgSum: 0,
      missingXg: false,
    };
    bucket.attempts += 1;
    if (shot.goal === true) {
      bucket.goals += 1;
    }
    const xg = nonNegativeNumber(shot.xg);
    if (xg === null) {
      bucket.missingXg = true;
    } else {
      bucket.xgSum += xg;
    }
    buckets.set(period, bucket);
  }

  const displayPeriods = SHOT_PERIOD_NUMBERS.filter(
    (period) => period !== 4 || includesOvertime,
  );
  const rows: ShotPeriodRow[] = displayPeriods.map((period) => {
    const bucket = buckets.get(period) ?? {
      attempts: 0,
      goals: 0,
      xgSum: 0,
      missingXg: false,
    };
    return {
      period,
      label: SHOT_PERIOD_LABELS[period],
      attempts: bucket.attempts,
      goals: bucket.goals,
      xg: bucket.attempts > 0 && !bucket.missingXg ? bucket.xgSum : null,
      hasMissingXg: bucket.missingXg,
    };
  });
  const totalAttempts = rows.reduce((total, row) => total + row.attempts, 0);
  const totalGoals = rows.reduce((total, row) => total + row.goals, 0);
  const maxXg = rows.reduce(
    (max, row) => (row.xg !== null && row.xg > max ? row.xg : max),
    0,
  );

  return {
    rows,
    totalAttempts,
    totalGoals,
    maxXg,
    includesOvertime,
    hasMissingXg: rows.some((row) => row.hasMissingXg),
  };
}

export function formatShotPeriodValue(row: Pick<ShotPeriodRow, 'xg'>): string {
  return row.xg === null ? EMPTY_VALUE : formatDecimal(row.xg, 2);
}
