import type {
  ProviderSnapshot,
  ProviderValueMetadata,
  StandingsRow,
  TeamGame,
  TeamPayload,
} from '../types/data';
import {
  derivedMetric,
  deriveTeamGameLog,
  nonNegativeNumber,
  snapshotMetadata,
  unavailableMetric,
  type MetricResult,
} from './derivedAnalytics';
import {
  formatTrendDate,
  resolveTeamGameResult,
  type TrendGameResult,
} from './teamTrends';

export const RECENT_FORM_GAME_COUNT = 5;

export type RecentFormResult = TrendGameResult;
export type RecentFormXgStatus = 'available' | 'partial' | 'unavailable';

export interface RecentFormGame {
  gameId: number;
  date: string;
  opponentAbbrev: string;
  opponentName: string;
  opponentLogoUrl: string | null;
  isHome: boolean;
  result: RecentFormResult;
  teamScore: number | null;
  opponentScore: number | null;
  xgFor: number | null;
  xgAgainst: number | null;
}

export interface RecentFormRecord {
  wins: number;
  losses: number;
  otLosses: number;
}

export interface RecentFormData {
  metadata: ProviderValueMetadata;
  teamAbbrev: string;
  snapshotDate: string;
  games: RecentFormGame[];
  record: RecentFormRecord;
  recordLabel: string;
  xgStatus: RecentFormXgStatus;
  xgUnavailableReason: string | null;
  streak: string | null;
  last10: string | null;
  divisionRank: string | null;
}

function formatRecord(record: RecentFormRecord): string {
  return `${record.wins}-${record.losses}-${record.otLosses}`;
}

export function formatOrdinal(value: number): string {
  const rounded = Math.round(value);
  const mod100 = rounded % 100;
  if (mod100 >= 11 && mod100 <= 13) {
    return `${rounded}th`;
  }
  const mod10 = rounded % 10;
  if (mod10 === 1) return `${rounded}st`;
  if (mod10 === 2) return `${rounded}nd`;
  if (mod10 === 3) return `${rounded}rd`;
  return `${rounded}th`;
}

export function formatStreak(
  code: string | null | undefined,
  count: number | null | undefined,
): string | null {
  if (typeof code !== 'string') {
    return null;
  }
  const normalized = code.trim().toUpperCase();
  const parsed = nonNegativeNumber(count);
  if (
    !normalized ||
    !['W', 'L', 'OT'].includes(normalized) ||
    parsed === null ||
    parsed <= 0 ||
    !Number.isInteger(parsed)
  ) {
    return null;
  }
  return `${normalized}${parsed}`;
}

export function formatDivisionRank(
  sequence: number | null | undefined,
  divisionName: string | null | undefined,
): string | null {
  const parsed = nonNegativeNumber(sequence);
  const name = typeof divisionName === 'string' ? divisionName.trim() : '';
  if (parsed === null || parsed <= 0 || !Number.isInteger(parsed) || !name) {
    return null;
  }
  return `${formatOrdinal(parsed)} in ${name}`;
}

function formatLastTen(standings: StandingsRow | null): string | null {
  if (!standings) {
    return null;
  }
  const wins = nonNegativeNumber(standings.last10.wins);
  const losses = nonNegativeNumber(standings.last10.losses);
  const otLosses = nonNegativeNumber(standings.last10.otLosses);
  if (wins === null || losses === null || otLosses === null) {
    return null;
  }
  return formatRecord({ wins, losses, otLosses });
}

function nonEmpty(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function opponentFor(game: TeamGame, isHome: boolean) {
  return isHome ? game.awayTeam : game.homeTeam;
}

export function formatRecentFormDate(value: string): string {
  return formatTrendDate(value);
}

export function buildRecentForm(
  snapshot: ProviderSnapshot,
  teamAbbrev: string,
  teamPayload: TeamPayload | null,
): MetricResult<RecentFormData> {
  const normalized = teamAbbrev.trim().toUpperCase();
  const metadata = snapshotMetadata(snapshot);
  if (!teamPayload) {
    return unavailableMetric<RecentFormData>(
      `Official schedule and results are unavailable for ${normalized}.`,
      metadata,
    );
  }

  const completed = teamPayload.games
    .filter((game) => game.state === 'OFF')
    .sort(
      (left, right) =>
        right.gameDate.localeCompare(left.gameDate) || right.id - left.id,
    );
  if (completed.length === 0) {
    return unavailableMetric<RecentFormData>(
      `No completed games are available for ${normalized}.`,
      metadata,
    );
  }

  const recentGames = completed.slice(0, RECENT_FORM_GAME_COUNT);
  const gameLog = deriveTeamGameLog(snapshot, normalized);
  const gameLogById = new Map<number, NonNullable<typeof gameLog.value>[number]>();
  if (gameLog.value) {
    for (const row of gameLog.value) {
      gameLogById.set(row.gameId, row);
    }
  }

  let gamesWithXg = 0;
  const games: RecentFormGame[] = recentGames.map((game) => {
    const isHome =
      game.perspective?.isHome ?? game.homeTeam.abbrev.trim().toUpperCase() === normalized;
    const opponentTeam = opponentFor(game, isHome);
    const opponentAbbrev = game.perspective?.opponentAbbrev ?? opponentTeam.abbrev;
    const opponentName =
      nonEmpty(opponentTeam.commonName) ??
      nonEmpty(opponentTeam.placeName) ??
      opponentAbbrev;
    const opponentLogoUrl =
      nonEmpty(opponentTeam.logo) ?? nonEmpty(opponentTeam.darkLogo) ?? null;
    const teamScore =
      game.perspective?.teamScore ??
      (isHome ? game.homeTeam.score : game.awayTeam.score);
    const opponentScore =
      game.perspective?.opponentScore ??
      (isHome ? game.awayTeam.score : game.homeTeam.score);
    const row = gameLogById.get(game.id);
    const xgFor = row?.xgFor.value ?? null;
    const xgAgainst = row?.xgAgainst.value ?? null;
    if (xgFor !== null && xgAgainst !== null) {
      gamesWithXg += 1;
    }
    return {
      gameId: game.id,
      date: game.gameDate,
      opponentAbbrev,
      opponentName,
      opponentLogoUrl,
      isHome,
      result: resolveTeamGameResult(game, teamScore, opponentScore),
      teamScore,
      opponentScore,
      xgFor,
      xgAgainst,
    };
  });

  const incompleteGame = games.find(
    (game) =>
      game.result === null ||
      game.teamScore === null ||
      game.opponentScore === null,
  );
  if (incompleteGame) {
    return unavailableMetric<RecentFormData>(
      `Recent form unavailable: game ${incompleteGame.gameId} is missing an official result or final score.`,
      metadata,
    );
  }

  const record: RecentFormRecord = { wins: 0, losses: 0, otLosses: 0 };
  for (const game of games) {
    if (game.result === 'W') {
      record.wins += 1;
    } else if (game.result === 'L') {
      record.losses += 1;
    } else if (game.result === 'OTL') {
      record.otLosses += 1;
    }
  }

  const xgStatus: RecentFormXgStatus =
    gamesWithXg === games.length
      ? 'available'
      : gamesWithXg === 0
        ? 'unavailable'
        : 'partial';
  const xgUnavailableReason =
    xgStatus === 'unavailable'
      ? gameLog.value === null
        ? gameLog.reason ?? 'Active-model game logs are unavailable.'
        : 'No active-model game-log expected goals are available for these games.'
      : null;
  const standings = teamPayload.standings;

  const data: RecentFormData = {
    metadata,
    teamAbbrev: normalized,
    snapshotDate: teamPayload.snapshotDate,
    games,
    record,
    recordLabel: formatRecord(record),
    xgStatus,
    xgUnavailableReason,
    streak: formatStreak(standings?.streakCode, standings?.streakCount),
    last10: formatLastTen(standings),
    divisionRank: formatDivisionRank(
      standings?.divisionSequence,
      standings?.divisionName,
    ),
  };
  return derivedMetric<RecentFormData>(data, metadata);
}
