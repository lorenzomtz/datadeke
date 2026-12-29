import { formatInteger } from './numberFormat';
import {
  compareStandings,
  type ConferenceStandings,
  type StandingsTable,
  type StandingsTeam,
} from './standings';

export interface OffenseInsight {
  team: StandingsTeam;
  value: number;
}

export interface DefenseInsight {
  team: StandingsTeam;
  value: number;
}

export interface TopRecordInsight {
  team: StandingsTeam;
  points: number;
  pointPctg: number;
}

export type CutLineBranch = 'ahead' | 'tied' | 'behind' | 'unavailable';

export interface ConferenceCutLine {
  conferenceAbbrev: string;
  conferenceName: string;
  qualifiedTeam: StandingsTeam | null;
  firstOutTeam: StandingsTeam | null;
  branch: CutLineBranch;
  pointGap: number;
  text: string;
}

export interface LeagueInsights {
  bestOffense: OffenseInsight | null;
  stingiestDefense: DefenseInsight | null;
  topRecord: TopRecordInsight | null;
  cutLines: ConferenceCutLine[];
}

function pointWord(value: number): string {
  return Math.abs(value) === 1 ? 'point' : 'points';
}

function pointsText(value: number): string {
  return `${formatInteger(value)} ${pointWord(value)}`;
}

function buildCutLine(conference: ConferenceStandings): ConferenceCutLine {
  const qualified = conference.rows.filter((team) => team.qualified);
  const firstOutTeam = conference.rows.find((team) => !team.qualified) ?? null;
  const lowestQualified =
    [...qualified].sort(
      (left, right) =>
        left.row.points - right.row.points || right.rank - left.rank,
    )[0] ?? null;

  if (!lowestQualified || !firstOutTeam) {
    return {
      conferenceAbbrev: conference.conferenceAbbrev,
      conferenceName: conference.conferenceName,
      qualifiedTeam: lowestQualified,
      firstOutTeam,
      branch: 'unavailable',
      pointGap: 0,
      text:
        lowestQualified && !firstOutTeam
          ? `All ${conference.rows.length} teams in the ${conference.conferenceName} Conference qualify in this snapshot.`
          : `The ${conference.conferenceName} Conference cut line is unavailable in this snapshot.`,
    };
  }

  const qualifiedPoints = lowestQualified.row.points;
  const firstOutPoints = firstOutTeam.row.points;
  const pointGap = qualifiedPoints - firstOutPoints;
  const qualifiedAbbrev = lowestQualified.teamAbbrev;
  const firstOutAbbrev = firstOutTeam.teamAbbrev;

  if (pointGap > 0) {
    return {
      conferenceAbbrev: conference.conferenceAbbrev,
      conferenceName: conference.conferenceName,
      qualifiedTeam: lowestQualified,
      firstOutTeam,
      branch: 'ahead',
      pointGap,
      text: `${qualifiedAbbrev} holds the final place by ${pointsText(pointGap)} over ${firstOutAbbrev} (${qualifiedPoints} to ${firstOutPoints} points).`,
    };
  }

  if (pointGap === 0) {
    const qualifiedHoldsTiebreaker =
      compareStandings(lowestQualified.row, firstOutTeam.row) < 0;
    const tiebreakerText = qualifiedHoldsTiebreaker
      ? `${qualifiedAbbrev} currently holds the tiebreaker.`
      : lowestQualified.seed?.type === 'division'
        ? `${firstOutAbbrev} holds the tiebreaker, while ${qualifiedAbbrev} occupies its division’s third seed.`
        : `${firstOutAbbrev} holds the tiebreaker.`;
    return {
      conferenceAbbrev: conference.conferenceAbbrev,
      conferenceName: conference.conferenceName,
      qualifiedTeam: lowestQualified,
      firstOutTeam,
      branch: 'tied',
      pointGap,
      text: `${qualifiedAbbrev} and ${firstOutAbbrev} are level on ${pointsText(qualifiedPoints)}; ${tiebreakerText}`,
    };
  }

  return {
    conferenceAbbrev: conference.conferenceAbbrev,
    conferenceName: conference.conferenceName,
    qualifiedTeam: lowestQualified,
    firstOutTeam,
    branch: 'behind',
    pointGap,
    text: `${qualifiedAbbrev} occupies its division’s third seed with ${pointsText(qualifiedPoints)}, while ${firstOutAbbrev} has ${pointsText(firstOutPoints)} and is the top team outside.`,
  };
}

function extremeTeam(
  teams: StandingsTable['teams'],
  metric: 'goalsForPerGame' | 'goalsAgainstPerGame',
  direction: 'max' | 'min',
): { team: StandingsTeam; value: number } | null {
  let best: { team: StandingsTeam; value: number } | null = null;
  for (const team of teams) {
    const value = team[metric];
    if (value === null || !Number.isFinite(value)) {
      continue;
    }
    const improves =
      best === null ||
      (direction === 'max' ? value > best.value : value < best.value) ||
      (value === best.value &&
        team.teamAbbrev.localeCompare(best.team.teamAbbrev) < 0);
    if (improves) {
      best = { team, value };
    }
  }
  return best;
}

export function buildLeagueInsights(standings: StandingsTable): LeagueInsights {
  const teams = standings.teams;
  const bestOffense: OffenseInsight | null = extremeTeam(teams, 'goalsForPerGame', 'max');
  const stingiestDefense: DefenseInsight | null = extremeTeam(
    teams,
    'goalsAgainstPerGame',
    'min',
  );

  const topTeam =
    [...teams].sort((left, right) => compareStandings(left.row, right.row))[0] ??
    null;
  const topRecord: TopRecordInsight | null = topTeam
    ? {
        team: topTeam,
        points: topTeam.row.points,
        pointPctg: topTeam.row.pointPctg,
      }
    : null;

  return {
    bestOffense,
    stingiestDefense,
    topRecord,
    cutLines: standings.conferences.map(buildCutLine),
  };
}
