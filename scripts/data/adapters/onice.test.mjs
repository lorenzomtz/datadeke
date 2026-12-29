// @vitest-environment node
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProviderFixture } from '../../../src/lib/providerFixtures.mjs';
import { loadProviderSnapshots } from '../providers.mjs';

const NOW = new Date('2026-12-22T18:00:00Z');
const silentLogger = { info() {}, warn() {}, error() {} };
const SEASON = '20262027';
const KEY = 'onice-approved-test-key';
const tempDirs = [];

const TEAM_NAMES = Object.freeze({
  ANA: 'Anaheim Ducks',
  BOS: 'Boston Bruins',
  BUF: 'Buffalo Sabres',
  CAR: 'Carolina Hurricanes',
  CBJ: 'Columbus Blue Jackets',
  CGY: 'Calgary Flames',
  CHI: 'Chicago Blackhawks',
  COL: 'Colorado Avalanche',
  DAL: 'Dallas Stars',
  DET: 'Detroit Red Wings',
  EDM: 'Edmonton Oilers',
  FLA: 'Florida Panthers',
  LAK: 'Los Angeles Kings',
  MIN: 'Minnesota Wild',
  MTL: 'Montreal Canadiens',
  NJD: 'New Jersey Devils',
  NSH: 'Nashville Predators',
  NYI: 'New York Islanders',
  NYR: 'New York Rangers',
  OTT: 'Ottawa Senators',
  PHI: 'Philadelphia Flyers',
  PIT: 'Pittsburgh Penguins',
  SEA: 'Seattle Kraken',
  SJS: 'San Jose Sharks',
  STL: 'St Louis Blues',
  TBL: 'Tampa Bay Lightning',
  TOR: 'Toronto Maple Leafs',
  UTA: 'Utah Mammoth',
  VAN: 'Vancouver Canucks',
  VGK: 'Vegas Golden Knights',
  WSH: 'Washington Capitals',
  WPG: 'Winnipeg Jets',
});
const TEAMS = Object.keys(TEAM_NAMES).sort();

async function makeTempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-onice-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function createOniceFixture() {
  const teamRows = TEAMS.map((abbrev, index) => ({
    team_id: index + 1,
    team: abbrev,
    cf: 500 + index,
    ca: 450 + index,
    cf_pct: 52.63,
    ff: 410 + index,
    fa: 360 + index,
    ff_pct: 53.25,
    sf: 300 + index,
    sa: 280 + index,
    sf_pct: 51.72,
    gf: 20 + index,
    ga: 15 + index,
    gf_pct: 57.14,
    xgf: 30 + index / 10,
    xga: 25 + index / 10,
    xgf_pct: 54.55,
    scf: 250 + index,
    sca: 220 + index,
    hdcf: 90 + index,
    hdca: 80 + index,
    pdo: 101.2,
    toi: 4984.8,
    gp: 82,
    w: 45,
    l: 25,
    otl: 12,
    row: 42,
    points: 102,
    point_pct: 62.2,
  }));

  const skaterRows = TEAMS.map((abbrev, index) => ({
    player_id: 900000 + index,
    player: `Skater ${index}`,
    position: 'C',
    team_id: index + 1,
    team: abbrev,
    gp: 70,
    toi: 1200.5,
    goals: 20 + index,
    assists: 25 + index,
    assists1: 15 + index,
    assists2: 10 + index,
    points: 45 + index * 2,
    shots: 180 + index,
    sh_pct: 11.1,
    ixg: 18 + index / 10,
    icf: 250 + index,
    iff: 210 + index,
    isf: 180 + index,
    i_scf: 120 + index,
    i_hdcf: 45 + index,
    hits: 80 + index,
    pim: 24,
    takeaways: 20 + index,
    giveaways: 15 + index,
    faceoff_pct: 51.5,
    goals_above_xg: -3.5,
  }));

  const goalieRows = TEAMS.map((abbrev, index) => ({
    player_id: 950000 + index,
    player: `Goalie ${index}`,
    position: 'G',
    team_id: index + 1,
    team: abbrev,
    gp: 50,
    toi: 3000.25,
    shots_against: 200 + index,
    saves: 182 + index,
    goals_against: 18 + index,
    sv_pct: 91.0,
    gaa: 2.25,
    xga: 12.5 + index / 10,
    gsaa: index === 0 ? -1.25 : 1.5 + index / 10,
    gsax: index === 0 ? -2.5 : 2.25 + index / 10,
    xsv_pct: 90.5,
  }));

  const gameRows = [];
  const expectedGames = [];
  for (let index = 0; index < TEAMS.length / 2; index += 1) {
    const away = TEAMS[index * 2];
    const home = TEAMS[index * 2 + 1];
    const gameId = 2026020001 + index;
    expectedGames.push({ gameId, away, home });
    const gameDate = `2026-10-${String(8 + index).padStart(2, '0')}`;
    gameRows.push({
      game_id: gameId,
      game_date: gameDate,
      team_id: TEAMS.indexOf(away) + 1,
      team: away,
      opponent: home,
      game: `${gameDate} ${away} @ ${home}`,
      result: 'W 2-1',
      toi: 60,
      gp: 1,
      gf: 2,
      ga: 1,
      xgf: 2.4 + index / 10,
      xga: 2.7 + index / 10,
      xgf_pct: 47.06,
      sf: 30,
      sa: 28,
    });
    gameRows.push({
      game_id: gameId,
      game_date: gameDate,
      team_id: TEAMS.indexOf(home) + 1,
      team: home,
      opponent: away,
      game: `${gameDate} ${home} vs ${away}`,
      result: 'L 1-2',
      toi: 60,
      gp: 1,
      gf: 1,
      ga: 2,
      xgf: 2.7 + index / 10,
      xga: 2.4 + index / 10,
      xgf_pct: 52.94,
      sf: 28,
      sa: 30,
    });
  }

  return {
    teamRows,
    skaterRows,
    goalieRows,
    gameRows,
    expectedGames,
  };
}

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(status === 304 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function createMockFetch(fixture, { statusByPath = {}, gamePageSize = null } = {}) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    const parsed = new URL(url);
    const params = parsed.searchParams;
    requests.push({
      url,
      hostname: parsed.hostname,
      pathname: parsed.pathname,
      params,
      headers: init.headers ?? {},
    });
    const forcedStatus = statusByPath[parsed.pathname];
    if (forcedStatus) {
      if (typeof forcedStatus === 'function') {
        return forcedStatus(parsed, init, requests.length);
      }
      return jsonResponse({ error: 'provider error' }, {
        status: forcedStatus,
        headers: forcedStatus === 429 ? { 'Retry-After': '1' } : {},
      });
    }
    const etag = `"onice-${parsed.pathname.replace(/[^a-z0-9]/gi, '')}"`;
    if (init.headers?.['If-None-Match'] === etag) {
      return jsonResponse(null, { status: 304, headers: { ETag: etag } });
    }
    const paramsQuiet = { seasons: [Number(SEASON)], stype: 2, sit: 'all', score: 'all', rate: 'n', loc: 'B' };
    const response = (rows, extraMeta = {}) => ({
      meta: {
        api: 'v1',
        metrics_version: '3',
        filters: paramsQuiet,
        count: rows.length,
        total: extraMeta.total ?? rows.length,
        offset: extraMeta.offset ?? 0,
        next_offset: extraMeta.next_offset ?? null,
      },
      data: rows,
    });
    const rowsForSplit = (rows) => {
      if (params.get('split') !== 'false') {
        return rows;
      }
      return rows.map(({ team, team_id, ...row }) => row);
    };
    if (parsed.pathname === '/api/v1/tables/teams') {
      return jsonResponse(response(fixture.teamRows), { headers: { ETag: etag } });
    }
    if (parsed.pathname === '/api/v1/tables/skaters') {
      return jsonResponse(response(rowsForSplit(fixture.skaterRows)), { headers: { ETag: etag } });
    }
    if (parsed.pathname === '/api/v1/tables/goalies') {
      return jsonResponse(response(rowsForSplit(fixture.goalieRows)), { headers: { ETag: etag } });
    }
    if (parsed.pathname === '/api/v1/tables/games') {
      const offset = Number(params.get('offset') ?? '0');
      if (gamePageSize) {
        const page = fixture.gameRows.slice(offset, offset + gamePageSize);
        const nextOffset = offset + page.length < fixture.gameRows.length
          ? offset + page.length
          : null;
        return jsonResponse(
          response(page, {
            total: fixture.gameRows.length,
            offset,
            next_offset: nextOffset,
          }),
          { headers: { ETag: `${etag}-${offset}` } },
        );
      }
      return jsonResponse(response(fixture.gameRows), { headers: { ETag: etag } });
    }
    return jsonResponse({ error: 'not found' }, { status: 404 });
  };
  return { fetchImpl, requests };
}

async function loadOnice({ fetchImpl, cacheDir, env = { ONICE_API_KEY: KEY }, refreshMode = 'auto', rateLimitPerMinute }) {
  return loadProviderSnapshots({
    providerIds: ['onice'],
    season: SEASON,
    cacheDir,
    refreshMode,
    rateLimitPerMinute,
    configuredProviderIds: env.ONICE_API_KEY ? ['onice'] : [],
    logger: silentLogger,
    env,
    now: () => NOW,
    fetchImpl,
    discoverAdapters: true,
  });
}

describe('onice.dev adapter', () => {
  it('normalizes free-plan aggregate tables for all 32 teams with attribution and non-commercial context', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture);

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(mock.requests).toHaveLength(4);
    for (const request of mock.requests) {
      expect(request.hostname).toBe('onice.dev');
      expect(request.pathname.startsWith('/api/v1/tables/')).toBe(true);
      expect(request.url).not.toContain(KEY);
      expect(request.headers['X-API-Key']).toBe(KEY);
      expect(request.params.get('seasons')).toBe(SEASON);
      expect(request.params.get('limit')).toBe('1000');
    }
    expect(mock.requests.map((request) => request.pathname).sort()).toEqual([
      '/api/v1/tables/games',
      '/api/v1/tables/goalies',
      '/api/v1/tables/skaters',
      '/api/v1/tables/teams',
    ]);
    expect(
      mock.requests.find((request) => request.pathname === '/api/v1/tables/skaters').params.get('kind'),
    ).toBe('std');
    expect(
      mock.requests.find((request) => request.pathname === '/api/v1/tables/skaters').params.get('split'),
    ).toBe('true');
    expect(
      mock.requests.find((request) => request.pathname === '/api/v1/tables/goalies').params.get('split'),
    ).toBe('true');
    expect(
      mock.requests.some((request) => /shots|shifts|edge/i.test(request.pathname)),
    ).toBe(false);

    expect(result.metas).toHaveLength(1);
    expect(result.metas[0]).toMatchObject({
      providerId: 'onice',
      name: 'onice.dev',
      status: 'available',
      reason: null,
      modelVersion: 'onice-metrics-3',
      syncedAt: NOW.toISOString(),
      capabilities: {
        shotLevel: false,
        team: true,
        skater: true,
        goalie: true,
        gameLog: true,
        situation: true,
        periodSplits: false,
      },
      attribution: { text: 'Data: onice.dev', url: 'https://onice.dev/' },
      href: 'providers/onice/meta.json',
    });
    expect(result.metas[0].tableContext).toMatchObject({
      tableType: 'aggregate-tables',
      strengthState: 'all',
      scoreState: 'all',
      venue: 'both',
      settings: expect.objectContaining({
        plan: 'free',
        nonCommercial: true,
        sit: 'all',
        score: 'all',
        loc: 'B',
        rate: 'n',
        metricsVersion: '3',
      }),
    });
    const snapshot = result.snapshots.onice;
    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      season: SEASON,
      providerId: 'onice',
      modelVersion: 'onice-metrics-3',
      syncedAt: NOW.toISOString(),
      capabilities: {
        shotLevel: false,
        team: true,
        skater: true,
        goalie: true,
        gameLog: true,
        situation: true,
        periodSplits: false,
      },
      attribution: { text: 'Data: onice.dev', url: 'https://onice.dev/' },
    });
    expect(snapshot.tableContext.note).toMatch(/not official NHL statistics/i);
    expect(snapshot.tableContext.note).toMatch(/non-commercial/i);
    expect(snapshot.tableContext.settings.note).toMatch(/not official NHL statistics/i);
    expect(Object.keys(snapshot.tableContext.tables).sort()).toEqual([
      'gameLog',
      'goalie',
      'skater',
      'team',
    ]);

    expect(snapshot.teams).toHaveLength(32);
    expect(snapshot.teams[0]).toMatchObject({
      teamAbbrev: TEAMS[0],
      xgFor: 30,
      xgAgainst: 25,
      xgPct: 54.55,
      goalsFor: 20,
      goalsAgainst: 15,
      toiSeconds: 299088,
      attempts: 500,
      shotsOnGoal: 300,
      gamesPlayed: 82,
      providerId: 'onice',
    });

    expect(snapshot.skaters).toHaveLength(32);
    expect(snapshot.skaters[0]).toMatchObject({
      playerId: 900000,
      teamAbbrev: TEAMS[0],
      xg: 18,
      goals: 20,
      toiSeconds: 72030,
      attempts: 250,
      shotsOnGoal: 180,
      gamesPlayed: 70,
      position: 'C',
      goalsAboveExpected: -3.5,
      providerId: 'onice',
    });

    expect(snapshot.goalies).toHaveLength(32);
    expect(snapshot.goalies[0]).toMatchObject({
      playerId: 950000,
      teamAbbrev: TEAMS[0],
      xg: 12.5,
      goals: 18,
      attempts: 200,
      shotsOnGoal: 200,
      toiSeconds: 180015,
      gsax: -2.5,
      goalsSavedAboveAverage: -1.25,
      gamesPlayed: 50,
      providerId: 'onice',
    });

    expect(snapshot.games).toHaveLength(fixture.expectedGames.length);
    expect(snapshot.games.find((game) => game.gameId === fixture.expectedGames[0].gameId)).toMatchObject({
      gameId: 2026020001,
      awayTeamAbbrev: fixture.expectedGames[0].away,
      homeTeamAbbrev: fixture.expectedGames[0].home,
      xgAway: 2.4,
      xgHome: 2.7,
      goalsAway: 2,
      goalsHome: 1,
      shotsOnGoalAway: 30,
      shotsOnGoalHome: 28,
      providerId: 'onice',
    });
    expect(snapshot.shots).toEqual([]);
  });

  it('pages game logs until meta.next_offset is null', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture, { gamePageSize: 4 });

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });

    const gameRequests = mock.requests.filter(
      (request) => request.pathname === '/api/v1/tables/games',
    );
    expect(gameRequests.map((request) => request.params.get('offset'))).toEqual([
      '0',
      '4',
      '8',
      '12',
      '16',
      '20',
      '24',
      '28',
    ]);
    expect(result.snapshots.onice.games).toHaveLength(fixture.expectedGames.length);
  });

  it('groups multi-team skater rows by playerId using the canonical team and summed totals', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const base = fixture.skaterRows[0];
    const otherTeam = TEAMS[TEAMS.length - 1];
    fixture.skaterRows.push({
      ...base,
      team_id: TEAMS.length,
      team: otherTeam,
      gp: 20,
      toi: 300,
      goals: 5,
      assists: 4,
      assists1: 2,
      assists2: 2,
      points: 9,
      shots: 40,
      icf: 50,
      iff: 40,
      isf: 40,
      ixg: 4,
      goals_above_xg: 0.5,
    });
    const mock = createMockFetch(fixture);

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });
    const snapshot = result.snapshots.onice;

    expect(snapshot.skaters).toHaveLength(32);
    const record = snapshot.skaters.find((skater) => skater.playerId === base.player_id);
    expect(record).toMatchObject({
      playerId: base.player_id,
      teamAbbrev: TEAMS[0],
      xg: 22,
      goals: 25,
      gamesPlayed: 90,
      toiSeconds: 90030,
      attempts: 300,
      shotsOnGoal: 220,
      assists: 29,
      points: 54,
      goalsAboveExpected: -3,
    });
  });

  it('breaks canonical-team ties by TOI and then team abbreviation', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const base = fixture.skaterRows[0];
    const firstTeam = TEAMS[0];
    const lastTeam = TEAMS[TEAMS.length - 1];
    const splitRow = (playerId, team, teamId, toi) => ({
      ...base,
      player_id: playerId,
      player: `Split ${playerId}`,
      team,
      team_id: teamId,
      gp: 10,
      toi,
    });
    fixture.skaterRows.push(
      splitRow(700001, firstTeam, 1, 600),
      splitRow(700001, lastTeam, TEAMS.length, 900),
      splitRow(700002, firstTeam, 1, 600),
      splitRow(700002, lastTeam, TEAMS.length, 600),
    );
    const mock = createMockFetch(fixture);

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });
    const snapshot = result.snapshots.onice;

    expect(snapshot.skaters.find((row) => row.playerId === 700001)).toMatchObject({
      teamAbbrev: lastTeam,
      gamesPlayed: 20,
      toiSeconds: 90000,
    });
    expect(snapshot.skaters.find((row) => row.playerId === 700002)).toMatchObject({
      teamAbbrev: firstTeam,
      gamesPlayed: 20,
      toiSeconds: 72000,
    });
  });

  it('groups multi-team goalie rows by playerId and combines additive and weighted stats', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const base = fixture.goalieRows[0];
    const otherTeam = TEAMS[TEAMS.length - 1];
    fixture.goalieRows.push({
      ...base,
      team_id: TEAMS.length,
      team: otherTeam,
      gp: 20,
      toi: 1200,
      shots_against: 100,
      saves: 90,
      goals_against: 10,
      sv_pct: 90,
      gaa: 2.5,
      xga: 7.5,
      gsaa: 0.25,
      gsax: 0.5,
    });
    const mock = createMockFetch(fixture);

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });
    const snapshot = result.snapshots.onice;

    expect(snapshot.goalies).toHaveLength(32);
    const record = snapshot.goalies.find((goalie) => goalie.playerId === base.player_id);
    expect(record).toMatchObject({
      playerId: base.player_id,
      teamAbbrev: TEAMS[0],
      xg: 20,
      goals: 28,
      attempts: 300,
      shotsOnGoal: 300,
      gamesPlayed: 70,
      toiSeconds: 252015,
      gsax: -2,
      goalsSavedAboveAverage: -1,
      saves: 272,
    });
    expect(record.savePct).toBeCloseTo((91 * 200 + 90 * 100) / (200 + 100), 6);
    expect(record.goalsAgainstAverage).toBeCloseTo(
      (2.25 * 3000.25 + 2.5 * 1200) / (3000.25 + 1200),
      6,
    );
  });

  it('rejects combined-row responses that omit team fields with actionable guidance', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    fixture.skaterRows = fixture.skaterRows.map(({ team, team_id, ...row }) => row);
    const mock = createMockFetch(fixture);

    await expect(loadOnice({ fetchImpl: mock.fetchImpl, cacheDir })).rejects.toThrow(
      /missing team abbreviation.*split=true/i,
    );
  });

  it('returns actionable unavailable guidance when the key is missing without making requests', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture);

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir, env: {} });

    expect(mock.requests).toHaveLength(0);
    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({
      providerId: 'onice',
      status: 'unavailable',
      href: null,
      configStatus: 'unconfigured',
    });
    expect(result.metas[0].reason).toMatch(/ONICE_API_KEY/);
    expect(result.metas[0].reason).toMatch(/onice\.dev\/developers\/plans/i);
  });

  it('reads a key from the configured credential file without leaking it into cache entries', async () => {
    const cacheDir = await makeTempDir();
    const keyFile = path.join(await makeTempDir(), 'onice.key');
    await writeFile(keyFile, `${KEY}\n`, 'utf8');
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture);

    const result = await loadProviderSnapshots({
      providerIds: ['onice'],
      season: SEASON,
      cacheDir,
      refreshMode: 'auto',
      credentialPaths: { onice: keyFile },
      configuredProviderIds: ['onice'],
      logger: silentLogger,
      env: {},
      now: () => NOW,
      fetchImpl: mock.fetchImpl,
      discoverAdapters: true,
    });

    expect(result.metas[0]).toMatchObject({ status: 'available', configStatus: 'configured' });
    expect(mock.requests.every((request) => request.headers['X-API-Key'] === KEY)).toBe(true);
    const files = await readdir(cacheDir);
    expect(files.length).toBe(4);
    for (const file of files) {
      expect(await readFile(path.join(cacheDir, file), 'utf8')).not.toContain(KEY);
    }
  });

  it('reports invalid keys clearly', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture, {
      statusByPath: { '/api/v1/tables/teams': 401 },
    });

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({ status: 'unavailable', href: null });
    expect(result.metas[0].reason).toMatch(/invalid|disabled|rejected/i);
    expect(result.metas[0].reason).toMatch(/ONICE_API_KEY|api key/i);
    expect(mock.requests).toHaveLength(1);
  });

  it('reports plan restrictions and the free-plan non-commercial terms clearly', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture, {
      statusByPath: { '/api/v1/tables/teams': 403 },
    });

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({ status: 'unavailable', href: null });
    expect(result.metas[0].reason).toMatch(/free plan/i);
    expect(result.metas[0].reason).toMatch(/newest two seasons|two seasons/i);
    expect(result.metas[0].reason).toMatch(/12:00 UTC/i);
    expect(result.metas[0].reason).toMatch(/non-commercial/i);
    expect(mock.requests.every((request) => request.hostname === 'onice.dev')).toBe(true);
  });

  it('reports quota and rate limits with Retry-After guidance', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture, {
      statusByPath: { '/api/v1/tables/teams': 429 },
    });

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({ status: 'unavailable', href: null });
    expect(result.metas[0].reason).toMatch(/3,000 credits|100 credits|30 calls/i);
    expect(result.metas[0].reason).toMatch(/Retry-After: 1/i);
    expect(mock.requests.every((request) => request.hostname === 'onice.dev')).toBe(true);
  }, 10000);

  it('honors long Retry-After windows by reporting quota guidance without sleeping', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture, {
      statusByPath: {
        '/api/v1/tables/teams': () =>
          jsonResponse(
            { error: 'quota exhausted' },
            { status: 429, headers: { 'Retry-After': '3600' } },
          ),
      },
    });

    const startedAt = Date.now();
    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(Date.now() - startedAt).toBeLessThan(1000);
    expect(result.metas[0]).toMatchObject({ status: 'unavailable', href: null });
    expect(result.metas[0].reason).toMatch(/Retry-After: 3600/i);
  });

  it('stops before the next call when the API reports no remaining credits', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture, {
      statusByPath: {
        '/api/v1/tables/teams': () =>
          jsonResponse(
            {
              meta: { api: 'v1', metrics_version: '3', count: 32, total: 32, next_offset: null },
              data: fixture.teamRows,
            },
            {
              status: 200,
              headers: {
                ETag: '"onice-teams-quota"',
                'X-Quota-Remaining': '0',
                'X-Quota-Reset': '2027-01-01',
              },
            },
          ),
      },
    });

    const result = await loadOnice({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({ status: 'unavailable', href: null });
    expect(result.metas[0].reason).toMatch(/3,000 credits|100 credits|30 calls/i);
    expect(mock.requests).toHaveLength(1);
  });

  it('disables the provider instead of exceeding the local 30-calls-per-minute budget', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const mock = createMockFetch(fixture);

    const result = await loadOnice({
      fetchImpl: mock.fetchImpl,
      cacheDir,
      rateLimitPerMinute: 1,
    });

    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({ status: 'unavailable', href: null });
    expect(result.metas[0].reason).toMatch(/30 calls a minute|100 credits a day|3,000 credits a month/i);
    expect(mock.requests).toHaveLength(1);
  });

  it('fails clearly on malformed payloads or schema drift instead of inventing values', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    delete fixture.teamRows[0].xgf;
    const mock = createMockFetch(fixture);

    await expect(loadOnice({ fetchImpl: mock.fetchImpl, cacheDir })).rejects.toThrow(
      /onice\.dev.*team.*xgf/i,
    );
  });

  it('reuses cached tables offline without issuing requests', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createOniceFixture();
    const first = createMockFetch(fixture);
    await loadOnice({ fetchImpl: first.fetchImpl, cacheDir });

    const offline = async () => {
      throw new Error('offline mode must not request the network');
    };
    const result = await loadOnice({ fetchImpl: offline, cacheDir, refreshMode: 'offline' });

    expect(result.metas[0].status).toBe('available');
    expect(result.snapshots.onice.teams).toHaveLength(32);
  });

  it('keeps provider fixtures aligned for aggregate-only and unconfigured providers', () => {
    const aggregate = createProviderFixture('aggregate-only');
    expect(aggregate.capabilities).toEqual({
      shotLevel: false,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: false,
    });
    const fixture = createProviderFixture('unconfigured');
    expect(fixture.id).toBe('onice');
    expect(fixture.capabilities).toEqual({
      shotLevel: false,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: false,
    });
  });
});
