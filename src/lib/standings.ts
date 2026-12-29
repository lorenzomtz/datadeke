import { scaleLinear } from 'd3-scale';
import type { LeagueIndex, StandingsRow, Team } from '../types/data';
import {
  EMPTY_VALUE,
  formatDecimal,
  formatPercent,
  formatSignedNumber,
} from './numberFormat';

export type SeedType = 'division' | 'wildcard';

export interface StandingsSeed {
  label: string;
  type: SeedType;
}

export interface StandingsTeam {
  teamAbbrev: string;
  team: Team;
  row: StandingsRow;
  conferenceAbbrev: string;
  conferenceName: string;
  divisionAbbrev: string;
  divisionName: string;
  gamesPlayed: number;
  goalsForPerGame: number | null;
  goalsAgainstPerGame: number | null;
  goalDifferentialPerGame: number | null;
  record: string;
  seed: StandingsSeed | null;
  qualified: boolean;
}

export interface ConferenceStandingTeam extends StandingsTeam {
  rank: number;
}

export interface ConferenceStandings {
  conferenceAbbrev: string;
  conferenceName: string;
  rows: ConferenceStandingTeam[];
}

export interface StandingsTable {
  conferences: ConferenceStandings[];
  teams: StandingsTeam[];
  snapshotDate: string;
}

export type StreakResult = 'W' | 'L' | 'OT';

export interface GoalDifferentialBar {
  value: number;
  mappedPercent: number;
  zeroPercent: number;
  leftPercent: number;
  widthPercent: number;
  sign: 'positive' | 'negative' | 'zero';
}

export function maxAbsGoalDifferential(
  teams: readonly { row: Pick<StandingsRow, 'goalDifferential'> }[],
): number {
  let max = 0;
  for (const team of teams) {
    const value = Math.abs(team.row.goalDifferential);
    if (Number.isFinite(value) && value > max) {
      max = value;
    }
  }
  return max > 0 ? max : 1;
}

export function goalDifferentialBar(
  value: number,
  maxAbsDiff: number,
): GoalDifferentialBar {
  const domainMax = Math.abs(maxAbsDiff) > 0 ? Math.abs(maxAbsDiff) : 1;
  const barScale = scaleLinear()
    .domain([-domainMax, domainMax])
    .range([0, 100])
    .clamp(true);
  const safeValue = Number.isFinite(value) ? value : 0;
  const mappedPercent = barScale(safeValue);
  const zeroPercent = barScale(0);
  return {
    value: safeValue,
    mappedPercent,
    zeroPercent,
    leftPercent: Math.min(zeroPercent, mappedPercent),
    widthPercent: Math.abs(mappedPercent - zeroPercent),
    sign: safeValue > 0 ? 'positive' : safeValue < 0 ? 'negative' : 'zero',
  };
}

const CONFERENCE_ORDER = ['E', 'W'] as const;

function perGame(total: number, gamesPlayed: number): number | null {
  if (!Number.isFinite(total) || !Number.isFinite(gamesPlayed) || gamesPlayed <= 0) {
    return null;
  }
  return total / gamesPlayed;
}

export function compareStandings(left: StandingsRow, right: StandingsRow): number {
  return (
    right.points - left.points ||
    right.wins - left.wins ||
    right.goalDifferential - left.goalDifferential ||
    right.goalsFor - left.goalsFor ||
    left.teamAbbrev.localeCompare(right.teamAbbrev)
  );
}

export function formatGoalsPerGame(value: number | null): string {
  return value === null ? EMPTY_VALUE : formatDecimal(value, 2);
}

export function formatDifferentialPerGame(value: number | null): string {
  return value === null ? EMPTY_VALUE : formatSignedNumber(value, 2);
}

export function formatGoalDifferential(value: number): string {
  return formatSignedNumber(value, 0);
}

export function formatPointsPercentage(value: number | null): string {
  return value === null ? EMPTY_VALUE : `${formatPercent(value, 1)} points percentage`;
}

export function formatLast10(row: Pick<StandingsRow, 'last10'>): string {
  return `${row.last10.wins}–${row.last10.losses}–${row.last10.otLosses}`;
}

export function streakResult(
  row: Pick<StandingsRow, 'streakCode'>,
): StreakResult | null {
  const code = row.streakCode?.trim().toUpperCase();
  if (!code) {
    return null;
  }
  if (code.startsWith('W')) {
    return 'W';
  }
  if (code.startsWith('L')) {
    return 'L';
  }
  if (code === 'OT' || code === 'OTL' || code === 'SOL') {
    return 'OT';
  }
  return null;
}

export function formatStreak(
  row: Pick<StandingsRow, 'streakCode' | 'streakCount'>,
): string {
  const result = streakResult(row);
  if (!result || row.streakCount === null || !Number.isFinite(row.streakCount)) {
    return EMPTY_VALUE;
  }
  return `${result}${row.streakCount}`;
}

function assignSeeds(conferenceTeams: StandingsTeam[]): void {
  const divisions = new Map<string, StandingsTeam[]>();
  for (const team of conferenceTeams) {
    const division = divisions.get(team.divisionAbbrev);
    if (division) {
      division.push(team);
    } else {
      divisions.set(team.divisionAbbrev, [team]);
    }
  }
  for (const divisionTeams of divisions.values()) {
    const ordered = [...divisionTeams].sort((left, right) =>
      compareStandings(left.row, right.row),
    );
    ordered.slice(0, 3).forEach((team, index) => {
      team.seed = { label: `D${index + 1}`, type: 'division' };
    });
  }
  const remaining = conferenceTeams
    .filter((team) => team.seed === null)
    .sort((left, right) => compareStandings(left.row, right.row));
  remaining.slice(0, 2).forEach((team, index) => {
    team.seed = { label: `WC${index + 1}`, type: 'wildcard' };
  });
  for (const team of conferenceTeams) {
    team.qualified = team.seed !== null;
  }
}

export function buildStandings(league: LeagueIndex): StandingsTable {
  const teamsByAbbrev = new Map(league.teams.map((team) => [team.abbrev, team]));
  const teams: StandingsTeam[] = [];

  for (const row of league.standings) {
    const team = teamsByAbbrev.get(row.teamAbbrev);
    if (!team) {
      continue;
    }
    const goalsForPerGame = perGame(row.goalsFor, row.gamesPlayed);
    const goalsAgainstPerGame = perGame(row.goalsAgainst, row.gamesPlayed);
    const goalDifferentialPerGame = perGame(row.goalDifferential, row.gamesPlayed);
    teams.push({
      teamAbbrev: team.abbrev,
      team,
      row,
      conferenceAbbrev: row.conferenceAbbrev,
      conferenceName: row.conferenceName,
      divisionAbbrev: row.divisionAbbrev,
      divisionName: row.divisionName,
      gamesPlayed: row.gamesPlayed,
      goalsForPerGame,
      goalsAgainstPerGame,
      goalDifferentialPerGame,
      record: `${row.wins}-${row.losses}-${row.otLosses}`,
      seed: null,
      qualified: false,
    });
  }

  const byConference = new Map<string, StandingsTeam[]>();
  for (const team of teams) {
    const list = byConference.get(team.conferenceAbbrev);
    if (list) {
      list.push(team);
    } else {
      byConference.set(team.conferenceAbbrev, [team]);
    }
  }

  const conferences: ConferenceStandings[] = [];
  for (const [conferenceAbbrev, conferenceTeams] of byConference) {
    assignSeeds(conferenceTeams);
    const ordered = [...conferenceTeams].sort((left, right) =>
      compareStandings(left.row, right.row),
    );
    conferences.push({
      conferenceAbbrev,
      conferenceName: ordered[0]?.conferenceName ?? conferenceAbbrev,
      rows: ordered.map((team, index) => ({ ...team, rank: index + 1 })),
    });
  }
  conferences.sort((left, right) => {
    const leftIndex = CONFERENCE_ORDER.indexOf(
      left.conferenceAbbrev as (typeof CONFERENCE_ORDER)[number],
    );
    const rightIndex = CONFERENCE_ORDER.indexOf(
      right.conferenceAbbrev as (typeof CONFERENCE_ORDER)[number],
    );
    if (leftIndex !== -1 || rightIndex !== -1) {
      return (
        (leftIndex === -1 ? CONFERENCE_ORDER.length : leftIndex) -
        (rightIndex === -1 ? CONFERENCE_ORDER.length : rightIndex)
      );
    }
    return left.conferenceName.localeCompare(right.conferenceName);
  });

  const seedsByAbbrev = new Map(
    [...byConference.values()]
      .flat()
      .map((team) => [team.teamAbbrev, team] as const),
  );

  return {
    conferences,
    teams: teams.map((team) => {
      const seeded = seedsByAbbrev.get(team.teamAbbrev);
      return seeded ?? team;
    }),
    snapshotDate: league.snapshotDate,
  };
}
