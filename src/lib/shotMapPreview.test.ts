import { describe, expect, it } from 'vitest';
import type {
  PlayerRef,
  ProviderSnapshot,
  Shot,
} from '../types/data';
import { buildShotMapPreview } from './shotMapPreview';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'shot-map-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    playerId: 101,
    xg: 0.1,
    distanceFeet: 15,
    goal: false,
    xCordAdjusted: 70,
    yCordAdjusted: 0,
    ...overrides,
  };
}

function snapshot(overrides: Partial<ProviderSnapshot> = {}): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: '20262027',
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: {
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    },
    attribution: { ...META.attribution },
    teams: [],
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
    ...overrides,
  };
}

const players: PlayerRef[] = [
  {
    playerId: 101,
    name: 'Alex Shooter',
    initials: 'AS',
    teamAbbrev: 'ANA',
    sweaterNumber: 10,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: 'players/101.json',
  },
  {
    playerId: 102,
    name: 'Second Shooter',
    initials: 'SS',
    teamAbbrev: 'ANA',
    sweaterNumber: 11,
    positionCode: 'L',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: 'players/102.json',
  },
];

describe('buildShotMapPreview', () => {
  it('maps offensive-zone shot coordinates, aggregates bin xG, and derives stats', () => {
    const shots = [
      shot({ playerId: 101, xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.4, goal: true, distanceFeet: 10 }),
      shot({ playerId: 101, xCordAdjusted: 80.5, yCordAdjusted: 0.5, xg: 0.3, goal: false, distanceFeet: 15 }),
      shot({ playerId: 102, xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.2, goal: false, distanceFeet: 25 }),
      shot({ playerId: 102, xCordAdjusted: 40, yCordAdjusted: -10, xg: 0.1, goal: false, distanceFeet: 40 }),
      // Puck Nightly raw coordinates are already normalized attacking right; negative x is outside the offensive zone.
      shot({ playerId: 102, xCord: -70, yCord: 5, xCordAdjusted: undefined, yCordAdjusted: undefined, xg: 0.2, distanceFeet: 20 }),
      // Outside the offensive zone, missing xG, and other teams are excluded from mapped bins.
      shot({ playerId: 102, xCordAdjusted: 15, yCordAdjusted: 0, xg: 0.9 }),
      shot({ playerId: 102, xCordAdjusted: 80, yCordAdjusted: 0, xg: undefined }),
      shot({ teamAbbrev: 'TOR', playerId: 999, xCordAdjusted: 80, yCordAdjusted: 0, xg: 1 }),
    ];
    const result = buildShotMapPreview(snapshot({ shots }), 'ana', { players });

    expect(result.provenance).toBe('derived');
    expect(result.metadata).toEqual(META);
    const data = result.value!;
    expect(data.totalAttempts).toBe(7);
    expect(data.mappedAttempts).toBe(4);
    expect(data.skippedAttempts).toBe(3);
    expect(data.bins.length).toBeGreaterThan(0);
    expect(data.hexPath).toContain('m0,-3');

    const slotBin = data.bins.find((bin) => bin.attempts >= 2);
    expect(slotBin).toMatchObject({
      attempts: 3,
      goals: 1,
      leadingShooter: { playerId: 101, name: 'Alex Shooter', attempts: 2 },
    });
    expect(slotBin!.xg).toBeCloseTo(0.9);
    expect(data.maxBinXg).toBeGreaterThanOrEqual(slotBin!.xg);
    expect(data.colorCeiling).toBeGreaterThan(0);

    expect(data.stats.attempts).toMatchObject({ value: 4, provenance: 'derived' });
    expect(data.stats.mappedGoals).toMatchObject({ value: 1, provenance: 'derived' });
    expect(data.stats.expectedGoals.value).toBeCloseTo(1);
    expect(data.stats.averageShotDistanceFeet.value).toBeCloseTo(22.5);
    expect(data.stats.highDangerXgShare.value).toBeCloseTo(0.9);
  });

  it('varies bin opacity widely with xG intensity while keeping values in bounds', () => {
    const data = buildShotMapPreview(
      snapshot({
        shots: [
          shot({ xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.1, distanceFeet: 10 }),
          shot({ xCordAdjusted: 70, yCordAdjusted: 0, xg: 1, distanceFeet: 20 }),
          shot({ xCordAdjusted: 60, yCordAdjusted: 0, xg: 0.4, distanceFeet: 30 }),
        ],
      }),
      'ANA',
    ).value!;
    const low = data.bins[0];
    const high = data.bins[data.bins.length - 1];
    expect(low.xg).toBeLessThan(high.xg);
    expect(low.opacity).toBeGreaterThanOrEqual(0.35);
    expect(high.opacity).toBeLessThanOrEqual(0.95);
    expect(high.opacity - low.opacity).toBeGreaterThan(0.5);
    expect(
      data.bins.every((bin) => bin.opacity >= 0.35 && bin.opacity <= 0.95),
    ).toBe(true);
  });

  it('maps normalized Puck Nightly raw coordinates without mirroring own-zone shots', () => {
    const normalized = buildShotMapPreview(
      snapshot({
        shots: [
          shot({ xCord: 70, yCord: -5, xCordAdjusted: undefined, yCordAdjusted: undefined, xg: 0.25 }),
          shot({ xCord: -70, yCord: -5, xCordAdjusted: undefined, yCordAdjusted: undefined, xg: 0.5 }),
        ],
      }),
      'ANA',
    ).value!;
    expect(normalized.mappedAttempts).toBe(1);
    expect(normalized.skippedAttempts).toBe(1);
    expect(normalized.stats.expectedGoals.value).toBeCloseTo(0.25);
    expect(normalized.stats.highDangerXgShare.value).toBeCloseTo(1);
  });

  it('uses the 25-ft-or-closer and 45-degree rule for high-danger xG share', () => {
    const data = buildShotMapPreview(
      snapshot({
        shots: [
          shot({ xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.25, distanceFeet: 10 }),
          shot({ xCordAdjusted: 70, yCordAdjusted: 19, xg: 0.25, distanceFeet: 20 }),
          shot({ xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.2, distanceFeet: 25 }),
          shot({ xCordAdjusted: 70, yCordAdjusted: 20, xg: 0.2, distanceFeet: 15 }),
          shot({ xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.1, distanceFeet: 24.99 }),
        ],
      }),
      'ANA',
    ).value!;
    expect(data.stats.expectedGoals.value).toBeCloseTo(1);
    expect(data.stats.highDangerXgShare.value).toBeCloseTo(0.8);
  });

  it('returns unavailable when shot-level capability or mapped shots are missing', () => {
    const noShotLevel = buildShotMapPreview(
      snapshot({
        capabilities: {
          shotLevel: false,
          team: true,
          skater: true,
          goalie: true,
          gameLog: true,
          situation: true,
          periodSplits: true,
        },
        shots: [shot()],
      }),
      'ANA',
    );
    expect(noShotLevel.value).toBeNull();
    expect(noShotLevel.reason).toMatch(/shotLevel capability/i);

    const noShots = buildShotMapPreview(snapshot(), 'ANA');
    expect(noShots.value).toBeNull();
    expect(noShots.reason).toMatch(/No shot attempt records/i);

    const onlyOutside = buildShotMapPreview(
      snapshot({ shots: [shot({ xCordAdjusted: 10 })] }),
      'ANA',
    );
    expect(onlyOutside.value).toBeNull();
    expect(onlyOutside.reason).toMatch(/offensive zone/i);
  });

  it('marks distance-derived stats unavailable instead of zero-filling missing distances', () => {
    const data = buildShotMapPreview(
      snapshot({
        shots: [
          shot({ xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.3, distanceFeet: 10 }),
          shot({ xCordAdjusted: 82, yCordAdjusted: 0, xg: 0.2, distanceFeet: undefined }),
        ],
      }),
      'ANA',
    ).value!;
    expect(data.stats.averageShotDistanceFeet.value).toBeNull();
    expect(data.stats.averageShotDistanceFeet.reason).toMatch(/distanceFeet/);
    expect(data.stats.highDangerXgShare.value).toBeNull();
  });

  it('builds an offensive-zone preview for all 32 teams with adjusted and raw coordinates', () => {
    const teamAbbrevs = [
      'ANA', 'BOS', 'BUF', 'CAR', 'CBJ', 'CGY', 'CHI', 'COL',
      'DAL', 'DET', 'EDM', 'FLA', 'LAK', 'MIN', 'MTL', 'NJD',
      'NSH', 'NYI', 'NYR', 'OTT', 'PHI', 'PIT', 'SEA', 'SJS',
      'STL', 'TBL', 'TOR', 'UTA', 'VAN', 'VGK', 'WPG', 'WSH',
    ];
    const shots = teamAbbrevs.flatMap((teamAbbrev) => [
      shot({ teamAbbrev, xCordAdjusted: 70, yCordAdjusted: 5, xg: 0.2, distanceFeet: 12 }),
      shot({
        teamAbbrev,
        xCord: 60,
        yCord: -5,
        xCordAdjusted: undefined,
        yCordAdjusted: undefined,
        xg: 0.1,
        distanceFeet: 25,
      }),
      shot({
        teamAbbrev,
        xCord: -30,
        yCord: 0,
        xCordAdjusted: undefined,
        yCordAdjusted: undefined,
        xg: 0.5,
        distanceFeet: 90,
      }),
    ]);

    for (const teamAbbrev of teamAbbrevs) {
      const result = buildShotMapPreview(snapshot({ shots }), teamAbbrev, { players });
      expect(result.value, teamAbbrev).not.toBeNull();
      expect(result.value!.mappedAttempts, teamAbbrev).toBe(2);
      expect(result.value!.skippedAttempts, teamAbbrev).toBe(1);
      expect(result.value!.bins.length, teamAbbrev).toBeGreaterThan(0);
      expect(result.value!.stats.expectedGoals.value, teamAbbrev).toBeCloseTo(0.3);
    }
  });

  it('thins low-count bins for large samples while retaining their mapped stats', () => {
    const manyShots = Array.from({ length: 1000 }, (_, index) =>
      shot({
        gameId: 2026020001 + index,
        xCordAdjusted: 60 + (index % 20),
        yCordAdjusted: -20 + (index % 40),
        xg: 0.05,
        distanceFeet: 20,
      }),
    );
    const data = buildShotMapPreview(snapshot({ shots: manyShots }), 'ANA').value!;
    expect(data.mappedAttempts).toBe(1000);
    expect(data.bins.every((bin) => bin.attempts >= 2)).toBe(true);
    expect(data.stats.attempts.value).toBe(1000);
  });
});
