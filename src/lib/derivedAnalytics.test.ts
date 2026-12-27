import { describe, expect, it } from 'vitest';
import type {
  ProviderGameRecord,
  ProviderPlayerRecord,
  ProviderSnapshot,
  ProviderTeamRecord,
  Shot,
} from '../types/data';
import {
  DERIVED_FORMULAS,
  GOALIE_GSAX_PUBLISHED_FIELDS,
  GOALIE_GSAX_SHOT_FORMULA,
  HIGH_DANGER_DISTANCE_FEET,
  ROLLING_GAME_WINDOW,
  cumulativeSum,
  deriveAverageMetric,
  deriveFinishingPer60,
  deriveGoalieGsax,
  deriveLeagueAverages,
  deriveMetricDifference,
  deriveMetricPerGame,
  derivePeriodSplitsFromShots,
  deriveRatePer60,
  deriveRatePerGame,
  deriveShotMetrics,
  deriveSkaterAnalytics,
  deriveTeamAnalytics,
  deriveTeamGameLog,
  deriveTeamGameLogFromGames,
  deriveTeamGameLogTrends,
  deriveTeamPeriodSplits,
  deriveTeamXgAgainst,
  deriveTeamXgAgainstPer60,
  deriveTeamXgAgainstPerGame,
  deriveTeamXgFor,
  deriveTeamXgForPer60,
  deriveTeamXgForPerGame,
  deriveTeamXgShare,
  deriveTeamXgTotal,
  deriveXgShare,
  deriveXgTotal,
  rollingAverage,
  type Provenance,
} from './derivedAnalytics';
import { createProviderFixture } from './providerFixtures';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'model-2026.1',
  syncedAt: '2026-12-22T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

const ALL_CAPABILITIES = {
  shotLevel: true,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
};

function teamRecord(overrides: Partial<ProviderTeamRecord> = {}): ProviderTeamRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    teamAbbrev: 'EDM',
    xgFor: 60,
    xgAgainst: 40,
    goalsFor: 65,
    goalsAgainst: 35,
    toiSeconds: 1800,
    attempts: 200,
    shotsOnGoal: 150,
    ...overrides,
  };
}

function gameRecord(overrides: Partial<ProviderGameRecord> = {}): ProviderGameRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId: 2026020001,
    homeTeamAbbrev: 'EDM',
    awayTeamAbbrev: 'TOR',
    xgHome: 2.5,
    xgAway: 1.5,
    goalsHome: 3,
    goalsAway: 1,
    ...overrides,
  };
}

function playerRecord(overrides: Partial<ProviderPlayerRecord> = {}): ProviderPlayerRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    playerId: 8478402,
    teamAbbrev: 'EDM',
    xg: 12,
    goals: 15,
    toiSeconds: 1800,
    ...overrides,
  };
}

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId: 2026020001,
    teamAbbrev: 'EDM',
    playerId: 8478402,
    period: 1,
    xg: 0.1,
    distanceFeet: 15,
    onGoal: true,
    goal: false,
    goalieId: 8478001,
    goalieInNet: true,
    xCordAdjusted: 80,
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
    capabilities: { ...ALL_CAPABILITIES },
    attribution: { ...META.attribution },
    teams: [],
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
    ...overrides,
  };
}

function expectProvenance(
  result: { provenance: Provenance; reason: string | null },
  provenance: Provenance,
) {
  expect(result.provenance).toBe(provenance);
  if (provenance === 'unavailable') {
    expect(result.reason).toMatch(/\S/);
  } else {
    expect(result.reason).toBeNull();
  }
}

describe('provenance and metadata plumbing', () => {
  it('stamps provider metadata on provider-published and derived results', () => {
    const record = teamRecord();
    const xgFor = deriveTeamXgFor(record);
    expect(xgFor).toMatchObject({ value: 60, provenance: 'provider', reason: null });
    expect(xgFor.metadata).toEqual(META);
    expect(xgFor.metadata).not.toBe(META);
    expect(xgFor.metadata.attribution).not.toBe(record.attribution);

    const share = deriveTeamXgShare(record);
    expect(share).toMatchObject({ value: 0.6, provenance: 'derived', reason: null });
    expect(share.metadata).toEqual(META);
  });

  it('returns null plus a reason instead of zero when provider fields are missing or invalid', () => {
    const missing = deriveTeamXgFor(teamRecord({ xgFor: undefined }));
    expect(missing.value).toBeNull();
    expect(missing.reason).toMatch(/xgFor/);
    expectProvenance(missing, 'unavailable');

    const invalid = deriveTeamXgAgainst(teamRecord({ xgAgainst: Number.NaN }));
    expect(invalid.value).toBeNull();
    expect(invalid.reason).toMatch(/xgAgainst/);
    expectProvenance(invalid, 'unavailable');

    const negative = deriveTeamXgFor(teamRecord({ xgFor: -1 }));
    expectProvenance(negative, 'unavailable');
    expect(negative.value).toBeNull();
  });
});

describe('team xG, finishing, and shooting arithmetic', () => {
  it('computes xG total, share, per-60, goals minus xG, finishing per 60, and shooting percentage', () => {
    const record = teamRecord();

    expect(deriveTeamXgTotal(record)).toMatchObject({ value: 100, provenance: 'derived' });
    expect(deriveTeamXgShare(record).value).toBeCloseTo(0.6);
    expect(deriveTeamXgForPer60(record).value).toBeCloseTo(120);
    expect(deriveTeamXgAgainstPer60(record).value).toBeCloseTo(80);

    const analytics = deriveTeamAnalytics(
      snapshot({
        teams: [record],
      }),
      'EDM',
    );
    expect(analytics.metrics.goalsMinusXgFor.value).toBe(5);
    expect(analytics.metrics.goalsMinusXgFor.provenance).toBe('derived');
    expect(analytics.metrics.goalsMinusXgAgainst.value).toBe(-5);
    expect(analytics.metrics.finishingPer60.value).toBeCloseTo(10);
    expect(analytics.metrics.shootingPercentage.value).toBeCloseTo(65 / 150);
  });

  it('allows negative goals minus xG and finishing per 60 values without clamping', () => {
    const record = teamRecord({ goalsFor: 30, xgFor: 35, toiSeconds: 3600 });
    const analytics = deriveTeamAnalytics(snapshot({ teams: [record] }), 'EDM');
    expect(analytics.metrics.goalsMinusXgFor.value).toBe(-5);
    expect(analytics.metrics.finishingPer60.value).toBeCloseTo(-5);
  });

  it('returns unavailable for xG share when the combined xG total is zero', () => {
    const share = deriveXgShare(0, 0, META);
    expect(share.value).toBeNull();
    expectProvenance(share, 'unavailable');
    expect(share.reason).toMatch(/zero/);

    expect(deriveXgShare(undefined, 10, META).reason).toMatch(/xG for/);
    expect(deriveXgShare(10, -1, META).reason).toMatch(/xG against/);
  });

  it('returns unavailable for xG total when either side is missing', () => {
    const result = deriveXgTotal(10, undefined, META);
    expect(result.value).toBeNull();
    expectProvenance(result, 'unavailable');
    expect(result.reason).toMatch(/xG against/);
  });

  it('handles zero TOI explicitly for every per-60 rate', () => {
    const zeroToi = teamRecord({ toiSeconds: 0 });
    for (const result of [
      deriveTeamXgForPer60(zeroToi),
      deriveTeamXgAgainstPer60(zeroToi),
      deriveRatePer60(10, 0, META, 'xG'),
      deriveFinishingPer60(10, 8, 0, META),
    ]) {
      expect(result.value).toBeNull();
      expectProvenance(result, 'unavailable');
      expect(result.reason).toMatch(/time on ice is zero/i);
      expect(Number.isFinite(result.value as number)).toBe(false);
    }

    const missingToi = deriveRatePer60(10, undefined, META, 'xG');
    expect(missingToi.value).toBeNull();
    expect(missingToi.reason).toMatch(/toiSeconds/);
  });

  it('returns unavailable for shooting percentage when shots on goal are missing or zero', () => {
    const zeroShots = deriveTeamAnalytics(
      snapshot({ teams: [teamRecord({ shotsOnGoal: 0, attempts: 0 })], shots: [] }),
      'EDM',
    );
    expect(zeroShots.metrics.shootingPercentage.value).toBeNull();
    expectProvenance(zeroShots.metrics.shootingPercentage, 'unavailable');
    expect(zeroShots.metrics.shootingPercentage.reason).toMatch(/zero/);

    const missingGoals = deriveTeamAnalytics(
      snapshot({ teams: [teamRecord({ goalsFor: undefined })] }),
      'EDM',
    );
    expect(missingGoals.metrics.goalsMinusXgFor.value).toBeNull();
    expect(missingGoals.metrics.goalsMinusXgFor.reason).toMatch(/goalsFor/);
    expect(missingGoals.metrics.shootingPercentage.value).toBeNull();
    expect(missingGoals.metrics.shootingPercentage.reason).toMatch(/goalsFor/);
  });
});

describe('shot-level metrics', () => {
  it('derives attempts, shots on goal, average distance, and high-danger attempts with the 25-ft-or-closer and 45-degree rule', () => {
    const shots = [
      shot({ distanceFeet: 10, xCordAdjusted: 80, yCordAdjusted: 0, onGoal: true }),
      // Exactly 45 degrees from center is included.
      shot({ distanceFeet: 20, xCordAdjusted: 70, yCordAdjusted: 19, onGoal: false }),
      // Raw attack-right coordinates work when adjusted coordinates are absent.
      shot({
        distanceFeet: 24,
        xCordAdjusted: undefined,
        yCordAdjusted: undefined,
        xCord: 70,
        yCord: -10,
        onGoal: true,
      }),
      // Exactly 25 ft is included because the rule is 25 ft or closer.
      shot({ distanceFeet: 25, xCordAdjusted: 80, yCordAdjusted: 0, onGoal: true }),
      // More than 45 degrees from center is excluded.
      shot({ distanceFeet: 15, xCordAdjusted: 70, yCordAdjusted: 20, onGoal: true }),
    ];
    const metrics = deriveShotMetrics(shots, META);

    expect(metrics.attempts).toMatchObject({ value: 5, provenance: 'derived' });
    expect(metrics.shotsOnGoal).toMatchObject({ value: 4, provenance: 'derived' });
    expect(metrics.averageShotDistanceFeet.value).toBeCloseTo((10 + 20 + 24 + 25 + 15) / 5);
    expect(HIGH_DANGER_DISTANCE_FEET).toBe(25);
    expect(metrics.highDangerAttempts).toMatchObject({ value: 4, provenance: 'derived' });
  });

  it('marks high-danger attempts unavailable when shot coordinates are missing', () => {
    const metrics = deriveShotMetrics(
      [
        shot({ distanceFeet: 10, xCordAdjusted: 80, yCordAdjusted: 0 }),
        shot({
          distanceFeet: 15,
          xCordAdjusted: undefined,
          yCordAdjusted: undefined,
          xCord: undefined,
          yCord: undefined,
        }),
      ],
      META,
    );
    expect(metrics.averageShotDistanceFeet.value).toBeCloseTo(12.5);
    expect(metrics.highDangerAttempts.value).toBeNull();
    expect(metrics.highDangerAttempts.reason).toMatch(/coordinate/i);
  });

  it('keeps independent shot metrics available while marking missing fields unavailable', () => {
    const missingDistance = deriveShotMetrics(
      [shot({ distanceFeet: 10 }), shot({ distanceFeet: undefined })],
      META,
    );
    expect(missingDistance.attempts.value).toBe(2);
    expect(missingDistance.shotsOnGoal.value).toBe(2);
    expect(missingDistance.averageShotDistanceFeet.value).toBeNull();
    expect(missingDistance.averageShotDistanceFeet.reason).toMatch(/distanceFeet/);
    expect(missingDistance.highDangerAttempts.value).toBeNull();
    expect(missingDistance.highDangerAttempts.reason).toMatch(/distanceFeet/);

    const missingOnGoal = deriveShotMetrics(
      [shot(), shot({ onGoal: undefined })],
      META,
    );
    expect(missingOnGoal.attempts.value).toBe(2);
    expect(missingOnGoal.shotsOnGoal.value).toBeNull();
    expect(missingOnGoal.shotsOnGoal.reason).toMatch(/onGoal/);
    expect(missingOnGoal.highDangerAttempts.value).toBe(2);

    const goalWithoutOnGoal = deriveShotMetrics(
      [
        shot({ goal: true, onGoal: false }),
        shot({ goal: true, onGoal: undefined }),
        shot({ goal: false, onGoal: true }),
      ],
      META,
    );
    expect(goalWithoutOnGoal.shotsOnGoal.value).toBe(3);
  });

  it('never substitutes zero when there are no shot attempts', () => {
    const metrics = deriveShotMetrics([], META);
    for (const result of Object.values(metrics)) {
      expect(result.value).toBeNull();
      expect(result.provenance).toBe('unavailable');
      expect(result.reason).toMatch(/No shot attempt records/i);
    }
  });
});

describe('period splits', () => {
  it('groups shot attempts by period and sums derived values', () => {
    const shots = [
      shot({ period: 2, xg: 0.1, onGoal: true, goal: false }),
      shot({ period: 1, xg: 0.2, onGoal: true, goal: true }),
      shot({ period: 1, xg: 0.3, onGoal: false, goal: false }),
    ];
    const result = derivePeriodSplitsFromShots(shots, META);
    expect(result.provenance).toBe('derived');
    expect(result.value).toEqual([
      { period: 1, xgFor: 0.5, goals: 1, attempts: 2, shotsOnGoal: 1 },
      { period: 2, xgFor: 0.1, goals: 0, attempts: 1, shotsOnGoal: 1 },
    ]);
  });

  it('returns unavailable when a shot is missing period or required outcome fields', () => {
    const missingPeriod = derivePeriodSplitsFromShots([shot({ period: undefined })], META);
    expect(missingPeriod.value).toBeNull();
    expect(missingPeriod.reason).toMatch(/period/);

    const missingGoal = derivePeriodSplitsFromShots([shot({ goal: undefined })], META);
    expect(missingGoal.value).toBeNull();
    expect(missingGoal.reason).toMatch(/goal/);

    const empty = derivePeriodSplitsFromShots([], META);
    expect(empty.value).toBeNull();
    expect(empty.reason).toMatch(/No shot attempt/i);
  });

  it('gates period splits on periodSplits and shotLevel capabilities', () => {
    const noPeriodSplits = snapshot({
      capabilities: { ...ALL_CAPABILITIES, periodSplits: false },
      shots: [shot()],
    });
    const unavailable = deriveTeamPeriodSplits(noPeriodSplits, 'EDM');
    expect(unavailable.value).toBeNull();
    expect(unavailable.reason).toMatch(/periodSplits/);

    const noShotLevel = snapshot({
      capabilities: { ...ALL_CAPABILITIES, shotLevel: false },
      shots: [shot()],
    });
    const noShots = deriveTeamPeriodSplits(noShotLevel, 'EDM');
    expect(noShots.value).toBeNull();
    expect(noShots.reason).toMatch(/shotLevel/);
  });

  it('normalizes team abbreviations for direct period-split and game-log calls', () => {
    const snap = snapshot({
      teams: [teamRecord()],
      games: [gameRecord()],
      shots: [shot({ period: 1, teamAbbrev: 'EDM', xg: 0.2 })],
    });

    expect(deriveTeamPeriodSplits(snap, 'edm').value).toEqual([
      { period: 1, xgFor: 0.2, goals: 0, attempts: 1, shotsOnGoal: 1 },
    ]);
    expect(deriveTeamGameLog(snap, 'edm').value).toHaveLength(1);
    expect(
      deriveTeamGameLogFromGames('edm', snap.games, META).value,
    ).toHaveLength(1);
  });

  it('filters period splits to the requested team', () => {
    const result = deriveTeamPeriodSplits(
      snapshot({
        teams: [teamRecord()],
        shots: [
          shot({ period: 1, teamAbbrev: 'EDM', xg: 0.2 }),
          shot({ period: 1, teamAbbrev: 'TOR', xg: 0.9 }),
        ],
      }),
      'EDM',
    );
    expect(result.value).toEqual([
      { period: 1, xgFor: 0.2, goals: 0, attempts: 1, shotsOnGoal: 1 },
    ]);
  });
});

describe('game-log values', () => {
  it('derives team perspective, xG, goals, and goals minus xG per game', () => {
    const result = deriveTeamGameLog(
      snapshot({
        games: [
          gameRecord({ gameId: 2026020002, homeTeamAbbrev: 'TOR', awayTeamAbbrev: 'EDM' }),
          gameRecord({ gameId: 2026020001 }),
        ],
      }),
      'EDM',
    );
    expect(result.provenance).toBe('derived');
    expect(result.value).toHaveLength(2);
    const first = result.value![0];
    expect(first).toMatchObject({
      gameId: 2026020001,
      isHome: true,
      opponentAbbrev: 'TOR',
    });
    expect(first.xgFor).toMatchObject({ value: 2.5, provenance: 'provider' });
    expect(first.xgAgainst).toMatchObject({ value: 1.5, provenance: 'provider' });
    expect(first.goalsMinusXgFor).toMatchObject({ value: 0.5, provenance: 'derived' });
    expect(first.goalsMinusXgAgainst).toMatchObject({ value: -0.5, provenance: 'derived' });

    const away = result.value![1];
    expect(away).toMatchObject({ isHome: false, opponentAbbrev: 'TOR' });
    expect(away.xgFor.value).toBe(1.5);
    expect(away.xgAgainst.value).toBe(2.5);
  });

  it('keeps partial game logs visible with unavailable fields and reasons', () => {
    const result = deriveTeamGameLog(
      snapshot({
        games: [
          gameRecord({
            goalsAway: undefined,
            xgAway: undefined,
          }),
        ],
      }),
      'EDM',
    );
    expect(result.value).toHaveLength(1);
    const row = result.value![0];
    expect(row.xgFor.value).toBe(2.5);
    expect(row.xgAgainst.value).toBeNull();
    expect(row.xgAgainst.reason).toMatch(/xgAway/);
    expect(row.goalsFor.value).toBe(3);
    expect(row.goalsAgainst.value).toBeNull();
    expect(row.goalsAgainst.reason).toMatch(/goalsAway/);
    expect(row.goalsMinusXgFor.value).toBe(0.5);
    expect(row.goalsMinusXgAgainst.value).toBeNull();
    expect(row.goalsMinusXgAgainst.reason).toMatch(/goalsAway/);
  });

  it('returns unavailable when game-log capability or records are missing', () => {
    const noCapability = deriveTeamGameLog(
      snapshot({
        capabilities: { ...ALL_CAPABILITIES, gameLog: false },
        games: [gameRecord()],
      }),
      'EDM',
    );
    expect(noCapability.value).toBeNull();
    expect(noCapability.reason).toMatch(/gameLog/);

    const noGames = deriveTeamGameLog(snapshot({ games: [gameRecord()] }), 'ANA');
    expect(noGames.value).toBeNull();
    expect(noGames.reason).toMatch(/No game-log records/i);
  });
});

describe('team analytics bundle', () => {
  it('returns all metrics, game log, and period splits for a capable provider', () => {
    const analytics = deriveTeamAnalytics(
      snapshot({
        teams: [
          teamRecord(),
          teamRecord({ teamAbbrev: 'TOR', xgFor: 10, xgAgainst: 20 }),
        ],
        games: [gameRecord()],
        shots: [
          shot({ period: 1, xg: 0.2, distanceFeet: 12 }),
          shot({ period: 2, xg: 0.1, distanceFeet: 30, onGoal: false }),
        ],
      }),
      'edm',
    );

    expect(analytics.teamAbbrev).toBe('EDM');
    expect(analytics.metadata).toEqual(META);
    expect(analytics.metrics.xgFor.value).toBe(60);
    expect(analytics.metrics.attempts.value).toBe(2);
    expect(analytics.metrics.shotsOnGoal.value).toBe(1);
    expect(analytics.metrics.averageShotDistanceFeet.value).toBeCloseTo(21);
    expect(analytics.metrics.highDangerAttempts.value).toBe(1);
    expect(analytics.gameLog.value).toHaveLength(1);
    expect(analytics.periodSplits.value).toHaveLength(2);
  });

  it('marks every metric unavailable when team capability or team record is missing', () => {
    const noTeamCapability = deriveTeamAnalytics(
      snapshot({
        capabilities: { ...ALL_CAPABILITIES, team: false },
        teams: [teamRecord()],
      }),
      'EDM',
    );
    for (const result of Object.values(noTeamCapability.metrics)) {
      expect(result.value).toBeNull();
      expect(result.provenance).toBe('unavailable');
      expect(result.reason).toMatch(/team capability/);
    }
    expect(noTeamCapability.gameLog.value).toBeNull();
    expect(noTeamCapability.periodSplits.value).toBeNull();

    const missingRecord = deriveTeamAnalytics(snapshot({ teams: [] }), 'EDM');
    for (const result of Object.values(missingRecord.metrics)) {
      expect(result.value).toBeNull();
      expect(result.reason).toMatch(/team record for EDM/);
    }
  });

  it('uses provider-published attempts and shots on goal only when shot-level data is unavailable', () => {
    const noShotLevel = deriveTeamAnalytics(
      snapshot({
        capabilities: { ...ALL_CAPABILITIES, shotLevel: false },
        teams: [teamRecord({ attempts: 123, shotsOnGoal: 88 })],
      }),
      'EDM',
    );
    expect(noShotLevel.metrics.attempts).toMatchObject({
      value: 123,
      provenance: 'provider',
    });
    expect(noShotLevel.metrics.shotsOnGoal).toMatchObject({
      value: 88,
      provenance: 'provider',
    });
    expect(noShotLevel.metrics.averageShotDistanceFeet.value).toBeNull();
    expect(noShotLevel.metrics.averageShotDistanceFeet.reason).toMatch(/shotLevel/);
    expect(noShotLevel.metrics.highDangerAttempts.value).toBeNull();
    expect(noShotLevel.metrics.shootingPercentage.value).toBeCloseTo(65 / 88);
  });

  it('prefers derived shot-level counts over aggregate provider fields when shot data exists', () => {
    const analytics = deriveTeamAnalytics(
      snapshot({
        teams: [teamRecord({ attempts: 999, shotsOnGoal: 999 })],
        shots: [shot(), shot({ onGoal: false })],
      }),
      'EDM',
    );
    expect(analytics.metrics.attempts).toMatchObject({ value: 2, provenance: 'derived' });
    expect(analytics.metrics.shotsOnGoal).toMatchObject({ value: 1, provenance: 'derived' });
  });
});

describe('skater analytics', () => {
  it('derives skater arithmetic from the active provider record and player shots', () => {
    const analytics = deriveSkaterAnalytics(
      snapshot({
        skaters: [
          playerRecord(),
          playerRecord({ playerId: 999, xg: 99 }),
        ],
        shots: [
          shot({ playerId: 8478402, distanceFeet: 10, onGoal: true }),
          shot({ playerId: 8478402, distanceFeet: 30, onGoal: false }),
          shot({ playerId: 999, distanceFeet: 5, onGoal: true }),
        ],
      }),
      8478402,
    );

    expect(analytics.playerId).toBe(8478402);
    expect(analytics.metrics.xg).toMatchObject({ value: 12, provenance: 'provider' });
    expect(analytics.metrics.goals.value).toBe(15);
    expect(analytics.metrics.goalsMinusXg.value).toBe(3);
    expect(analytics.metrics.xgPer60.value).toBeCloseTo(24);
    expect(analytics.metrics.finishingPer60.value).toBeCloseTo(6);
    expect(analytics.metrics.attempts.value).toBe(2);
    expect(analytics.metrics.shotsOnGoal.value).toBe(1);
    expect(analytics.metrics.shootingPercentage.value).toBeCloseTo(15);
    expect(analytics.metrics.averageShotDistanceFeet.value).toBeCloseTo(20);
    expect(analytics.metrics.highDangerAttempts.value).toBe(1);
  });

  it('returns unavailable for missing skater capability or missing skater records', () => {
    const noCapability = deriveSkaterAnalytics(
      snapshot({
        capabilities: { ...ALL_CAPABILITIES, skater: false },
        skaters: [playerRecord()],
      }),
      8478402,
    );
    for (const result of Object.values(noCapability.metrics)) {
      expect(result.value).toBeNull();
      expect(result.reason).toMatch(/skater capability/);
    }

    const missing = deriveSkaterAnalytics(snapshot({ skaters: [] }), 8478402);
    for (const result of Object.values(missing.metrics)) {
      expect(result.value).toBeNull();
      expect(result.reason).toMatch(/skater record for player 8478402/);
    }
  });

  it('handles zero TOI and missing fields without inventing zero values', () => {
    const analytics = deriveSkaterAnalytics(
      snapshot({
        skaters: [
          playerRecord({
            toiSeconds: 0,
            goals: undefined,
            goalsSavedAboveExpected: undefined,
          }),
        ],
      }),
      8478402,
    );
    expect(analytics.metrics.xgPer60.value).toBeNull();
    expect(analytics.metrics.xgPer60.reason).toMatch(/time on ice is zero/i);
    expect(analytics.metrics.finishingPer60.value).toBeNull();
    expect(analytics.metrics.goals.value).toBeNull();
    expect(analytics.metrics.goalsMinusXg.value).toBeNull();
    expect(analytics.metrics.goalsMinusXg.reason).toMatch(/goals/);
  });
});

describe('goalie GSAx', () => {
  it('uses provider-published GSAx/GSAA fields with provider provenance, including negative values', () => {
    const published = deriveGoalieGsax(
      snapshot({ goalies: [playerRecord({ goalsSavedAboveExpected: 1.4 })] }),
      8478402,
    );
    expect(published).toMatchObject({ value: 1.4, provenance: 'provider', reason: null });

    const negative = deriveGoalieGsax(
      snapshot({ goalies: [playerRecord({ gsax: -2.5 })] }),
      8478402,
    );
    expect(negative).toMatchObject({ value: -2.5, provenance: 'provider' });

    for (const field of GOALIE_GSAX_PUBLISHED_FIELDS) {
      const result = deriveGoalieGsax(
        snapshot({ goalies: [playerRecord({ [field]: 0.75 })] }),
        8478402,
      );
      expect(result.value).toBe(0.75);
      expect(result.provenance).toBe('provider');
    }
  });

  it('derives xG allowed minus goals allowed from shot-level xG with goalie-in-net context', () => {
    const result = deriveGoalieGsax(
      snapshot({
        goalies: [playerRecord({ goalsSavedAboveExpected: undefined })],
        shots: [
          shot({ goalieId: 8478402, goalieInNet: true, xg: 0.4, goal: true }),
          shot({ goalieId: 8478402, goalieInNet: true, xg: 0.1, goal: false }),
          // Empty-net goal excluded because the goalie was not in net.
          shot({ goalieId: 8478402, goalieInNet: false, xg: 0.05, goal: true }),
          shot({ goalieId: 9999999, goalieInNet: true, xg: 0.9, goal: true }),
        ],
      }),
      8478402,
    );
    expect(result.provenance).toBe('derived');
    expect(result.value).toBeCloseTo(-0.5);
    expect(GOALIE_GSAX_SHOT_FORMULA).toMatch(/xG allowed − goals allowed/);
  });

  it('returns unavailable when any shot lacks goalie context, even if some shots are attributable', () => {
    const mixed = deriveGoalieGsax(
      snapshot({
        goalies: [playerRecord({ goalsSavedAboveExpected: undefined })],
        shots: [
          shot({ goalieId: 8478402, goalieInNet: true, xg: 0.4, goal: true }),
          shot({ goalieId: undefined, goalieInNet: true, xg: 0.2, goal: false }),
        ],
      }),
      8478402,
    );
    expect(mixed.value).toBeNull();
    expectProvenance(mixed, 'unavailable');
    expect(mixed.reason).toMatch(/Missing goalie context/i);
  });

  it('returns unavailable when goalie context is missing or no in-net shots exist', () => {
    const missingContext = deriveGoalieGsax(
      snapshot({
        goalies: [playerRecord({ goalsSavedAboveExpected: undefined })],
        shots: [shot({ goalieId: 8478402, goalieInNet: undefined })],
      }),
      8478402,
    );
    expect(missingContext.value).toBeNull();
    expectProvenance(missingContext, 'unavailable');
    expect(missingContext.reason).toMatch(/goalie-in-net context/i);

    const missingGoal = deriveGoalieGsax(
      snapshot({
        goalies: [playerRecord({ goalsSavedAboveExpected: undefined })],
        shots: [shot({ goalieId: 8478402, goalieInNet: true, goal: undefined })],
      }),
      8478402,
    );
    expect(missingGoal.value).toBeNull();
    expect(missingGoal.reason).toMatch(/goal/);

    const noGoalieId = deriveGoalieGsax(
      snapshot({
        goalies: [playerRecord({ goalsSavedAboveExpected: undefined })],
        shots: [shot({ goalieId: undefined, goalieInNet: true })],
      }),
      8478402,
    );
    expect(noGoalieId.value).toBeNull();
    expect(noGoalieId.reason).toMatch(/goalie context/i);

    const onlyEmptyNet = deriveGoalieGsax(
      snapshot({
        goalies: [playerRecord({ goalsSavedAboveExpected: undefined })],
        shots: [shot({ goalieId: 8478402, goalieInNet: false })],
      }),
      8478402,
    );
    expect(onlyEmptyNet.value).toBeNull();
    expect(onlyEmptyNet.reason).toMatch(/goalie-in-net context/i);
  });

  it('returns unavailable for missing goalie capability, missing records, invalid fields, or no shot-level data', () => {
    const noCapability = deriveGoalieGsax(
      snapshot({
        capabilities: { ...ALL_CAPABILITIES, goalie: false },
        goalies: [playerRecord({ goalsSavedAboveExpected: 1.4 })],
      }),
      8478402,
    );
    expect(noCapability.value).toBeNull();
    expect(noCapability.reason).toMatch(/goalie capability/);

    const missingRecord = deriveGoalieGsax(
      snapshot({ goalies: [] }),
      8478402,
    );
    expect(missingRecord.value).toBeNull();
    expect(missingRecord.reason).toMatch(/goalie record/);

    const invalidField = deriveGoalieGsax(
      snapshot({ goalies: [playerRecord({ gsax: Number.POSITIVE_INFINITY })] }),
      8478402,
    );
    expect(invalidField.value).toBeNull();
    expect(invalidField.reason).toMatch(/finite/);

    const noShotLevel = deriveGoalieGsax(
      snapshot({
        capabilities: { ...ALL_CAPABILITIES, shotLevel: false },
        goalies: [playerRecord({ goalsSavedAboveExpected: undefined })],
      }),
      8478402,
    );
    expect(noShotLevel.value).toBeNull();
    expect(noShotLevel.reason).toMatch(/shot-level/);
  });
});

const LEAGUE_TEAMS = Array.from({ length: 32 }, (_, index) => `T${String(index + 1).padStart(2, '0')}`);

function leagueTeam(index: number, overrides: Partial<ProviderTeamRecord> = {}): ProviderTeamRecord {
  return teamRecord({
    teamAbbrev: LEAGUE_TEAMS[index],
    xgFor: index + 1,
    xgAgainst: 32 - index,
    goalsFor: index + 2,
    goalsAgainst: 32 - index,
    toiSeconds: 3600,
    attempts: 100 + index,
    shotsOnGoal: 50 + index,
    ...overrides,
  });
}

function leagueShots(index: number): Shot[] {
  const abbrev = LEAGUE_TEAMS[index];
  return [
    shot({ teamAbbrev: abbrev, distanceFeet: 10, onGoal: true, xg: 0.2 }),
    shot({ teamAbbrev: abbrev, distanceFeet: 30, onGoal: false, xg: 0.1 }),
  ];
}

describe('league averages across all 32 teams', () => {
  it('uses all 32 teams when coverage is complete and exposes the complete denominator', () => {
    const teams = LEAGUE_TEAMS.map((_, index) => leagueTeam(index));
    const result = deriveLeagueAverages(
      snapshot({
        teams,
        shots: LEAGUE_TEAMS.flatMap((_, index) => leagueShots(index)),
      }),
      { expectedTeamAbbrevs: LEAGUE_TEAMS },
    );

    expect(result.coverage).toEqual({
      expected: 32,
      covered: 32,
      complete: true,
      coveredTeamAbbrevs: LEAGUE_TEAMS,
      missingTeamAbbrevs: [],
    });
    expect(result.metrics.xgFor.value).toBeCloseTo(16.5);
    expect(result.metrics.xgFor.provenance).toBe('derived');
    expect(result.metrics.xgFor.reason).toBeNull();
    expect(result.metrics.xgFor.denominator).toEqual({
      covered: 32,
      expected: 32,
      complete: true,
      coveredTeamAbbrevs: LEAGUE_TEAMS,
      missingTeamAbbrevs: [],
    });
    // Each team has xG share (i + 1) / 33 for i = 0..31; the 32-team mean is 1/2.
    expect(result.metrics.xgShare.value).toBeCloseTo(0.5);
    expect(result.metrics.goalsFor.value).toBeCloseTo(17.5);
    expect(result.metrics.goalsAgainst.value).toBeCloseTo(16.5);
    expect(result.metrics.averageShotDistanceFeet.value).toBeCloseTo(20);
    expect(result.metrics.highDangerAttempts.value).toBeCloseTo(1);
    expect(result.metrics.attempts.value).toBeCloseTo(2);
    expect(result.metrics.shotsOnGoal.value).toBeCloseTo(1);
  });

  it('averages only covered teams and discloses the denominator when coverage is incomplete', () => {
    const covered = LEAGUE_TEAMS.slice(0, 30);
    const result = deriveLeagueAverages(
      snapshot({ teams: covered.map((_, index) => leagueTeam(index)) }),
      { expectedTeamAbbrevs: LEAGUE_TEAMS },
    );

    expect(result.coverage).toEqual({
      expected: 32,
      covered: 30,
      complete: false,
      coveredTeamAbbrevs: covered,
      missingTeamAbbrevs: ['T31', 'T32'],
    });
    expect(result.metrics.xgFor.value).toBeCloseTo(15.5);
    expect(result.metrics.xgFor.provenance).toBe('derived');
    expect(result.metrics.xgFor.reason).toMatch(/30 of 32 teams/);
    expect(result.metrics.xgFor.reason).toMatch(/T31, T32/);
    expect(result.metrics.xgFor.denominator).toEqual({
      covered: 30,
      expected: 32,
      complete: false,
      coveredTeamAbbrevs: covered,
      missingTeamAbbrevs: ['T31', 'T32'],
    });

    // Per-metric denominators follow the teams that have a value for that metric.
    const mixedTeams = LEAGUE_TEAMS.map((_, index) =>
      leagueTeam(index, index === 31 ? { xgFor: undefined } : {}),
    );
    const mixed = deriveLeagueAverages(snapshot({ teams: mixedTeams }), {
      expectedTeamAbbrevs: LEAGUE_TEAMS,
    });
    expect(mixed.metrics.xgFor.denominator).toMatchObject({
      covered: 31,
      expected: 32,
      complete: false,
      missingTeamAbbrevs: ['T32'],
    });
    expect(mixed.metrics.xgFor.reason).toMatch(/31 of 32 teams/);
    expect(mixed.metrics.xgAgainst.denominator).toMatchObject({
      covered: 32,
      expected: 32,
      complete: true,
    });
    expect(mixed.metrics.xgAgainst.reason).toBeNull();
  });

  it('discloses a 31-of-32 denominator when no expected team list is supplied', () => {
    const teams = LEAGUE_TEAMS.slice(0, 31).map((_, index) => leagueTeam(index));
    const result = deriveLeagueAverages(snapshot({ teams }));

    expect(result.coverage).toMatchObject({
      expected: 32,
      covered: 31,
      complete: false,
      missingTeamAbbrevs: null,
    });
    expect(result.metrics.xgFor.value).toBeCloseTo(16);
    expect(result.metrics.xgFor.reason).toMatch(/31 of 32 teams/);
    expect(result.metrics.xgFor.denominator.covered).toBe(31);
  });

  it('returns unavailable league averages with zero coverage instead of substituting zero', () => {
    const noTeamCapability = deriveLeagueAverages(
      snapshot({
        capabilities: { ...ALL_CAPABILITIES, team: false },
        teams: LEAGUE_TEAMS.map((_, index) => leagueTeam(index)),
      }),
      { expectedTeamAbbrevs: LEAGUE_TEAMS },
    );
    expect(noTeamCapability.coverage).toEqual({
      expected: 32,
      covered: 0,
      complete: false,
      coveredTeamAbbrevs: [],
      missingTeamAbbrevs: LEAGUE_TEAMS,
    });
    for (const metric of Object.values(noTeamCapability.metrics)) {
      expect(metric.value).toBeNull();
      expect(metric.provenance).toBe('unavailable');
      expect(metric.reason).toMatch(/team capability/);
      expect(metric.denominator.covered).toBe(0);
      expect(metric.denominator.expected).toBe(32);
      expect(metric.denominator.complete).toBe(false);
    }

    const noValues = deriveLeagueAverages(
      snapshot({
        teams: [leagueTeam(0, { xgFor: undefined })],
      }),
      { expectedTeamAbbrevs: LEAGUE_TEAMS },
    );
    expect(noValues.metrics.xgFor.value).toBeNull();
    expect(noValues.metrics.xgFor.provenance).toBe('unavailable');
    expect(noValues.metrics.xgFor.reason).toMatch(/0 of 32 teams/);
    expect(noValues.metrics.xgFor.denominator.covered).toBe(0);
  });
});

describe('provider fixture integration', () => {
  it('derives metrics from registry fixture snapshots according to their capabilities', async () => {
    const full = (await createProviderFixture('full').sync({
      providerId: 'moneypuck',
    })) as unknown as ProviderSnapshot;
    const fullTeam = deriveTeamAnalytics(full, 'ANA');
    expect(fullTeam.metadata).toEqual({
      providerId: 'moneypuck',
      modelVersion: 'published',
      syncedAt: '2026-12-22T12:00:00.000Z',
      attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
    });
    expect(fullTeam.metrics.xgFor).toMatchObject({ value: 10, provenance: 'provider' });
    expect(fullTeam.metrics.attempts).toMatchObject({ value: 1, provenance: 'derived' });
    expect(fullTeam.metrics.averageShotDistanceFeet.value).toBeCloseTo(18);
    expect(fullTeam.metrics.highDangerAttempts.value).toBe(1);
    expect(fullTeam.gameLog.value).toHaveLength(1);
    expect(fullTeam.periodSplits.value).toHaveLength(1);
    expect(deriveGoalieGsax(full, 8000004)).toMatchObject({
      value: 1.4,
      provenance: 'provider',
    });

    const aggregate = (await createProviderFixture('aggregate-only').sync({
      providerId: 'naturalstattrick',
    })) as unknown as ProviderSnapshot;
    const aggregateTeam = deriveTeamAnalytics(aggregate, 'ANA');
    expect(aggregateTeam.metrics.attempts).toMatchObject({ value: 60, provenance: 'provider' });
    expect(aggregateTeam.metrics.shotsOnGoal).toMatchObject({ value: 40, provenance: 'provider' });
    expect(aggregateTeam.metrics.averageShotDistanceFeet.value).toBeNull();
    expect(aggregateTeam.metrics.averageShotDistanceFeet.reason).toMatch(/shotLevel/);
    expect(aggregateTeam.periodSplits.value).toBeNull();
    expect(aggregateTeam.periodSplits.reason).toMatch(/periodSplits/);

    const partial = (await createProviderFixture('partial').sync({
      providerId: 'pucknightly',
    })) as unknown as ProviderSnapshot;
    expect(deriveSkaterAnalytics(partial, 8000001).metrics.xg.value).toBeNull();
    expect(deriveSkaterAnalytics(partial, 8000001).metrics.xg.reason).toMatch(/skater capability/);
    expect(deriveGoalieGsax(partial, 8000004).value).toBeNull();
    expect(deriveGoalieGsax(partial, 8000004).reason).toMatch(/goalie capability/);
  });
});

describe('per-game rates, differences, and game-log sparkline series', () => {
  it('derives xG per game from provider xG and games played, with explicit unavailable states', () => {
    const record = teamRecord({ xgFor: 60, xgAgainst: 40, gamesPlayed: 20 });
    expect(deriveTeamXgForPerGame(record)).toMatchObject({
      value: 3,
      provenance: 'derived',
      reason: null,
    });
    expect(deriveTeamXgAgainstPerGame(record)).toMatchObject({
      value: 2,
      provenance: 'derived',
      reason: null,
    });

    const zeroGames = deriveRatePerGame(10, 0, META, 'xG');
    expectProvenance(zeroGames, 'unavailable');
    expect(zeroGames.value).toBeNull();
    expect(zeroGames.reason).toMatch(/games played is zero/i);

    const missingGames = deriveTeamXgForPerGame(teamRecord({ gamesPlayed: undefined }));
    expectProvenance(missingGames, 'unavailable');
    expect(missingGames.reason).toMatch(/gamesPlayed|games played/i);

    const analytics = deriveTeamAnalytics(
      snapshot({ teams: [teamRecord({ gamesPlayed: 20 })] }),
      'EDM',
    );
    expect(analytics.metrics.xgForPerGame.value).toBe(3);
    expect(analytics.metrics.xgAgainstPerGame.value).toBe(2);
  });

  it('derives averages and per-game conversions while preserving unavailable reasons', () => {
    expect(deriveAverageMetric([1, 2, 3], META, 'Rolling xGF')).toMatchObject({
      value: 2,
      provenance: 'derived',
      reason: null,
    });
    const emptyAverage = deriveAverageMetric([], META, 'Rolling xGF');
    expectProvenance(emptyAverage, 'unavailable');
    expect(emptyAverage.reason).toMatch(/no values/i);

    const invalidAverage = deriveAverageMetric([1, Number.NaN], META, 'Rolling xGF');
    expectProvenance(invalidAverage, 'unavailable');
    expect(invalidAverage.reason).toMatch(/Rolling xGF/);

    const attempts = {
      value: 227,
      provenance: 'provider' as const,
      reason: null,
      metadata: META,
    };
    expect(deriveMetricPerGame(attempts, 10, META, 'Team EDM attempts')).toMatchObject({
      value: 22.7,
      provenance: 'derived',
      reason: null,
    });

    const missingAttempts = deriveMetricPerGame(
      { ...attempts, value: null, provenance: 'unavailable', reason: 'attempts missing' },
      10,
      META,
      'Team EDM attempts',
    );
    expectProvenance(missingAttempts, 'unavailable');
    expect(missingAttempts.reason).toMatch(/attempts missing/);
  });

  it('derives a metric difference only when both results have values', () => {
    const left = deriveTeamXgForPerGame(teamRecord({ gamesPlayed: 20 }));
    const right = {
      ...left,
      value: 2.5,
    };
    expect(deriveMetricDifference(left, right, META, 'Delta')).toMatchObject({
      value: 0.5,
      provenance: 'derived',
      reason: null,
    });

    const unavailable = deriveMetricDifference(
      { ...left, value: null, reason: 'team missing', provenance: 'unavailable' },
      right,
      META,
      'Delta',
    );
    expectProvenance(unavailable, 'unavailable');
    expect(unavailable.reason).toMatch(/team missing/);
  });

  it('computes rolling averages over available games up to the window and cumulative sums', () => {
    expect(ROLLING_GAME_WINDOW).toBe(5);
    expect(rollingAverage([1, 2, 3, 4, 5, 6], 5)).toEqual([1, 1.5, 2, 2.5, 3, 4]);
    expect(rollingAverage([4, 2], 5)).toEqual([4, 3]);
    expect(rollingAverage([], 5)).toEqual([]);
    expect(cumulativeSum([1, -2, 3.5])).toEqual([1, -1, 2.5]);
    expect(cumulativeSum([])).toEqual([]);
  });

  it('derives rolling xGF/xGA and cumulative finishing sparkline series from the team game log', () => {
    const games = [1, 2, 3, 4, 5, 6].map((index) =>
      gameRecord({
        gameId: 2026020000 + index,
        homeTeamAbbrev: 'EDM',
        awayTeamAbbrev: 'TOR',
        xgHome: index,
        xgAway: index * 0.5,
        goalsHome: index * 2,
        goalsAway: 0,
      }),
    );
    const trends = deriveTeamGameLogTrends(snapshot({ games }), 'EDM');

    expect(trends.gameCount).toBe(6);
    expect(trends.xgForRolling.provenance).toBe('derived');
    expect(trends.xgForRolling.value).toEqual([1, 1.5, 2, 2.5, 3, 4]);
    expect(trends.xgAgainstRolling.value).toEqual([0.5, 0.75, 1, 1.25, 1.5, 2]);
    // goals minus xG per game: 1, 2, 3, 4, 5, 6 -> cumulative sum.
    expect(trends.finishingCumulative.value).toEqual([1, 3, 6, 10, 15, 21]);
    expect(trends.xgForRolling.metadata).toEqual(META);
  });

  it('marks affected game-log sparklines unavailable instead of interpolating missing values', () => {
    const games = [
      gameRecord({ gameId: 1, goalsHome: 3, xgHome: 2.5 }),
      gameRecord({ gameId: 2, goalsHome: 2, xgHome: undefined }),
    ];
    const trends = deriveTeamGameLogTrends(snapshot({ games }), 'EDM');
    expect(trends.xgForRolling.value).toBeNull();
    expectProvenance(trends.xgForRolling, 'unavailable');
    expect(trends.xgForRolling.reason).toMatch(/game 2/);
    expect(trends.finishingCumulative.value).toBeNull();
    expect(trends.finishingCumulative.reason).toMatch(/game 2/);

    const noGameLog = deriveTeamGameLogTrends(
      snapshot({
        capabilities: { ...ALL_CAPABILITIES, gameLog: false },
        games,
      }),
      'EDM',
    );
    expect(noGameLog.xgForRolling.value).toBeNull();
    expect(noGameLog.xgForRolling.reason).toMatch(/gameLog capability/);
    expect(noGameLog.xgAgainstRolling.value).toBeNull();
    expect(noGameLog.finishingCumulative.value).toBeNull();
  });

  it('includes per-game values in complete and partial all-32-team league averages', () => {
    const teams = Array.from({ length: 32 }, (_, index) =>
      teamRecord({
        teamAbbrev: `T${String(index).padStart(2, '0')}`,
        xgFor: 40 + index,
        xgAgainst: 60 - index,
        gamesPlayed: 20,
      }),
    );
    const complete = deriveLeagueAverages(snapshot({ teams }));
    expect(complete.coverage).toMatchObject({ covered: 32, expected: 32, complete: true });
    expect(complete.metrics.xgForPerGame.value).toBeCloseTo(
      teams.reduce((sum, team) => sum + team.xgFor! / 20, 0) / 32,
    );
    expect(complete.metrics.xgAgainstPerGame.value).toBeCloseTo(
      teams.reduce((sum, team) => sum + team.xgAgainst! / 20, 0) / 32,
    );

    const partial = deriveLeagueAverages(
      snapshot({ teams: teams.slice(0, 31).concat([teamRecord({ teamAbbrev: 'T31', gamesPlayed: 0 })]) }),
      { expectedTeamAbbrevs: teams.map((team) => team.teamAbbrev) },
    );
    expect(partial.metrics.xgForPerGame.denominator).toMatchObject({
      covered: 31,
      expected: 32,
      complete: false,
      missingTeamAbbrevs: ['T31'],
    });
    expect(partial.metrics.xgForPerGame.reason).toMatch(/31 of 32 teams/);
  });
});

describe('user-facing formula reference', () => {
  it('documents every derived metric with formulas, provenance, and assumptions', () => {
    const keys = DERIVED_FORMULAS.map((entry) => entry.key);
    expect(keys).toEqual([
      'xg-for-against',
      'xg-total',
      'xg-share',
      'xg-per-60',
      'xg-per-game',
      'goals-minus-xg',
      'finishing-per-60',
      'shooting-percentage',
      'attempts',
      'shots-on-goal',
      'shot-expected-goals',
      'average-shot-distance',
      'high-danger-attempts',
      'period-splits',
      'game-log',
      'game-log-trends',
      'league-averages',
      'goalie-gsax',
    ]);
    for (const entry of DERIVED_FORMULAS) {
      expect(entry.metric.trim()).not.toBe('');
      expect(entry.formula.trim()).not.toBe('');
      expect(entry.assumptions.trim()).not.toBe('');
      expect(entry.provenance.length).toBeGreaterThan(0);
    }
    const highDanger = DERIVED_FORMULAS.find((entry) => entry.key === 'high-danger-attempts');
    expect(highDanger?.formula).toContain('distanceFeet <= 25');
    expect(highDanger?.formula).toContain('45');
    expect(highDanger?.assumptions).toMatch(/at or under 25 feet/i);
    expect(highDanger?.assumptions).toMatch(/45/);
    const gsax = DERIVED_FORMULAS.find((entry) => entry.key === 'goalie-gsax');
    expect(gsax?.formula).toContain(GOALIE_GSAX_SHOT_FORMULA);
    expect(gsax?.provenance).toEqual(['provider', 'derived']);
  });
});
