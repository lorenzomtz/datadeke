import { describe, expect, it } from 'vitest';
import type {
  GoalieSeason,
  PlayerRef,
  ProviderPlayerRecord,
  ProviderSnapshot,
  Shot,
} from '../types/data';
import {
  GOALIE_GSAX_SHOT_FORMULA,
  deriveGoalieXgAgainst,
} from './derivedAnalytics';
import {
  buildGoaltendingCard,
  createEmptyGoalieOfficialStats,
  formatGoalieCount,
  formatGoalieGaa,
  formatGoalieSavePct,
  formatGoalieXgAgainst,
  formatGsax,
  gsaxSourceLabel,
  gsaxTone,
  parseGoalieOfficialStats,
  type GoalieOfficialStats,
} from './goaltendingCard';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'goalie-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function playerRef(
  playerId: number,
  name: string,
  overrides: Partial<PlayerRef> = {},
): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(' ')
      .map((part) => part[0])
      .join(''),
    teamAbbrev: 'ANA',
    sweaterNumber: null,
    positionCode: 'G',
    positionGroup: 'goalie',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
    ...overrides,
  };
}

function officialStats(overrides: Partial<GoalieOfficialStats> = {}): GoalieOfficialStats {
  return {
    gamesPlayed: 19,
    goalsAgainstAverage: 4.001062,
    savePercentage: 0.848416,
    goalsAgainst: 67,
    saves: 375,
    shutouts: 0,
    ...overrides,
  };
}

function goalieRecord(
  playerId: number,
  overrides: Partial<ProviderPlayerRecord> = {},
): ProviderPlayerRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    playerId,
    teamAbbrev: 'ANA',
    xg: 50,
    goals: 45,
    ...overrides,
  };
}

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    playerId: 101,
    xg: 0.25,
    goal: false,
    goalieId: 1,
    goalieInNet: true,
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

describe('buildGoaltendingCard', () => {
  it('ranks active roster goalies by games played and derives GSAx from in-net shots', () => {
    const roster = [
      playerRef(1, 'Lukas Dostal', { sweaterNumber: 1 }),
      playerRef(2, 'Ville Husso', { sweaterNumber: 33 }),
      playerRef(3, 'Laurent Brossoit'),
      playerRef(4, 'Inactive Goalie', { active: false }),
    ];
    const statsByPlayer = new Map<number, GoalieOfficialStats>([
      [1, officialStats()],
      [
        2,
        officialStats({
          gamesPlayed: 16,
          goalsAgainstAverage: 3.083235,
          savePercentage: 0.874636,
          goalsAgainst: 43,
          saves: 300,
          shutouts: 0,
        }),
      ],
      [
        3,
        officialStats({
          gamesPlayed: 8,
          goalsAgainstAverage: 3.284441,
          savePercentage: 0.87,
          goalsAgainst: 26,
          saves: 174,
          shutouts: 1,
        }),
      ],
    ]);
    const result = buildGoaltendingCard(
      snapshot({
        goalies: [
          goalieRecord(1, { xg: 54.1, goals: 67 }),
          goalieRecord(2, { xgAgainst: 39.69, xg: 39.62, goals: 44 }),
        ],
        shots: [
          shot({ goalieId: 1, xg: 0.4, goal: true }),
          shot({ goalieId: 1, xg: 0.1, goal: false }),
          shot({ goalieId: 1, goalieInNet: false, xg: 0.9, goal: true }),
          shot({ goalieId: 2, xg: 0.3, goal: false }),
          shot({ goalieId: 99, xg: 0.7, goal: true }),
        ],
      }),
      'ana',
      { roster, officialStatsByPlayer: statsByPlayer },
    );

    expect(result.provenance).toBe('derived');
    const data = result.value!;
    expect(data.teamAbbrev).toBe('ANA');
    expect(data.activeGoalieCount).toBe(3);
    expect(data.rows).toHaveLength(2);
    expect(data.rows.map((row) => [row.name, row.role])).toEqual([
      ['Lukas Dostal', 'Starter'],
      ['Ville Husso', 'Backup'],
    ]);
    expect(data.rows[0].sweaterNumber).toBe(1);
    expect(data.rows[0].official).toMatchObject({
      gamesPlayed: 19,
      goalsAgainstAverage: 4.001062,
      savePercentage: 0.848416,
      goalsAgainst: 67,
      saves: 375,
      shutouts: 0,
    });
    expect(data.rows[0].xgAgainst).toMatchObject({ value: 54.1, provenance: 'provider' });
    expect(data.rows[0].gsax.value).toBeCloseTo(-0.5);
    expect(data.rows[0].gsax.provenance).toBe('derived');
    expect(gsaxSourceLabel(data.rows[0].gsax)).toContain(GOALIE_GSAX_SHOT_FORMULA);
    expect(data.rows[1].xgAgainst).toMatchObject({ value: 39.69, provenance: 'provider' });
    expect(data.rows[1].gsax.value).toBeCloseTo(0.3);
  });

  it('uses provider-published GSAx when present and labels it as provider-published', () => {
    const result = buildGoaltendingCard(
      snapshot({
        capabilities: {
          shotLevel: false,
          team: true,
          skater: true,
          goalie: true,
          gameLog: true,
          situation: true,
          periodSplits: false,
        },
        goalies: [
          goalieRecord(1, { xgAgainst: 23.56, xg: 23.56, goals: 26, gsax: -2.44 }),
        ],
      }),
      'ANA',
      {
        roster: [playerRef(1, 'Laurent Brossoit')],
        officialStatsByPlayer: new Map([[1, officialStats({ gamesPlayed: 8 })]]),
      },
    );

    const row = result.value!.rows[0];
    expect(row.role).toBe('Starter');
    expect(row.gsax).toMatchObject({ value: -2.44, provenance: 'provider' });
    expect(gsaxSourceLabel(row.gsax)).toBe('Provider-published GSAx');
    expect(row.xgAgainst).toMatchObject({ value: 23.56, provenance: 'provider' });
    expect(gsaxTone(row.gsax.value)).toBe('negative');
  });

  it('keeps official stats and xGA faced visible when aggregate-only GSAx is unavailable', () => {
    const result = buildGoaltendingCard(
      snapshot({
        capabilities: {
          shotLevel: false,
          team: true,
          skater: true,
          goalie: true,
          gameLog: true,
          situation: true,
          periodSplits: false,
        },
        goalies: [goalieRecord(1, { xgAgainst: 23.1, xg: 23.1, goals: 26 })],
      }),
      'ANA',
      {
        roster: [playerRef(1, 'Laurent Brossoit')],
        officialStatsByPlayer: new Map([[1, officialStats({ gamesPlayed: 8 })]]),
      },
    );

    const row = result.value!.rows[0];
    expect(row.official.gamesPlayed).toBe(8);
    expect(row.official.saves).toBe(375);
    expect(row.xgAgainst).toMatchObject({ value: 23.1, provenance: 'provider' });
    expect(row.gsax.value).toBeNull();
    expect(row.gsax.provenance).toBe('unavailable');
    expect(row.gsax.reason).toMatch(/neither a GSAx\/GSAA field nor shot-level xG/i);
    expect(gsaxSourceLabel(row.gsax)).toBe('GSAx unavailable');
  });

  it('returns unavailable values instead of zero when official or provider goalie fields are missing', () => {
    const result = buildGoaltendingCard(snapshot({ goalies: [] }), 'ANA', {
      roster: [playerRef(1, 'Missing Data')],
    });
    const row = result.value!.rows[0];
    expect(row.official).toEqual(createEmptyGoalieOfficialStats());
    expect(row.xgAgainst.value).toBeNull();
    expect(row.xgAgainst.provenance).toBe('unavailable');
    expect(row.gsax.value).toBeNull();
    expect(row.gsax.provenance).toBe('unavailable');
  });

  it('sorts with provider games played when official games played is missing', () => {
    const result = buildGoaltendingCard(
      snapshot({
        goalies: [
          goalieRecord(1, { gamesPlayed: 5 }),
          goalieRecord(2, { gamesPlayed: 12 }),
        ],
      }),
      'ANA',
      {
        roster: [playerRef(1, 'Low GP'), playerRef(2, 'High GP')],
        officialStatsByPlayer: new Map([
          [1, officialStats({ gamesPlayed: null })],
          [2, officialStats({ gamesPlayed: null })],
        ]),
      },
    );
    expect(result.value!.rows.map((row) => row.name)).toEqual(['High GP', 'Low GP']);
  });

  it('selects the top two active roster goalies for all 32 teams', () => {
    const teamAbbrevs = [
      'ANA', 'BOS', 'BUF', 'CAR', 'CBJ', 'CGY', 'CHI', 'COL',
      'DAL', 'DET', 'EDM', 'FLA', 'LAK', 'MIN', 'MTL', 'NJD',
      'NSH', 'NYI', 'NYR', 'OTT', 'PHI', 'PIT', 'SEA', 'SJS',
      'STL', 'TBL', 'TOR', 'UTA', 'VAN', 'VGK', 'WPG', 'WSH',
    ];
    const roster: PlayerRef[] = [];
    const statsByPlayer = new Map<number, GoalieOfficialStats>();
    const goalies: ProviderPlayerRecord[] = [];
    for (const [index, teamAbbrev] of teamAbbrevs.entries()) {
      const starterId = 1000 + index * 10 + 1;
      const backupId = starterId + 1;
      const thirdId = starterId + 2;
      roster.push(
        playerRef(backupId, `${teamAbbrev} Backup`, { teamAbbrev }),
        playerRef(thirdId, `${teamAbbrev} Third`, { teamAbbrev }),
        playerRef(starterId, `${teamAbbrev} Starter`, { teamAbbrev }),
      );
      statsByPlayer.set(starterId, officialStats({ gamesPlayed: 20 + index }));
      statsByPlayer.set(backupId, officialStats({ gamesPlayed: 10 + index }));
      statsByPlayer.set(thirdId, officialStats({ gamesPlayed: 2 }));
      goalies.push(
        goalieRecord(starterId, { teamAbbrev, xg: 30 }),
        goalieRecord(backupId, { teamAbbrev, xg: 15 }),
        goalieRecord(thirdId, { teamAbbrev, xg: 5 }),
      );
    }

    for (const [index, teamAbbrev] of teamAbbrevs.entries()) {
      const starterId = 1000 + index * 10 + 1;
      const result = buildGoaltendingCard(snapshot({ goalies }), teamAbbrev, {
        roster,
        officialStatsByPlayer: statsByPlayer,
      });
      expect(result.value, teamAbbrev).not.toBeNull();
      expect(result.value!.rows).toHaveLength(2);
      expect(result.value!.activeGoalieCount).toBe(3);
      expect(result.value!.rows[0]).toMatchObject({
        playerId: starterId,
        name: `${teamAbbrev} Starter`,
        role: 'Starter',
      });
      expect(result.value!.rows[1].role).toBe('Backup');
    }
  });

  it('labels rows without official or provider games played as generic goalies', () => {
    const result = buildGoaltendingCard(
      snapshot({ goalies: [goalieRecord(1), goalieRecord(2)] }),
      'ANA',
      {
        roster: [playerRef(1, 'No GP One'), playerRef(2, 'No GP Two')],
        officialStatsByPlayer: new Map([
          [1, officialStats({ gamesPlayed: null })],
          [2, officialStats({ gamesPlayed: null })],
        ]),
      },
    );
    expect(result.value!.rows.map((row) => row.role)).toEqual(['Goalie', 'Goalie']);
  });

  it('requires goalie capability and at least one active roster goalie', () => {
    const noCapability = buildGoaltendingCard(
      snapshot({
        capabilities: {
          shotLevel: true,
          team: true,
          skater: true,
          goalie: false,
          gameLog: true,
          situation: true,
          periodSplits: true,
        },
      }),
      'ANA',
      { roster: [playerRef(1, 'Lukas Dostal')] },
    );
    expect(noCapability.value).toBeNull();
    expect(noCapability.reason).toMatch(/goalie capability unavailable/i);

    const noRoster = buildGoaltendingCard(snapshot(), 'ANA', {
      roster: [playerRef(1, 'Inactive', { active: false }), playerRef(2, 'Other Team', { teamAbbrev: 'EDM' })],
    });
    expect(noRoster.value).toBeNull();
    expect(noRoster.reason).toMatch(/No active roster goalies/i);
  });
});

describe('goalie official stats and formatting', () => {
  it('parses official goalie season stats and ignores skater stats', () => {
    const season: GoalieSeason = {
      playerId: 1,
      teamAbbrev: 'ANA',
      season: '20262027',
      gameType: 2,
      gamesPlayed: 19,
      gamesStarted: 18,
      wins: 6,
      losses: 10,
      overtimeLosses: 1,
      goalsAgainstAverage: 4.001062,
      savePercentage: 0.848416,
      shotsAgainst: 442,
      saves: 375,
      goalsAgainst: 67,
      shutouts: 0,
      goals: 0,
      assists: 2,
      points: 2,
      penaltyMinutes: 0,
      timeOnIce: 60284,
    };
    expect(parseGoalieOfficialStats(season)).toEqual({
      gamesPlayed: 19,
      goalsAgainstAverage: 4.001062,
      savePercentage: 0.848416,
      goalsAgainst: 67,
      saves: 375,
      shutouts: 0,
    });
    expect(parseGoalieOfficialStats(null)).toEqual(createEmptyGoalieOfficialStats());
    expect(
      parseGoalieOfficialStats({
        playerId: 2,
        teamAbbrev: 'ANA',
        season: '20262027',
        gameType: 2,
        gamesPlayed: 10,
        goals: 5,
        assists: 2,
        points: 7,
        plusMinus: 1,
        penaltyMinutes: 2,
        powerPlayGoals: 1,
        shorthandedGoals: 0,
        gameWinningGoals: 1,
        overtimeGoals: 0,
        shots: 20,
        shootingPctg: 25,
        avgTimeOnIcePerGame: 900,
        avgShiftsPerGame: 18,
        faceoffWinPctg: 50,
      }),
    ).toEqual(createEmptyGoalieOfficialStats());
  });

  it('selects xgAgainst first, falls back to xg, and reports invalid or missing fields', () => {
    const withBoth = snapshot({
      goalies: [goalieRecord(1, { xgAgainst: 12.3, xg: 99 })],
    });
    expect(deriveGoalieXgAgainst(withBoth, 1)).toMatchObject({
      value: 12.3,
      provenance: 'provider',
    });
    const withXg = snapshot({ goalies: [goalieRecord(1, { xg: 12.3 })] });
    expect(deriveGoalieXgAgainst(withXg, 1)).toMatchObject({
      value: 12.3,
      provenance: 'provider',
    });
    const invalid = snapshot({
      goalies: [goalieRecord(1, { xgAgainst: Number.NaN, xg: 12.3 })],
    });
    expect(deriveGoalieXgAgainst(invalid, 1)).toMatchObject({
      value: null,
      provenance: 'unavailable',
    });
    expect(deriveGoalieXgAgainst(snapshot({ goalies: [] }), 1).value).toBeNull();
    const missing = snapshot({ goalies: [goalieRecord(1, { xg: undefined })] });
    expect(deriveGoalieXgAgainst(missing, 1).reason).toMatch(/no xgAgainst or xg field/i);
  });

  it('formats traditional stats, xGA faced, and signed GSAx semantics', () => {
    expect(formatGoalieGaa(4.001062)).toBe('4.00');
    expect(formatGoalieSavePct(0.848416)).toBe('84.8%');
    expect(formatGoalieCount(375)).toBe('375');
    expect(formatGoalieXgAgainst(54.1)).toBe('54.1');
    expect(formatGsax(2.44)).toBe('+2.44');
    expect(formatGsax(-2.44)).toBe('-2.44');
    expect(formatGsax(0)).toBe('0.00');
    expect(gsaxTone(2.44)).toBe('positive');
    expect(gsaxTone(-2.44)).toBe('negative');
    expect(gsaxTone(0.001)).toBe('neutral');
    expect(gsaxTone(null)).toBe('neutral');
  });
});
