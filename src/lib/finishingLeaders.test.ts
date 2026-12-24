import { describe, expect, it } from 'vitest';
import type {
  PlayerRef,
  ProviderPlayerRecord,
  ProviderSnapshot,
  ProviderTeamRecord,
} from '../types/data';
import { buildFinishingLeaders } from './finishingLeaders';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'finishing-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function skater(
  playerId: number,
  teamAbbrev: string,
  goals: number | undefined,
  xg: number | undefined,
  overrides: Partial<ProviderPlayerRecord> = {},
): ProviderPlayerRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    playerId,
    teamAbbrev,
    goals,
    xg,
    ...overrides,
  };
}

function playerRef(
  playerId: number,
  name: string,
  overrides: Partial<PlayerRef> = {},
): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
    teamAbbrev: 'ANA',
    sweaterNumber: null,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
    ...overrides,
  };
}

function snapshot(overrides: Partial<ProviderSnapshot> = {}): ProviderSnapshot {
  const team: ProviderTeamRecord = {
    ...META,
    attribution: { ...META.attribution },
    teamAbbrev: 'ANA',
    xgFor: 40,
    xgAgainst: 30,
    goalsFor: 45,
    goalsAgainst: 25,
    gamesPlayed: 30,
    attempts: 900,
    shotsOnGoal: 500,
  };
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
    teams: [team],
    games: [],
    skaters: [
      skater(101, 'ANA', 10, 5),
      skater(102, 'ANA', 8, 4, { playerName: 'Player Two', gamesPlayed: 31 }),
      skater(108, 'ANA', 6, 2),
      skater(104, 'ANA', 7, 7),
      skater(103, 'ANA', 5, 6),
      skater(105, 'ANA', 4, 8),
      skater(106, 'ANA', 2, 9),
      skater(107, 'ANA', 1, undefined),
      skater(999, 'TOR', 50, 1),
    ],
    goalies: [],
    shots: [],
    ...overrides,
  };
}

describe('buildFinishingLeaders', () => {
  it('ranks the top five team skaters by official goals minus provider xG with deterministic ties', () => {
    const players = [
      playerRef(101, 'Alex One', {
        positionCode: 'D',
        positionGroup: 'defense',
        headshotUrl: 'https://assets.nhle.com/mugs/101.png',
      }),
      playerRef(108, 'Tie Breaker'),
      playerRef(103, 'Negative Finisher'),
    ];
    const officialStatsByPlayer = new Map([
      [101, { goals: 10, gamesPlayed: 30 }],
      [102, { goals: 8, gamesPlayed: 31 }],
      [108, { goals: 6, gamesPlayed: 29 }],
      [104, { goals: 7, gamesPlayed: 27 }],
      [103, { goals: 5, gamesPlayed: 26 }],
    ]);
    const result = buildFinishingLeaders(snapshot(), ' ana ', {
      players,
      officialStatsByPlayer,
      officialTeamGoalsFor: 45,
    });

    expect(result.provenance).toBe('derived');
    expect(result.reason).toBeNull();
    expect(result.metadata).toEqual(META);
    const data = result.value!;
    expect(data.leaders.map((row) => [row.rank, row.playerId, row.goalsMinusXg])).toEqual([
      [1, 101, 5],
      [2, 102, 4],
      [3, 108, 4],
      [4, 104, 0],
      [5, 103, -1],
    ]);
    expect(data.excludedCount).toBe(1);
    expect(data.maxAbsGoalsMinusXg).toBe(5);

    const first = data.leaders[0];
    expect(first).toMatchObject({
      playerId: 101,
      name: 'Alex One',
      positionCode: 'D',
      headshotUrl: 'https://assets.nhle.com/mugs/101.png',
      gamesPlayed: 30,
      goals: 10,
      xg: 5,
      goalsMinusXg: 5,
      bar: { side: 'positive', leftPct: 50, widthPct: 50 },
    });
    const second = data.leaders[1];
    expect(second).toMatchObject({
      playerId: 102,
      name: 'Player Two',
      gamesPlayed: 31,
    });
    const tied = data.leaders[2];
    expect(tied).toMatchObject({ playerId: 108, goals: 6, goalsMinusXg: 4 });
    expect(data.leaders[3].bar).toEqual({ side: 'neutral', leftPct: 50, widthPct: 0 });
    expect(data.leaders[4].bar).toEqual({ side: 'negative', leftPct: 40, widthPct: 10 });

    expect(data.teamTotal).toMatchObject({ value: 5, provenance: 'derived' });
    expect(data.teamGoalsFor).toBe(45);
    expect(data.teamXgFor).toBe(40);
  });

  it('uses official player goals and official team goals while keeping rounded value signs consistent', () => {
    const customSnapshot = snapshot({
      skaters: [
        skater(1, 'ANA', 5, 1),
        skater(2, 'ANA', 3, 1),
        skater(3, 'ANA', 1, 0.96),
      ],
    });
    const officialStatsByPlayer = new Map([
      [1, { goals: 2, gamesPlayed: 10 }],
      [2, { goals: 6, gamesPlayed: 20 }],
      [3, { goals: 1, gamesPlayed: 30 }],
    ]);
    const data = buildFinishingLeaders(customSnapshot, 'ANA', {
      officialStatsByPlayer,
      officialTeamGoalsFor: 47,
    }).value!;

    expect(data.leaders.map((row) => [row.playerId, row.goals, row.goalsMinusXg])).toEqual([
      [2, 6, 5],
      [1, 2, 1],
      [3, 1, 0],
    ]);
    expect(data.leaders[2].bar).toEqual({ side: 'neutral', leftPct: 50, widthPct: 0 });
    expect(data.teamTotal).toMatchObject({ value: 7, provenance: 'derived' });
    expect(data.teamGoalsFor).toBe(47);
    expect(data.teamXgFor).toBe(40);
  });

  it('breaks ties by goals descending then playerId ascending', () => {
    const tieSnapshot = snapshot({
      skaters: [
        skater(203, 'ANA', 7, 5),
        skater(201, 'ANA', 7, 5),
        skater(202, 'ANA', 5, 3),
      ],
    });
    const data = buildFinishingLeaders(tieSnapshot, 'ANA').value!;
    expect(data.leaders.map((row) => row.playerId)).toEqual([201, 203, 202]);
  });

  it('returns fewer than five rows and keeps zero-difference bars safe', () => {
    const data = buildFinishingLeaders(
      snapshot({
        skaters: [skater(1, 'ANA', 5, 5), skater(2, 'ANA', 5, 5)],
      }),
      'ANA',
    ).value!;
    expect(data.leaders).toHaveLength(2);
    expect(data.maxAbsGoalsMinusXg).toBe(0);
    for (const row of data.leaders) {
      expect(row.bar).toEqual({ side: 'neutral', leftPct: 50, widthPct: 0 });
    }
  });

  it('shows an unavailable state when skater capability or team skater xG values are missing', () => {
    const noSkaterCapability = buildFinishingLeaders(
      snapshot({
        capabilities: {
          shotLevel: true,
          team: true,
          skater: false,
          goalie: true,
          gameLog: true,
          situation: true,
          periodSplits: true,
        },
      }),
      'ANA',
    );
    expect(noSkaterCapability.value).toBeNull();
    expect(noSkaterCapability.provenance).toBe('unavailable');
    expect(noSkaterCapability.reason).toMatch(/skater capability/i);

    const noValues = buildFinishingLeaders(
      snapshot({ skaters: [skater(1, 'ANA', undefined, 3)] }),
      'ANA',
    );
    expect(noValues.value).toBeNull();
    expect(noValues.reason).toMatch(/missing goals or xG/i);

    const noRecords = buildFinishingLeaders(snapshot({ skaters: [] }), 'ANA');
    expect(noRecords.value).toBeNull();
    expect(noRecords.reason).toMatch(/does not include skater records for ANA/i);
  });
});
