import { describe, expect, it } from 'vitest';
import type { SkaterDatasetData, SkaterDatasetRow } from './skaterDataset';
import {
  SCATTER_TOP_LABEL_LIMIT,
  buildFinishingScatter,
  buildScatterDomains,
} from './finishingScatter';

function row(
  playerId: number,
  overrides: Partial<SkaterDatasetRow> = {},
): SkaterDatasetRow {
  return {
    playerId,
    name: `Player ${playerId}`,
    teamAbbrev: 'ANA',
    sweaterNumber: 10,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    gamesPlayed: 20,
    goals: 5,
    assists: 5,
    points: 10,
    xg: 4,
    goalsMinusXg: 1,
    xgPer60: 2,
    finishingPer60: 0.5,
    toiSeconds: 7200,
    attempts: 60,
    shotsOnGoal: 30,
    shootingPct: 0.15,
    ...overrides,
  };
}

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'scatter-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function dataset(rows: SkaterDatasetRow[]): SkaterDatasetData {
  return {
    metadata: META,
    rows,
    teamCount: 1,
    minimumGamesPlayed: null,
    excludedByMinimumGamesPlayed: 0,
    excludedMissingXgCount: 0,
    excludedMissingToiCount: 0,
  };
}

describe('buildFinishingScatter', () => {
  it('keeps points with finite xG/60 and finishing/60 and filters by position', () => {
    const data = dataset([
      row(1, { positionGroup: 'forward', xgPer60: 2.4, finishingPer60: 0.8 }),
      row(2, { positionGroup: 'defense', xgPer60: 1.1, finishingPer60: -0.3 }),
      row(3, { xgPer60: null }),
      row(4, { finishingPer60: null }),
      row(5, { xgPer60: Number.NaN }),
    ]);

    const all = buildFinishingScatter(data, { position: 'all' });
    expect(all.points.map((point) => point.playerId)).toEqual([1, 2]);
    expect(all.totalEligible).toBe(2);
    expect(all.excludedCount).toBe(3);
    expect(all.positionCounts).toEqual({ forward: 1, defense: 1 });

    const forwards = buildFinishingScatter(data, { position: 'forward' });
    expect(forwards.points.map((point) => point.playerId)).toEqual([1]);
    expect(forwards.positionCounts).toEqual({ forward: 1, defense: 1 });

    const defense = buildFinishingScatter(data, { position: 'defense' });
    expect(defense.points.map((point) => point.playerId)).toEqual([2]);
    expect(defense.positionCounts).toEqual({ forward: 1, defense: 1 });
  });

  it('labels the top five by absolute finishing/60 plus the selected player', () => {
    const data = dataset([
      row(1, { name: 'One', finishingPer60: 0.1 }),
      row(2, { name: 'Two', finishingPer60: -0.9 }),
      row(3, { name: 'Three', finishingPer60: 0.5 }),
      row(4, { name: 'Four', finishingPer60: -0.4 }),
      row(5, { name: 'Five', finishingPer60: 0.3 }),
      row(6, { name: 'Six', finishingPer60: -0.2 }),
      row(7, { name: 'Selected', finishingPer60: 0.05 }),
    ]);

    const data5 = buildFinishingScatter(data, { selectedPlayerId: 7 });
    expect(data5.labelPlayerIds).toHaveLength(SCATTER_TOP_LABEL_LIMIT + 1);
    expect(data5.labelPlayerIds.slice(0, SCATTER_TOP_LABEL_LIMIT)).toEqual([
      2, 3, 4, 5, 6,
    ]);
    expect(data5.labelPlayerIds).toContain(7);

    const alreadyTop = buildFinishingScatter(data, { selectedPlayerId: 2 });
    expect(alreadyTop.labelPlayerIds).toEqual([2, 3, 4, 5, 6]);

    const noSelection = buildFinishingScatter(data, { selectedPlayerId: null });
    expect(noSelection.labelPlayerIds).toEqual([2, 3, 4, 5, 6]);

    const outOfScope = buildFinishingScatter(data, {
      position: 'defense',
      selectedPlayerId: 1,
    });
    expect(outOfScope.labelPlayerIds).not.toContain(1);
  });

  it('builds padded domains that include the zero finishing baseline', () => {
    const domains = buildScatterDomains([
      { x: 1, y: -0.8 } as never,
      { x: 3, y: 0.6 } as never,
    ]);
    expect(domains.x[0]).toBeLessThan(1);
    expect(domains.x[1]).toBeGreaterThan(3);
    expect(domains.y[0]).toBeLessThan(-0.8);
    expect(domains.y[1]).toBeGreaterThan(0.6);
    expect(domains.y[0]).toBeLessThanOrEqual(0);
    expect(domains.y[1]).toBeGreaterThanOrEqual(0);

    const symmetric = buildScatterDomains([{ x: 2, y: 0 } as never]);
    expect(symmetric.y[0]).toBeLessThan(0);
    expect(symmetric.y[1]).toBeGreaterThan(0);

    const empty = buildScatterDomains([]);
    expect(empty.x.every(Number.isFinite)).toBe(true);
    expect(empty.y.every(Number.isFinite)).toBe(true);
    expect(empty.x[0]).toBeLessThan(empty.x[1]);
    expect(empty.y[0]).toBeLessThan(empty.y[1]);
  });
});
