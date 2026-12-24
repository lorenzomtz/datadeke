import { bisector } from 'd3-array';
import { scaleLinear, scaleUtc, type ScaleLinear, type ScaleTime } from 'd3-scale';
import type {
  ProviderSnapshot,
  ProviderValueMetadata,
  TeamGame,
  TeamPayload,
} from '../types/data';
import {
  ROLLING_GAME_WINDOW,
  deriveAverageMetric,
  deriveMetricPerGame,
  deriveTeamAnalytics,
  deriveTeamGameLog,
  deriveXgShare,
  rollingAverage,
  type MetricResult,
} from './derivedAnalytics';

export type TrendMode = 'rolling' | 'perGame';
export const TREND_MODES: readonly TrendMode[] = ['rolling', 'perGame'];
export const TREND_ROLLING_WINDOW = ROLLING_GAME_WINDOW;

export type TrendGameResult = 'W' | 'L' | 'T' | 'OTL' | null;

export interface TeamTrendPoint {
  gameId: number;
  date: string;
  opponentAbbrev: string;
  opponentName: string;
  isHome: boolean;
  result: TrendGameResult;
  teamScore: number | null;
  opponentScore: number | null;
  xgForPerGame: number;
  xgAgainstPerGame: number;
  xgForRolling: number;
  xgAgainstRolling: number;
}

export interface TeamTrends {
  metadata: ProviderValueMetadata;
  points: TeamTrendPoint[];
  summary: {
    lastFiveXgFor: MetricResult<number>;
    lastFiveXgAgainst: MetricResult<number>;
    lastTenXgShare: MetricResult<number>;
    attemptsPerGame: MetricResult<number>;
  };
}

export const TREND_CHART_HEIGHT = 320;
export const TREND_CHART_MARGIN = {
  top: 34,
  right: 26,
  bottom: 42,
  left: 52,
} as const;

export interface TrendChartGeometry {
  width: number;
  height: number;
  margin: typeof TREND_CHART_MARGIN;
  plotLeft: number;
  plotRight: number;
  plotTop: number;
  plotBottom: number;
  xDomain: [number, number];
  yDomain: [number, number];
  xScale: ScaleTime<number, number>;
  yScale: ScaleLinear<number, number>;
}

function cloneMetadata(metadata: ProviderValueMetadata): ProviderValueMetadata {
  return {
    ...metadata,
    attribution: { ...metadata.attribution },
  };
}

function unavailableTrends(
  reason: string,
  metadata: ProviderValueMetadata,
): MetricResult<TeamTrends> {
  return {
    value: null,
    provenance: 'unavailable',
    reason,
    metadata: cloneMetadata(metadata),
  };
}

function deriveTrendsResult(
  value: TeamTrends,
  metadata: ProviderValueMetadata,
): MetricResult<TeamTrends> {
  return {
    value,
    provenance: 'derived',
    reason: null,
    metadata: cloneMetadata(metadata),
  };
}

function resolveOpponentName(
  official: TeamGame | undefined,
  isHome: boolean,
  opponentAbbrev: string,
): string {
  const opponent = official ? (isHome ? official.awayTeam : official.homeTeam) : null;
  const fullName = [opponent?.placeName, opponent?.commonName]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .trim();
  return fullName || opponent?.abbrev || opponentAbbrev;
}

export function resolveTeamGameResult(
  official: TeamGame | undefined,
  teamScore: number | null,
  opponentScore: number | null,
): TrendGameResult {
  const perspectiveResult = official?.perspective?.result;
  if (perspectiveResult === 'W' || perspectiveResult === 'T') {
    return perspectiveResult;
  }
  if (perspectiveResult === 'L') {
    if (official?.lastPeriodType === 'OT' || official?.lastPeriodType === 'SO') {
      return 'OTL';
    }
    return 'L';
  }
  if (teamScore !== null && opponentScore !== null) {
    if (teamScore > opponentScore) return 'W';
    if (teamScore < opponentScore) return 'L';
    return 'T';
  }
  return null;
}

function isDateString(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}

export function buildTeamTrends(
  snapshot: ProviderSnapshot,
  teamAbbrev: string,
  teamPayload: TeamPayload | null,
): MetricResult<TeamTrends> {
  const normalized = teamAbbrev.trim().toUpperCase();
  const gameLog = deriveTeamGameLog(snapshot, normalized);
  const metadata = gameLog.metadata;
  if (gameLog.value === null) {
    return unavailableTrends(
      `Expected-goals trend unavailable: ${gameLog.reason ?? 'game-log values are unavailable.'}`,
      metadata,
    );
  }

  const rows = gameLog.value;
  const officialGameById = new Map<number, TeamGame>();
  for (const game of teamPayload?.games ?? []) {
    if (game.state === 'OFF') {
      officialGameById.set(game.id, game);
    }
  }

  const rawPoints: Array<Omit<TeamTrendPoint, 'xgForRolling' | 'xgAgainstRolling'>> = [];
  for (const row of rows) {
    const xgFor = row.xgFor.value;
    if (xgFor === null) {
      return unavailableTrends(
        `Expected-goals trend unavailable: game ${row.gameId} xGF is unavailable (${row.xgFor.reason ?? 'missing value'}).`,
        metadata,
      );
    }
    const xgAgainst = row.xgAgainst.value;
    if (xgAgainst === null) {
      return unavailableTrends(
        `Expected-goals trend unavailable: game ${row.gameId} xGA is unavailable (${row.xgAgainst.reason ?? 'missing value'}).`,
        metadata,
      );
    }

    const official = officialGameById.get(row.gameId);
    if (!official) {
      return unavailableTrends(
        `Expected-goals trend unavailable: game ${row.gameId} is missing from the official team game results.`,
        metadata,
      );
    }
    const date = official.gameDate;
    if (!isDateString(date)) {
      return unavailableTrends(
        `Expected-goals trend unavailable: game ${row.gameId} is missing an official game date.`,
        metadata,
      );
    }

    const perspective = official.perspective;
    const isHome = perspective?.isHome ?? official.homeTeam.abbrev === normalized;
    const opponentAbbrev =
      perspective?.opponentAbbrev ??
      (isHome ? official.awayTeam.abbrev : official.homeTeam.abbrev);
    const opponentName = resolveOpponentName(official, isHome, opponentAbbrev);
    const teamScore =
      perspective?.teamScore ??
      (isHome ? official.homeTeam.score : official.awayTeam.score);
    const opponentScore =
      perspective?.opponentScore ??
      (isHome ? official.awayTeam.score : official.homeTeam.score);

    rawPoints.push({
      gameId: row.gameId,
      date,
      opponentAbbrev,
      opponentName,
      isHome,
      result: resolveTeamGameResult(official, teamScore, opponentScore),
      teamScore,
      opponentScore,
      xgForPerGame: xgFor,
      xgAgainstPerGame: xgAgainst,
    });
  }

  const xgForRolling = rollingAverage(
    rawPoints.map((point) => point.xgForPerGame),
    TREND_ROLLING_WINDOW,
  );
  const xgAgainstRolling = rollingAverage(
    rawPoints.map((point) => point.xgAgainstPerGame),
    TREND_ROLLING_WINDOW,
  );
  const points: TeamTrendPoint[] = rawPoints.map((point, index) => ({
    ...point,
    xgForRolling: xgForRolling[index],
    xgAgainstRolling: xgAgainstRolling[index],
  }));

  const lastFive = points.slice(-5);
  const lastTen = points.slice(-10);
  const analytics = deriveTeamAnalytics(snapshot, normalized);
  const record = snapshot.teams.find(
    (team) => team.teamAbbrev.trim().toUpperCase() === normalized,
  );

  const trends: TeamTrends = {
    metadata: cloneMetadata(metadata),
    points,
    summary: {
      lastFiveXgFor: deriveAverageMetric(
        lastFive.map((point) => point.xgForPerGame),
        metadata,
        `Team ${normalized} last-five xGF per game`,
      ),
      lastFiveXgAgainst: deriveAverageMetric(
        lastFive.map((point) => point.xgAgainstPerGame),
        metadata,
        `Team ${normalized} last-five xGA per game`,
      ),
      lastTenXgShare: deriveXgShare(
        lastTen.reduce((sum, point) => sum + point.xgForPerGame, 0),
        lastTen.reduce((sum, point) => sum + point.xgAgainstPerGame, 0),
        metadata,
      ),
      attemptsPerGame: deriveMetricPerGame(
        analytics.metrics.attempts,
        record?.gamesPlayed,
        analytics.metadata,
        `Team ${normalized} attempts`,
      ),
    },
  };

  return deriveTrendsResult(trends, metadata);
}

export function trendPointValue(
  point: TeamTrendPoint,
  mode: TrendMode,
  side: 'xgFor' | 'xgAgainst',
): number {
  if (mode === 'rolling') {
    return side === 'xgFor' ? point.xgForRolling : point.xgAgainstRolling;
  }
  return side === 'xgFor' ? point.xgForPerGame : point.xgAgainstPerGame;
}

export function buildTrendChartGeometry(
  points: readonly TeamTrendPoint[],
  mode: TrendMode,
  width: number,
): TrendChartGeometry {
  const chartWidth = Math.max(280, Math.floor(width));
  const margin = { ...TREND_CHART_MARGIN };
  const plotLeft = margin.left;
  const plotRight = chartWidth - margin.right;
  const plotTop = margin.top;
  const plotBottom = TREND_CHART_HEIGHT - margin.bottom;
  const dates = points.map((point) => Date.parse(`${point.date}T00:00:00Z`));
  const minDate = dates.length > 0 ? Math.min(...dates) : Date.now();
  const maxDate = dates.length > 0 ? Math.max(...dates) : minDate;
  const span = maxDate - minDate;
  const padding = span > 0 ? span * 0.06 : 24 * 60 * 60 * 1000;
  const xDomain: [number, number] = [minDate - padding, maxDate + padding];
  const values = points.flatMap((point) => [
    trendPointValue(point, mode, 'xgFor'),
    trendPointValue(point, mode, 'xgAgainst'),
  ]);
  const maxValue = values.length > 0 ? Math.max(...values, 0) : 0;
  const yDomain: [number, number] = [0, maxValue > 0 ? maxValue * 1.16 : 1];
  const xScale = scaleUtc()
    .domain([new Date(xDomain[0]), new Date(xDomain[1])])
    .range([plotLeft, plotRight]);
  const yScale = scaleLinear().domain(yDomain).range([plotBottom, plotTop]);

  return {
    width: chartWidth,
    height: TREND_CHART_HEIGHT,
    margin,
    plotLeft,
    plotRight,
    plotTop,
    plotBottom,
    xDomain,
    yDomain,
    xScale,
    yScale,
  };
}

export function trendPointX(date: string, geometry: TrendChartGeometry): number {
  return geometry.xScale(new Date(`${date}T00:00:00Z`));
}

export function trendPointY(value: number, geometry: TrendChartGeometry): number {
  return geometry.yScale(value);
}

export function nearestTrendPointIndex(
  points: readonly TeamTrendPoint[],
  pointerX: number,
  geometry: TrendChartGeometry,
): number {
  if (points.length === 0) {
    return 0;
  }
  const xOf = (point: TeamTrendPoint) => trendPointX(point.date, geometry);
  const bisect = bisector<TeamTrendPoint, number>(xOf).left;
  const insertion = bisect(points, pointerX);
  const candidates = [
    Math.max(0, insertion - 1),
    Math.min(points.length - 1, insertion),
  ];
  return candidates.reduce(
    (best, index) =>
      Math.abs(xOf(points[index]) - pointerX) < Math.abs(xOf(points[best]) - pointerX)
        ? index
        : best,
    candidates[0],
  );
}

export function formatTrendDate(value: string): string {
  if (!isDateString(value)) {
    return value;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatTrendMode(mode: TrendMode): string {
  return mode === 'rolling' ? `Rolling ${TREND_ROLLING_WINDOW}` : 'Per game';
}

export function formatTrendResult(point: TeamTrendPoint): string {
  if (!point.result) {
    return 'Result unavailable';
  }
  if (point.teamScore === null || point.opponentScore === null) {
    return point.result;
  }
  return `${point.result} · ${point.teamScore}–${point.opponentScore}`;
}
