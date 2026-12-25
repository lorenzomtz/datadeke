import { quantile } from 'd3-array';
import { hexbin, type HexbinBin } from 'd3-hexbin';
import { scaleLinear } from 'd3-scale';
import type {
  PlayerRef,
  ProviderValueMetadata,
  Shot,
} from '../types/data';
import { nonNegativeNumber } from './derivedAnalytics';
import { normalizeShotCoordinates } from './shotGeometry';
import { RINK_GEOMETRY, SHOT_MAP_RINK_VIEWBOX } from './rinkGeometry';
import { formatShotXg } from './shotMap';

export const SHOT_HEAT_BIN_RADIUS = 3;
export const SHOT_HEAT_MIN_X = 25;
export const SHOT_HEAT_MAX_X = SHOT_MAP_RINK_VIEWBOX.x + SHOT_MAP_RINK_VIEWBOX.width;
export const SHOT_HEAT_HALF_WIDTH = SHOT_MAP_RINK_VIEWBOX.height / 2;
export const SHOT_HEAT_EXTENT: [[number, number], [number, number]] = [
  [SHOT_HEAT_MIN_X, -SHOT_HEAT_HALF_WIDTH],
  [SHOT_HEAT_MAX_X, SHOT_HEAT_HALF_WIDTH],
];
export const SHOT_HEAT_LOW_COUNT_THRESHOLD = 900;
export const SHOT_HEAT_MIN_BIN_ATTEMPTS = 2;
export const SHOT_HEAT_COLOR_QUANTILE = 0.9;
export const SHOT_HEAT_MIN_OPACITY = 0.35;
export const SHOT_HEAT_MAX_OPACITY = 0.95;
export const SHOT_HEAT_COMBINED_OPACITY_FACTOR = 0.6;
export const SHOT_HEAT_HIT_PADDING = 1.2;

const HEAT_STOPS = [
  { token: '--dd-heat-low', at: 0 },
  { token: '--dd-heat-mid', at: 0.5 },
  { token: '--dd-heat-high', at: 1 },
] as const;

export const SHOT_HEAT_RAMP = `linear-gradient(90deg, ${HEAT_STOPS.map(
  (stop) => `var(${stop.token})`,
).join(', ')})`;

export function shotHeatFill(intensity: number): string {
  const clamped = Math.max(0, Math.min(1, intensity));
  const upperIndex = clamped <= 0.5 ? 1 : 2;
  const lower = HEAT_STOPS[upperIndex - 1];
  const upper = HEAT_STOPS[upperIndex];
  if (clamped <= lower.at) {
    return `var(${lower.token})`;
  }
  if (clamped >= upper.at) {
    return `var(${upper.token})`;
  }
  const pct = Math.round(
    ((clamped - lower.at) / (upper.at - lower.at)) * 100,
  );
  return `color-mix(in srgb, var(${upper.token}) ${pct}%, var(${lower.token}))`;
}

export interface ShotHeatLeadingShooter {
  playerId: number | null;
  name: string;
  attempts: number;
  xg: number;
}

export interface ShotHeatBin {
  id: string;
  x: number;
  y: number;
  attempts: number;
  xg: number;
  intensity: number;
  opacity: number;
  leadingShooter: ShotHeatLeadingShooter;
}

export interface ShotHeatData {
  metadata: ProviderValueMetadata;
  totalAttempts: number;
  eligibleAttempts: number;
  excludedAttempts: number;
  binnedAttempts: number;
  rawBinCount: number;
  bins: ShotHeatBin[];
  hexPath: string;
  maxBinXg: number;
  colorCeiling: number;
  thinningApplied: boolean;
}

export interface ShotHeatOptions {
  players?: readonly PlayerRef[] | null;
}

interface MappedHeatShot {
  x: number;
  y: number;
  xg: number;
  playerId: number | null;
}

function validPlayerId(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : null;
}

export function resolveShotPlayerName(
  playersById: ReadonlyMap<number, PlayerRef>,
  playerId: number | null,
): string {
  if (playerId === null) {
    return 'Unknown shooter';
  }
  return playersById.get(playerId)?.name ?? `Player ${playerId}`;
}

export function isOffensiveZonePoint(point: { x: number; y: number }): boolean {
  const { x, y } = point;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return false;
  }
  if (
    x < SHOT_HEAT_MIN_X ||
    x > SHOT_HEAT_MAX_X ||
    Math.abs(y) > SHOT_HEAT_HALF_WIDTH
  ) {
    return false;
  }
  const cornerCenterX = SHOT_HEAT_MAX_X - RINK_GEOMETRY.cornerRadius;
  const cornerCenterY = SHOT_HEAT_HALF_WIDTH - RINK_GEOMETRY.cornerRadius;
  const absoluteY = Math.abs(y);
  if (x > cornerCenterX && absoluteY > cornerCenterY) {
    const dx = x - cornerCenterX;
    const dy = absoluteY - cornerCenterY;
    return dx * dx + dy * dy <= RINK_GEOMETRY.cornerRadius ** 2 + 1e-9;
  }
  return true;
}

function collectMappedHeatShots(shots: readonly Shot[]): MappedHeatShot[] {
  const mapped: MappedHeatShot[] = [];
  for (const shot of shots) {
    const xg = nonNegativeNumber(shot.xg);
    const coordinates = normalizeShotCoordinates(shot);
    if (xg === null || !coordinates || !isOffensiveZonePoint(coordinates)) {
      continue;
    }
    mapped.push({
      x: coordinates.x,
      y: coordinates.y,
      xg,
      playerId: validPlayerId(shot.playerId),
    });
  }
  return mapped;
}

function createHexbinGenerator() {
  return hexbin<MappedHeatShot>()
    .x((shot) => shot.x)
    .y((shot) => shot.y)
    .radius(SHOT_HEAT_BIN_RADIUS)
    .extent(SHOT_HEAT_EXTENT);
}

function aggregateBin(
  bin: HexbinBin<MappedHeatShot>,
  index: number,
  playersById: ReadonlyMap<number, PlayerRef>,
): Omit<ShotHeatBin, 'intensity' | 'opacity'> {
  const attempts = bin.length;
  const xg = bin.reduce((total, shot) => total + shot.xg, 0);
  const shooters = new Map<
    number | null,
    { playerId: number | null; attempts: number; xg: number }
  >();
  for (const shot of bin) {
    const current = shooters.get(shot.playerId) ?? {
      playerId: shot.playerId,
      attempts: 0,
      xg: 0,
    };
    current.attempts += 1;
    current.xg += shot.xg;
    shooters.set(shot.playerId, current);
  }
  const leading = [...shooters.values()].sort(
    (left, right) =>
      right.xg - left.xg ||
      right.attempts - left.attempts ||
      (left.playerId ?? Number.MAX_SAFE_INTEGER) -
        (right.playerId ?? Number.MAX_SAFE_INTEGER),
  )[0];
  return {
    id: `${index}-${bin.x.toFixed(2)}-${bin.y.toFixed(2)}`,
    x: bin.x,
    y: bin.y,
    attempts,
    xg,
    leadingShooter: {
      playerId: leading.playerId,
      name: resolveShotPlayerName(playersById, leading.playerId),
      attempts: leading.attempts,
      xg: leading.xg,
    },
  };
}

export function buildShotHeatData(
  shots: readonly Shot[],
  metadata: ProviderValueMetadata,
  options: ShotHeatOptions = {},
): ShotHeatData {
  const playersById = new Map(
    (options.players ?? []).map((player) => [player.playerId, player] as const),
  );
  const mappedShots = collectMappedHeatShots(shots);
  const hexbinGenerator = createHexbinGenerator();
  const rawBins = hexbinGenerator(mappedShots);
  const minBinAttempts =
    mappedShots.length >= SHOT_HEAT_LOW_COUNT_THRESHOLD
      ? SHOT_HEAT_MIN_BIN_ATTEMPTS
      : 1;
  const thinnedBins = rawBins.filter((bin) => bin.length >= minBinAttempts);
  const thinningApplied =
    minBinAttempts > 1 &&
    thinnedBins.length > 0 &&
    thinnedBins.length < rawBins.length;
  const displayBins =
    minBinAttempts > 1 && thinnedBins.length > 0 ? thinnedBins : rawBins;
  const uncoloredBins = displayBins.map((bin, index) =>
    aggregateBin(bin, index, playersById),
  );
  const maxBinXg = Math.max(...uncoloredBins.map((bin) => bin.xg), 0);
  const positiveBinXg = uncoloredBins.map((bin) => bin.xg).filter((xg) => xg > 0);
  const quantileCeiling = quantile(positiveBinXg, SHOT_HEAT_COLOR_QUANTILE) ?? maxBinXg;
  const colorCeiling = Math.max(quantileCeiling, 0.0001);
  const opacityScale = scaleLinear()
    .domain([0, colorCeiling])
    .range([SHOT_HEAT_MIN_OPACITY, SHOT_HEAT_MAX_OPACITY])
    .clamp(true);
  const bins = uncoloredBins
    .map((bin) => {
      const ratio = Math.max(0, Math.min(1, bin.xg / colorCeiling));
      const intensity = Number(Math.sqrt(ratio).toFixed(3));
      const opacity = Number(opacityScale(bin.xg).toFixed(3));
      return { ...bin, intensity, opacity };
    })
    .sort((left, right) => left.xg - right.xg || left.id.localeCompare(right.id));
  const binnedAttempts = bins.reduce((total, bin) => total + bin.attempts, 0);

  return {
    metadata,
    totalAttempts: shots.length,
    eligibleAttempts: mappedShots.length,
    excludedAttempts: shots.length - mappedShots.length,
    binnedAttempts,
    rawBinCount: rawBins.length,
    bins,
    hexPath: hexbinGenerator.hexagon(),
    maxBinXg,
    colorCeiling,
    thinningApplied,
  };
}

export function shotHeatFillOpacity(
  bin: Pick<ShotHeatBin, 'opacity'>,
  viewMode: 'xgHeat' | 'both',
): number {
  return viewMode === 'both'
    ? Number((bin.opacity * SHOT_HEAT_COMBINED_OPACITY_FACTOR).toFixed(3))
    : bin.opacity;
}

export function findShotHeatBinAtPoint(
  bins: readonly ShotHeatBin[],
  point: { x: number; y: number },
  radius = SHOT_HEAT_BIN_RADIUS,
  padding = SHOT_HEAT_HIT_PADDING,
): ShotHeatBin | null {
  if (!isOffensiveZonePoint(point)) {
    return null;
  }
  let nearest: ShotHeatBin | null = null;
  let nearestEdge = Number.POSITIVE_INFINITY;
  for (const bin of bins) {
    const edgeDistance = Math.hypot(bin.x - point.x, bin.y - point.y) - radius;
    if (edgeDistance > padding) {
      continue;
    }
    if (
      edgeDistance < nearestEdge ||
      (edgeDistance === nearestEdge &&
        nearest !== null &&
        bin.xg > nearest.xg)
    ) {
      nearest = bin;
      nearestEdge = edgeDistance;
    }
  }
  return nearest;
}

const COUNT_FORMAT = new Intl.NumberFormat('en-US');

export interface ShotHeatBinDetails {
  title: string;
  attempts: string;
  xg: string;
  leadingShooter: string;
  provider: string;
  summary: string;
}

export function formatShotHeatBinDetails(
  bin: ShotHeatBin,
  metadata: ProviderValueMetadata,
): ShotHeatBinDetails {
  const attempts = COUNT_FORMAT.format(bin.attempts);
  const attemptWord = bin.attempts === 1 ? 'attempt' : 'attempts';
  const leadingAttempts = COUNT_FORMAT.format(bin.leadingShooter.attempts);
  const leadingWord = bin.leadingShooter.attempts === 1 ? 'attempt' : 'attempts';
  const xg = formatShotXg(bin.xg);
  const provider = metadata.attribution.text;
  return {
    title: `Shot bin · ${attempts} ${attemptWord}`,
    attempts,
    xg,
    leadingShooter: `${bin.leadingShooter.name} · ${leadingAttempts} ${leadingWord}`,
    provider,
    summary: `Shot bin: ${attempts} ${attemptWord}, ${xg} summed xG. Leading shooter: ${bin.leadingShooter.name} (${leadingAttempts} ${leadingWord}). Provider: ${provider}.`,
  };
}
