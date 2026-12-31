// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProviderFixture } from '../../../src/lib/providerFixtures.mjs';
import { loadProviderSnapshots } from '../providers.mjs';

const NOW = new Date('2026-12-22T18:00:00Z');
const silentLogger = { info() {}, warn() {}, error() {} };
const SEASON = '20262027';
const START_YEAR = '2026';
const KEY = 'approved-test-key-value';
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
  const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-nst-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cell(value, { tag = 'td', href = null } = {}) {
  const content = href ? `<a href="${esc(href)}">${esc(value)}</a>` : esc(value);
  return `<${tag}>${content}</${tag}>`;
}

function table(id, headers, rows) {
  const head = `<thead><tr>${headers
    .map((header) => cell(header, { tag: 'th' }))
    .join('')}</tr></thead>`;
  const body = `<tbody>${rows
    .map((row) => `<tr>${row.map((entry) => (typeof entry === 'string' ? cell(entry) : cell(entry.text, entry))).join('')}</tr>`)
    .join('')}</tbody>`;
  return `<table id="${id}">${head}${body}</table>`;
}

function nstTeamCode(abbrev) {
  if (abbrev === 'LAK') return 'L.A';
  if (abbrev === 'NJD') return 'N.J';
  if (abbrev === 'SJS') return 'S.J';
  if (abbrev === 'TBL') return 'T.B';
  return abbrev;
}

function createNstFixture() {
  const teamRows = TEAMS.map((abbrev, index) => [
    String(index + 1),
    TEAM_NAMES[abbrev],
    '10',
    '600:00',
    String(500 + index),
    String(300 + index),
    String(20 + index),
    String(15 + index),
    String(30 + index / 10),
    String(25 + index / 10),
    '54.55',
  ]);

  const playerRows = TEAMS.map((abbrev, index) => [
    String(index + 1),
    {
      text: `Skater ${index}`,
      href: `playerreport.php?fromseason=${SEASON}&thruseason=${SEASON}&stype=2&sit=all&stdoi=std&rate=n&playerid=${900000 + index}`,
    },
    nstTeamCode(abbrev),
    'C',
    '10',
    '120.5',
    String(4 + index),
    String(3 + index),
    String(24 + index),
    String((4 + index / 10).toFixed(2)),
    String(50 + index),
    String(42 + index),
    String(13 + index),
  ]);

  const goalieRows = TEAMS.map((abbrev, index) => [
    String(index + 1),
    {
      text: `Goalie ${index}`,
      href: `playerreport.php?fromseason=${SEASON}&thruseason=${SEASON}&stype=2&sit=all&stdoi=g&rate=n&playerid=${950000 + index}`,
    },
    nstTeamCode(abbrev),
    '8',
    '480.25',
    String(200 + index),
    String(182 + index),
    String(18 + index),
    '0.910',
    '2.25',
    String(1.5 + index / 10),
    String((12 + index / 10).toFixed(2)),
  ]);

  const gameRows = [];
  const expectedGames = [];
  for (let index = 0; index < TEAMS.length / 2; index += 1) {
    const away = TEAMS[index * 2];
    const home = TEAMS[index * 2 + 1];
    const nstGameId = 20001 + index;
    const canonicalGameId = Number(`${START_YEAR}02${String(nstGameId).slice(1)}`);
    const gameHref = `game.php?season=${SEASON}&game=${nstGameId}`;
    const awayScore = 2 + (index % 3);
    const homeScore = 1 + (index % 4);
    const gameText = `2026-10-${String(8 + index).padStart(2, '0')} - ${TEAM_NAMES[away]} ${awayScore}, ${TEAM_NAMES[home]} ${homeScore}`;
    expectedGames.push({ canonicalGameId, away, home });
    gameRows.push([
      { text: gameText },
      TEAM_NAMES[away],
      { text: 'Limited Report Full Report', href: gameHref },
      '60:00',
      String(55 + index),
      String(62 + index),
      '30',
      '28',
      String(awayScore),
      String(homeScore),
      String(2.4 + index / 10),
      String(2.7 + index / 10),
      '47.06',
    ]);
    gameRows.push([
      { text: gameText, href: gameHref },
      TEAM_NAMES[home],
      'Limited Report Full Report',
      '60:00',
      String(62 + index),
      String(55 + index),
      '28',
      '30',
      String(homeScore),
      String(awayScore),
      String(2.7 + index / 10),
      String(2.4 + index / 10),
      '52.94',
    ]);
  }

  return {
    htmlByPath: {
      '/teamtable.php': `<!doctype html><html><body>${table(
        'teams',
        ['', 'Team', 'GP', 'TOI', 'CF', 'SF', 'GF', 'GA', 'xGF', 'xGA', 'xGF%'],
        teamRows,
      )}</body></html>`,
      '/playerteams.php': null,
      '/playerteams-std': `<!doctype html><html><body>${table(
        'player_stats',
        ['', 'Player', 'Team', 'Position', 'GP', 'TOI', 'Goals', 'Assists', 'Shots', 'ixG', 'iCF', 'iFF', 'iHDCF'],
        playerRows,
      )}</body></html>`,
      '/playerteams-g': `<!doctype html><html><body>${table(
        'goalie_stats',
        ['', 'Player', 'Team', 'GP', 'TOI', 'Shots Against', 'Saves', 'Goals Against', 'SV%', 'GAA', 'GSAA', 'xG Against'],
        goalieRows,
      )}</body></html>`,
      '/games.php': `<!doctype html><html><body>${table(
        'games',
        ['Game', 'Team', '', 'TOI', 'CF', 'CA', 'SF', 'SA', 'GF', 'GA', 'xGF', 'xGA', 'xGF%'],
        gameRows,
      )}</body></html>`,
    },
    expectedGames,
  };
}

function responseHtml(html, url, init, etag) {
  if (init.headers?.['If-None-Match'] === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag } });
  }
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: etag },
  });
}

function createMockFetch(fixture, { statusByPath = {}, onRequest = null } = {}) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    const parsed = new URL(url);
    const params = parsed.searchParams;
    let fileKey = parsed.pathname;
    if (parsed.pathname === '/playerteams.php') {
      fileKey = params.get('stdoi') === 'g' ? '/playerteams-g' : '/playerteams-std';
    }
    requests.push({
      url,
      headers: init.headers ?? {},
      hostname: parsed.hostname,
      pathname: parsed.pathname,
      params,
    });
    onRequest?.(parsed, init, requests.length);
    const forcedStatus = statusByPath[fileKey] ?? statusByPath[parsed.pathname];
    if (forcedStatus) {
      if (typeof forcedStatus === 'function') {
        return forcedStatus(url, init, requests.length);
      }
      return new Response('provider error', {
        status: forcedStatus,
        headers: forcedStatus === 429 ? { 'Retry-After': '1' } : {},
      });
    }
    const html = fixture.htmlByPath[fileKey];
    if (!html) {
      return new Response('not found', { status: 404 });
    }
    const etag = `"nst-${fileKey.replace(/[^a-z0-9]/gi, '')}"`;
    return responseHtml(html, url, init, etag);
  };
  return { fetchImpl, requests };
}

async function loadNst({
  fetchImpl,
  cacheDir,
  env = { NATURALSTATTRICK_KEY: KEY },
  refreshMode = 'auto',
  rateLimitPerMinute,
}) {
  return loadProviderSnapshots({
    providerIds: ['naturalstattrick'],
    season: SEASON,
    cacheDir,
    refreshMode,
    rateLimitPerMinute,
    configuredProviderIds: env.NATURALSTATTRICK_KEY ? ['naturalstattrick'] : [],
    logger: silentLogger,
    env,
    now: () => NOW,
    fetchImpl,
    discoverAdapters: true,
  });
}

describe('Natural Stat Trick adapter', () => {
  it('normalizes approved aggregate tables for all 32 teams with context and attribution', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    const mock = createMockFetch(fixture);

    const result = await loadNst({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(mock.requests).toHaveLength(4);
    for (const request of mock.requests) {
      expect(request.hostname).toBe('data.naturalstattrick.com');
      expect(request.url.startsWith('https://data.naturalstattrick.com/')).toBe(true);
      expect(request.url).not.toContain(KEY);
      expect(request.headers['nst-key']).toBe(KEY);
      expect(request.url).not.toContain('www.naturalstattrick.com');
    }
    expect(mock.requests.map((request) => request.pathname).sort()).toEqual([
      '/games.php',
      '/playerteams.php',
      '/playerteams.php',
      '/teamtable.php',
    ]);
    expect(
      mock.requests.find((request) => request.pathname === '/games.php').params.get('team'),
    ).toBe('All');

    expect(result.metas).toHaveLength(1);
    expect(result.metas[0]).toMatchObject({
      providerId: 'naturalstattrick',
      name: 'Natural Stat Trick',
      status: 'available',
      reason: null,
      modelVersion: 'naturalstattrick-xg-2026-2027',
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
      attribution: {
        text: 'Natural Stat Trick (naturalstattrick.com)',
        url: 'https://www.naturalstattrick.com/',
      },
      href: 'providers/naturalstattrick/meta.json',
    });
    expect(result.metas[0].tableContext).toMatchObject({
      strengthState: 'all',
      scoreState: 'all',
      settings: {
        fromseason: SEASON,
        thruseason: SEASON,
        stype: '2',
        sit: 'all',
        score: 'all',
        rate: 'n',
      },
    });

    const snapshot = result.snapshots.naturalstattrick;
    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      season: SEASON,
      providerId: 'naturalstattrick',
      modelVersion: 'naturalstattrick-xg-2026-2027',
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
      attribution: {
        text: 'Natural Stat Trick (naturalstattrick.com)',
        url: 'https://www.naturalstattrick.com/',
      },
    });
    expect(snapshot.tableContext).toMatchObject({
      tableType: 'aggregate-tables',
      strengthState: 'all',
      scoreState: 'all',
      venue: 'both',
      settings: {
        fromseason: SEASON,
        thruseason: SEASON,
        stype: '2',
        sit: 'all',
        score: 'all',
        rate: 'n',
      },
    });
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
      goalsFor: 20,
      goalsAgainst: 15,
      toiSeconds: 36000,
      attempts: 500,
      shotsOnGoal: 300,
      gamesPlayed: 10,
      xgPct: 54.55,
      strengthState: 'all',
      scoreState: 'all',
      providerId: 'naturalstattrick',
    });
    expect(snapshot.teams.find((team) => team.teamAbbrev === 'LAK')?.teamAbbrev).toBe('LAK');

    expect(snapshot.skaters).toHaveLength(32);
    expect(snapshot.skaters[0]).toMatchObject({
      playerId: 900000,
      teamAbbrev: TEAMS[0],
      xg: 4,
      goals: 4,
      toiSeconds: 7230,
      attempts: 50,
      shotsOnGoal: 24,
      gamesPlayed: 10,
      strengthState: 'all',
      providerId: 'naturalstattrick',
    });
    expect(snapshot.skaters.find((skater) => skater.teamAbbrev === 'NJD')?.playerId).toBe(
      900000 + TEAMS.indexOf('NJD'),
    );

    expect(snapshot.goalies).toHaveLength(32);
    expect(snapshot.goalies[0]).toMatchObject({
      playerId: 950000,
      teamAbbrev: TEAMS[0],
      xg: 12,
      goals: 18,
      toiSeconds: 28815,
      shotsOnGoal: 200,
      attempts: 200,
      goalsSavedAboveAverage: 1.5,
      gamesPlayed: 8,
      strengthState: 'all',
      providerId: 'naturalstattrick',
    });
    expect(snapshot.goalies[0].gsaa).toBeUndefined();

    expect(snapshot.games).toHaveLength(fixture.expectedGames.length);
    const firstGame = snapshot.games.find(
      (game) => game.gameId === fixture.expectedGames[0].canonicalGameId,
    );
    expect(firstGame).toMatchObject({
      gameId: 2026020001,
      awayTeamAbbrev: fixture.expectedGames[0].away,
      homeTeamAbbrev: fixture.expectedGames[0].home,
      xgAway: 2.4,
      xgHome: 2.7,
      goalsAway: 2,
      goalsHome: 1,
      strengthState: 'all',
      providerId: 'naturalstattrick',
    });
    expect(snapshot.shots).toEqual([]);
    expect(snapshot.capabilities.shotLevel).toBe(false);
  });

  it('parses tables whose data rows omit closing tr tags', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    fixture.htmlByPath['/teamtable.php'] = fixture.htmlByPath['/teamtable.php']
      .replace(/<\/tr>(?=<tr>)/g, '')
      .replace(/<\/tr><\/tbody>/g, '</tbody>');
    const mock = createMockFetch(fixture);

    const result = await loadNst({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.metas[0].status).toBe('available');
    expect(result.snapshots.naturalstattrick.teams).toHaveLength(32);
  });

  it('requests split team rows and aggregates multi-team players to one canonical team', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    const playerHref = `playerreport.php?fromseason=${SEASON}&thruseason=${SEASON}&stype=2&sit=all&stdoi=std&rate=n&playerid=900000`;
    const extraRow = `<tr>${[
      cell('33'),
      cell('Skater 0', { href: playerHref }),
      cell(TEAMS[31]),
      cell('C'),
      cell('2'),
      cell('30:00'),
      cell('1'),
      cell('1'),
      cell('2'),
      cell('1.0'),
      cell('3'),
      cell('3'),
      cell('1'),
    ].join('')}</tr>`;
    fixture.htmlByPath['/playerteams-std'] = fixture.htmlByPath['/playerteams-std'].replace(
      '</tbody>',
      `${extraRow}</tbody>`,
    );
    const mock = createMockFetch(fixture);

    const result = await loadNst({ fetchImpl: mock.fetchImpl, cacheDir });

    for (const request of mock.requests.filter(
      (candidate) => candidate.pathname === '/playerteams.php',
    )) {
      expect(request.params.get('lines')).toBe('multi');
    }
    const skaters = result.snapshots.naturalstattrick.skaters;
    expect(skaters).toHaveLength(32);
    expect(skaters[0]).toMatchObject({
      playerId: 900000,
      teamAbbrev: TEAMS[0],
      xg: 5,
      goals: 5,
      toiSeconds: 9030,
      attempts: 53,
      shotsOnGoal: 26,
      gamesPlayed: 12,
    });
  });

  it('returns actionable unavailable guidance when the access key is missing without making requests', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    const mock = createMockFetch(fixture);

    const result = await loadNst({ fetchImpl: mock.fetchImpl, cacheDir, env: {} });

    expect(mock.requests).toHaveLength(0);
    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({
      providerId: 'naturalstattrick',
      status: 'unavailable',
      href: null,
      configStatus: 'unconfigured',
    });
    expect(result.metas[0].reason).toMatch(/NATURALSTATTRICK_KEY/);
    expect(result.metas[0].reason).toMatch(/scraping\.php/);
    expect(result.metas[0].reason).not.toMatch(/scrape/i);
  });

  it('reads a key from the configured credential file without leaking it into cache entries', async () => {
    const cacheDir = await makeTempDir();
    const keyFile = path.join(await makeTempDir(), 'naturalstattrick.key');
    await writeFile(keyFile, `${KEY}\n`, 'utf8');
    const fixture = createNstFixture();
    const mock = createMockFetch(fixture);

    const result = await loadProviderSnapshots({
      providerIds: ['naturalstattrick'],
      season: SEASON,
      cacheDir,
      refreshMode: 'auto',
      credentialPaths: { naturalstattrick: keyFile },
      configuredProviderIds: ['naturalstattrick'],
      logger: silentLogger,
      env: {},
      now: () => NOW,
      fetchImpl: mock.fetchImpl,
      discoverAdapters: true,
    });

    expect(result.metas[0]).toMatchObject({
      status: 'available',
      configStatus: 'configured',
    });
    expect(mock.requests.every((request) => request.headers['nst-key'] === KEY)).toBe(true);
    const cacheFiles = await import('node:fs/promises').then(({ readdir }) => readdir(cacheDir));
    expect(cacheFiles.length).toBe(4);
    for (const file of cacheFiles) {
      const raw = await import('node:fs/promises').then(({ readFile }) =>
        readFile(path.join(cacheDir, file), 'utf8'),
      );
      expect(raw).not.toContain(KEY);
    }
  });

  it('reports rejected or unapproved keys clearly and never falls back to another host', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    const mock = createMockFetch(fixture, { statusByPath: { '/teamtable.php': 403 } });

    const result = await loadNst({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({
      providerId: 'naturalstattrick',
      status: 'unavailable',
      href: null,
    });
    expect(result.metas[0].reason).toMatch(/rejected|unapproved|not approved/i);
    expect(result.metas[0].reason).toMatch(/NATURALSTATTRICK_KEY|access key/i);
    expect(result.metas[0].reason).toMatch(/scraping\.php/);
    expect(mock.requests.every((request) => request.hostname === 'data.naturalstattrick.com')).toBe(
      true,
    );
    expect(mock.requests).toHaveLength(1);
  });

  it('reports rate limits with the documented token limits and does not crawl fallback pages', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    const mock = createMockFetch(fixture, { statusByPath: { '/teamtable.php': 429 } });

    const result = await loadNst({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({
      status: 'unavailable',
      href: null,
    });
    expect(result.metas[0].reason).toMatch(/rate limit|too many requests|401|429/i);
    expect(result.metas[0].reason).toMatch(/80.*5 minutes|180.*hour/i);
    expect(mock.requests.every((request) => request.hostname === 'data.naturalstattrick.com')).toBe(
      true,
    );
    expect(mock.requests.some((request) => request.hostname.includes('www'))).toBe(false);
  }, 10000);

  it('fails clearly on table schema drift instead of inventing values', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    fixture.htmlByPath['/teamtable.php'] = fixture.htmlByPath['/teamtable.php'].replace(
      '<th>Team</th>',
      '<th>Club</th>',
    );
    const mock = createMockFetch(fixture);

    await expect(
      loadNst({ fetchImpl: mock.fetchImpl, cacheDir }),
    ).rejects.toThrow(/Natural Stat Trick.*teamtable\.php.*missing required column "Team"/i);
  });

  it('reuses cached tables offline without issuing requests', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    const first = createMockFetch(fixture);
    await loadNst({ fetchImpl: first.fetchImpl, cacheDir });

    const offline = async () => {
      throw new Error('offline mode must not request the network');
    };
    const result = await loadNst({ fetchImpl: offline, cacheDir, refreshMode: 'offline' });

    expect(result.metas[0].status).toBe('available');
    expect(result.snapshots.naturalstattrick.teams).toHaveLength(32);
  });

  it('disables the provider instead of exceeding its local token/request budget', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    const mock = createMockFetch(fixture);

    const result = await loadNst({
      fetchImpl: mock.fetchImpl,
      cacheDir,
      rateLimitPerMinute: 1,
    });

    expect(result.snapshots).toEqual({});
    expect(result.metas[0]).toMatchObject({ status: 'unavailable', href: null });
    expect(result.metas[0].reason).toMatch(/80 loads per 5 minutes|180 loads per hour/i);
    expect(mock.requests).toHaveLength(1);
  });

  it('fails clearly when game-log score text cannot establish home and away sides', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createNstFixture();
    fixture.htmlByPath['/games.php'] = fixture.htmlByPath['/games.php'].replace(
      /2026-10-[^<]+/,
      'unparseable game summary',
    );
    const mock = createMockFetch(fixture);

    await expect(loadNst({ fetchImpl: mock.fetchImpl, cacheDir })).rejects.toThrow(
      /Natural Stat Trick games\.php.*could not parse away\/home teams/i,
    );
  });

  it('keeps the registry fixture aggregate-only capabilities aligned', () => {
    const fixture = createProviderFixture('aggregate-only');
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
