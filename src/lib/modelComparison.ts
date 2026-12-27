import {
  deriveGoalieGsax,
  deriveSkaterAnalytics,
  deriveTeamAnalytics,
  type MetricResult,
  type SkaterMetricKey,
  type TeamMetricKey,
} from './derivedAnalytics';
import {
  CAPABILITY_LABELS,
  type ProviderCapabilities,
  type ProviderId,
} from './modelRegistry';
import {
  formatDecimal,
  formatPercent,
  formatSignedNumber,
} from './numberFormat';
import type { ModelOption } from './modelSelection';
import type { PlayerRef, ProviderSnapshot, Shot, Team } from '../types/data';

export type ComparisonEntity = 'team' | 'skater' | 'goalie';
export type ComparisonScope = 'all' | 'selected';

export const COMPARISON_ENTITY_LABELS: Readonly<Record<ComparisonEntity, string>> = Object.freeze({
  team: 'Team',
  skater: 'Skater',
  goalie: 'Goalie',
});

export interface ComparisonMetricDefinition {
  key: string;
  label: string;
  capability: keyof ProviderCapabilities;
  format: (value: number) => string;
  formatDifference: (value: number) => string;
}

function fixed2(value: number): string {
  return formatDecimal(value, 2);
}

function signed2(value: number): string {
  return formatSignedNumber(value, 2);
}

function percent1(value: number): string {
  return formatPercent(value, 1);
}

function signedPercentPoints(value: number): string {
  return formatSignedNumber(value * 100, 1, { suffix: ' pp' });
}

export const COMPARISON_METRICS: Readonly<
  Record<ComparisonEntity, readonly ComparisonMetricDefinition[]>
> = Object.freeze({
  team: Object.freeze([
    {
      key: 'xgFor',
      label: 'xG for',
      capability: 'team',
      format: fixed2,
      formatDifference: signed2,
    },
    {
      key: 'xgAgainst',
      label: 'xG against',
      capability: 'team',
      format: fixed2,
      formatDifference: signed2,
    },
    {
      key: 'xgShare',
      label: 'xG share',
      capability: 'team',
      format: percent1,
      formatDifference: signedPercentPoints,
    },
    {
      key: 'xgForPer60',
      label: 'xG for / 60',
      capability: 'team',
      format: fixed2,
      formatDifference: signed2,
    },
    {
      key: 'goalsMinusXgFor',
      label: 'Goals − xG',
      capability: 'team',
      format: signed2,
      formatDifference: signed2,
    },
    {
      key: 'finishingPer60',
      label: 'Finishing / 60',
      capability: 'team',
      format: signed2,
      formatDifference: signed2,
    },
    {
      key: 'shootingPercentage',
      label: 'Shooting %',
      capability: 'team',
      format: percent1,
      formatDifference: signedPercentPoints,
    },
  ]) as readonly ComparisonMetricDefinition[],
  skater: Object.freeze([
    {
      key: 'xg',
      label: 'xG',
      capability: 'skater',
      format: fixed2,
      formatDifference: signed2,
    },
    {
      key: 'xgPer60',
      label: 'xG / 60',
      capability: 'skater',
      format: fixed2,
      formatDifference: signed2,
    },
    {
      key: 'goalsMinusXg',
      label: 'Goals − xG',
      capability: 'skater',
      format: signed2,
      formatDifference: signed2,
    },
    {
      key: 'finishingPer60',
      label: 'Finishing / 60',
      capability: 'skater',
      format: signed2,
      formatDifference: signed2,
    },
    {
      key: 'shootingPercentage',
      label: 'Shooting %',
      capability: 'skater',
      format: percent1,
      formatDifference: signedPercentPoints,
    },
  ]) as readonly ComparisonMetricDefinition[],
  goalie: Object.freeze([
    {
      key: 'gsax',
      label: 'GSAx',
      capability: 'goalie',
      format: signed2,
      formatDifference: signed2,
    },
  ]) as readonly ComparisonMetricDefinition[],
});

export function getComparisonMetrics(
  entity: ComparisonEntity,
): readonly ComparisonMetricDefinition[] {
  return COMPARISON_METRICS[entity];
}

export function getComparisonMetric(
  entity: ComparisonEntity,
  metricKey: string,
): ComparisonMetricDefinition {
  const metrics = COMPARISON_METRICS[entity];
  return metrics.find((metric) => metric.key === metricKey) ?? metrics[0];
}

export interface ProviderCoverageExclusion {
  option: ModelOption;
  reason: string;
}

export interface ProviderCoverage {
  included: ModelOption[];
  excluded: ProviderCoverageExclusion[];
}

export function buildProviderCoverage(
  options: readonly ModelOption[],
  metric: ComparisonMetricDefinition,
): ProviderCoverage {
  const included: ModelOption[] = [];
  const excluded: ProviderCoverageExclusion[] = [];

  for (const option of options) {
    if (option.status === 'disabled') {
      excluded.push({
        option,
        reason:
          option.reason ??
          `${option.name} is disabled in this sync configuration. Add it to --providers and sync again.`,
      });
      continue;
    }
    if (option.status === 'unconfigured') {
      excluded.push({
        option,
        reason:
          option.reason ??
          `${option.name} is unconfigured. Add its credential and sync again.`,
      });
      continue;
    }
    if (option.status === 'unavailable') {
      excluded.push({
        option,
        reason: option.reason ?? `${option.name} is unavailable for this sync.`,
      });
      continue;
    }
    if (!option.capabilities[metric.capability]) {
      const aggregateOnly = !option.capabilities.shotLevel;
      excluded.push({
        option,
        reason: `${option.name} does not publish ${CAPABILITY_LABELS[metric.capability]}${
          aggregateOnly ? ' (aggregate-only provider)' : ''
        } and cannot provide ${metric.label}.`,
      });
      continue;
    }
    included.push(option);
  }

  return { included, excluded };
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export interface ComparisonSnapshotIndex {
  shotsByTeam: Map<string, Shot[]>;
  shotsByPlayer: Map<number, Shot[]>;
  shotsByGoalie: Map<number, Shot[]>;
  unattributedGoalieShots: Shot[];
}

export function createComparisonSnapshotIndex(
  snapshot: ProviderSnapshot,
): ComparisonSnapshotIndex {
  const shotsByTeam = new Map<string, Shot[]>();
  const shotsByPlayer = new Map<number, Shot[]>();
  const shotsByGoalie = new Map<number, Shot[]>();
  const unattributedGoalieShots: Shot[] = [];

  for (const shot of snapshot.shots) {
    const teamAbbrev = shot.teamAbbrev?.trim().toUpperCase();
    if (teamAbbrev) {
      const list = shotsByTeam.get(teamAbbrev) ?? [];
      list.push(shot);
      shotsByTeam.set(teamAbbrev, list);
    }
    if (isPositiveInteger(shot.playerId)) {
      const list = shotsByPlayer.get(shot.playerId) ?? [];
      list.push(shot);
      shotsByPlayer.set(shot.playerId, list);
    }
    if (isPositiveInteger(shot.goalieId)) {
      const list = shotsByGoalie.get(shot.goalieId) ?? [];
      list.push(shot);
      shotsByGoalie.set(shot.goalieId, list);
    } else {
      unattributedGoalieShots.push(shot);
    }
  }

  return { shotsByTeam, shotsByPlayer, shotsByGoalie, unattributedGoalieShots };
}

export interface ComparisonEntityRef {
  key: string;
  label: string;
  teamAbbrev: string;
  playerId?: number;
}

export type ComparisonValues = Partial<Record<ProviderId, MetricResult<number>>>;

export interface ComparisonRow {
  entity: ComparisonEntityRef;
  values: ComparisonValues;
}

function snapshotWithShots(snapshot: ProviderSnapshot, shots: readonly Shot[]): ProviderSnapshot {
  return { ...snapshot, shots: [...shots] };
}

function evaluateTeamMetric(
  snapshot: ProviderSnapshot,
  index: ComparisonSnapshotIndex,
  teamAbbrev: string,
  metricKey: string,
): MetricResult<number> {
  const shots = index.shotsByTeam.get(teamAbbrev.trim().toUpperCase()) ?? [];
  const analytics = deriveTeamAnalytics(snapshotWithShots(snapshot, shots), teamAbbrev);
  return analytics.metrics[metricKey as TeamMetricKey];
}

function evaluateSkaterMetric(
  snapshot: ProviderSnapshot,
  index: ComparisonSnapshotIndex,
  playerId: number,
  metricKey: string,
): MetricResult<number> {
  const shots = index.shotsByPlayer.get(playerId) ?? [];
  const analytics = deriveSkaterAnalytics(snapshotWithShots(snapshot, shots), playerId);
  return analytics.metrics[metricKey as SkaterMetricKey];
}

function evaluateGoalieMetric(
  snapshot: ProviderSnapshot,
  index: ComparisonSnapshotIndex,
  playerId: number,
): MetricResult<number> {
  const shots = [
    ...(index.shotsByGoalie.get(playerId) ?? []),
    ...index.unattributedGoalieShots,
  ];
  return deriveGoalieGsax(snapshotWithShots(snapshot, shots), playerId);
}

export function evaluateComparisonMetric(
  entity: ComparisonEntity,
  metricKey: string,
  entityRef: ComparisonEntityRef,
  snapshot: ProviderSnapshot,
  index: ComparisonSnapshotIndex = createComparisonSnapshotIndex(snapshot),
): MetricResult<number> {
  if (entity === 'team') {
    return evaluateTeamMetric(snapshot, index, entityRef.teamAbbrev, metricKey);
  }
  if (entity === 'skater') {
    return evaluateSkaterMetric(snapshot, index, entityRef.playerId ?? -1, metricKey);
  }
  return evaluateGoalieMetric(snapshot, index, entityRef.playerId ?? -1);
}

export function compareEntityMetric(
  entity: ComparisonEntity,
  metricKey: string,
  entityRef: ComparisonEntityRef,
  snapshots: ReadonlyMap<ProviderId, ProviderSnapshot>,
  indexes?: ReadonlyMap<ProviderId, ComparisonSnapshotIndex>,
): ComparisonValues {
  const values: ComparisonValues = {};
  for (const [providerId, snapshot] of snapshots) {
    const index = indexes?.get(providerId) ?? createComparisonSnapshotIndex(snapshot);
    values[providerId] = evaluateComparisonMetric(
      entity,
      metricKey,
      entityRef,
      snapshot,
      index,
    );
  }
  return values;
}

export interface BuildComparisonEntitiesInput {
  entity: ComparisonEntity;
  teams: readonly Team[];
  snapshots: ReadonlyMap<ProviderId, ProviderSnapshot>;
  playerDirectory?: ReadonlyMap<number, Pick<PlayerRef, 'name' | 'teamAbbrev'>>;
  scope: ComparisonScope;
  selectedTeamAbbrev: string | null;
  search?: string;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function playerRecordName(record: { playerName?: unknown }): string | null {
  return typeof record.playerName === 'string' && record.playerName.trim()
    ? record.playerName.trim()
    : null;
}

export function buildComparisonEntities({
  entity,
  teams,
  snapshots,
  playerDirectory,
  scope,
  selectedTeamAbbrev,
  search = '',
}: BuildComparisonEntitiesInput): ComparisonEntityRef[] {
  const normalizedSelected = selectedTeamAbbrev?.trim().toUpperCase() ?? null;
  const selectedScopeTeam = scope === 'selected' ? normalizedSelected : null;
  if (scope === 'selected' && !selectedScopeTeam) {
    return [];
  }

  let entities: ComparisonEntityRef[];
  if (entity === 'team') {
    entities = teams.map((team) => ({
      key: team.abbrev,
      label: team.name,
      teamAbbrev: team.abbrev,
    }));
  } else {
    const byPlayerId = new Map<number, ComparisonEntityRef>();
    for (const snapshot of snapshots.values()) {
      const records = entity === 'skater' ? snapshot.skaters : snapshot.goalies;
      for (const record of records) {
        const directoryEntry = playerDirectory?.get(record.playerId);
        const recordName = playerRecordName(record as { playerName?: unknown });
        const name = recordName ?? directoryEntry?.name ?? `Player ${record.playerId}`;
        const teamAbbrev = (
          record.teamAbbrev ??
          directoryEntry?.teamAbbrev ??
          ''
        )
          .trim()
          .toUpperCase();
        const existing = byPlayerId.get(record.playerId);
        if (!existing) {
          byPlayerId.set(record.playerId, {
            key: String(record.playerId),
            label: name,
            teamAbbrev,
            playerId: record.playerId,
          });
          continue;
        }
        if (
          existing.label === `Player ${record.playerId}` &&
          name !== `Player ${record.playerId}`
        ) {
          existing.label = name;
        }
        if (!existing.teamAbbrev && teamAbbrev) {
          existing.teamAbbrev = teamAbbrev;
        }
      }
    }
    entities = [...byPlayerId.values()];
  }

  const scoped = selectedScopeTeam
    ? entities.filter((entry) => entry.teamAbbrev === selectedScopeTeam)
    : entities;

  const sorted = [...scoped].sort(
    (left, right) =>
      left.label.localeCompare(right.label) || left.key.localeCompare(right.key),
  );

  const needle = normalizeSearch(search);
  if (!needle) {
    return sorted;
  }
  return sorted.filter((entry) => {
    const haystack = normalizeSearch(
      `${entry.label} ${entry.teamAbbrev} ${entry.key}`,
    );
    return haystack.includes(needle);
  });
}

export interface ComparisonChartSeries {
  option: ModelOption;
  seriesIndex: number;
}

export interface ComparisonChartPoint {
  entityKey: string;
  entityLabel: string;
  teamAbbrev: string;
  providerId: ProviderId;
  providerName: string;
  seriesIndex: number;
  baselineValue: number;
  value: number;
  difference: number;
}

export interface ComparisonChartData {
  baseline: ModelOption | null;
  series: ComparisonChartSeries[];
  points: ComparisonChartPoint[];
  domain: [number, number];
}

function chartDomain(points: readonly ComparisonChartPoint[]): [number, number] {
  if (points.length === 0) {
    return [0, 1];
  }
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    min = Math.min(min, point.baselineValue, point.value);
    max = Math.max(max, point.baselineValue, point.value);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return [0, 1];
  }
  const span = max - min || Math.abs(max) || 1;
  const padding = span * 0.05;
  return [min - padding, max + padding];
}

export function buildComparisonChart(
  rows: readonly ComparisonRow[],
  included: readonly ModelOption[],
): ComparisonChartData {
  if (included.length < 2) {
    return { baseline: included[0] ?? null, series: [], points: [], domain: [0, 1] };
  }
  const baseline = included[0];
  const series = included.slice(1).map((option, offset) => ({
    option,
    seriesIndex: offset + 1,
  }));
  const points: ComparisonChartPoint[] = [];

  for (const { option, seriesIndex } of series) {
    for (const row of rows) {
      const baselineResult = row.values[baseline.providerId];
      const comparedResult = row.values[option.providerId];
      if (
        baselineResult === undefined ||
        baselineResult.value === null ||
        comparedResult === undefined ||
        comparedResult.value === null
      ) {
        continue;
      }
      points.push({
        entityKey: row.entity.key,
        entityLabel: row.entity.label,
        teamAbbrev: row.entity.teamAbbrev,
        providerId: option.providerId,
        providerName: option.name,
        seriesIndex,
        baselineValue: baselineResult.value,
        value: comparedResult.value,
        difference: comparedResult.value - baselineResult.value,
      });
    }
  }

  return { baseline, series, points, domain: chartDomain(points) };
}

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildComparisonCsv(
  entity: ComparisonEntity,
  metric: ComparisonMetricDefinition,
  included: readonly ModelOption[],
  entities: readonly ComparisonEntityRef[],
  snapshots: ReadonlyMap<ProviderId, ProviderSnapshot>,
  indexes?: ReadonlyMap<ProviderId, ComparisonSnapshotIndex>,
): string {
  const header = [
    COMPARISON_ENTITY_LABELS[entity],
    'Team abbreviation',
    ...included.map(
      (option) =>
        `${option.name} ${metric.label} (${option.modelVersion}, synced ${
          option.syncedAt?.slice(0, 10) ?? 'not synced'
        }, ${option.attribution.text})`,
    ),
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const entityRef of entities) {
    const values = compareEntityMetric(
      entity,
      metric.key,
      entityRef,
      snapshots,
      indexes,
    );
    lines.push(
      [
        entityRef.label,
        entityRef.teamAbbrev,
        ...included.map((option) => {
          const result = values[option.providerId];
          if (!result || result.value === null) {
            return 'N/A';
          }
          return metric.format(result.value);
        }),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}
