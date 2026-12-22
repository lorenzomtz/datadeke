import { TEAM_COLORS } from './team-colors.mjs';

function makeStandingRow(team, index, season, snapshotDate) {
  const home = {
    gamesPlayed: 10,
    wins: 6,
    losses: 3,
    otLosses: 1,
    points: 13,
    goalsFor: 32,
    goalsAgainst: 25,
    goalDifferential: 7,
  };
  const road = {
    gamesPlayed: 10,
    wins: 4,
    losses: 4,
    otLosses: 2,
    points: 10,
    goalsFor: 28,
    goalsAgainst: 30,
    goalDifferential: -2,
  };
  const last10 = {
    gamesPlayed: 10,
    wins: 5,
    losses: 4,
    otLosses: 1,
    points: 11,
    goalsFor: 30,
    goalsAgainst: 27,
    goalDifferential: 3,
  };
  return {
    conferenceAbbrev: index % 2 === 0 ? 'E' : 'W',
    conferenceName: index % 2 === 0 ? 'Eastern' : 'Western',
    divisionAbbrev: ['A', 'M', 'C', 'P'][index % 4],
    divisionName: ['Atlantic', 'Metropolitan', 'Central', 'Pacific'][index % 4],
    date: snapshotDate,
    gameTypeId: 2,
    seasonId: Number(season),
    teamAbbrev: { default: team.abbrev },
    teamName: { default: `${team.abbrev} Test Club` },
    teamCommonName: { default: `${team.abbrev} Club` },
    placeName: { default: `Test City ${index + 1}` },
    teamLogo: `https://assets.example.test/logos/${team.abbrev}_light.svg`,
    teamLogoDark: `https://assets.example.test/logos/${team.abbrev}_dark.svg`,
    gamesPlayed: 20,
    wins: 10,
    losses: 7,
    otLosses: 3,
    ties: 0,
    points: 23 + (index % 5),
    pointPctg: 0.575,
    winPctg: 0.5,
    regulationWins: 8,
    regulationPlusOtWins: 9,
    shootoutWins: 1,
    shootoutLosses: 1,
    goalFor: 60,
    goalAgainst: 55,
    goalDifferential: 5,
    goalsForPctg: 3,
    goalDifferentialPctg: 0.25,
    streakCode: 'W',
    streakCount: 2,
    leagueSequence: index + 1,
    conferenceSequence: index + 1,
    divisionSequence: index + 1,
    wildcardSequence: index + 1,
    homeGamesPlayed: home.gamesPlayed,
    homeWins: home.wins,
    homeLosses: home.losses,
    homeOtLosses: home.otLosses,
    homePoints: home.points,
    homeGoalsFor: home.goalsFor,
    homeGoalsAgainst: home.goalsAgainst,
    homeGoalDifferential: home.goalDifferential,
    roadGamesPlayed: road.gamesPlayed,
    roadWins: road.wins,
    roadLosses: road.losses,
    roadOtLosses: road.otLosses,
    roadPoints: road.points,
    roadGoalsFor: road.goalsFor,
    roadGoalsAgainst: road.goalsAgainst,
    roadGoalDifferential: road.goalDifferential,
    l10GamesPlayed: last10.gamesPlayed,
    l10Wins: last10.wins,
    l10Losses: last10.losses,
    l10OtLosses: last10.otLosses,
    l10Points: last10.points,
    l10GoalsFor: last10.goalsFor,
    l10GoalsAgainst: last10.goalsAgainst,
    l10GoalDifferential: last10.goalDifferential,
  };
}

function makeRoster(team, index) {
  const base = 8_000_000 + index * 20;
  const headshot = (playerId) => `https://assets.example.test/mugs/${playerId}.png`;
  const forwards = [
    {
      id: base + 1,
      headshot: headshot(base + 1),
      firstName: { default: `First${team.abbrev}` },
      lastName: { default: 'Striker' },
      sweaterNumber: 11,
      positionCode: 'C',
      shootsCatches: 'R',
      birthDate: '1995-01-01',
      birthCity: { default: 'Test City' },
      birthCountry: 'CAN',
      heightInInches: 73,
      weightInPounds: 195,
    },
    {
      id: base + 2,
      headshot: index === 0 ? null : headshot(base + 2),
      firstName: { default: `Second${team.abbrev}` },
      lastName: { default: 'Winger' },
      sweaterNumber: 12,
      positionCode: 'RW',
      shootsCatches: 'L',
      birthDate: '1997-02-02',
      birthCity: { default: 'Test Town' },
      birthCountry: 'USA',
      heightInInches: 71,
      weightInPounds: 185,
    },
  ];
  const defensemen = [
    {
      id: base + 3,
      headshot: headshot(base + 3),
      firstName: { default: `Third${team.abbrev}` },
      lastName: { default: 'Blueliner' },
      sweaterNumber: 21,
      positionCode: 'D',
      shootsCatches: 'L',
      birthDate: '1994-03-03',
      birthCity: { default: 'Test Village' },
      birthCountry: 'SWE',
      heightInInches: 75,
      weightInPounds: 210,
    },
  ];
  const goalies = [
    {
      id: base + 4,
      headshot: headshot(base + 4),
      firstName: { default: `Fourth${team.abbrev}` },
      lastName: { default: 'Netminder' },
      sweaterNumber: 31,
      positionCode: 'G',
      shootsCatches: 'L',
      birthDate: '1993-04-04',
      birthCity: { default: 'Test City' },
      birthCountry: 'FIN',
      heightInInches: 76,
      weightInPounds: 205,
    },
  ];
  const skaters = [
    {
      playerId: base + 1,
      headshot: headshot(base + 1),
      gamesPlayed: 20,
      goals: 8,
      assists: 12,
      points: 20,
      plusMinus: 6,
      penaltyMinutes: 10,
      powerPlayGoals: 2,
      shorthandedGoals: 0,
      gameWinningGoals: 1,
      overtimeGoals: 0,
      shots: 60,
      shootingPctg: 0.1333,
      avgTimeOnIcePerGame: 1200,
      avgShiftsPerGame: 22,
      faceoffWinPctg: 0.52,
    },
    {
      playerId: base + 2,
      headshot: index === 0 ? null : headshot(base + 2),
      gamesPlayed: 20,
      goals: 5,
      assists: 8,
      points: 13,
      plusMinus: 2,
      penaltyMinutes: 6,
      powerPlayGoals: 1,
      shorthandedGoals: 1,
      gameWinningGoals: 0,
      overtimeGoals: 1,
      shots: 45,
      shootingPctg: 0.1111,
      avgTimeOnIcePerGame: 950,
      avgShiftsPerGame: 19,
      faceoffWinPctg: 0.48,
    },
    {
      playerId: base + 3,
      headshot: headshot(base + 3),
      gamesPlayed: 20,
      goals: 2,
      assists: 6,
      points: 8,
      plusMinus: 4,
      penaltyMinutes: 14,
      powerPlayGoals: 0,
      shorthandedGoals: 1,
      gameWinningGoals: 1,
      overtimeGoals: 0,
      shots: 30,
      shootingPctg: 0.0667,
      avgTimeOnIcePerGame: 1150,
      avgShiftsPerGame: 24,
      faceoffWinPctg: 0,
    },
  ];
  const goaliesStats = [
    {
      playerId: base + 4,
      headshot: headshot(base + 4),
      gamesPlayed: 16,
      gamesStarted: 15,
      wins: 9,
      losses: 5,
      overtimeLosses: 2,
      goalsAgainstAverage: 2.51,
      savePercentage: 0.921,
      shotsAgainst: 420,
      saves: 387,
      goalsAgainst: 33,
      shutouts: 2,
      goals: 0,
      assists: 1,
      points: 1,
      penaltyMinutes: 0,
      timeOnIce: 55800,
    },
  ];
  return {
    roster: { forwards, defensemen, goalies },
    clubStats: { skaters, goalies: goaliesStats },
  };
}

export function createNhlFixture({
  season = '20262027',
  snapshotDate = '2026-12-21',
  teamAbbreviations = Object.keys(TEAM_COLORS).sort(),
} = {}) {
  const teams = teamAbbreviations.map((abbrev, index) => ({
    abbrev,
    id: index + 1,
  }));

  const rosters = new Map();
  for (const team of teams) {
    const index = teams.indexOf(team);
    rosters.set(team.abbrev, makeRoster(team, index));
  }

  const rawGames = [];
  const baseDateMs = Date.parse(`${snapshotDate}T00:00:00Z`);
  const rounds = 82;
  for (let round = 0; round < rounds; round += 1) {
    const pairCount = Math.floor(teams.length / 2);
    for (let pairIndex = 0; pairIndex < pairCount; pairIndex += 1) {
      const home = teams[(pairIndex * 2 + round) % teams.length];
      const away = teams[(pairIndex * 2 + 1 + round) % teams.length];
      const homeRoster = rosters.get(home.abbrev);
      const awayRoster = rosters.get(away.abbrev);
      const gameDate = new Date(baseDateMs - (rounds - round) * 2 * 86400000)
        .toISOString()
        .slice(0, 10);
      const game = {
        id: 2026020001 + rawGames.length,
        season: Number(season),
        gameType: 2,
        gameDate,
        startTimeUTC: `${gameDate}T${String(17 + (rawGames.length % 4)).padStart(2, '0')}:${String((rawGames.length * 7) % 60).padStart(2, '0')}:00Z`,
        venue: { default: 'Test Arena' },
        neutralSite: false,
        gameState: 'FINAL',
        gameScheduleState: 'OK',
        periodDescriptor: { number: 3, periodType: 'REG' },
        gameOutcome: { lastPeriodType: 'REG' },
        homeTeam: {
          id: home.id,
          abbrev: home.abbrev,
          commonName: { default: `${home.abbrev} Club` },
          placeName: { default: `Test City ${teams.indexOf(home) + 1}` },
          logo: `https://assets.example.test/logos/${home.abbrev}_light.svg`,
          darkLogo: `https://assets.example.test/logos/${home.abbrev}_dark.svg`,
          score: 3,
        },
        awayTeam: {
          id: away.id,
          abbrev: away.abbrev,
          commonName: { default: `${away.abbrev} Club` },
          placeName: { default: `Test City ${teams.indexOf(away) + 1}` },
          logo: `https://assets.example.test/logos/${away.abbrev}_light.svg`,
          darkLogo: `https://assets.example.test/logos/${away.abbrev}_dark.svg`,
          score: 2,
        },
        winningGoalie: {
          playerId: homeRoster.clubStats.goalies[0].playerId,
          firstName: { default: 'Fourth' },
          lastName: { default: 'Netminder' },
        },
        winningGoalScorer: {
          playerId: homeRoster.clubStats.skaters[0].playerId,
          firstName: { default: 'First' },
          lastName: { default: 'Striker' },
        },
      };
      rawGames.push(game);
    }
  }

  const standingsRows = teams.map((team, index) =>
    makeStandingRow(team, index, season, snapshotDate),
  );

  const fullTeams = teams.map((team, index) => {
    const rosterData = rosters.get(team.abbrev);
    const teamGames = rawGames.filter(
      (game) => game.homeTeam.abbrev === team.abbrev || game.awayTeam.abbrev === team.abbrev,
    );
    const schedule = {
      previousSeason: Number(season) - 101,
      currentSeason: Number(season),
      clubTimezone: 'America/Edmonton',
      clubUTCOffset: '-07:00',
      games: teamGames.map((game) => structuredClone(game)),
    };
    return {
      abbrev: team.abbrev,
      id: team.id,
      index,
      rawStanding: standingsRows[index],
      roster: rosterData.roster,
      schedule,
      clubStats: rosterData.clubStats,
    };
  });

  const byAbbrev = new Map(fullTeams.map((team) => [team.abbrev, team]));
  const players = fullTeams.flatMap((team) => [
    ...team.roster.forwards,
    ...team.roster.defensemen,
    ...team.roster.goalies,
  ]).map((player, index) => {
    // Keep deterministic IDs from the roster fixtures.
    return {
      id: player.id,
      headshot: player.headshot,
      teamAbbrev: fullTeams.find((team) =>
        [...team.roster.forwards, ...team.roster.defensemen, ...team.roster.goalies].some(
          (candidate) => candidate.id === player.id,
        ),
      ).abbrev,
      firstName: player.firstName.default,
      lastName: player.lastName.default,
    };
  });

  return {
    season,
    snapshotDate,
    standings: {
      standingsDateTimeUtc: `${snapshotDate}T12:00:00Z`,
      standings: standingsRows,
    },
    teams: fullTeams,
    byAbbrev,
    games: rawGames,
    players,
    goalies: players.filter((player) => {
      const team = byAbbrev.get(player.teamAbbrev);
      return team.roster.goalies.some((goalie) => goalie.id === player.id);
    }),
  };
}

export function createFixtureFetch(fixture) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    const pathname = new URL(url).pathname;
    requests.push({ url, pathname, headers: init.headers ?? {} });
    let body;
    let match;
    if (pathname === '/v1/standings/now') {
      body = fixture.standings;
    } else if ((match = /^\/v1\/roster\/([^/]+)\/\d{8}$/.exec(pathname))) {
      body = fixture.byAbbrev.get(match[1])?.roster;
    } else if ((match = /^\/v1\/club-schedule-season\/([^/]+)\/\d{8}$/.exec(pathname))) {
      body = fixture.byAbbrev.get(match[1])?.schedule;
    } else if ((match = /^\/v1\/club-stats\/([^/]+)\/\d{8}\/2$/.exec(pathname))) {
      body = fixture.byAbbrev.get(match[1])?.clubStats;
    }
    if (body === undefined) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    const etag = `"fixture-${Buffer.from(pathname).toString('base64url').slice(0, 24)}"`;
    if (init.headers?.['If-None-Match'] === etag) {
      return new Response(null, {
        status: 304,
        headers: { ETag: etag },
      });
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        ETag: etag,
      },
    });
  };
  return { fetchImpl, requests };
}

export function createFixtureProviderSnapshot(
  fixture,
  {
    modelVersion = 'test-model-1.0',
    syncedAt = '2026-12-22T12:00:00Z',
    capabilities = {
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    },
  } = {},
) {
  const firstTeam = fixture.teams[0];
  const firstSkater = firstTeam.roster.forwards[0];
  const firstGoalie = firstTeam.roster.goalies[0];
  const normalizedCapabilities = {
    shotLevel: false,
    team: false,
    skater: false,
    goalie: false,
    gameLog: false,
    situation: false,
    periodSplits: false,
    ...capabilities,
  };
  return {
    modelVersion,
    syncedAt,
    capabilities: normalizedCapabilities,
    teams: normalizedCapabilities.team
      ? fixture.teams.map((team, index) => ({
          teamAbbrev: team.abbrev,
          xgFor: 50 + index,
          xgAgainst: 40 + index,
          goalsFor: 60,
          goalsAgainst: 55,
          toiSeconds: 3600,
          attempts: 120,
          shotsOnGoal: 90,
        }))
      : [],
    games: normalizedCapabilities.gameLog
      ? fixture.games.map((game) => ({
          gameId: game.id,
          homeTeamAbbrev: game.homeTeam.abbrev,
          awayTeamAbbrev: game.awayTeam.abbrev,
          xgHome: 2.5,
          xgAway: 1.9,
          goalsHome: 3,
          goalsAway: 2,
        }))
      : [],
    skaters: normalizedCapabilities.skater
      ? [
          {
            playerId: firstSkater.id,
            teamAbbrev: firstTeam.abbrev,
            xg: 8.2,
            goals: 9,
            toiSeconds: 1200,
            attempts: 30,
            shotsOnGoal: 20,
            goalsAboveExpected: 1.3,
          },
        ]
      : [],
    goalies: normalizedCapabilities.goalie
      ? [
          {
            playerId: firstGoalie.id,
            teamAbbrev: firstTeam.abbrev,
            goalsSavedAboveExpected: 2.1,
          },
        ]
      : [],
    shots: normalizedCapabilities.shotLevel
      ? [
          {
            gameId: fixture.games[0].id,
            teamAbbrev: firstTeam.abbrev,
            playerId: firstSkater.id,
            period: 1,
            xg: 0.14,
            distanceFeet: 18,
            onGoal: true,
            goal: false,
            goalieId: firstGoalie.id,
            goalieInNet: true,
          },
        ]
      : [],
  };
}
