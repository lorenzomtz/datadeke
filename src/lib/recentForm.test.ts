import { describe, expect, it } from 'vitest';
import type {
  ProviderGameRecord,
  ProviderSnapshot,
  StandingsRow,
  TeamGame,
  TeamPayload,
} from '../types/data';
import {
  buildRecentForm,
  formatDivisionRank,
  formatOrdinal,
  formatStreak,
  RECENT_FORM_GAME_COUNT,
} from './recentForm';
import { formatTrendDate } from './teamTrends';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'recent-form-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

const CAPABILITIES = {
  shotLevel: true,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
};

const STANDINGS: StandingsRow = {
  teamAbbrev: 'ANA',
  date: '2026-12-24',
  gameTypeId: 2,
  conferenceAbbrev: 'W',
  conferenceName: 'Western',
  divisionAbbrev: 'P',
  divisionName: 'Pacific',
  gamesPlayed: 39,
  wins: 18,
  losses: 18,
  otLosses: 3,
  ties: 0,
  points: 39,
  pointPctg: 0.5,
  winPctg: 0.4615,
  regulationWins: 16,
  regulationPlusOtWins: 18,
  shootoutWins: 0,
  shootoutLosses: 0,
  goalsFor: 140,
  goalsAgainst: 141,
  goalDifferential: -1,
  goalsForPctg: 3.58,
  goalDifferentialPctg: -0.025,
  streakCode: 'W',
  streakCount: 1,
  leagueSequence: 21,
  conferenceSequence: 11,
  divisionSequence: 4,
  wildcardSequence: 5,
  home: {
    gamesPlayed: 18,
    wins: 9,
    losses: 7,
    otLosses: 2,
    points: 20,
    goalsFor: 73,
    goalsAgainst: 64,
    goalDifferential: 9,
  },
  road: {
    gamesPlayed: 21,
    wins: 9,
    losses: 11,
    otLosses: 1,
    points: 19,
    goalsFor: 67,
    goalsAgainst: 77,
    goalDifferential: -10,
  },
  last10: {
    gamesPlayed: 10,
    wins: 6,
    losses: 3,
    otLosses: 1,
    points: 13,
    goalsFor: 33,
    goalsAgainst: 31,
    goalDifferential: 2,
  },
};

function providerGame(
  gameId: number,
  homeTeamAbbrev: string,
  awayTeamAbbrev: string,
  xgHome: number,
  xgAway: number,
): ProviderGameRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId,
    homeTeamAbbrev,
    awayTeamAbbrev,
    xgHome,
    xgAway,
    goalsHome: 3,
    goalsAway: 2,
  };
}

function officialGame(
  id: number,
  date: string,
  homeAbbrev: string,
  awayAbbrev: string,
  homeScore: number,
  awayScore: number,
  options: {
    state?: 'OFF' | 'FUT';
    lastPeriodType?: 'REG' | 'OT' | 'SO';
    opponentCommonName?: string;
    opponentPlaceName?: string;
    opponentLogo?: string | null;
  } = {},
): TeamGame {
  const isHome = homeAbbrev === 'ANA';
  const opponentAbbrev = isHome ? awayAbbrev : homeAbbrev;
  const teamScore = isHome ? homeScore : awayScore;
  const opponentScore = isHome ? awayScore : homeScore;
  const result =
    teamScore > opponentScore ? 'W' : teamScore < opponentScore ? 'L' : 'T';
  const side = (abbrev: string) => {
    const isAnaheim = abbrev === 'ANA';
    const isOpponent = abbrev === opponentAbbrev;
    return {
      id: isAnaheim ? 24 : 99,
      abbrev,
      commonName: isAnaheim
        ? 'Ducks'
        : isOpponent
          ? options.opponentCommonName ?? `${abbrev} Common`
          : `${abbrev} Common`,
      placeName: isAnaheim
        ? 'Anaheim'
        : isOpponent
          ? options.opponentPlaceName ?? `${abbrev} Place`
          : `${abbrev} Place`,
      score: abbrev === homeAbbrev ? homeScore : awayScore,
      logo: isAnaheim ? 'https://example.test/ANA.svg' : options.opponentLogo ?? null,
      darkLogo: null,
    };
  };
  const lastPeriodType = options.lastPeriodType ?? 'REG';
  return {
    id,
    season: '20262027',
    gameType: 2,
    gameDate: date,
    startTimeUTC: `${date}T02:00:00Z`,
    venue: null,
    neutralSite: false,
    state: options.state ?? 'OFF',
    scheduleState: 'OK',
    homeTeam: side(homeAbbrev),
    awayTeam: side(awayAbbrev),
    period: lastPeriodType === 'REG' ? 3 : 4,
    lastPeriodType,
    winningGoalie: null,
    winningGoalScorer: null,
    perspective: {
      isHome,
      opponentAbbrev,
      teamScore,
      opponentScore,
      result,
    },
  };
}

function teamPayload(games: TeamGame[], standings: StandingsRow | null = STANDINGS): TeamPayload {
  return {
    schemaVersion: 1,
    season: '20262027',
    generatedAt: META.syncedAt,
    snapshotDate: '2026-12-24',
    team: {
      id: 24,
      abbrev: 'ANA',
      name: 'Anaheim Ducks',
      commonName: 'Ducks',
      placeName: 'Anaheim',
      conference: { abbrev: 'W', name: 'Western' },
      division: { abbrev: 'P', name: 'Pacific' },
      colors: { primary: '#000', secondary: '#111', accent: '#222' },
      logos: { light: '', dark: '' },
    },
    standings,
    roster: [],
    games,
    providers: {},
  };
}

function snapshot(options: {
  games?: ProviderGameRecord[];
  gameLog?: boolean;
} = {}): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: '20262027',
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: { ...CAPABILITIES, gameLog: options.gameLog ?? true },
    attribution: { ...META.attribution },
    teams: [],
    games: options.games ?? [
      providerGame(101, 'TOR', 'ANA', 2.698, 3.326),
      providerGame(102, 'ANA', 'VAN', 3.078, 1.012),
      providerGame(103, 'MIN', 'ANA', 2.523, 1.967),
      providerGame(104, 'EDM', 'ANA', 4.017, 4.845),
      providerGame(105, 'ANA', 'VGK', 4.384, 2.77),
    ],
    skaters: [],
    goalies: [],
    shots: [],
  };
}

function recentGames(): TeamGame[] {
  return [
    officialGame(106, '2026-12-28', 'ANA', 'SEA', 4, 2, { state: 'FUT' }),
    officialGame(101, '2026-12-13', 'TOR', 'ANA', 3, 4, {
      lastPeriodType: 'OT',
      opponentCommonName: 'Maple Leafs',
      opponentPlaceName: 'Toronto',
    }),
    officialGame(105, '2026-12-22', 'ANA', 'VGK', 3, 1, {
      opponentCommonName: 'Golden Knights',
      opponentPlaceName: 'Vegas',
      opponentLogo: 'https://example.test/VGK.svg',
    }),
    officialGame(104, '2026-12-20', 'EDM', 'ANA', 3, 2, {
      opponentCommonName: 'Oilers',
      opponentPlaceName: 'Edmonton',
    }),
    officialGame(103, '2026-12-18', 'MIN', 'ANA', 3, 2, {
      lastPeriodType: 'SO',
      opponentCommonName: 'Wild',
      opponentPlaceName: 'Minnesota',
    }),
    officialGame(102, '2026-12-16', 'ANA', 'VAN', 4, 2, {
      opponentCommonName: 'Canucks',
      opponentPlaceName: 'Vancouver',
    }),
    officialGame(100, '2026-12-10', 'ANA', 'BOS', 1, 0, {
      opponentCommonName: 'Bruins',
      opponentPlaceName: 'Boston',
    }),
  ];
}

describe('buildRecentForm', () => {
  it('returns the five most recent completed games newest first with scores, record, xG, and standings context', () => {
    const result = buildRecentForm(snapshot(), 'ana', teamPayload(recentGames()));

    expect(result.provenance).toBe('derived');
    const data = result.value!;
    expect(data.teamAbbrev).toBe('ANA');
    expect(data.snapshotDate).toBe('2026-12-24');
    expect(RECENT_FORM_GAME_COUNT).toBe(5);
    expect(data.games.map((game) => game.gameId)).toEqual([105, 104, 103, 102, 101]);
    expect(data.record).toEqual({ wins: 3, losses: 1, otLosses: 1 });
    expect(data.recordLabel).toBe('3-1-1');
    expect(data.xgStatus).toBe('available');
    expect(data.xgUnavailableReason).toBeNull();
    expect(data.streak).toBe('W1');
    expect(data.last10).toBe('6-3-1');
    expect(data.divisionRank).toBe('4th in Pacific');

    const first = data.games[0];
    expect(first).toMatchObject({
      gameId: 105,
      date: '2026-12-22',
      opponentAbbrev: 'VGK',
      opponentName: 'Golden Knights',
      opponentLogoUrl: 'https://example.test/VGK.svg',
      isHome: true,
      result: 'W',
      teamScore: 3,
      opponentScore: 1,
      xgFor: 4.384,
      xgAgainst: 2.77,
    });

    const second = data.games[1];
    expect(second).toMatchObject({
      gameId: 104,
      opponentAbbrev: 'EDM',
      opponentName: 'Oilers',
      isHome: false,
      result: 'L',
      teamScore: 2,
      opponentScore: 3,
      xgFor: 4.845,
      xgAgainst: 4.017,
    });

    const third = data.games[2];
    expect(third).toMatchObject({
      gameId: 103,
      result: 'OTL',
      teamScore: 2,
      opponentScore: 3,
      xgFor: 1.967,
      xgAgainst: 2.523,
    });
    expect(third.opponentLogoUrl).toBeNull();
  });

  it('keeps scores and results while noting xG unavailable when the model lacks gameLog capability', () => {
    const result = buildRecentForm(
      snapshot({ games: [], gameLog: false }),
      'ANA',
      teamPayload(recentGames()),
    );

    const data = result.value!;
    expect(data.games).toHaveLength(5);
    expect(data.recordLabel).toBe('3-1-1');
    expect(data.xgStatus).toBe('unavailable');
    expect(data.xgUnavailableReason).toMatch(/gameLog capability unavailable/i);
    expect(data.games.every((game) => game.xgFor === null && game.xgAgainst === null)).toBe(true);
    expect(data.games[0]).toMatchObject({
      result: 'W',
      teamScore: 3,
      opponentScore: 1,
    });
  });

  it('marks xG partial when some recent games have no game-log values', () => {
    const partialGames = snapshot().games.filter((game) => game.gameId !== 103);
    const data = buildRecentForm(
      snapshot({ games: partialGames }),
      'ANA',
      teamPayload(recentGames()),
    ).value!;

    expect(data.xgStatus).toBe('partial');
    expect(data.xgUnavailableReason).toBeNull();
    expect(data.games.find((game) => game.gameId === 103)).toMatchObject({
      xgFor: null,
      xgAgainst: null,
    });
    expect(data.games.find((game) => game.gameId === 105)).toMatchObject({
      xgFor: 4.384,
      xgAgainst: 2.77,
    });
  });

  it('returns unavailable standings context without zero-filling', () => {
    const data = buildRecentForm(
      snapshot(),
      'ANA',
      teamPayload(recentGames(), {
        ...STANDINGS,
        streakCode: null,
        streakCount: null,
        divisionName: '',
        last10: {
          ...STANDINGS.last10,
          wins: Number.NaN,
        },
      }),
    ).value!;

    expect(data.streak).toBeNull();
    expect(data.last10).toBeNull();
    expect(data.divisionRank).toBeNull();
  });

  it('returns unavailable when a selected completed game lacks an official result or score', () => {
    const broken = officialGame(105, '2026-12-22', 'ANA', 'VGK', 3, 1);
    const games = recentGames().map((game) =>
      game.id === 105
        ? {
            ...broken,
            homeTeam: { ...broken.homeTeam, score: null },
            awayTeam: { ...broken.awayTeam, score: null },
            perspective: {
              ...broken.perspective!,
              teamScore: null,
              opponentScore: null,
              result: null,
            },
          }
        : game,
    );
    const result = buildRecentForm(snapshot(), 'ANA', teamPayload(games));
    expect(result.value).toBeNull();
    expect(result.reason).toMatch(/missing an official result or final score/i);
  });

  it('returns unavailable when official games or team schedule payload is missing', () => {
    const noPayload = buildRecentForm(snapshot(), 'ANA', null);
    expect(noPayload.value).toBeNull();
    expect(noPayload.reason).toMatch(/schedule and results are unavailable/i);

    const noCompleted = buildRecentForm(
      snapshot(),
      'ANA',
      teamPayload([officialGame(106, '2026-12-28', 'ANA', 'SEA', 4, 2, { state: 'FUT' })]),
    );
    expect(noCompleted.value).toBeNull();
    expect(noCompleted.reason).toMatch(/No completed games/i);
  });
});

describe('recent form formatting', () => {
  it('formats dates, streaks, ordinals, and division rank', () => {
    expect(formatTrendDate('2026-12-22')).toBe('Dec 22, 2026');
    expect(formatStreak('W', 3)).toBe('W3');
    expect(formatStreak('L', 2)).toBe('L2');
    expect(formatStreak('OT', 1)).toBe('OT1');
    expect(formatStreak(null, 1)).toBeNull();
    expect(formatStreak('W', 0)).toBeNull();
    expect(formatOrdinal(1)).toBe('1st');
    expect(formatOrdinal(2)).toBe('2nd');
    expect(formatOrdinal(3)).toBe('3rd');
    expect(formatOrdinal(4)).toBe('4th');
    expect(formatOrdinal(11)).toBe('11th');
    expect(formatOrdinal(12)).toBe('12th');
    expect(formatOrdinal(13)).toBe('13th');
    expect(formatOrdinal(21)).toBe('21st');
    expect(formatDivisionRank(4, 'Pacific')).toBe('4th in Pacific');
    expect(formatDivisionRank(null, 'Pacific')).toBeNull();
    expect(formatDivisionRank(4, '')).toBeNull();
  });
});
