import { scaleLinear, scaleSqrt } from 'd3-scale';
import type {
  SkaterDatasetData,
  SkaterDatasetRow,
  SkaterPositionGroup,
} from './skaterDataset';

export const SCATTER_TOP_LABEL_LIMIT = 5;

export const SCATTER_POSITION_FILTERS = ['all', 'forward', 'defense'] as const;
export type ScatterPositionFilter = (typeof SCATTER_POSITION_FILTERS)[number];

export interface FinishingScatterPoint extends SkaterDatasetRow {
  x: number;
  y: number;
  totalXg: number;
}

export interface FinishingScatterData {
  points: FinishingScatterPoint[];
  totalEligible: number;
  excludedCount: number;
  positionCounts: Record<SkaterPositionGroup, number>;
  labelPlayerIds: number[];
}

export interface FinishingScatterOptions {
  position?: ScatterPositionFilter;
  selectedPlayerId?: number | null;
}

export interface ScatterDomains {
  x: [number, number];
  y: [number, number];
  maxXg: number;
}

function isEligiblePoint(row: SkaterDatasetRow): row is SkaterDatasetRow & {
  xgPer60: number;
  finishingPer60: number;
} {
  return (
    row.xgPer60 !== null &&
    Number.isFinite(row.xgPer60) &&
    row.finishingPer60 !== null &&
    Number.isFinite(row.finishingPer60)
  );
}

function compareLabels(left: FinishingScatterPoint, right: FinishingScatterPoint): number {
  return (
    Math.abs(right.y) - Math.abs(left.y) ||
    right.y - left.y ||
    left.name.localeCompare(right.name) ||
    left.playerId - right.playerId
  );
}

export function buildFinishingScatter(
  data: SkaterDatasetData,
  options: FinishingScatterOptions = {},
): FinishingScatterData {
  const position = options.position ?? 'all';
  const eligible = data.rows.filter(isEligiblePoint).map<FinishingScatterPoint>(
    (row) => ({
      ...row,
      x: row.xgPer60,
      y: row.finishingPer60,
      totalXg: Math.max(0, row.xg ?? 0),
    }),
  );
  const positionCounts: Record<SkaterPositionGroup, number> = {
    forward: 0,
    defense: 0,
  };
  for (const point of eligible) {
    positionCounts[point.positionGroup] += 1;
  }
  const filtered =
    position === 'all'
      ? eligible
      : eligible.filter((point) => point.positionGroup === position);
  const labelPlayerIds = [...filtered]
    .sort(compareLabels)
    .slice(0, SCATTER_TOP_LABEL_LIMIT)
    .map((point) => point.playerId);
  const selectedPlayerId = options.selectedPlayerId ?? null;
  if (
    selectedPlayerId !== null &&
    filtered.some((point) => point.playerId === selectedPlayerId) &&
    !labelPlayerIds.includes(selectedPlayerId)
  ) {
    labelPlayerIds.push(selectedPlayerId);
  }

  return {
    points: filtered,
    totalEligible: eligible.length,
    excludedCount: data.rows.length - eligible.length,
    positionCounts,
    labelPlayerIds,
  };
}

function paddedDomain(
  values: readonly number[],
  options: { includeZero: boolean; clampMinAtZero?: boolean; fallback: [number, number] },
): [number, number] {
  if (values.length === 0) {
    return options.fallback;
  }
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (options.includeZero) {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  let span = max - min;
  if (!Number.isFinite(span) || span <= 0) {
    span = Math.max(Math.abs(max) * 2, 1);
  }
  const padding = span * 0.1;
  let low = min - padding;
  let high = max + padding;
  if (options.clampMinAtZero) {
    low = Math.max(0, low);
  }
  if (!Number.isFinite(low) || !Number.isFinite(high) || low >= high) {
    return options.fallback;
  }
  return [low, high];
}

export function buildScatterDomains(
  points: readonly Pick<FinishingScatterPoint, 'x' | 'y'>[],
): ScatterDomains {
  const xs = points.map((point) => point.x).filter(Number.isFinite);
  const ys = points.map((point) => point.y).filter(Number.isFinite);
  const maxXg = Math.max(
    ...points.map((point) => {
      const value = (point as Partial<FinishingScatterPoint>).totalXg;
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    }),
    0,
  );
  return {
    x: paddedDomain(xs, {
      includeZero: true,
      clampMinAtZero: true,
      fallback: [0, 1],
    }),
    y: paddedDomain(ys, {
      includeZero: true,
      fallback: [-1, 1],
    }),
    maxXg: maxXg > 0 ? maxXg : 1,
  };
}

export const SCATTER_HEIGHT = 420;
export const SCATTER_COMPACT_BREAKPOINT = 520;

export interface ScatterGeometry {
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  radiusRange: [number, number];
  xScale: (value: number) => number;
  yScale: (value: number) => number;
  radiusScale: (value: number) => number;
}

export function scatterRadiusRange(width: number): [number, number] {
  return width <= SCATTER_COMPACT_BREAKPOINT ? [2.5, 14] : [4, 24];
}

export function createScatterGeometry(
  domains: ScatterDomains,
  width: number,
  height = SCATTER_HEIGHT,
): ScatterGeometry {
  const compact = width <= SCATTER_COMPACT_BREAKPOINT;
  const margin = {
    top: 24,
    right: compact ? 14 : 24,
    bottom: 48,
    left: compact ? 40 : 56,
  };
  const radiusRange = scatterRadiusRange(width);
  const xScale = scaleLinear()
    .domain(domains.x)
    .range([margin.left, Math.max(margin.left + 1, width - margin.right)]);
  const yScale = scaleLinear()
    .domain(domains.y)
    .range([Math.max(margin.top + 1, height - margin.bottom), margin.top]);
  const radiusScale = scaleSqrt()
    .domain([0, domains.maxXg > 0 ? domains.maxXg : 1])
    .range(radiusRange);
  return {
    width,
    height,
    margin,
    radiusRange,
    xScale: (value) => xScale(value),
    yScale: (value) => yScale(value),
    radiusScale: (value) => radiusScale(value),
  };
}

export interface ScatterPointPosition {
  x: number;
  y: number;
  radius: number;
}

export function scatterPointPosition(
  point: Pick<FinishingScatterPoint, 'x' | 'y' | 'totalXg'>,
  geometry: ScatterGeometry,
): ScatterPointPosition {
  return {
    x: geometry.xScale(point.x),
    y: geometry.yScale(point.y),
    radius: geometry.radiusScale(Math.max(0, point.totalXg)),
  };
}

export function findNearestScatterPoint(
  points: readonly FinishingScatterPoint[],
  point: { x: number; y: number },
  geometry: ScatterGeometry,
  padding = 4,
): FinishingScatterPoint | null {
  let nearest: FinishingScatterPoint | null = null;
  let nearestEdge = Number.POSITIVE_INFINITY;
  for (const candidate of points) {
    const position = scatterPointPosition(candidate, geometry);
    const edge =
      Math.hypot(position.x - point.x, position.y - point.y) - position.radius;
    if (edge > padding) {
      continue;
    }
    if (
      edge < nearestEdge ||
      (edge === nearestEdge &&
        nearest !== null &&
        candidate.playerId < nearest.playerId)
    ) {
      nearest = candidate;
      nearestEdge = edge;
    }
  }
  return nearest;
}
