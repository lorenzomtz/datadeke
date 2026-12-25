import { describe, expect, it } from 'vitest';
import type {
  PlayerRef,
  ProviderValueMetadata,
  Shot,
} from '../types/data';
import {
  SHOT_HEAT_BIN_RADIUS,
  SHOT_HEAT_COMBINED_OPACITY_FACTOR,
  SHOT_HEAT_EXTENT,
  SHOT_HEAT_LOW_COUNT_THRESHOLD,
  SHOT_HEAT_MAX_OPACITY,
  SHOT_HEAT_MIN_OPACITY,
  SHOT_HEAT_RAMP,
  buildShotHeatData,
  findShotHeatBinAtPoint,
  formatShotHeatBinDetails,
  isOffensiveZonePoint,
  shotHeatFill,
  shotHeatFillOpacity,
} from './shotHeat';

const METADATA: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'shot-heat-model-1',
  syncedAt: '2026-12-24T18:41:12.226Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function player(playerId: number, name: string, teamAbbrev = 'ANA'): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(' ')
      .map((part) => part[0])
      .join(''),
    teamAbbrev,
    sweaterNumber: null,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
  };
}

const PLAYERS = [
  player(101, 'Alex Shooter'),
  player(102, 'Second Shooter'),
];

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...METADATA,
    attribution: { ...METADATA.attribution },
    shotId: 1,
    gameId: 2026020021,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'VGK',
    playerId: 101,
    period: 1,
    timeSeconds: 263,
    xg: 0.1,
    distanceFeet: 18,
    onGoal: true,
    goal: false,
    shotType: 'WRIST',
    situation: '5on5',
    emptyNet: false,
    xCordAdjusted: 80,
    yCordAdjusted: 0,
    ...overrides,
  };
}

describe('shot heat data', () => {
  it('aggregates offensive-zone shot xG into hexbins with the leading shooter', () => {
    const shots: Shot[] = [
      shot({ shotId: 1, playerId: 101, xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.4 }),
      shot({ shotId: 2, playerId: 101, xCordAdjusted: 80.5, yCordAdjusted: 0.5, xg: 0.3 }),
      shot({ shotId: 3, playerId: 102, xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.2 }),
      shot({ shotId: 4, playerId: 102, xCordAdjusted: 40, yCordAdjusted: -10, xg: 0.1 }),
      // Outside the offensive zone (behind the blue line) is excluded from heat bins.
      shot({ shotId: 5, playerId: 102, xCordAdjusted: 15, yCordAdjusted: 0, xg: 0.9 }),
      // Missing xG is excluded rather than summed as zero.
      shot({ shotId: 6, playerId: 102, xCordAdjusted: 80, yCordAdjusted: 0, xg: null }),
      // Negative raw x without adjusted coordinates is outside the normalized rink.
      shot({
        shotId: 7,
        playerId: 102,
        xCordAdjusted: undefined,
        yCordAdjusted: undefined,
        xCord: -70,
        yCord: 5,
        xg: 0.5,
      }),
    ];

    const data = buildShotHeatData(shots, METADATA, { players: PLAYERS });
    expect(data.metadata).toBe(METADATA);
    expect(data.totalAttempts).toBe(7);
    expect(data.eligibleAttempts).toBe(4);
    expect(data.excludedAttempts).toBe(3);
    expect(data.rawBinCount).toBe(2);
    expect(data.bins).toHaveLength(2);
    expect(data.binnedAttempts).toBe(4);
    expect(data.thinningApplied).toBe(false);
    expect(data.hexPath).toContain('m0,-3');

    const slotBin = data.bins.find((bin) => bin.attempts === 3)!;
    expect(slotBin.leadingShooter).toMatchObject({
      playerId: 101,
      name: 'Alex Shooter',
      attempts: 2,
    });
    expect(slotBin.leadingShooter.xg).toBeCloseTo(0.7);
    expect(slotBin.xg).toBeCloseTo(0.9);
    expect(data.maxBinXg).toBeCloseTo(0.9);
    expect(data.colorCeiling).toBeGreaterThan(0);
    expect(data.colorCeiling).toBeLessThanOrEqual(data.maxBinXg);

    const otherBin = data.bins.find((bin) => bin.attempts === 1)!;
    expect(otherBin.xg).toBeCloseTo(0.1);
    expect(otherBin.leadingShooter.name).toBe('Second Shooter');

    // Bins sort ascending by summed xG for keyboard stepping and z-order.
    expect(data.bins[0].xg).toBeLessThanOrEqual(data.bins[1].xg);
  });

  it('sizes bins on a square-root colour transform capped at the high quantile', () => {
    const data = buildShotHeatData(
      [
        shot({ shotId: 1, xCordAdjusted: 30, yCordAdjusted: -30, xg: 0.1 }),
        shot({ shotId: 2, xCordAdjusted: 70, yCordAdjusted: 0, xg: 0.4 }),
        shot({ shotId: 3, xCordAdjusted: 95, yCordAdjusted: 30, xg: 1 }),
      ],
      METADATA,
      { players: PLAYERS },
    );
    expect(data.bins).toHaveLength(3);
    const low = data.bins[0];
    const mid = data.bins[1];
    const high = data.bins[2];
    expect(low.xg).toBeCloseTo(0.1);
    expect(mid.xg).toBeCloseTo(0.4);
    expect(high.xg).toBeCloseTo(1);
    expect(data.colorCeiling).toBeLessThan(1);
    expect(data.colorCeiling).toBeCloseTo(0.88);

    for (const bin of data.bins) {
      const ratio = Math.min(1, bin.xg / data.colorCeiling);
      expect(bin.intensity).toBeCloseTo(Math.sqrt(ratio), 3);
      if (ratio < 1) {
        expect(bin.intensity).toBeGreaterThan(ratio);
      }
      expect(bin.opacity).toBeGreaterThanOrEqual(SHOT_HEAT_MIN_OPACITY);
      expect(bin.opacity).toBeLessThanOrEqual(SHOT_HEAT_MAX_OPACITY);
    }
    expect(high.intensity).toBe(1);
    expect(high.opacity).toBe(SHOT_HEAT_MAX_OPACITY);
    expect(low.opacity).toBeGreaterThanOrEqual(SHOT_HEAT_MIN_OPACITY);
    expect(mid.opacity).toBeGreaterThan(low.opacity);
    expect(high.opacity).toBeGreaterThan(mid.opacity);
    expect(high.opacity - low.opacity).toBeGreaterThan(0.5);
  });

  it('thins one-off bins for large samples and keeps all bins for smaller views', () => {
    const manyShots = Array.from({ length: 1000 }, (_, index) =>
      shot({
        shotId: index + 1,
        xCordAdjusted: 60,
        yCordAdjusted: 0,
        xg: 0.05,
      }),
    );
    manyShots.push(
      shot({ shotId: 2001, xCordAdjusted: 90, yCordAdjusted: 30, xg: 0.1 }),
      shot({ shotId: 2002, xCordAdjusted: 30, yCordAdjusted: -30, xg: 0.1 }),
    );
    const large = buildShotHeatData(manyShots, METADATA, { players: PLAYERS });
    expect(large.totalAttempts).toBe(1002);
    expect(large.rawBinCount).toBe(3);
    expect(large.bins).toHaveLength(1);
    expect(large.bins[0].attempts).toBe(1000);
    expect(large.binnedAttempts).toBe(1000);
    expect(large.thinningApplied).toBe(true);

    const smallShots = manyShots.slice(0, 20);
    smallShots.push(
      shot({ shotId: 3001, xCordAdjusted: 90, yCordAdjusted: 30, xg: 0.1 }),
      shot({ shotId: 3002, xCordAdjusted: 30, yCordAdjusted: -30, xg: 0.1 }),
    );
    const small = buildShotHeatData(smallShots, METADATA, { players: PLAYERS });
    expect(small.eligibleAttempts).toBe(22);
    expect(small.rawBinCount).toBe(3);
    expect(small.bins).toHaveLength(3);
    expect(small.thinningApplied).toBe(false);
    expect(small.bins.some((bin) => bin.attempts === 1)).toBe(true);
  });

  it('handles empty and unplottable heat data without fabricating bins', () => {
    const empty = buildShotHeatData([], METADATA, { players: PLAYERS });
    expect(empty).toMatchObject({
      totalAttempts: 0,
      eligibleAttempts: 0,
      excludedAttempts: 0,
      rawBinCount: 0,
      bins: [],
      binnedAttempts: 0,
      maxBinXg: 0,
      thinningApplied: false,
    });
    expect(Number.isFinite(empty.colorCeiling)).toBe(true);

    const excluded = buildShotHeatData(
      [
        shot({ shotId: 1, xCordAdjusted: 10, yCordAdjusted: 0, xg: 0.5 }),
        shot({ shotId: 2, xCordAdjusted: 80, yCordAdjusted: 0, xg: null }),
        shot({ shotId: 3, xCordAdjusted: 80, yCordAdjusted: 60, xg: 0.4 }),
      ],
      METADATA,
      { players: PLAYERS },
    );
    expect(excluded.totalAttempts).toBe(3);
    expect(excluded.eligibleAttempts).toBe(0);
    expect(excluded.bins).toEqual([]);
    expect(excluded.binnedAttempts).toBe(0);
  });

  it('confines offensive-zone eligibility and hit testing to the rounded rink boards', () => {
    expect(isOffensiveZonePoint({ x: 25, y: 0 })).toBe(true);
    expect(isOffensiveZonePoint({ x: 24.9, y: 0 })).toBe(false);
    expect(isOffensiveZonePoint({ x: 72, y: 42.5 })).toBe(true);
    expect(isOffensiveZonePoint({ x: 99, y: 14.5 })).toBe(true);
    expect(isOffensiveZonePoint({ x: 100, y: 14.5 })).toBe(true);
    expect(isOffensiveZonePoint({ x: 100, y: 42.5 })).toBe(false);
    expect(isOffensiveZonePoint({ x: 99, y: 42 })).toBe(false);
    expect(isOffensiveZonePoint({ x: 95, y: 30 })).toBe(true);

    const data = buildShotHeatData(
      [
        shot({ shotId: 1, xCordAdjusted: 95, yCordAdjusted: 30, xg: 0.3 }),
        shot({ shotId: 2, xCordAdjusted: 99, yCordAdjusted: 42, xg: 0.4 }),
      ],
      METADATA,
      { players: PLAYERS },
    );
    expect(data.totalAttempts).toBe(2);
    expect(data.eligibleAttempts).toBe(1);
    expect(data.excludedAttempts).toBe(1);
    expect(data.bins).toHaveLength(1);
    expect(data.bins[0].xg).toBeCloseTo(0.3);
    expect(findShotHeatBinAtPoint(data.bins, { x: 99, y: 42 })).toBeNull();
    expect(findShotHeatBinAtPoint(data.bins, { x: 95, y: 30 })).toBe(data.bins[0]);
  });

  it('uses a shared yellow-to-red heat ramp and reduces opacity in combined view', () => {
    const data = buildShotHeatData(
      [
        shot({ shotId: 1, xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.1 }),
        shot({ shotId: 2, xCordAdjusted: 88, yCordAdjusted: 10, xg: 0.9 }),
      ],
      METADATA,
    );
    expect(SHOT_HEAT_EXTENT).toEqual([
      [25, -42.5],
      [100, 42.5],
    ]);
    expect(SHOT_HEAT_BIN_RADIUS).toBe(3);
    expect(SHOT_HEAT_LOW_COUNT_THRESHOLD).toBe(900);
    expect(SHOT_HEAT_RAMP).toContain('--dd-heat-low');
    expect(SHOT_HEAT_RAMP).toContain('--dd-heat-mid');
    expect(SHOT_HEAT_RAMP).toContain('--dd-heat-high');
    expect(shotHeatFill(0)).toBe('var(--dd-heat-low)');
    expect(shotHeatFill(0.5)).toBe('var(--dd-heat-mid)');
    expect(shotHeatFill(1)).toBe('var(--dd-heat-high)');
    expect(shotHeatFill(0.25)).toContain('var(--dd-heat-mid) 50%');

    const bin = data.bins[data.bins.length - 1];
    expect(shotHeatFillOpacity(bin, 'xgHeat')).toBe(bin.opacity);
    const combinedOpacity = shotHeatFillOpacity(bin, 'both');
    expect(combinedOpacity).toBeCloseTo(bin.opacity * SHOT_HEAT_COMBINED_OPACITY_FACTOR);
    expect(combinedOpacity).toBeLessThan(bin.opacity);
    expect(combinedOpacity).toBeGreaterThan(0);
  });

  it('finds the nearest hex bin within hit padding and formats bin tooltip details', () => {
    const data = buildShotHeatData(
      [
        shot({ shotId: 1, playerId: 101, xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.4 }),
        shot({ shotId: 2, playerId: 101, xCordAdjusted: 80.2, yCordAdjusted: 0.2, xg: 0.2 }),
        shot({ shotId: 3, playerId: 102, xCordAdjusted: 60, yCordAdjusted: 10, xg: 0.1 }),
      ],
      METADATA,
      { players: PLAYERS },
    );
    const slotBin = data.bins.find((bin) => bin.attempts === 2)!;
    const otherBin = data.bins.find((bin) => bin.attempts === 1)!;
    expect(findShotHeatBinAtPoint(data.bins, { x: slotBin.x, y: slotBin.y })).toBe(slotBin);
    expect(
      findShotHeatBinAtPoint(data.bins, { x: slotBin.x + 3.6, y: slotBin.y }),
    ).toBe(slotBin);
    expect(
      findShotHeatBinAtPoint(data.bins, { x: otherBin.x, y: otherBin.y }),
    ).toBe(otherBin);
    expect(
      findShotHeatBinAtPoint(
        [
          {
            id: 'a',
            x: 0,
            y: 0,
            attempts: 1,
            xg: 0.1,
            intensity: 0,
            opacity: 0.5,
            leadingShooter: { playerId: null, name: 'Unknown shooter', attempts: 1, xg: 0.1 },
          },
        ],
        { x: 10, y: 0 },
      ),
    ).toBeNull();

    const details = formatShotHeatBinDetails(slotBin, METADATA);
    expect(details.title).toBe('Shot bin · 2 attempts');
    expect(details.attempts).toBe('2');
    expect(details.xg).toBe('0.600');
    expect(details.leadingShooter).toBe('Alex Shooter · 2 attempts');
    expect(details.provider).toBe('xG data: MoneyPuck.com');
    expect(details.summary).toContain('Shot bin: 2 attempts, 0.600 summed xG.');
    expect(details.summary).toContain('Leading shooter: Alex Shooter (2 attempts).');
    expect(details.summary).toContain('Provider: xG data: MoneyPuck.com.');
  });
});
