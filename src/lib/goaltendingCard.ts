import type {
  Player,
  PlayerRef,
  ProviderSnapshot,
  ProviderValueMetadata,
} from '../types/data';
import {
  GOALIE_GSAX_SHOT_FORMULA,
  derivedMetric,
  deriveGoalieGsax,
  deriveGoalieXgAgainst,
  nonNegativeNumber,
  snapshotMetadata,
  unavailableMetric,
  type MetricResult,
} from './derivedAnalytics';
import {
  formatDecimal,
  formatInteger,
  formatPercent,
  formatSignedNumber,
} from './numberFormat';
import { formatXgValue } from './teamOverview';

export interface GoalieOfficialStats {
  gamesPlayed: number | null;
  goalsAgainstAverage: number | null;
  savePercentage: number | null;
  goalsAgainst: number | null;
  saves: number | null;
  shutouts: number | null;
}

export function createEmptyGoalieOfficialStats(): GoalieOfficialStats {
  return {
    gamesPlayed: null,
    goalsAgainstAverage: null,
    savePercentage: null,
    goalsAgainst: null,
    saves: null,
    shutouts: null,
  };
}

export function parseGoalieOfficialStats(
  stats: Player['seasonStats'] | null | undefined,
): GoalieOfficialStats {
  if (!stats || !('goalsAgainstAverage' in stats)) {
    return createEmptyGoalieOfficialStats();
  }
  return {
    gamesPlayed: nonNegativeNumber(stats.gamesPlayed),
    goalsAgainstAverage: nonNegativeNumber(stats.goalsAgainstAverage),
    savePercentage: nonNegativeNumber(stats.savePercentage),
    goalsAgainst: nonNegativeNumber(stats.goalsAgainst),
    saves: nonNegativeNumber(stats.saves),
    shutouts: nonNegativeNumber(stats.shutouts),
  };
}

export type GoaltendingRole = 'Starter' | 'Backup' | 'Goalie';

export interface GoaltendingRow {
  playerId: number;
  name: string;
  headshotUrl: string | null;
  sweaterNumber: number | null;
  role: GoaltendingRole;
  official: GoalieOfficialStats;
  xgAgainst: MetricResult<number>;
  gsax: MetricResult<number>;
}

export interface GoaltendingCardData {
  metadata: ProviderValueMetadata;
  teamAbbrev: string;
  rows: GoaltendingRow[];
  activeGoalieCount: number;
}

export interface GoaltendingOptions {
  roster?: readonly PlayerRef[] | null;
  officialStatsByPlayer?: ReadonlyMap<number, GoalieOfficialStats> | null;
}

export function isActiveRosterGoalie(player: PlayerRef, teamAbbrev: string): boolean {
  return (
    player.positionGroup === 'goalie' &&
    player.active !== false &&
    player.teamAbbrev.trim().toUpperCase() === teamAbbrev.trim().toUpperCase()
  );
}

export function listActiveRosterGoalies(
  roster: readonly PlayerRef[],
  teamAbbrev: string,
): PlayerRef[] {
  return roster.filter((player) => isActiveRosterGoalie(player, teamAbbrev));
}

export function gsaxSourceLabel(result: MetricResult<number>): string {
  if (result.provenance === 'provider') {
    return 'Provider-published GSAx';
  }
  if (result.provenance === 'derived') {
    return `DataDeke derived · ${GOALIE_GSAX_SHOT_FORMULA}`;
  }
  return 'GSAx unavailable';
}

export function formatGoalieGaa(value: number): string {
  return formatDecimal(value, 2);
}

export function formatGoalieSavePct(value: number): string {
  return formatPercent(value, 1);
}

export function formatGoalieCount(value: number): string {
  return formatInteger(value);
}

export function formatGoalieXgAgainst(value: number): string {
  return formatXgValue(value);
}

export function formatGsax(value: number): string {
  return formatSignedNumber(value, 2);
}

export type GsaxTone = 'positive' | 'negative' | 'neutral';

export function gsaxTone(value: number | null): GsaxTone {
  if (value === null) {
    return 'neutral';
  }
  const rounded = Number(value.toFixed(2));
  return rounded > 0 ? 'positive' : rounded < 0 ? 'negative' : 'neutral';
}

export function buildGoaltendingCard(
  snapshot: ProviderSnapshot,
  teamAbbrev: string,
  options: GoaltendingOptions = {},
): MetricResult<GoaltendingCardData> {
  const normalized = teamAbbrev.trim().toUpperCase();
  const metadata = snapshotMetadata(snapshot);
  if (!snapshot.capabilities.goalie) {
    return unavailableMetric<GoaltendingCardData>(
      `Provider ${snapshot.providerId} does not publish goalie records (goalie capability unavailable).`,
      metadata,
    );
  }

  const rosterGoalies = listActiveRosterGoalies(options.roster ?? [], normalized);
  if (rosterGoalies.length === 0) {
    return unavailableMetric<GoaltendingCardData>(
      `No active roster goalies are available for ${normalized}.`,
      metadata,
    );
  }

  const providerGamesPlayed = new Map<number, number>();
  for (const record of snapshot.goalies) {
    if (
      record.teamAbbrev.trim().toUpperCase() === normalized &&
      Number.isInteger(record.playerId) &&
      record.playerId > 0 &&
      !providerGamesPlayed.has(record.playerId)
    ) {
      const gamesPlayed = nonNegativeNumber(record.gamesPlayed);
      if (gamesPlayed !== null) {
        providerGamesPlayed.set(record.playerId, gamesPlayed);
      }
    }
  }

  const ranked = rosterGoalies
    .map((player) => {
      const official =
        options.officialStatsByPlayer?.get(player.playerId) ??
        createEmptyGoalieOfficialStats();
      return {
        player,
        official,
        gamesPlayed:
          official.gamesPlayed ?? providerGamesPlayed.get(player.playerId) ?? -1,
      };
    })
    .sort(
      (left, right) =>
        right.gamesPlayed - left.gamesPlayed ||
        left.player.playerId - right.player.playerId ||
        left.player.name.localeCompare(right.player.name),
    );
  const selected = ranked.slice(0, 2);
  const rows: GoaltendingRow[] = selected.map((entry, index) => ({
    playerId: entry.player.playerId,
    name: entry.player.name,
    headshotUrl: entry.player.headshotUrl,
    sweaterNumber: entry.player.sweaterNumber,
    role:
      entry.gamesPlayed < 0
        ? 'Goalie'
        : index === 0
          ? 'Starter'
          : 'Backup',
    official: entry.official,
    xgAgainst: deriveGoalieXgAgainst(snapshot, entry.player.playerId),
    gsax: deriveGoalieGsax(snapshot, entry.player.playerId),
  }));

  return derivedMetric<GoaltendingCardData>(
    {
      metadata,
      teamAbbrev: normalized,
      rows,
      activeGoalieCount: rosterGoalies.length,
    },
    metadata,
  );
}
