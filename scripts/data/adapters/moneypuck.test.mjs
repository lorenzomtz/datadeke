// @vitest-environment node
import { deflateRawSync } from 'node:zlib';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TEAM_COLORS } from '../team-colors.mjs';
import { loadProviderSnapshots } from '../providers.mjs';

const NOW = new Date('2026-12-22T18:00:00Z');
const silentLogger = { info() {}, warn() {}, error() {} };
const SEASON = '20262027';
const YEAR = '2026';
const TEAMS = Object.keys(TEAM_COLORS).sort();
const tempDirs = [];

async function makeTempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-moneypuck-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function csv(rows) {
  return `${rows.map((fields) => fields.join(',')).join('\n')}\n`;
}

function createZip(fileName, content) {
  const name = Buffer.from(fileName, 'utf8');
  const raw = Buffer.from(content, 'utf8');
  const compressed = deflateRawSync(raw);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0, 10);
  local.writeUInt16LE(0, 12);
  local.writeUInt32LE(0, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  const localData = Buffer.concat([local, name, compressed]);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(0, 12);
  central.writeUInt16LE(0, 14);
  central.writeUInt32LE(0, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(0, 42);
  const centralData = Buffer.concat([central, name]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralData.length, 12);
  eocd.writeUInt32LE(localData.length, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([localData, centralData, eocd]);
}

function createMoneyPuckFixture() {
  const seasonStartYear = Number(YEAR);
  const gameCount = 16;
  const teamsRows = [
    [
      'team',
      'season',
      'name',
      'team',
      'position',
      'situation',
      'games_played',
      'iceTime',
      'xGoalsFor',
      'xGoalsAgainst',
      'goalsFor',
      'goalsAgainst',
      'shotAttemptsFor',
      'shotsOnGoalFor',
    ],
  ];
  const skatersRows = [
    [
      'playerId',
      'season',
      'name',
      'team',
      'position',
      'situation',
      'icetime',
      'I_F_xGoals',
      'I_F_goals',
      'I_F_shotsOnGoal',
      'I_F_shotAttempts',
    ],
  ];
  const goaliesRows = [
    [
      'playerId',
      'season',
      'name',
      'team',
      'position',
      'situation',
      'icetime',
      'xGoals',
      'goals',
      'unblocked_shot_attempts',
      'ongoal',
      'blocked_shot_attempts',
    ],
  ];

  TEAMS.forEach((team, index) => {
    const xgFor = 40 + index + 0.5;
    const xgAgainst = 35 + index + 0.25;
    for (const situation of ['all', '5on5']) {
      const factor = situation === 'all' ? 1 : 0.8;
      teamsRows.push([
        team,
        YEAR,
        team,
        team,
        'Team Level',
        situation,
        '1',
        String(Math.round(60000 * factor)),
        String(xgFor * factor),
        String(xgAgainst * factor),
        String(20 + index),
        String(15 + index),
        String(Math.round((120 + index) * factor)),
        String(Math.round((70 + index) * factor)),
      ]);
    }

    const playerId = 900000 + index;
    for (const situation of ['all', '5on5']) {
      const factor = situation === 'all' ? 1 : 0.75;
      skatersRows.push([
        String(playerId),
        YEAR,
        `Skater ${index}`,
        team,
        'C',
        situation,
        String(Math.round(12000 * factor)),
        String((5 + index / 10) * factor),
        String(6 + index),
        String(30 + index),
        String(50 + index),
      ]);
    }

    const goalieId = 950000 + index;
    for (const situation of ['all', '5on5']) {
      const factor = situation === 'all' ? 1 : 0.75;
      goaliesRows.push([
        String(goalieId),
        YEAR,
        `Goalie ${index}`,
        team,
        'G',
        situation,
        String(Math.round(24000 * factor)),
        String((12 + index / 10) * factor),
        String(10 + index),
        String(100 + index),
        String(60 + index),
        String(20 + index),
      ]);
    }
  });

  const gamesRows = [
    [
      'team',
      'season',
      'name',
      'gameId',
      'playerTeam',
      'opposingTeam',
      'home_or_away',
      'gameDate',
      'position',
      'situation',
      'xGoalsFor',
      'xGoalsAgainst',
      'goalsFor',
      'goalsAgainst',
      'shotsOnGoalFor',
      'shotAttemptsFor',
      'iceTime',
      'playoffGame',
    ],
  ];
  // Older-season and playoff rows should be ignored by the current-season adapter.
  gamesRows.push([
    'ANA',
    '2025',
    'ANA',
    '2025020001',
    'ANA',
    'BOS',
    'HOME',
    '20251001',
    'Team Level',
    'all',
    '99',
    '0',
    '9',
    '0',
    '99',
    '150',
    '3600',
    '0',
  ]);
  for (const [team, opponent, side] of [
    [TEAMS[0], TEAMS[1], 'HOME'],
    [TEAMS[1], TEAMS[0], 'AWAY'],
  ]) {
    gamesRows.push([
      team,
      YEAR,
      team,
      '2026029999',
      team,
      opponent,
      side,
      '20261220',
      'Team Level',
      'all',
      '9',
      '1',
      '8',
      '0',
      '40',
      '80',
      '3600',
      '1',
    ]);
  }

  const shotRows = [
    [
      'shotID',
      'event',
      'game_id',
      'season',
      'isPlayoffGame',
      'team',
      'teamCode',
      'homeTeamCode',
      'awayTeamCode',
      'homeSkatersOnIce',
      'awaySkatersOnIce',
      'period',
      'time',
      'shotType',
      'shotOnEmptyNet',
      'shotWasOnGoal',
      'xGoal',
      'goal',
      'goalieIdForShot',
      'shooterPlayerId',
      'xCord',
      'yCord',
      'xCordAdjusted',
      'yCordAdjusted',
      'arenaAdjustedXCord',
      'arenaAdjustedYCord',
      'arenaAdjustedShotDistance',
      'shotDistance',
    ],
  ];
  let shotId = 0;

  for (let gameIndex = 0; gameIndex < gameCount; gameIndex += 1) {
    const homeIndex = gameIndex * 2;
    const awayIndex = homeIndex + 1;
    const homeTeam = TEAMS[homeIndex];
    const awayTeam = TEAMS[awayIndex];
    const gameId = `2026${'02'}${String(gameIndex + 1).padStart(4, '0')}`;
    const shotGameId = String(20000 + gameIndex + 1);
    const gameDate = `2026${String(10 + Math.floor(gameIndex / 28)).padStart(2, '0')}${String((gameIndex % 28) + 1).padStart(2, '0')}`;
    const homePlayer = 900000 + homeIndex;
    const awayPlayer = 900000 + awayIndex;
    const homeGoalie = 950000 + homeIndex;
    const awayGoalie = 950000 + awayIndex;

    for (const situation of ['all', '5on5']) {
      const factor = situation === 'all' ? 1 : 0.8;
      gamesRows.push([
        homeTeam,
        YEAR,
        homeTeam,
        gameId,
        homeTeam,
        awayTeam,
        'HOME',
        gameDate,
        'Team Level',
        situation,
        String((3.25 + gameIndex / 10) * factor),
        String((2.5 + gameIndex / 20) * factor),
        '3',
        '2',
        '31',
        '64',
        '3600',
        '0',
      ]);
      gamesRows.push([
        awayTeam,
        YEAR,
        awayTeam,
        gameId,
        awayTeam,
        homeTeam,
        'AWAY',
        gameDate,
        'Team Level',
        situation,
        String((2.5 + gameIndex / 20) * factor),
        String((3.25 + gameIndex / 10) * factor),
        '2',
        '3',
        '27',
        '58',
        '3600',
        '0',
      ]);
    }

    const pushShot = (fields) => {
      shotId += 1;
      shotRows.push([String(shotId), ...fields]);
    };

    pushShot([
      'SHOT',
      shotGameId,
      YEAR,
      '0',
      'HOME',
      homeTeam,
      homeTeam,
      awayTeam,
      '5',
      '5',
      '1',
      '120',
      'WRIST',
      '0',
      '1.0',
      '0.125',
      '0',
      String(awayGoalie),
      String(homePlayer),
      '-20',
      '-5',
      '20',
      '-5',
      '21',
      '-4',
      '12.5',
      '14.2',
    ]);

    if (gameIndex === 0) {
      pushShot([
        'GOAL',
        shotGameId,
        YEAR,
        '0',
        'AWAY',
        awayTeam,
        homeTeam,
        awayTeam,
        '5',
        '5',
        '2',
        '240',
        'SNAP',
        '0',
        '1.0',
        '0.251',
        '1',
        String(homeGoalie),
        String(awayPlayer),
        '30',
        '4',
        '30',
        '4',
        '31',
        '5',
        '18.75',
        '21.0',
      ]);
    } else {
      const awayEvent = gameIndex === 1 ? 'MISS' : gameIndex === 2 ? 'GOAL' : 'SHOT';
      pushShot([
        awayEvent,
        shotGameId,
        YEAR,
        '0',
        'AWAY',
        awayTeam,
        homeTeam,
        awayTeam,
        gameIndex === 1 ? '4' : '5',
        gameIndex === 1 ? '5' : '4',
        '2',
        '240',
        'SLAP',
        '0',
        awayEvent === 'MISS' ? '0.0' : '1.0',
        '0.08',
        awayEvent === 'GOAL' ? '1' : '0',
        String(homeGoalie),
        String(awayPlayer),
        '40',
        '6',
        '40',
        '6',
        '41',
        '7',
        '25.0',
        '26.0',
      ]);
    }

    if (gameIndex === 0) {
      pushShot([
        'GOAL',
        shotGameId,
        YEAR,
        '0',
        'HOME',
        homeTeam,
        homeTeam,
        awayTeam,
        '6',
        '5',
        '3',
        '350',
        'BACK',
        '1',
        '1.0',
        '0.77',
        '1',
        '0',
        String(homePlayer),
        '80',
        '0',
        '80',
        '0',
        '81',
        '1',
        '19.0',
        '19.0',
      ]);
      // Blocked attempts are excluded from MoneyPuck's shot files; if one appears,
      // the adapter drops it rather than inventing an xG value.
      pushShot([
        'BLOCKED',
        shotGameId,
        YEAR,
        '0',
        'AWAY',
        awayTeam,
        homeTeam,
        awayTeam,
        '5',
        '5',
        '1',
        '100',
        'WRIST',
        '0',
        '0.0',
        '0',
        '0',
        String(homeGoalie),
        String(awayPlayer),
        '10',
        '5',
        '10',
        '5',
        '11',
        '6',
        '40.0',
        '41.0',
      ]);
    }
  }
  // Playoff shots may be present in the listed archive; they are excluded from
  // the regular-season canonical snapshot.
  shotId += 1;
  shotRows.push([
    String(shotId),
    'GOAL',
    '20001',
    YEAR,
    '1',
    'HOME',
    TEAMS[0],
    TEAMS[0],
    TEAMS[1],
    '5',
    '5',
    '1',
    '60',
    'WRIST',
    '0',
    '1.0',
    '0.5',
    '1',
    '950001',
    '900000',
    '20',
    '0',
    '20',
    '0',
    '21',
    '1',
    '15.0',
    '15.0',
  ]);

  return {
    teamsCsv: csv(teamsRows),
    skatersCsv: csv(skatersRows),
    goaliesCsv: csv(goaliesRows),
    gamesCsv: csv(gamesRows),
    shotsZip: createZip(`shots_${seasonStartYear}.csv`, csv(shotRows)),
    rows: { teamsRows, skatersRows, goaliesRows, gamesRows, shotRows },
  };
}

function moneypuckUrls(season = SEASON) {
  const year = season.slice(0, 4);
  return {
    teams: `https://moneypuck.com/moneypuck/playerData/seasonSummary/${year}/regular/teams.csv`,
    skaters: `https://moneypuck.com/moneypuck/playerData/seasonSummary/${year}/regular/skaters.csv`,
    goalies: `https://moneypuck.com/moneypuck/playerData/seasonSummary/${year}/regular/goalies.csv`,
    games:
      'https://moneypuck.com/moneypuck/playerData/careers/gameByGame/all_teams.csv',
    shots: `https://peter-tanner.com/moneypuck/downloads/shots_${year}.zip`,
  };
}

function createMockFetch(files, { overrides = {}, failUrls = new Set() } = {}) {
  const requests = [];
  const urls = moneypuckUrls();
  const bodies = {
    [urls.teams]: { text: files.teamsCsv, contentType: 'text/csv' },
    [urls.skaters]: { text: files.skatersCsv, contentType: 'text/csv' },
    [urls.goalies]: { text: files.goaliesCsv, contentType: 'text/csv' },
    [urls.games]: { text: files.gamesCsv, contentType: 'text/csv' },
    [urls.shots]: { buffer: files.shotsZip, contentType: 'application/zip' },
    ...overrides,
  };
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, headers: init.headers ?? {} });
    if (failUrls.has(url)) {
      return new Response('missing', { status: 404 });
    }
    const entry = bodies[url];
    if (!entry) {
      return new Response('not found', { status: 404 });
    }
    const etag = `"fixture-${Buffer.from(url).toString('base64url').slice(0, 16)}"`;
    if (init.headers?.['If-None-Match'] === etag) {
      return new Response(null, { status: 304, headers: { ETag: etag } });
    }
    const body = entry.buffer ?? entry.text;
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': entry.contentType, ETag: etag },
    });
  };
  return { fetchImpl, requests, urls };
}

async function loadMoneyPuck(fetchImpl, cacheDir, options = {}) {
  return loadProviderSnapshots({
    providerIds: ['moneypuck'],
    season: options.season ?? SEASON,
    cacheDir,
    refreshMode: options.refreshMode ?? 'auto',
    logger: silentLogger,
    env: {},
    now: () => NOW,
    fetchImpl,
    discoverAdapters: true,
  });
}

describe('MoneyPuck adapter', () => {
  it('syncs season, game, and shot downloads into normalized canonical records', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createMoneyPuckFixture();
    const mock = createMockFetch(fixture);

    const result = await loadMoneyPuck(mock.fetchImpl, cacheDir);

    expect(mock.requests.map((request) => request.url).sort()).toEqual(
      Object.values(mock.urls).sort(),
    );
    for (const request of mock.requests) {
      expect(['moneypuck.com', 'peter-tanner.com']).toContain(new URL(request.url).hostname);
    }

    expect(result.metas).toHaveLength(1);
    expect(result.metas[0]).toMatchObject({
      providerId: 'moneypuck',
      name: 'MoneyPuck',
      status: 'available',
      reason: null,
      modelVersion: 'moneypuck-xg-2026-2027',
      syncedAt: NOW.toISOString(),
      capabilities: {
        shotLevel: true,
        team: true,
        skater: true,
        goalie: true,
        gameLog: true,
        situation: true,
        periodSplits: true,
      },
      href: 'providers/moneypuck/meta.json',
    });
    expect(result.metas[0].attribution).toMatchObject({
      text: 'xG data: MoneyPuck.com',
      url: 'https://moneypuck.com/',
    });

    const snapshot = result.snapshots.moneypuck;
    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      season: SEASON,
      providerId: 'moneypuck',
      modelVersion: 'moneypuck-xg-2026-2027',
      syncedAt: NOW.toISOString(),
    });
    expect(snapshot.teams).toHaveLength(32);
    expect(snapshot.teams[0]).toMatchObject({
      teamAbbrev: TEAMS[0],
      xgFor: 40.5,
      xgAgainst: 35.25,
      goalsFor: 20,
      goalsAgainst: 15,
      toiSeconds: 60000,
      attempts: 120,
      shotsOnGoal: 70,
      providerId: 'moneypuck',
    });
    expect(snapshot.teams[0].situations['5on5'].xgFor).toBeCloseTo(32.4);
    expect(snapshot.teams[0].situations['5on5'].attempts).toBe(96);
    expect(snapshot.skaters).toHaveLength(32);
    expect(snapshot.skaters[0]).toMatchObject({
      playerId: 900000,
      teamAbbrev: TEAMS[0],
      xg: 5,
      goals: 6,
      toiSeconds: 12000,
      attempts: 50,
      shotsOnGoal: 30,
      providerId: 'moneypuck',
    });
    expect(snapshot.skaters[0].situations['5on5'].xg).toBeCloseTo(3.75);
    expect(snapshot.goalies).toHaveLength(32);
    expect(snapshot.goalies[0]).toMatchObject({
      playerId: 950000,
      teamAbbrev: TEAMS[0],
      xg: 12,
      goals: 10,
      toiSeconds: 24000,
      attempts: 100,
      shotsOnGoal: 60,
    });
    expect(snapshot.goalies[0].situations['5on5'].xg).toBeCloseTo(9);
    expect(snapshot.goalies[0]).not.toHaveProperty('goalsSavedAboveExpected');
    expect(snapshot.games).toHaveLength(16);
    expect(snapshot.games[0]).toMatchObject({
      gameId: 2026020001,
      homeTeamAbbrev: TEAMS[0],
      awayTeamAbbrev: TEAMS[1],
      xgHome: 3.25,
      xgAway: 2.5,
      goalsHome: 3,
      goalsAway: 2,
    });
    expect(snapshot.games[0].situations['5on5'].xgHome).toBeCloseTo(2.6);
    expect(snapshot.games[0].situations['5on5'].xgAway).toBeCloseTo(2);

    // 16 games x 2 complete shots, plus one empty-net goal and one blocked row.
    expect(snapshot.shots).toHaveLength(33);
    expect(snapshot.shots.find((shot) => shot.shotId === 1)).toMatchObject({
      gameId: 2026020001,
      teamAbbrev: TEAMS[0],
      opponentTeamAbbrev: TEAMS[1],
      playerId: 900000,
      goalieId: 950001,
      goalieInNet: true,
      period: 1,
      timeSeconds: 120,
      shotType: 'WRIST',
      outcome: 'shot-on-goal',
      onGoal: true,
      goal: false,
      xg: 0.125,
      distanceFeet: 12.5,
      shotDistance: 14.2,
      emptyNet: false,
      strength: '5v5',
      situation: '5on5',
      xCord: -20,
      yCord: -5,
      xCordAdjusted: 20,
      yCordAdjusted: -5,
      arenaAdjustedXCord: 21,
      arenaAdjustedYCord: -4,
      providerId: 'moneypuck',
    });
    expect(snapshot.shots.find((shot) => shot.shotId === 2)).toMatchObject({
      outcome: 'goal',
      goal: true,
      onGoal: true,
      xg: 0.251,
      situation: '5on5',
    });
    const emptyNetShot = snapshot.shots.find((shot) => shot.shotId === 3);
    expect(emptyNetShot).toMatchObject({
      outcome: 'goal',
      goal: true,
      onGoal: true,
      emptyNet: true,
      goalieInNet: false,
      xg: 0.77,
    });
    expect(emptyNetShot).not.toHaveProperty('goalieId');
    expect(snapshot.shots.some((shot) => shot.outcome === 'blocked')).toBe(false);
    expect(snapshot.shots.find((shot) => shot.shotId === 6)).toMatchObject({
      outcome: 'miss',
      goal: false,
      onGoal: false,
      strength: '5v4',
      situation: '5on4',
      goalieInNet: true,
    });
  });

  it('reuses cached downloads in offline mode without network access', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createMoneyPuckFixture();
    const mock = createMockFetch(fixture);
    await loadMoneyPuck(mock.fetchImpl, cacheDir);

    const offline = await loadMoneyPuck(
      async () => {
        throw new Error('offline mode should not call fetch');
      },
      cacheDir,
      { refreshMode: 'offline' },
    );
    expect(offline.snapshots.moneypuck.teams).toHaveLength(32);
    expect(offline.snapshots.moneypuck.shots).toHaveLength(33);
  });

  it('omits missing shooter or goalie ids instead of failing or fabricating values', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createMoneyPuckFixture();
    const shotRows = fixture.rows.shotRows.map((row, index) => {
      if (index !== 1) {
        return row;
      }
      const copy = [...row];
      copy[18] = '0';
      copy[19] = '0';
      return copy;
    });
    const mock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().shots]: {
          buffer: createZip(`shots_${YEAR}.csv`, csv(shotRows)),
          contentType: 'application/zip',
        },
      },
    });

    const result = await loadMoneyPuck(mock.fetchImpl, cacheDir);
    const shot = result.snapshots.moneypuck.shots.find((entry) => entry.shotId === 1);
    expect(shot).toBeTruthy();
    expect(shot).not.toHaveProperty('playerId');
    expect(shot).not.toHaveProperty('goalieId');
    expect(shot.goalieInNet).toBe(false);
  });

  it('fails clearly on missing downloads', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createMoneyPuckFixture();
    const mock = createMockFetch(fixture, {
      failUrls: new Set([moneypuckUrls().shots]),
    });

    await expect(loadMoneyPuck(mock.fetchImpl, cacheDir)).rejects.toThrow(
      /Provider moneypuck adapter failed:.*HTTP 404.*shots_2026\.zip/,
    );
  });

  it('fails clearly on schema drift in required columns', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createMoneyPuckFixture();
    const missingColumn = fixture.teamsCsv.replace(
      'xGoalsFor,xGoalsAgainst,',
      'xGoalsFor,',
    );
    const mock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().teams]: { text: missingColumn, contentType: 'text/csv' },
      },
    });

    await expect(loadMoneyPuck(mock.fetchImpl, cacheDir)).rejects.toThrow(
      /MoneyPuck teams\.csv.*missing required column "xGoalsAgainst"/,
    );
  });

  it('fails clearly on partial season data with missing teams or games', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createMoneyPuckFixture();
    const partialTeams = csv(
      fixture.rows.teamsRows.filter((row, index) => index === 0 || row[0] !== TEAMS[31]),
    );
    const partialMock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().teams]: { text: partialTeams, contentType: 'text/csv' },
      },
    });

    await expect(loadMoneyPuck(partialMock.fetchImpl, cacheDir)).rejects.toThrow(
      /MoneyPuck teams\.csv.*expected 32 teams.*31/i,
    );

    const noCurrentSeasonGames = csv([
      fixture.rows.gamesRows[0],
      ...fixture.rows.gamesRows.filter(
        (row, index) => index > 0 && row[1] !== YEAR,
      ),
    ]);
    const noGamesCacheDir = await makeTempDir();
    const noGamesMock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().games]: { text: noCurrentSeasonGames, contentType: 'text/csv' },
      },
    });
    await expect(loadMoneyPuck(noGamesMock.fetchImpl, noGamesCacheDir)).rejects.toThrow(
      /MoneyPuck all_teams\.csv.*no game-level rows.*2026/i,
    );
  });

  it('fails clearly when skater, goalie, game, or shot coverage is partial', async () => {
    const fixture = createMoneyPuckFixture();
    const missingTeam = TEAMS[31];
    const partialSkaters = csv(
      fixture.rows.skatersRows.filter(
        (row, index) => index === 0 || row[3] !== missingTeam,
      ),
    );
    const skaterCache = await makeTempDir();
    const skaterMock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().skaters]: { text: partialSkaters, contentType: 'text/csv' },
      },
    });
    await expect(loadMoneyPuck(skaterMock.fetchImpl, skaterCache)).rejects.toThrow(
      new RegExp(`MoneyPuck skaters\\.csv: missing skater rows for team\\(s\\) ${missingTeam}.*partial season`, 'i'),
    );

    const partialGoalies = csv(
      fixture.rows.goaliesRows.filter(
        (row, index) => index === 0 || row[3] !== missingTeam,
      ),
    );
    const goalieCache = await makeTempDir();
    const goalieMock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().goalies]: { text: partialGoalies, contentType: 'text/csv' },
      },
    });
    await expect(loadMoneyPuck(goalieMock.fetchImpl, goalieCache)).rejects.toThrow(
      new RegExp(`MoneyPuck goalies\\.csv: missing goalie rows for team\\(s\\) ${missingTeam}.*partial season`, 'i'),
    );

    const tallTeams = csv(
      fixture.rows.teamsRows.map((row, index) =>
        index > 0 && row[0] === TEAMS[0] && row[5] === 'all'
          ? row.map((value, field) => (field === 6 ? '2' : value))
          : row,
      ),
    );
    const gameCache = await makeTempDir();
    const gameMock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().teams]: { text: tallTeams, contentType: 'text/csv' },
      },
    });
    await expect(loadMoneyPuck(gameMock.fetchImpl, gameCache)).rejects.toThrow(
      new RegExp(
        `MoneyPuck all_teams\\.csv: team ${TEAMS[0]} has 1 game-level row\\(s\\) but teams\\.csv reports games_played 2`,
      ),
    );

    const partialShotRows = fixture.rows.shotRows.filter((row, index) => {
      if (index === 0) {
        return true;
      }
      // Keep only the first 15 games' shots, leaving game 2026020016 empty.
      return row[2] !== '20016';
    });
    const shotsCache = await makeTempDir();
    const shotsMock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().shots]: {
          buffer: createZip(`shots_${YEAR}.csv`, csv(partialShotRows)),
          contentType: 'application/zip',
        },
      },
    });
    await expect(loadMoneyPuck(shotsMock.fetchImpl, shotsCache)).rejects.toThrow(
      /MoneyPuck shots_2026\.csv: missing shot rows for team\(s\) WPG, WSH.*partial season/i,
    );
  });

  it('fails clearly when shot data does not match the current-season game file', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createMoneyPuckFixture();
    const shotsCsv = csv([
      fixture.rows.shotRows[0],
      fixture.rows.shotRows[1].map((value, index) => (index === 3 ? '2025' : value)),
    ]);
    const mock = createMockFetch(fixture, {
      overrides: {
        [moneypuckUrls().shots]: {
          buffer: createZip(`shots_${YEAR}.csv`, shotsCsv),
          contentType: 'application/zip',
        },
      },
    });

    await expect(loadMoneyPuck(mock.fetchImpl, cacheDir)).rejects.toThrow(
      /MoneyPuck shots_2026\.csv.*season.*2025/i,
    );
  });
});
