// @vitest-environment node
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProviderFixture } from '../../../src/lib/providerFixtures.mjs';
import { loadProviderSnapshots } from '../providers.mjs';

const NOW = new Date('2026-12-23T02:00:00Z');
const DATA_AS_OF = '2026-12-23T01:00:04.911Z';
const MODEL_VERSION = 'xg:v1.0@2026-12-21; wp:wp-1@2026-12-21; pregame:log5-1; proj:proj-1@2026-12-23; value:puck-value-1@2026-12-23';
const SEASON = '20262027';
const silentLogger = { info() {}, warn() {}, error() {} };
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
  const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-pucknightly-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function createPuckNightlyFixture() {
  const teamRows = TEAMS.map((abbrev, index) => ({
    team: abbrev,
    name: TEAM_NAMES[abbrev],
    conference: 'Western',
    division: 'Pacific',
    gp: 39,
    w: 20,
    l: 14,
    otl: 5,
    pts: 45,
    gf: 120 + index,
    ga: 110 + index,
    l10: '5-4-1',
    streak: 'W1',
    xgf: 110 + index / 10,
    xga: 105 + index / 10,
    xg_share: 0.5117,
    xgf_5v5: 60 + index / 10,
    xga_5v5: 58 + index / 10,
    cf_5v5: 1500 + index,
    ca_5v5: 1450 + index,
    shots_for: 900 + index,
    shots_against: 880 + index,
    goals_minus_xg: 10 + index / 10,
  }));

  const skaterRows = TEAMS.map((abbrev, index) => ({
    player_id: 900000 + index,
    name: `Skater ${index}`,
    team: abbrev,
    position: index % 3 === 0 ? 'C' : index % 3 === 1 ? 'L' : 'D',
    gp: 39,
    goals: 12 + index,
    assists: 20 + index,
    points: 32 + index * 2,
    shots: 90 + index,
    ixg: 11.5 + index / 10,
    goals_minus_ixg: index === 0 ? -2.25 : 0.45,
    pp_goals: 2 + (index % 5),
    toi_per_game_sec: 1200 + index,
    hits: 30 + index,
    blocks: 20 + index,
    pim: 12,
    plus_minus: 5,
    url: `https://pucknightly.com/players/skater-${900000 + index}`,
  }));

  const goalieRows = TEAMS.map((abbrev, index) => ({
    player_id: 950000 + index,
    name: `Goalie ${index}`,
    team: abbrev,
    gp: 30,
    wins: 18,
    shots_against: 800 + index,
    saves: 720 + index,
    goals_against: 80 + index,
    save_pct: 0.9,
    xga: 72.5 + index / 10,
    gsax: index === 0 ? -1.75 : 2.25 + index / 10,
    url: `https://pucknightly.com/players/goalie-${950000 + index}`,
  }));

  const playerRows = [
    ...skaterRows.map((row) => ({
      player_id: row.player_id,
      name: row.name,
      first_name: 'Skater',
      last_name: String(row.player_id),
      position: row.position,
      shoots_catches: 'L',
      number: 12,
      team: row.team,
      birth_date: '1998-01-01',
      birth_country: 'CAN',
      height_in: 72,
      weight_lb: 195,
      active: true,
      url: row.url,
    })),
    ...goalieRows.map((row) => ({
      player_id: row.player_id,
      name: row.name,
      first_name: 'Goalie',
      last_name: String(row.player_id),
      position: 'G',
      shoots_catches: 'L',
      number: 31,
      team: row.team,
      birth_date: '1996-01-01',
      birth_country: 'CAN',
      height_in: 75,
      weight_lb: 205,
      active: true,
      url: row.url,
    })),
  ];

  const gameRows = [];
  const teamGameRows = [];
  const expectedGames = [];
  for (let index = 0; index < TEAMS.length / 2; index += 1) {
    const away = TEAMS[index * 2];
    const home = TEAMS[index * 2 + 1];
    const gameId = 2026020001 + index;
    const awayScore = 2;
    const homeScore = index % 2 === 0 ? 1 : 3;
    expectedGames.push({ gameId, away, home, awayScore, homeScore });
    const date = `2026-10-${String(8 + index).padStart(2, '0')}`;
    gameRows.push({
      game_id: gameId,
      date,
      game_type: 2,
      away,
      home,
      away_score: awayScore,
      home_score: homeScore,
      ending: index % 2 === 0 ? 'REG' : 'OT',
      away_sog: 30,
      home_sog: 28,
      away_xg: 2.4 + index / 10,
      home_xg: 2.7 + index / 10,
      start_utc: `${date}T23:00:00Z`,
      end_utc: `${date}T23:00:00Z`,
    });
    for (const side of [
      { team: away, opponent: home, home: false, goals_for: awayScore, goals_against: homeScore },
      { team: home, opponent: away, home: true, goals_for: homeScore, goals_against: awayScore },
    ]) {
      teamGameRows.push({
        game_id: gameId,
        date,
        game_type: 2,
        team: side.team,
        opponent: side.opponent,
        home: side.home,
        result: side.goals_for > side.goals_against ? 'W' : 'L',
        ending: index % 2 === 0 ? 'REG' : 'OT',
        goals_for: side.goals_for,
        goals_against: side.goals_against,
        points: side.goals_for > side.goals_against ? 2 : 0,
        shots_for: 30,
        shots_against: 28,
        attempts_for: side.home ? 60 + index : 55 + index,
        attempts_against: side.home ? 55 + index : 60 + index,
        xgf: 2.4 + index / 10,
        xga: 2.7 + index / 10,
        xg_share: 0.47,
        xgf_5v5: 1.8,
        xga_5v5: 1.9,
        goals_for_5v5: 1,
        goals_against_5v5: 1,
        pp_goals_for: 1,
        pp_xg_for: 0.55,
        pp_goals_against: 0,
        pp_xg_against: 0.25,
        hits: 20,
        hits_against: 18,
        faceoff_wins: 30,
        faceoff_losses: 28,
        faceoff_pct: 0.517,
        giveaways: 6,
        takeaways: 5,
        blocked_shots: 12,
        penalties: 3,
        penalty_minutes: 6,
        rest_days: 1,
        back_to_back: false,
        start_utc: `${date}T23:00:00Z`,
        end_utc: `${date}T23:00:00Z`,
      });
    }
  }

  const shotRows = [];
  for (let index = 0; index < expectedGames.length; index += 1) {
    const game = expectedGames[index];
    const awaySkater = 900000 + TEAMS.indexOf(game.away);
    const homeSkater = 900000 + TEAMS.indexOf(game.home);
    const awayGoalie = 950000 + TEAMS.indexOf(game.away);
    const homeGoalie = 950000 + TEAMS.indexOf(game.home);
    const awayEmptyNet = index === 1;
    shotRows.push({
      game_id: game.gameId,
      event_id: 100 + index * 3,
      period: 1,
      game_seconds: 120 + index,
      team: game.away,
      shooter_id: awaySkater,
      goalie_id: awayEmptyNet ? null : homeGoalie,
      event: index === 1 ? 'missed-shot' : 'shot-on-goal',
      goal: false,
      shot_type: 'wrist',
      strength: '5v5',
      empty_net: awayEmptyNet,
      x: 30,
      y: 5,
      distance_ft: 25.5,
      xg: 0.12,
    });
    shotRows.push({
      game_id: game.gameId,
      event_id: 101 + index * 3,
      period: index === 1 ? 4 : 2,
      game_seconds: 300 + index,
      team: game.home,
      shooter_id: homeSkater,
      goalie_id: awayGoalie,
      event: 'goal',
      goal: true,
      shot_type: 'snap',
      strength: '5v4',
      empty_net: false,
      x: 66,
      y: -4,
      distance_ft: 23.2,
      xg: 0.251,
    });
    shotRows.push({
      game_id: game.gameId,
      event_id: 102 + index * 3,
      period: 2,
      game_seconds: 360 + index,
      team: game.home,
      shooter_id: homeSkater,
      goalie_id: awayGoalie,
      event: 'blocked-shot',
      goal: false,
      shot_type: 'slap',
      strength: '5v5',
      empty_net: false,
      x: 70,
      y: 0,
      distance_ft: 19,
      xg: null,
    });
  }

  const strengthSplitRows = TEAMS.map((abbrev, index) => ({
    team: abbrev,
    state: '5v5',
    minutes_approx: 1800,
    attempts_for: 1700 + index,
    shots_for: 800 + index,
    goals_for: 80 + index,
    xgf: 75 + index / 10,
    attempts_against: 1600 + index,
    shots_against: 760 + index,
    goals_against: 70 + index,
    xga: 72 + index / 10,
    xg_share: 0.51,
    xgf_per_60: 2.5,
    xga_per_60: 2.4,
  }));

  const scoreStateRows = TEAMS.map((abbrev, index) => ({
    team: abbrev,
    score_state: 'tied',
    attempts_for_5v5: 300 + index,
    shots_for_5v5: 140 + index,
    goals_for_5v5: 12 + index,
    xgf_5v5: 12.5 + index / 10,
    attempts_against_5v5: 280 + index,
    shots_against_5v5: 130 + index,
    goals_against_5v5: 10 + index,
    xga_5v5: 11.2 + index / 10,
    attempt_share: 0.52,
    xg_share: 0.53,
  }));

  const periodSplitRows = TEAMS.map((abbrev, index) => ({
    team: abbrev,
    period: '1',
    goals_for: 30 + index,
    goals_against: 25 + index,
    goal_diff: 5,
    shots_for: 300 + index,
    shots_against: 280 + index,
    attempts_for: 600 + index,
    attempts_against: 580 + index,
    xgf: 28 + index / 10,
    xga: 26 + index / 10,
    xg_share: 0.52,
  }));

  const skaterGameRows = skaterRows.map((row, index) => ({
    game_id: expectedGames[Math.floor(index / 2)].gameId,
    date: `2026-10-${String(8 + Math.floor(index / 2)).padStart(2, '0')}`,
    game_type: 2,
    player_id: row.player_id,
    name: row.name,
    team: row.team,
    opponent: index % 2 === 0 ? expectedGames[Math.floor(index / 2)].home : expectedGames[Math.floor(index / 2)].away,
    home: index % 2 === 1,
    position: row.position,
    goals: 1,
    assists: 1,
    points: 2,
    shots: 4,
    unblocked_attempts: 6,
    ixg: 0.65,
    plus_minus: 1,
    pim: 2,
    hits: 3,
    blocks: 1,
    giveaways: 1,
    takeaways: 1,
    pp_goals: 0,
    shifts: 22,
    toi_sec: 1200,
    faceoff_pct: 0.5,
    start_utc: '2026-10-08T23:00:00Z',
    end_utc: '2026-10-08T23:00:00Z',
  }));

  const goalieGameRows = goalieRows.map((row, index) => ({
    game_id: expectedGames[Math.floor(index / 2)].gameId,
    date: `2026-10-${String(8 + Math.floor(index / 2)).padStart(2, '0')}`,
    game_type: 2,
    player_id: row.player_id,
    name: row.name,
    team: row.team,
    opponent: index % 2 === 0 ? expectedGames[Math.floor(index / 2)].home : expectedGames[Math.floor(index / 2)].away,
    home: index % 2 === 1,
    started: true,
    decision: 'W',
    toi_sec: 3600,
    shots_against: 28,
    saves: 26,
    goals_against: 2,
    save_pct: 0.929,
    unblocked_shots_faced: 40,
    xga: 2.1,
    gsax: 0.1,
    start_utc: '2026-10-08T23:00:00Z',
    end_utc: '2026-10-08T23:00:00Z',
  }));

  const parts = {
    teams: teamRows,
    skaters: skaterRows,
    goalies: goalieRows,
    games: gameRows,
    shots: shotRows,
    players: playerRows,
    'team-games': teamGameRows,
    'skater-games': skaterGameRows,
    'goalie-games': goalieGameRows,
    'team-strength-splits': strengthSplitRows,
    'team-score-states': scoreStateRows,
    'team-period-splits': periodSplitRows,
    'xg-model': {
      version: '1.0',
      trained_at: '2026-12-21 05:29:47.329186+00',
      shots: 168095,
      features: ['dist', 'log_dist', 'angle'],
      coef: { w: [1, 2] },
      metrics: { auc: 0.765 },
    },
  };

  return {
    parts,
    expectedGames,
    shotCount: shotRows.length - expectedGames.length,
  };
}

function createMockFetch(fixture, { statusByPart = {} } = {}) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    const parsed = new URL(url);
    const part = parsed.searchParams.get('part');
    requests.push({ url, hostname: parsed.hostname, pathname: parsed.pathname, part, headers: init.headers ?? {} });
    const status = statusByPart[part] ?? statusByPart['*'];
    if (status) {
      if (typeof status === 'function') {
        return status(part, init, requests.length);
      }
      return new Response('provider error', { status });
    }
    if (parsed.pathname !== '/api/open' || !Object.prototype.hasOwnProperty.call(fixture.parts, part)) {
      return new Response('not found', { status: 404 });
    }
    const etag = `"pn-${part}"`;
    if (init.headers?.['If-None-Match'] === etag) {
      return new Response(null, { status: 304, headers: { ETag: etag } });
    }
    const body = {
      source: 'Puck Nightly',
      url: 'https://pucknightly.com',
      license: 'CC BY 4.0',
      license_url: 'https://pucknightly.com/data-license',
      attribution: 'Source: Puck Nightly (pucknightly.com)',
      season: Number(SEASON),
      model_version: MODEL_VERSION,
      part,
      description: `${part} open table`,
      updated: DATA_AS_OF,
      data_as_of: DATA_AS_OF,
      dataAsOf: DATA_AS_OF,
      point_in_time: {
        as_of_utc: DATA_AS_OF,
        data_as_of_utc: DATA_AS_OF,
        model_versions: { xg: 'v1.0@2026-12-21' },
      },
      data: fixture.parts[part],
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: etag },
    });
  };
  return { fetchImpl, requests };
}

async function loadPuckNightly({
  fetchImpl,
  cacheDir,
  refreshMode = 'auto',
  rateLimitPerMinute,
  logger = silentLogger,
}) {
  return loadProviderSnapshots({
    providerIds: ['pucknightly'],
    season: SEASON,
    cacheDir,
    refreshMode,
    rateLimitPerMinute,
    logger,
    env: {},
    now: () => NOW,
    fetchImpl,
    discoverAdapters: true,
  });
}

describe('Puck Nightly adapter', () => {
  it('normalizes open shot-level tables for all 32 teams with model metadata and attribution', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    const mock = createMockFetch(fixture);

    const result = await loadPuckNightly({ fetchImpl: mock.fetchImpl, cacheDir });

    const requiredParts = ['teams', 'skaters', 'goalies', 'games', 'shots'];
    for (const part of requiredParts) {
      expect(mock.requests.some((request) => request.part === part)).toBe(true);
    }
    for (const request of mock.requests) {
      expect(request.hostname).toBe('pucknightly.com');
      expect(request.pathname).toBe('/api/open');
      expect(request.url.startsWith('https://pucknightly.com/api/open?part=')).toBe(true);
      expect(request.headers['nst-key']).toBeUndefined();
    }
    expect(mock.requests.some((request) => /\/(players|teams|games)\//.test(request.pathname))).toBe(false);

    expect(result.metas).toHaveLength(1);
    expect(result.metas[0]).toMatchObject({
      providerId: 'pucknightly',
      name: 'Puck Nightly',
      status: 'available',
      reason: null,
      modelVersion: MODEL_VERSION,
      syncedAt: NOW.toISOString(),
      dataAsOf: DATA_AS_OF,
      capabilities: {
        shotLevel: true,
        team: true,
        skater: true,
        goalie: true,
        gameLog: true,
        situation: true,
        periodSplits: true,
      },
      attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
      href: 'providers/pucknightly/meta.json',
    });
    expect(result.metas[0].tableContext).toMatchObject({
      tableType: 'open-data',
      strengthState: 'all',
      scoreState: 'all',
      venue: 'both',
      settings: expect.objectContaining({
        license: 'CC BY 4.0',
        coverage: 'current season only',
        dataAsOf: DATA_AS_OF,
        modelVersion: MODEL_VERSION,
      }),
    });
    expect(result.metas[0].tableContext.note).toMatch(/CC BY 4\.0/i);
    expect(result.metas[0].tableContext.note).toMatch(/current season only/i);
    expect(result.metas[0].tableContext.note).toMatch(/unblocked shots/i);

    const snapshot = result.snapshots.pucknightly;
    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      season: SEASON,
      providerId: 'pucknightly',
      modelVersion: MODEL_VERSION,
      syncedAt: NOW.toISOString(),
      dataAsOf: DATA_AS_OF,
      capabilities: {
        shotLevel: true,
        team: true,
        skater: true,
        goalie: true,
        gameLog: true,
        situation: true,
        periodSplits: true,
      },
      attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
    });

    expect(snapshot.teams).toHaveLength(32);
    expect(snapshot.teams[0]).toMatchObject({
      teamAbbrev: TEAMS[0],
      xgFor: 110,
      xgAgainst: 105,
      xgShare: 0.5117,
      xgPct: 51.17,
      goalsFor: 120,
      goalsAgainst: 110,
      gamesPlayed: 39,
      shotsOnGoal: 900,
      providerId: 'pucknightly',
    });
    expect(snapshot.teams[0].situations['5v5']).toMatchObject({
      attemptsFor: 1700,
      xgFor: 75,
      xgAgainst: 72,
    });
    expect(snapshot.teams[0].scoreStates.tied).toMatchObject({ xgFor5v5: 12.5 });
    expect(snapshot.teams[0].periods['1']).toMatchObject({ goalsFor: 30, xgFor: 28 });

    expect(snapshot.skaters).toHaveLength(32);
    expect(snapshot.skaters[0]).toMatchObject({
      playerId: 900000,
      teamAbbrev: TEAMS[0],
      xg: 11.5,
      goals: 12,
      assists: 20,
      points: 32,
      shotsOnGoal: 90,
      toiSeconds: 46800,
      gamesPlayed: 39,
      goalsAboveExpected: -2.25,
      providerId: 'pucknightly',
    });
    expect(snapshot.skaters[0].gameLog).toHaveLength(1);
    expect(snapshot.skaters[0].gameLog[0]).toMatchObject({
      gameId: fixture.expectedGames[0].gameId,
      goals: 1,
      shotsOnGoal: 4,
      xg: 0.65,
    });

    expect(snapshot.goalies).toHaveLength(32);
    expect(snapshot.goalies[0]).toMatchObject({
      playerId: 950000,
      teamAbbrev: TEAMS[0],
      xg: 72.5,
      goals: 80,
      shotsOnGoal: 800,
      saves: 720,
      savePct: 0.9,
      gsax: -1.75,
      gamesPlayed: 30,
      providerId: 'pucknightly',
    });
    expect(snapshot.goalies[0].attempts).toBeUndefined();
    expect(snapshot.goalies[0].gameLog).toHaveLength(1);
    expect(snapshot.goalies[0].gameLog[0]).toMatchObject({
      gameId: fixture.expectedGames[0].gameId,
      shotsAgainst: 28,
      saves: 26,
      goalsAgainst: 2,
      xgAgainst: 2.1,
      gsax: 0.1,
    });

    expect(snapshot.games).toHaveLength(fixture.expectedGames.length);
    expect(snapshot.games[0]).toMatchObject({
      gameId: 2026020001,
      awayTeamAbbrev: fixture.expectedGames[0].away,
      homeTeamAbbrev: fixture.expectedGames[0].home,
      xgAway: 2.4,
      xgHome: 2.7,
      goalsAway: 2,
      goalsHome: 1,
      shotsOnGoalAway: 30,
      shotsOnGoalHome: 28,
      attemptsHome: 60,
      attemptsAway: 55,
      providerId: 'pucknightly',
    });

    expect(snapshot.shots).toHaveLength(fixture.shotCount);
    const firstShot = snapshot.shots.find((shot) => shot.gameId === 2026020001 && shot.shotId === 100);
    expect(firstShot).toMatchObject({
      shotId: 100,
      gameId: 2026020001,
      teamAbbrev: fixture.expectedGames[0].away,
      opponentTeamAbbrev: fixture.expectedGames[0].home,
      playerId: 900000 + TEAMS.indexOf(fixture.expectedGames[0].away),
      goalieId: 950000 + TEAMS.indexOf(fixture.expectedGames[0].home),
      goalieInNet: true,
      period: 1,
      timeSeconds: 120,
      xg: 0.12,
      distanceFeet: 25.5,
      xCord: 30,
      yCord: 5,
      onGoal: true,
      goal: false,
      outcome: 'shot-on-goal',
      shotType: 'wrist',
      strength: '5v5',
      situation: '5on5',
      emptyNet: false,
      providerId: 'pucknightly',
    });
    const goalShot = snapshot.shots.find((shot) => shot.gameId === 2026020001 && shot.shotId === 101);
    expect(goalShot).toMatchObject({
      outcome: 'goal',
      onGoal: true,
      goal: true,
      strength: '5v4',
      situation: '5on4',
      period: 2,
      timeSeconds: 300,
    });
    expect(snapshot.shots.every((shot) => shot.outcome !== 'blocked')).toBe(true);
    expect(snapshot.shots.some((shot) => shot.shotId === 102)).toBe(false);
  });

  it('fails clearly when a required open table is missing', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    const mock = createMockFetch(fixture, { statusByPart: { shots: 404 } });

    await expect(loadPuckNightly({ fetchImpl: mock.fetchImpl, cacheDir })).rejects.toThrow(
      /part=shots.*404|404.*part=shots/i,
    );
  });

  it('fails clearly on schema drift instead of inventing values', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    delete fixture.parts.teams[0].xgf;
    const mock = createMockFetch(fixture);

    await expect(loadPuckNightly({ fetchImpl: mock.fetchImpl, cacheDir })).rejects.toThrow(
      /Puck Nightly.*teams.*xgf/i,
    );
  });

  it('fails clearly when shot payloads contain invalid xG', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    fixture.parts.shots[0].xg = -0.1;
    const mock = createMockFetch(fixture);

    await expect(loadPuckNightly({ fetchImpl: mock.fetchImpl, cacheDir })).rejects.toThrow(
      /Puck Nightly.*shots.*xg/i,
    );
  });

  it('skips shots that reference a missing game and reports the skipped row', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    fixture.parts.shots.push({
      ...fixture.parts.shots[0],
      event_id: 999999,
      game_id: 2026029999,
    });
    const mock = createMockFetch(fixture);
    const warnings = [];
    const logger = {
      info() {},
      error() {},
      warn(message) {
        warnings.push(message);
      },
    };

    const result = await loadPuckNightly({ fetchImpl: mock.fetchImpl, cacheDir, logger });

    expect(result.snapshots.pucknightly.shots).toHaveLength(fixture.shotCount);
    expect(warnings.join('\n')).toMatch(/skipped 1 shot row.*2026029999/i);
  });

  it('excludes shootout-period shots without fabricating xG', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    fixture.parts.shots.push({
      ...fixture.parts.shots[0],
      event_id: 999,
      period: 5,
      event: 'goal',
      goal: true,
      xg: 0.33,
    });
    const mock = createMockFetch(fixture);

    const result = await loadPuckNightly({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.snapshots.pucknightly.shots.some((shot) => shot.shotId === 999)).toBe(false);
    expect(result.snapshots.pucknightly.shots).toHaveLength(fixture.shotCount);
  });

  it('derives split capabilities from the optional open tables actually available', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    const mock = createMockFetch(fixture, {
      statusByPart: {
        'team-strength-splits': 404,
        'team-score-states': 404,
        'team-period-splits': 404,
      },
    });

    const result = await loadPuckNightly({ fetchImpl: mock.fetchImpl, cacheDir });

    expect(result.metas[0].status).toBe('available');
    expect(result.metas[0].capabilities).toMatchObject({
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: false,
      periodSplits: false,
    });
    expect(result.snapshots.pucknightly.teams[0].situations).toBeUndefined();
  });

  it('respects the configured request rate budget', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    const mock = createMockFetch(fixture);

    await expect(
      loadPuckNightly({ fetchImpl: mock.fetchImpl, cacheDir, rateLimitPerMinute: 1 }),
    ).rejects.toThrow(/configured rate limit reached/i);
    expect(mock.requests).toHaveLength(1);
  });

  it('reuses cached tables offline without issuing requests', async () => {
    const cacheDir = await makeTempDir();
    const fixture = createPuckNightlyFixture();
    const first = createMockFetch(fixture);
    await loadPuckNightly({ fetchImpl: first.fetchImpl, cacheDir });
    const cacheFiles = await readdir(cacheDir);
    expect(cacheFiles.length).toBeGreaterThanOrEqual(5);

    const offline = async () => {
      throw new Error('offline mode must not request the network');
    };
    const result = await loadPuckNightly({ fetchImpl: offline, cacheDir, refreshMode: 'offline' });

    expect(result.metas[0].status).toBe('available');
    expect(result.snapshots.pucknightly.teams).toHaveLength(32);
    expect(result.snapshots.pucknightly.shots.length).toBe(fixture.shotCount);
  });

  it('keeps the full provider fixture aligned with shot-level capabilities', () => {
    const fixture = createProviderFixture('full');
    expect(fixture.capabilities).toEqual({
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    });
  });
});
