import { describe, expect, it } from 'vitest';
import leagueJson from '../../public/data/league.json';
import type { LeagueIndex, StandingsRow } from '../types/data';
import { buildLeagueInsights } from './leagueInsights';
import { buildStandings } from './standings';

const baseLeague = leagueJson as unknown as LeagueIndex;

type RowOverride = Partial<
  Pick<
    StandingsRow,
    | 'points'
    | 'wins'
    | 'goalDifferential'
    | 'goalsFor'
    | 'goalsAgainst'
    | 'gamesPlayed'
  >
>;

function withOverrides(
  overrides: Record<string, RowOverride>,
): LeagueIndex {
  return {
    ...baseLeague,
    standings: baseLeague.standings.map((row) => ({
      ...row,
      ...(overrides[row.teamAbbrev] ?? {}),
    })),
  };
}

const TIED_EAST: Record<string, RowOverride> = {
  BOS: { points: 60, wins: 28, goalDifferential: 40, goalsFor: 160, goalsAgainst: 120 },
  BUF: { points: 58, wins: 27, goalDifferential: 30, goalsFor: 150, goalsAgainst: 120 },
  DET: { points: 50, wins: 23, goalDifferential: 15, goalsFor: 140, goalsAgainst: 125 },
  FLA: { points: 35, wins: 16, goalDifferential: -10, goalsFor: 110, goalsAgainst: 120 },
  MTL: { points: 34, wins: 15, goalDifferential: -12, goalsFor: 108, goalsAgainst: 120 },
  OTT: { points: 33, wins: 14, goalDifferential: -15, goalsFor: 105, goalsAgainst: 120 },
  TBL: { points: 32, wins: 13, goalDifferential: -18, goalsFor: 100, goalsAgainst: 120 },
  TOR: { points: 31, wins: 12, goalDifferential: -20, goalsFor: 98, goalsAgainst: 120 },
  CAR: { points: 57, wins: 26, goalDifferential: 25, goalsFor: 145, goalsAgainst: 120 },
  NJD: { points: 55, wins: 25, goalDifferential: 20, goalsFor: 140, goalsAgainst: 120 },
  NYI: { points: 53, wins: 24, goalDifferential: 10, goalsFor: 130, goalsAgainst: 120 },
  NYR: { points: 47, wins: 21, goalDifferential: 0, goalsFor: 120, goalsAgainst: 120 },
  WSH: { points: 45, wins: 20, goalDifferential: -5, goalsFor: 115, goalsAgainst: 120 },
  CBJ: { points: 45, wins: 18, goalDifferential: -10, goalsFor: 110, goalsAgainst: 120 },
  PHI: { points: 40, wins: 17, goalDifferential: -15, goalsFor: 105, goalsAgainst: 120 },
  PIT: { points: 38, wins: 16, goalDifferential: -20, goalsFor: 100, goalsAgainst: 120 },
};

const BEHIND_EAST: Record<string, RowOverride> = {
  ...TIED_EAST,
  DET: { points: 30, wins: 10, goalDifferential: -40, goalsFor: 90, goalsAgainst: 130 },
  FLA: { points: 25, wins: 9, goalDifferential: -45, goalsFor: 85, goalsAgainst: 130 },
  MTL: { points: 24, wins: 8, goalDifferential: -50, goalsFor: 80, goalsAgainst: 130 },
  OTT: { points: 23, wins: 7, goalDifferential: -55, goalsFor: 75, goalsAgainst: 130 },
  TBL: { points: 22, wins: 6, goalDifferential: -60, goalsFor: 70, goalsAgainst: 130 },
  TOR: { points: 21, wins: 5, goalDifferential: -65, goalsFor: 65, goalsAgainst: 130 },
  CAR: { points: 50, wins: 24, goalDifferential: 20, goalsFor: 140, goalsAgainst: 120 },
  NJD: { points: 49, wins: 23, goalDifferential: 10, goalsFor: 130, goalsAgainst: 120 },
  NYI: { points: 48, wins: 22, goalDifferential: 0, goalsFor: 120, goalsAgainst: 120 },
  NYR: { points: 47, wins: 21, goalDifferential: -5, goalsFor: 115, goalsAgainst: 120 },
  WSH: { points: 46, wins: 20, goalDifferential: -10, goalsFor: 110, goalsAgainst: 120 },
  CBJ: { points: 45, wins: 19, goalDifferential: -15, goalsFor: 105, goalsAgainst: 120 },
  PHI: { points: 44, wins: 18, goalDifferential: -20, goalsFor: 100, goalsAgainst: 120 },
  PIT: { points: 43, wins: 17, goalDifferential: -25, goalsFor: 95, goalsAgainst: 120 },
};

describe('league insights', () => {
  it('computes best offense, stingiest defense, top record, and both cut lines from all 32 teams', () => {
    const insights = buildLeagueInsights(buildStandings(baseLeague));
    expect(insights.bestOffense?.team.teamAbbrev).toBe('NJD');
    expect(insights.bestOffense?.value).toBeCloseTo(152 / 38, 10);
    expect(insights.bestOffense?.team.gamesPlayed).toBe(38);
    expect(insights.bestOffense?.team.row.goalsFor).toBe(152);

    expect(insights.stingiestDefense?.team.teamAbbrev).toBe('CAR');
    expect(insights.stingiestDefense?.value).toBeCloseTo(77 / 36, 10);
    expect(insights.stingiestDefense?.team.row.goalsAgainst).toBe(77);
    expect(insights.stingiestDefense?.team.gamesPlayed).toBe(36);

    expect(insights.topRecord?.team.teamAbbrev).toBe('EDM');
    expect(insights.topRecord?.points).toBe(58);
    expect(insights.topRecord?.pointPctg).toBeCloseTo(0.74359, 5);

    expect(insights.cutLines.map((line) => line.conferenceAbbrev)).toEqual(['E', 'W']);
    const east = insights.cutLines.find((line) => line.conferenceAbbrev === 'E')!;
    expect(east.branch).toBe('ahead');
    expect(east.qualifiedTeam?.teamAbbrev).toBe('NYI');
    expect(east.firstOutTeam?.teamAbbrev).toBe('NYR');
    expect(east.pointGap).toBe(2);
    expect(east.text).toBe(
      'NYI holds the final place by 2 points over NYR (43 to 41 points).',
    );

    const west = insights.cutLines.find((line) => line.conferenceAbbrev === 'W')!;
    expect(west.branch).toBe('behind');
    expect(west.qualifiedTeam?.teamAbbrev).toBe('SJS');
    expect(west.qualifiedTeam?.seed).toEqual({ label: 'D3', type: 'division' });
    expect(west.firstOutTeam?.teamAbbrev).toBe('UTA');
    expect(west.pointGap).toBe(-4);
    expect(west.text).toBe(
      'SJS occupies its division’s third seed with 41 points, while UTA has 45 points and is the top team outside.',
    );
  });

  it('uses singular point wording when the final place is ahead by one point', () => {
    const league = withOverrides({
      NYR: { points: 42 },
    });
    const east = buildLeagueInsights(buildStandings(league)).cutLines.find(
      (line) => line.conferenceAbbrev === 'E',
    )!;
    expect(east.branch).toBe('ahead');
    expect(east.pointGap).toBe(1);
    expect(east.text).toBe(
      'NYI holds the final place by 1 point over NYR (43 to 42 points).',
    );
  });

  it('uses truthful tied wording when the lowest qualified team is level with first out', () => {
    const east = buildLeagueInsights(buildStandings(withOverrides(TIED_EAST))).cutLines.find(
      (line) => line.conferenceAbbrev === 'E',
    )!;
    expect(east.branch).toBe('tied');
    expect(east.qualifiedTeam?.teamAbbrev).toBe('WSH');
    expect(east.firstOutTeam?.teamAbbrev).toBe('CBJ');
    expect(east.pointGap).toBe(0);
    expect(east.text).toBe(
      'WSH and CBJ are level on 45 points; WSH currently holds the tiebreaker.',
    );
  });

  it('does not claim the tiebreaker when a tied division seed loses it to first out', () => {
    const league = withOverrides({
      ...TIED_EAST,
      DET: { points: 45, wins: 18, goalDifferential: -5, goalsFor: 115, goalsAgainst: 120 },
      CBJ: { points: 45, wins: 20, goalDifferential: -10, goalsFor: 110, goalsAgainst: 120 },
    });
    const east = buildLeagueInsights(buildStandings(league)).cutLines.find(
      (line) => line.conferenceAbbrev === 'E',
    )!;
    expect(east.branch).toBe('tied');
    expect(east.qualifiedTeam?.teamAbbrev).toBe('DET');
    expect(east.firstOutTeam?.teamAbbrev).toBe('CBJ');
    expect(east.text).toBe(
      'DET and CBJ are level on 45 points; CBJ holds the tiebreaker, while DET occupies its division’s third seed.',
    );
  });

  it('explains division-seed edge cases when a qualified seed has fewer points than first out', () => {
    const east = buildLeagueInsights(
      buildStandings(withOverrides(BEHIND_EAST)),
    ).cutLines.find((line) => line.conferenceAbbrev === 'E')!;
    expect(east.branch).toBe('behind');
    expect(east.qualifiedTeam?.teamAbbrev).toBe('DET');
    expect(east.qualifiedTeam?.seed).toEqual({ label: 'D3', type: 'division' });
    expect(east.firstOutTeam?.teamAbbrev).toBe('CBJ');
    expect(east.pointGap).toBe(-15);
    expect(east.text).toBe(
      'DET occupies its division’s third seed with 30 points, while CBJ has 45 points and is the top team outside.',
    );
  });

  it('reacts to standings changes instead of hard-coding team claims', () => {
    const league = withOverrides({
      ANA: {
        points: 70,
        wins: 32,
        goalDifferential: 100,
        goalsFor: 200,
        goalsAgainst: 100,
        gamesPlayed: 40,
      },
    });
    const insights = buildLeagueInsights(buildStandings(league));
    expect(insights.topRecord?.team.teamAbbrev).toBe('ANA');
    expect(insights.topRecord?.points).toBe(70);
    expect(insights.bestOffense?.team.teamAbbrev).toBe('ANA');
    expect(insights.bestOffense?.value).toBe(5);
    expect(insights.bestOffense?.team.row.goalsFor).toBe(200);
  });

  it('returns empty insights safely when there are no teams', () => {
    const insights = buildLeagueInsights({
      conferences: [],
      teams: [],
      snapshotDate: '2026-12-24',
    });
    expect(insights.bestOffense).toBeNull();
    expect(insights.stingiestDefense).toBeNull();
    expect(insights.topRecord).toBeNull();
    expect(insights.cutLines).toEqual([]);
  });
});
