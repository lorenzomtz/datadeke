import { scaleSqrt } from 'd3-scale';
import type {
  PlayerRef,
  ProviderValueMetadata,
  Shot,
} from '../types/data';
import { nonNegativeNumber } from './derivedAnalytics';
import { formatDecimal, formatDistanceFeet } from './numberFormat';
import { SHOT_MAP_RINK_VIEWBOX } from './rinkGeometry';
import { normalizeShotCoordinates, type ShotPoint } from './shotGeometry';

export const SHOT_MAP_MIN_MARKER_RADIUS = 0.8;
export const SHOT_MAP_MAX_MARKER_RADIUS = 2.4;
export const SHOT_MAP_UNKNOWN_XG_RADIUS = 1.05;
export const SHOT_MAP_HIT_PADDING = 1.4;

export const SHOT_MAP_TOOLTIP_WIDTH = 250;
export const SHOT_MAP_TOOLTIP_FALLBACK_HEIGHT = 198;
export const SHOT_MAP_TOOLTIP_GAP = 10;
export const SHOT_MAP_TOOLTIP_EDGE = 8;

export const SHOT_MAP_MIN_ZOOM = 0.75;
export const SHOT_MAP_DEFAULT_ZOOM = 1;
export const SHOT_MAP_MAX_ZOOM = 4;
export const SHOT_MAP_ZOOM_STEP = 0.25;
export const SHOT_MAP_ZOOM_FOCUS_X = 80;
export const SHOT_MAP_ZOOM_FOCUS_Y = 0;

export interface ShotMapViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function roundViewBoxValue(value: number): number {
  return Number(value.toFixed(3));
}

export function clampShotMapZoom(value: number): number {
  if (!Number.isFinite(value)) {
    return SHOT_MAP_MIN_ZOOM;
  }
  return Number(
    Math.min(SHOT_MAP_MAX_ZOOM, Math.max(SHOT_MAP_MIN_ZOOM, value)).toFixed(2),
  );
}

export function shotMapViewBoxForZoom(
  zoom: number,
  base: ShotMapViewBox = SHOT_MAP_RINK_VIEWBOX,
): ShotMapViewBox {
  const safeZoom = clampShotMapZoom(zoom);
  const width = base.width / safeZoom;
  const height = base.height / safeZoom;
  if (safeZoom < 1) {
    return {
      x: roundViewBoxValue(base.x - (width - base.width) / 2),
      y: roundViewBoxValue(base.y - (height - base.height) / 2),
      width: roundViewBoxValue(width),
      height: roundViewBoxValue(height),
    };
  }
  const cappedWidth = Math.min(base.width, width);
  const cappedHeight = Math.min(base.height, height);
  const rawX = SHOT_MAP_ZOOM_FOCUS_X - cappedWidth / 2;
  const rawY = SHOT_MAP_ZOOM_FOCUS_Y - cappedHeight / 2;
  const x = Math.min(base.x + base.width - cappedWidth, Math.max(base.x, rawX));
  const y = Math.min(base.y + base.height - cappedHeight, Math.max(base.y, rawY));
  return {
    x: roundViewBoxValue(x),
    y: roundViewBoxValue(y),
    width: roundViewBoxValue(cappedWidth),
    height: roundViewBoxValue(cappedHeight),
  };
}

export function formatShotMapZoom(zoom: number): string {
  const safeZoom = clampShotMapZoom(zoom);
  return `${Number(safeZoom.toFixed(2))}×`;
}

export function isShotMapPointVisible(
  point: ShotPoint,
  viewBox: ShotMapViewBox,
  margin = 0,
): boolean {
  return (
    point.x + margin >= viewBox.x &&
    point.x - margin <= viewBox.x + viewBox.width &&
    point.y + margin >= viewBox.y &&
    point.y - margin <= viewBox.y + viewBox.height
  );
}

export const SHOT_OUTCOMES = ['goal', 'shot-on-goal', 'miss', 'blocked'] as const;
export type ShotOutcome = (typeof SHOT_OUTCOMES)[number];

export const SHOT_OUTCOME_LABELS: Record<ShotOutcome, string> = {
  goal: 'Goal',
  'shot-on-goal': 'Shot on goal',
  miss: 'Missed',
  blocked: 'Blocked',
};

const OUTCOME_ORDER: Record<ShotOutcome, number> = {
  miss: 0,
  'shot-on-goal': 1,
  blocked: 2,
  goal: 3,
};

const SITUATION_LABELS: Record<NonNullable<Shot['situation']>, string> = {
  '5on5': '5-on-5',
  '5on4': 'Power play',
  '4on5': 'Shorthanded',
  other: 'Other',
};

const SITUATIONS: readonly NonNullable<Shot['situation']>[] = [
  '5on5',
  '5on4',
  '4on5',
  'other',
];

const PERIOD_LENGTH_SECONDS = 20 * 60;

export interface ShotMapMarker {
  id: string;
  shotId: number | null;
  x: number;
  y: number;
  xg: number | null;
  radius: number;
  outcome: ShotOutcome;
  playerId: number | null;
  playerName: string;
  teamAbbrev: string;
  opponentTeamAbbrev: string | null;
  period: number | null;
  timeSeconds: number | null;
  situation: NonNullable<Shot['situation']> | null;
  shotType: string | null;
  distanceFeet: number | null;
  shotDistance: number | null;
  gameId: number | null;
  date: string | null;
}

export interface ShotMapData {
  metadata: ProviderValueMetadata;
  markers: ShotMapMarker[];
  totalAttempts: number;
  mappedAttempts: number;
  unmappedAttempts: number;
  maxXg: number;
}

export interface ShotMapOptions {
  players?: readonly PlayerRef[] | null;
  gameDates?: ReadonlyMap<number, string> | null;
}

function integerOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function positiveIntegerOrNull(value: unknown): number | null {
  const parsed = integerOrNull(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function normalizeAbbrev(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function normalizeShotType(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : null;
}

function normalizeSituation(value: unknown): NonNullable<Shot['situation']> | null {
  return typeof value === 'string' &&
    (SITUATIONS as readonly string[]).includes(value)
    ? (value as NonNullable<Shot['situation']>)
    : null;
}

function isInsideRink(point: ShotPoint): boolean {
  const minX = SHOT_MAP_RINK_VIEWBOX.x;
  const maxX = minX + SHOT_MAP_RINK_VIEWBOX.width;
  const minY = SHOT_MAP_RINK_VIEWBOX.y;
  const maxY = minY + SHOT_MAP_RINK_VIEWBOX.height;
  return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
}

export function resolveShotOutcome(shot: Shot): ShotOutcome {
  if (shot.goal === true || shot.outcome === 'goal') {
    return 'goal';
  }
  if (shot.outcome === 'blocked') {
    return 'blocked';
  }
  if (shot.onGoal === true || shot.outcome === 'shot-on-goal') {
    return 'shot-on-goal';
  }
  return 'miss';
}

function compareMarkers(left: ShotMapMarker, right: ShotMapMarker): number {
  const leftXg = left.xg ?? -1;
  const rightXg = right.xg ?? -1;
  if (leftXg !== rightXg) {
    return leftXg - rightXg;
  }
  const outcomeDelta = OUTCOME_ORDER[left.outcome] - OUTCOME_ORDER[right.outcome];
  if (outcomeDelta !== 0) {
    return outcomeDelta;
  }
  if (left.x !== right.x) {
    return left.x - right.x;
  }
  if (left.y !== right.y) {
    return left.y - right.y;
  }
  return left.id.localeCompare(right.id);
}

export function buildShotMapData(
  shots: readonly Shot[],
  metadata: ProviderValueMetadata,
  options: ShotMapOptions = {},
): ShotMapData {
  const playersById = new Map(
    (options.players ?? []).map((player) => [player.playerId, player] as const),
  );
  const mapped = shots.flatMap((shot, index) => {
    const coordinates = normalizeShotCoordinates(shot);
    if (!coordinates || !isInsideRink(coordinates)) {
      return [];
    }
    const playerId = positiveIntegerOrNull(shot.playerId);
    const player = playerId === null ? undefined : playersById.get(playerId);
    const playerName =
      (typeof player?.name === 'string' ? player.name.trim() : '') ||
      (playerId === null ? 'Unknown shooter' : `Player ${playerId}`);
    const gameId = integerOrNull(shot.gameId);
    const shotId = integerOrNull(shot.shotId);
    const teamAbbrev = normalizeAbbrev(shot.teamAbbrev) || 'UNK';
    const opponentTeamAbbrev = normalizeAbbrev(shot.opponentTeamAbbrev) || null;
    return [
      {
        index,
        id: `${gameId ?? 'unknown'}:${shotId ?? `idx-${index}`}`,
        shotId,
        x: coordinates.x,
        y: coordinates.y,
        xg: nonNegativeNumber(shot.xg),
        outcome: resolveShotOutcome(shot),
        playerId,
        playerName,
        teamAbbrev,
        opponentTeamAbbrev,
        period: positiveIntegerOrNull(shot.period),
        timeSeconds: nonNegativeNumber(shot.timeSeconds),
        situation: normalizeSituation(shot.situation),
        shotType: normalizeShotType(shot.shotType),
        distanceFeet: nonNegativeNumber(shot.distanceFeet),
        shotDistance: nonNegativeNumber(shot.shotDistance),
        gameId,
        date: gameId === null ? null : options.gameDates?.get(gameId) ?? null,
      },
    ];
  });

  const seenIds = new Map<string, number>();
  for (const marker of mapped) {
    const count = (seenIds.get(marker.id) ?? 0) + 1;
    seenIds.set(marker.id, count);
    if (count > 1) {
      marker.id = `${marker.id}#${count}`;
    }
  }

  const maxXg = mapped.reduce(
    (max, marker) => (marker.xg !== null && marker.xg > max ? marker.xg : max),
    0,
  );
  const radiusScale = scaleSqrt()
    .domain([0, maxXg > 0 ? maxXg : 1])
    .range([SHOT_MAP_MIN_MARKER_RADIUS, SHOT_MAP_MAX_MARKER_RADIUS])
    .clamp(true);

  const markers: ShotMapMarker[] = mapped
    .map(({ index: _index, ...marker }) => ({
      ...marker,
      radius:
        marker.xg === null
          ? SHOT_MAP_UNKNOWN_XG_RADIUS
          : Number(radiusScale(marker.xg).toFixed(3)),
    }))
    .sort(compareMarkers);

  return {
    metadata,
    markers,
    totalAttempts: shots.length,
    mappedAttempts: markers.length,
    unmappedAttempts: shots.length - markers.length,
    maxXg,
  };
}

function parseShotDate(value: string | null | undefined): Date | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function buildShotMapGameDates(
  games: readonly { id: number; gameDate: string }[] | null | undefined,
): Map<number, string> {
  const dates = new Map<number, string>();
  for (const game of games ?? []) {
    const id = positiveIntegerOrNull(game.id);
    const date = typeof game.gameDate === 'string' ? game.gameDate.trim() : '';
    if (id === null || !parseShotDate(date)) {
      continue;
    }
    dates.set(id, date);
  }
  return dates;
}

function formatPeriodLabel(period: number | null): string | null {
  if (period === null) {
    return null;
  }
  if (period === 1) return '1st';
  if (period === 2) return '2nd';
  if (period === 3) return '3rd';
  if (period === 4) return 'OT';
  return `Period ${period}`;
}

function formatElapsedClock(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatShotClock(
  period: number | null | undefined,
  timeSeconds: number | null | undefined,
): string {
  const validatedPeriod =
    typeof period === 'number' && Number.isInteger(period) && period > 0 ? period : null;
  const totalSeconds =
    typeof timeSeconds === 'number' && Number.isFinite(timeSeconds) && timeSeconds >= 0
      ? Math.floor(timeSeconds)
      : null;
  const periodLabel = formatPeriodLabel(validatedPeriod);

  if (periodLabel === null && totalSeconds === null) {
    return 'Unavailable';
  }
  if (periodLabel === null && totalSeconds !== null) {
    return `Period unavailable · ${formatElapsedClock(totalSeconds)} elapsed`;
  }
  if (periodLabel !== null && totalSeconds === null) {
    return `${periodLabel} · Time unavailable`;
  }
  const periodStart = (validatedPeriod! - 1) * PERIOD_LENGTH_SECONDS;
  return `${periodLabel} · ${formatElapsedClock(totalSeconds! - periodStart)} elapsed`;
}

export function formatShotSituation(
  situation: Shot['situation'] | null | undefined,
): string {
  const normalized = normalizeSituation(situation);
  return normalized === null ? 'Unavailable' : SITUATION_LABELS[normalized];
}

export function formatShotType(shotType: string | null | undefined): string {
  return normalizeShotType(shotType) ?? 'Unavailable';
}

export function formatShotDistance(
  distanceFeet: number | null | undefined,
  shotDistance?: number | null,
): string {
  const value = nonNegativeNumber(distanceFeet) ?? nonNegativeNumber(shotDistance);
  return value === null ? 'Unavailable' : formatDistanceFeet(value, 1);
}

export function formatShotXg(xg: number | null | undefined): string {
  const value = nonNegativeNumber(xg);
  return value === null ? 'Unavailable' : formatDecimal(value, 3);
}

export function formatShotMapDate(value: string | null | undefined): string {
  const date = parseShotDate(value);
  if (!date) {
    return 'Unavailable';
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export interface ShotMarkerDetails {
  player: string;
  team: string;
  outcome: string;
  periodTime: string;
  situation: string;
  shotType: string;
  distance: string;
  xg: string;
  xgSummary: string;
  date: string;
  provider: string;
}

export function shotMarkerDetails(
  marker: ShotMapMarker,
  metadata: ProviderValueMetadata,
): ShotMarkerDetails {
  const xg = marker.xg === null ? 'Unavailable' : formatShotXg(marker.xg);
  return {
    player: marker.playerName,
    team: marker.teamAbbrev,
    outcome: SHOT_OUTCOME_LABELS[marker.outcome],
    periodTime: formatShotClock(marker.period, marker.timeSeconds),
    situation: formatShotSituation(marker.situation),
    shotType: formatShotType(marker.shotType),
    distance: formatShotDistance(marker.distanceFeet, marker.shotDistance),
    xg,
    xgSummary: marker.xg === null ? 'xG unavailable' : `xG ${xg}`,
    date: formatShotMapDate(marker.date),
    provider: metadata.attribution.text,
  };
}

export function shotMarkerSummary(
  marker: ShotMapMarker,
  metadata: ProviderValueMetadata,
): string {
  const details = shotMarkerDetails(marker, metadata);
  return [
    `${details.player} (${details.team})`,
    details.outcome,
    details.periodTime,
    `Situation: ${details.situation}`,
    `Shot type: ${details.shotType}`,
    `Distance: ${details.distance}`,
    details.xgSummary,
    `Date: ${details.date}`,
    `Provider: ${details.provider}`,
  ].join('. ');
}

export function rinkPointFromClientPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  viewBox: ShotMapViewBox = SHOT_MAP_RINK_VIEWBOX,
): ShotPoint | null {
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  return {
    x: viewBox.x + ((clientX - rect.left) / rect.width) * viewBox.width,
    y: viewBox.y + ((clientY - rect.top) / rect.height) * viewBox.height,
  };
}

export function findShotMarkerAtPoint(
  markers: readonly ShotMapMarker[],
  point: ShotPoint,
  padding = SHOT_MAP_HIT_PADDING,
): ShotMapMarker | null {
  let nearest: ShotMapMarker | null = null;
  let nearestEdge = Number.POSITIVE_INFINITY;
  for (const marker of markers) {
    const edgeDistance = Math.hypot(marker.x - point.x, marker.y - point.y) - marker.radius;
    if (edgeDistance > padding) {
      continue;
    }
    if (
      edgeDistance < nearestEdge ||
      (edgeDistance === nearestEdge &&
        nearest !== null &&
        (marker.xg ?? -1) > (nearest.xg ?? -1))
    ) {
      nearest = marker;
      nearestEdge = edgeDistance;
    }
  }
  return nearest;
}

export interface ShotMapViewport {
  width: number;
  height: number;
  frameLeft: number;
  frameTop: number;
}

export interface ShotMapTooltipPlacementInput {
  marker: ShotPoint;
  frame: { width: number; height: number };
  tooltip: { width: number; height: number };
  viewport?: ShotMapViewport;
  viewBox?: ShotMapViewBox;
  gap?: number;
  edge?: number;
}

export interface ShotMapTooltipPlacement {
  left: number;
  top: number;
  width: number;
  placement: 'right' | 'left' | 'inside';
  vertical: 'above' | 'below' | 'middle';
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function placeShotMapTooltip({
  marker,
  frame,
  tooltip,
  viewport,
  viewBox = SHOT_MAP_RINK_VIEWBOX,
  gap = SHOT_MAP_TOOLTIP_GAP,
  edge = SHOT_MAP_TOOLTIP_EDGE,
}: ShotMapTooltipPlacementInput): ShotMapTooltipPlacement {
  const frameWidth = Math.max(0, frame.width);
  const frameHeight = Math.max(0, frame.height);
  const markerX = ((marker.x - viewBox.x) / viewBox.width) * frameWidth;
  const markerY = ((marker.y - viewBox.y) / viewBox.height) * frameHeight;
  const width = Math.min(
    Math.max(0, tooltip.width),
    Math.max(0, frameWidth - edge * 2),
  );
  const height = Math.min(
    Math.max(0, tooltip.height),
    Math.max(0, frameHeight - edge * 2),
  );

  let minLeft = edge;
  let maxLeft = Math.max(edge, frameWidth - width - edge);
  let minTop = edge;
  let maxTop = Math.max(edge, frameHeight - height - edge);

  if (viewport) {
    const viewportWidth = Math.max(0, viewport.width);
    const viewportHeight = Math.max(0, viewport.height);
    const viewportMinLeft = edge - viewport.frameLeft;
    const viewportMaxLeft = viewportWidth - edge - width - viewport.frameLeft;
    if (Math.max(minLeft, viewportMinLeft) <= Math.min(maxLeft, viewportMaxLeft)) {
      minLeft = Math.max(minLeft, viewportMinLeft);
      maxLeft = Math.min(maxLeft, viewportMaxLeft);
    }
    const viewportMinTop = edge - viewport.frameTop;
    const viewportMaxTop = viewportHeight - edge - height - viewport.frameTop;
    if (Math.max(minTop, viewportMinTop) <= Math.min(maxTop, viewportMaxTop)) {
      minTop = Math.max(minTop, viewportMinTop);
      maxTop = Math.min(maxTop, viewportMaxTop);
    }
  }

  const right = markerX + gap;
  const leftSide = markerX - gap - width;
  let left: number;
  let placement: ShotMapTooltipPlacement['placement'];
  if (right >= minLeft && right <= maxLeft) {
    left = right;
    placement = 'right';
  } else if (leftSide >= minLeft && leftSide <= maxLeft) {
    left = leftSide;
    placement = 'left';
  } else {
    left = clamp(markerX - width / 2, minLeft, maxLeft);
    placement = 'inside';
  }

  const above = markerY - gap - height;
  const below = markerY + gap;
  let top: number;
  let vertical: ShotMapTooltipPlacement['vertical'];
  if (above >= minTop && above <= maxTop) {
    top = above;
    vertical = 'above';
  } else if (below >= minTop && below <= maxTop) {
    top = below;
    vertical = 'below';
  } else {
    top = clamp(markerY - height / 2, minTop, maxTop);
    vertical = 'middle';
  }

  return { left, top, width, placement, vertical };
}
