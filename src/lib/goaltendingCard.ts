import type {
  Player,
  PlayerRef,
  ProviderPlayerRecord,
  ProviderSnapshot,
  ProviderValueMetadata,
} from '../types/data';
import {
  GOALIE_GSAX_SHOT_FORMULA,
  derivedMetric,
  deriveGoalieGsax,
  nonNegativeNumber,
  providerMetric,
  snapshotMetadata,
  unavailableMetric,
  type MetricResult,
} from './derivedAnalytics';
import { formatSignedValue, formatXgValue } from './teamOverview';

export interface GoalieOfficialStats {
  gamesPlayed: number | null;
  goalsAgainstAverage: number | null;
  savePercentage: number | null;
  goalsAgainst: number | null;
  saves: number | null;
  shotsAgainst: number | null;
  shutouts: number | null;
  timeOnIceSeconds: number | null;
}

export function createEmptyGoalieOfficialStats(): GoalieOfficialStats {
  return {
    gamesPlayed: null,
    goalsAgainstAverage: null,
    savePercentage: null,
    goalsAgainst: null,
    saves: null,
    shotsAgainst: null,
    shutouts: null,
    timeOnIceSeconds: null,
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
    shotsAgainst: nonNegativeNumber(stats.shotsAgainst),
    shutouts: nonNegativeNumber(stats.shutouts),
    timeOnIceSeconds: nonNegativeNumber(stats.timeOnIce),
  };
}

export type GoaltendingRole = 'Starter' | 'Backup';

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

export function deriveGoalieXgAgainst(
  record: ProviderPlayerRecord | null,
  metadata: ProviderValueMetadata,
): MetricResult<number> {
  if (!record) {
    return unavailableMetric(
      'Goalie xGA faced unavailable: provider record is missing for this goalie.',
      metadata,
    );
  }
  for (const field of ['xgAgainst', 'xg'] as const) {
    if (!Object.prototype.hasOwnProperty.call(record, field)) {
      continue;
    }
    const raw = (record as Record<string, unknown>)[field];
    if (raw === undefined || raw === null) {
      continue;
    }
    const parsed = nonNegativeNumber(raw);
    if (parsed === null) {
      return unavailableMetric(
        `Goalie xGA faced unavailable: provider field "${field}" is missing or not a finite non-negative number.`,
        metadata,
      );
    }
    return providerMetric(parsed, metadata);
  }
  return unavailableMetric(
    'Goalie xGA faced unavailable: provider record has no xgAgainst or xg field.',
    metadata,
  );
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
  return value.toFixed(2);
}

export function formatGoalieSavePct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function formatGoalieCount(value: number): string {
  return String(Math.round(value));
}

export function formatGoalieXgAgainst(value: number): string {
  return formatXgValue(value);
}

export function formatGsax(value: number): string {
  return formatSignedValue(value, 2);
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

  const rosterGoalies = (options.roster ?? []).filter(
    (player) =>
      player.positionGroup === 'goalie' &&
      player.active !== false &&
      player.teamAbbrev.trim().toUpperCase() === normalized,
  );
  if (rosterGoalies.length === 0) {
    return unavailableMetric<GoaltendingCardData>(
      `No active roster goalies are available for ${normalized}.`,
      metadata,
    );
  }

  const providerRecords = new Map<number, ProviderPlayerRecord>();
  for (const record of snapshot.goalies) {
    if (
      record.teamAbbrev.trim().toUpperCase() === normalized &&
      Number.isInteger(record.playerId) &&
      record.playerId > 0
    ) {
      providerRecords.set(record.playerId, record);
    }
  }

  const ranked = rosterGoalies
    .map((player) => {
      const official =
        options.officialStatsByPlayer?.get(player.playerId) ??
        createEmptyGoalieOfficialStats();
      const providerRecord = providerRecords.get(player.playerId) ?? null;
      return {
        player,
        official,
        providerRecord,
        gamesPlayed:
          official.gamesPlayed ?? nonNegativeNumber(providerRecord?.gamesPlayed) ?? -1,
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
    role: index === 0 ? 'Starter' : 'Backup',
    official: entry.official,
    xgAgainst: deriveGoalieXgAgainst(entry.providerRecord, metadata),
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
