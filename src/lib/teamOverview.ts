import type { LeagueIndex, ProviderSnapshot, StandingsRow, Team } from '../types/data';
import {
  ROLLING_GAME_WINDOW,
  deriveGoalsMinusXg,
  deriveLeagueAverages,
  deriveMetricDifference,
  deriveTeamAnalytics,
  deriveTeamGameLogTrends,
  type LeagueAverageMetric,
  type MetricResult,
  type TeamAnalytics,
  type TeamGameLogTrends,
} from './derivedAnalytics';
import { formatTeamPoints, formatTeamRecord, type TeamOption } from './teamDirectory';

export const TEAM_OVERVIEW_ROLLING_LABEL = `Rolling ${ROLLING_GAME_WINDOW}-game`;

export interface TeamOverview {
  team: Team;
  standings: StandingsRow;
  record: string;
  points: string;
  leagueRank: {
    rank: number;
    total: number;
  };
  snapshotDate: string;
  analytics: TeamAnalytics;
  metrics: {
    xgShare: MetricResult<number>;
    xgFor: MetricResult<number>;
    xgAgainst: MetricResult<number>;
    xgForPerGame: MetricResult<number>;
    xgAgainstPerGame: MetricResult<number>;
    xgForPerGameDelta: MetricResult<number>;
    xgAgainstPerGameDelta: MetricResult<number>;
    finishing: MetricResult<number>;
  };
  leagueAverages: {
    xgForPerGame: LeagueAverageMetric;
    xgAgainstPerGame: LeagueAverageMetric;
  };
  trends: TeamGameLogTrends;
}

export function buildTeamOverview(
  league: LeagueIndex,
  selectedTeam: TeamOption,
  snapshot: ProviderSnapshot,
): TeamOverview {
  const teamAbbrev = selectedTeam.team.abbrev;
  const analytics = deriveTeamAnalytics(snapshot, teamAbbrev);
  const leagueAverages = deriveLeagueAverages(snapshot, {
    expectedTeamAbbrevs: league.teams.map((team) => team.abbrev),
  });
  const xgForPerGame = analytics.metrics.xgForPerGame;
  const xgAgainstPerGame = analytics.metrics.xgAgainstPerGame;
  const xgForPerGameDelta = deriveMetricDifference(
    xgForPerGame,
    leagueAverages.metrics.xgForPerGame,
    analytics.metadata,
    `Team ${teamAbbrev} xGF per game vs. league average`,
  );
  const xgAgainstPerGameDelta = deriveMetricDifference(
    xgAgainstPerGame,
    leagueAverages.metrics.xgAgainstPerGame,
    analytics.metadata,
    `Team ${teamAbbrev} xGA per game vs. league average`,
  );
  const finishing = deriveGoalsMinusXg(
    selectedTeam.standings.goalsFor,
    analytics.metrics.xgFor.value,
    analytics.metadata,
    {
      goals: 'Official goals for',
      xg: 'provider xG for',
    },
  );

  return {
    team: selectedTeam.team,
    standings: selectedTeam.standings,
    record: formatTeamRecord(selectedTeam.standings),
    points: formatTeamPoints(selectedTeam.standings),
    leagueRank: {
      rank: selectedTeam.standings.leagueSequence,
      total: league.teams.length,
    },
    snapshotDate: league.snapshotDate,
    analytics,
    metrics: {
      xgShare: analytics.metrics.xgShare,
      xgFor: analytics.metrics.xgFor,
      xgAgainst: analytics.metrics.xgAgainst,
      xgForPerGame,
      xgAgainstPerGame,
      xgForPerGameDelta,
      xgAgainstPerGameDelta,
      finishing,
    },
    leagueAverages: {
      xgForPerGame: leagueAverages.metrics.xgForPerGame,
      xgAgainstPerGame: leagueAverages.metrics.xgAgainstPerGame,
    },
    trends: deriveTeamGameLogTrends(snapshot, teamAbbrev),
  };
}

export function formatXgTotal(value: number): string {
  return value.toFixed(1);
}

export function formatPerGame(value: number): string {
  return value.toFixed(2);
}

export function formatSignedValue(value: number, digits = 1): string {
  const normalized = Number(value.toFixed(digits));
  if (normalized === 0) {
    return (0).toFixed(digits);
  }
  return `${normalized > 0 ? '+' : '-'}${Math.abs(normalized).toFixed(digits)}`;
}

export function formatFinishing(value: number): string {
  return formatSignedValue(value, 1);
}

export function formatLeagueRank(rank: number, total: number): string {
  return `#${rank} of ${total}`;
}
