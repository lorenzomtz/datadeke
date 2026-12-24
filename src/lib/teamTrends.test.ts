import { describe, expect, it } from 'vitest';
import type {
  ProviderGameRecord,
  ProviderSnapshot,
  ProviderTeamRecord,
  TeamGame,
  TeamPayload,
} from '../types/data';
import {
  buildTeamTrends,
  buildTrendChartGeometry,
  formatTrendDate,
  formatTrendMode,
  formatTrendResult,
  nearestTrendPointIndex,
  trendPointValue,
  trendPointX,
  trendPointY,
  TREND_ROLLING_WINDOW,
} from './teamTrends';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'trend-model-1',
  syncedAt: '2026-12-23T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

const CAPABILITIES = {
  shotLevel: false,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
};

function providerGame(
  gameId: number,
  homeTeamAbbrev: string,
  awayTeamAbbrev: string,
  xgHome: number,
  xgAway: number,
  goalsHome: number,
  goalsAway: number,
): ProviderGameRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId,
    homeTeamAbbrev,
    awayTeamAbbrev,
    xgHome,
    xgAway,
    goalsHome,
    goalsAway,
  };
}

function officialGame(
  id: number,
  gameDate: string,
  homeTeamAbbrev: string,
  awayTeamAbbrev: string,
  teamAbbrev: string,
  homeScore: number,
  awayScore: number,
  lastPeriodType: 'REG' | 'OT' | 'SO' = 'REG',
): TeamGame {
  const isHome = homeTeamAbbrev === teamAbbrev;
  const opponentAbbrev = isHome ? awayTeamAbbrev : homeTeamAbbrev;
  const teamScore = isHome ? homeScore : awayScore;
  const opponentScore = isHome ? awayScore : homeScore;
  const result = teamScore > opponentScore ? 'W' : teamScore < opponentScore ? 'L' : 'T';
  const teamSide = (abbrev: string) => ({
    id: abbrev === teamAbbrev ? 24 : 99,
    abbrev,
    commonName: abbrev === 'ANA' ? 'Ducks' : 'Opponent',
    placeName: abbrev === 'ANA' ? 'Anaheim' : 'Test',
    score: abbrev === homeTeamAbbrev ? homeScore : awayScore,
    logo: null,
    darkLogo: null,
  });
  return {
    id,
    season: '20262027',
    gameType: 2,
    gameDate,
    startTimeUTC: `${gameDate}T02:00:00Z`,
    venue: null,
    neutralSite: false,
    state: 'OFF',
    scheduleState: 'OK',
    homeTeam: teamSide(homeTeamAbbrev),
    awayTeam: teamSide(awayTeamAbbrev),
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
  } as TeamGame;
}

function teamPayload(teamAbbrev: string, games: TeamGame[]): TeamPayload {
  return {
    schemaVersion: 1,
    season: '20262027',
    generatedAt: '2026-12-23T12:00:00.000Z',
    snapshotDate: '2026-12-23',
    team: {
      id: 24,
      abbrev: teamAbbrev,
      name: 'Anaheim Ducks',
      commonName: 'Ducks',
      placeName: 'Anaheim',
      conference: { abbrev: 'W', name: 'Western' },
      division: { abbrev: 'P', name: 'Pacific' },
      colors: { primary: '#000', secondary: '#111', accent: '#222' },
      logos: { light: '', dark: '' },
    },
    standings: null,
    roster: [],
    games,
    providers: {},
  };
}

function trendFixture() {
  const teamAbbrev = 'ANA';
  const games = [
    providerGame(1, 'ANA', 'BOS', 1, 3, 2, 1),
    providerGame(2, 'TOR', 'ANA', 1, 2, 2, 3),
    providerGame(3, 'ANA', 'EDM', 3, 2, 1, 4),
    providerGame(4, 'CGY', 'ANA', 0.5, 4, 3, 2),
    providerGame(5, 'ANA', 'WPG', 5, 2.5, 4, 2),
    providerGame(6, 'ANA', 'VGK', 6, 4, 5, 4),
  ];
  const official = [
    officialGame(1, '2026-10-01', 'ANA', 'BOS', teamAbbrev, 2, 1),
    officialGame(2, '2026-10-03', 'TOR', 'ANA', teamAbbrev, 2, 3),
    officialGame(3, '2026-10-05', 'ANA', 'EDM', teamAbbrev, 1, 4),
    officialGame(4, '2026-10-07', 'CGY', 'ANA', teamAbbrev, 3, 2, 'OT'),
    officialGame(5, '2026-10-09', 'ANA', 'WPG', teamAbbrev, 4, 2),
    officialGame(6, '2026-10-11', 'ANA', 'VGK', teamAbbrev, 5, 4),
  ];
  const record: ProviderTeamRecord = {
    ...META,
    attribution: { ...META.attribution },
    teamAbbrev,
    xgFor: 21,
    xgAgainst: 13,
    goalsFor: 17,
    goalsAgainst: 14,
    gamesPlayed: 6,
    attempts: 120,
  };
  const snapshot: ProviderSnapshot = {
    schemaVersion: 1,
    season: '20262027',
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: { ...CAPABILITIES },
    attribution: { ...META.attribution },
    teams: [record],
    games,
    skaters: [],
    goalies: [],
    shots: [],
  };
  return {
    snapshot,
    payload: teamPayload(teamAbbrev, official),
    official,
  };
}

describe('buildTeamTrends', () => {
  it('merges official game results with active-provider xG and derives rolling series and footer metrics', () => {
    const { snapshot, payload } = trendFixture();
    const result = buildTeamTrends(snapshot, ' ana ', payload);

    expect(result.provenance).toBe('derived');
    expect(result.reason).toBeNull();
    expect(result.metadata).toEqual(META);
    const trends = result.value;
    expect(trends).not.toBeNull();
    expect(trends!.points).toHaveLength(6);
    expect(trends!.points[0]).toMatchObject({
      gameId: 1,
      date: '2026-10-01',
      opponentAbbrev: 'BOS',
      opponentName: 'Test Opponent',
      isHome: true,
      result: 'W',
      teamScore: 2,
      opponentScore: 1,
      xgForPerGame: 1,
      xgAgainstPerGame: 3,
      xgForRolling: 1,
      xgAgainstRolling: 3,
    });
    expect(trends!.points[1]).toMatchObject({
      isHome: false,
      result: 'W',
      teamScore: 3,
      opponentScore: 2,
      xgForPerGame: 2,
      xgForRolling: 1.5,
      xgAgainstRolling: 2,
    });
    expect(trends!.points[3]).toMatchObject({
      result: 'OTL',
      teamScore: 2,
      opponentScore: 3,
      xgForPerGame: 4,
      xgForRolling: 2.5,
      xgAgainstPerGame: 0.5,
      xgAgainstRolling: 1.625,
    });
    expect(trends!.points[4].xgAgainstRolling).toBeCloseTo(1.8);
    expect(trends!.points[5]).toMatchObject({
      xgForPerGame: 6,
      xgAgainstPerGame: 4,
      xgForRolling: 4,
      xgAgainstRolling: 2,
    });
    expect(TREND_ROLLING_WINDOW).toBe(5);

    expect(trends!.summary.lastFiveXgFor).toMatchObject({
      value: 4,
      provenance: 'derived',
    });
    expect(trends!.summary.lastFiveXgAgainst.value).toBeCloseTo(2);
    expect(trends!.summary.lastTenXgShare.value).toBeCloseTo(21 / 34);
    expect(trends!.summary.attemptsPerGame).toMatchObject({
      value: 20,
      provenance: 'derived',
    });
  });

  it('returns unavailable with reasons when gameLog capability or required game values are missing', () => {
    const { snapshot, payload } = trendFixture();
    const noGameLog = buildTeamTrends(
      { ...snapshot, capabilities: { ...CAPABILITIES, gameLog: false } },
      'ANA',
      payload,
    );
    expect(gameLogValue(noGameLog)).toBeNull();
    expect(noGameLog.provenance).toBe('unavailable');
    expect(noGameLog.reason).toMatch(/gameLog capability/);

    const missingXg = snapshot.games.map((game) =>
      game.gameId === 2 ? { ...game, xgAway: undefined } : game,
    );
    const unavailable = buildTeamTrends({ ...snapshot, games: missingXg }, 'ANA', payload);
    expect(unavailable.value).toBeNull();
    expect(unavailable.reason).toMatch(/game 2/i);

    const missingRight = buildTeamTrends(snapshot, 'ANA', teamPayload('ANA', payload.games.slice(0, 2)));
    expect(missingRight.value).toBeNull();
    expect(missingRight.reason).toMatch(/game 3/i);
  });

  it('falls back to provider game dates when official games are not delivered, but never invents results', () => {
    const { snapshot } = trendFixture();
    const datedGames = snapshot.games.map((game, index) => ({
      ...game,
      gameDate: `2026-10-0${index + 1}`,
      perspective: undefined,
      lastPeriodType: undefined,
      homeTeam: {
        id: 1,
        abbrev: game.homeTeamAbbrev ?? '',
        commonName: null,
        placeName: null,
        score: game.goalsHome ?? null,
        logo: null,
        darkLogo: null,
      },
      awayTeam: {
        id: 2,
        abbrev: game.awayTeamAbbrev ?? '',
        commonName: null,
        placeName: null,
        score: game.goalsAway ?? null,
        logo: null,
        darkLogo: null,
      },
    }));
    const result = buildTeamTrends(
      { ...snapshot, games: datedGames },
      'ANA',
      null,
    );
    expect(result.value).not.toBeNull();
    expect(result.value!.points[0]).toMatchObject({
      date: '2026-10-01',
      opponentAbbrev: 'BOS',
      result: 'W',
      teamScore: 2,
      opponentScore: 1,
    });
    expect(result.value!.points[3].result).toBe('L');
    expect(result.value!.points[0].opponentName).toBe('BOS');
  });
});

describe('trend chart geometry and formatting', () => {
  it('pads the time and value domains so end dots and labels remain inside the plot', () => {
    const { snapshot, payload } = trendFixture();
    const points = buildTeamTrends(snapshot, 'ANA', payload).value!.points;
    const geometry = buildTrendChartGeometry(points, 'rolling', 720);
    const firstMs = Date.parse('2026-10-01T00:00:00Z');
    const lastMs = Date.parse('2026-10-11T00:00:00Z');

    expect(geometry.width).toBe(720);
    expect(geometry.xDomain[0]).toBeLessThan(firstMs);
    expect(geometry.xDomain[1]).toBeGreaterThan(lastMs);
    expect(geometry.yDomain[0]).toBe(0);
    expect(geometry.yDomain[1]).toBeGreaterThan(4);
    expect(buildTrendChartGeometry(points, 'perGame', 720).yDomain[1]).toBeGreaterThan(6);
    expect(trendPointX(points[0].date, geometry)).toBeGreaterThan(geometry.plotLeft);
    expect(trendPointX(points[points.length - 1].date, geometry)).toBeLessThan(geometry.plotRight);
    expect(trendPointY(4, geometry)).toBeGreaterThan(geometry.plotTop);
    expect(
      nearestTrendPointIndex(points, 'rolling', trendPointX(points[2].date, geometry), geometry),
    ).toBe(2);
    expect(nearestTrendPointIndex(points, 'rolling', 0, geometry)).toBe(0);
  });

  it('selects rolling or per-game values and formats dates, results, and modes', () => {
    const { snapshot, payload } = trendFixture();
    const points = buildTeamTrends(snapshot, 'ANA', payload).value!.points;
    expect(trendPointValue(points[4], 'rolling', 'xgFor')).toBe(3);
    expect(trendPointValue(points[4], 'perGame', 'xgFor')).toBe(5);
    expect(trendPointValue(points[4], 'rolling', 'xgAgainst')).toBeCloseTo(1.8);
    expect(trendPointValue(points[4], 'perGame', 'xgAgainst')).toBe(2.5);

    expect(formatTrendDate('2026-10-01')).toBe('Oct 1, 2026');
    expect(formatTrendDate('not-a-date')).toBe('not-a-date');
    expect(formatTrendMode('rolling')).toBe('Rolling 5');
    expect(formatTrendMode('perGame')).toBe('Per game');
    expect(formatTrendResult(points[0])).toBe('W · 2–1');
    expect(formatTrendResult({ ...points[0], result: null, teamScore: null, opponentScore: null })).toBe(
      'Result unavailable',
    );
  });
});

function gameLogValue(result: ReturnType<typeof buildTeamTrends>) {
  return result.value;
}
