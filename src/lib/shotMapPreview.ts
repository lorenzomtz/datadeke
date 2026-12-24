import { quantile } from 'd3-array';
import { hexbin, type HexbinBin } from 'd3-hexbin';
import { scaleLinear } from 'd3-scale';
import type {
  PlayerRef,
  ProviderSnapshot,
  ProviderValueMetadata,
  Shot,
} from '../types/data';
import {
  HIGH_DANGER_DISTANCE_FEET,
  derivedMetric,
  isFiniteNumber,
  nonNegativeNumber,
  snapshotMetadata,
  unavailableMetric,
  type MetricResult,
} from './derivedAnalytics';

export const SHOT_MAP_HEX_RADIUS = 3;
export const SHOT_MAP_LOW_COUNT_THRESHOLD = 900;
export const SHOT_MAP_OFFENSIVE_ZONE_X = 25;
export const SHOT_MAP_MAX_X = 100;
export const SHOT_MAP_HALF_WIDTH = 42.5;

export interface ShotMapLeadingShooter {
  playerId: number | null;
  name: string;
  attempts: number;
  xg: number;
}

export interface ShotMapBin {
  id: string;
  x: number;
  y: number;
  attempts: number;
  goals: number;
  xg: number;
  intensity: number;
  leadingShooter: ShotMapLeadingShooter;
}

export interface ShotMapStats {
  attempts: MetricResult<number>;
  mappedGoals: MetricResult<number>;
  expectedGoals: MetricResult<number>;
  averageShotDistanceFeet: MetricResult<number>;
  highDangerXgShare: MetricResult<number>;
}

export interface ShotMapPreviewData {
  metadata: ProviderValueMetadata;
  teamAbbrev: string;
  totalAttempts: number;
  mappedAttempts: number;
  skippedAttempts: number;
  bins: ShotMapBin[];
  hexPath: string;
  maxBinXg: number;
  colorCeiling: number;
  stats: ShotMapStats;
}

export interface ShotMapPreviewOptions {
  players?: readonly PlayerRef[] | null;
}

interface MappedShot {
  x: number;
  y: number;
  xg: number;
  goal: boolean;
  distanceFeet: number | null;
  playerId: number | null;
}

function mapShotCoordinates(shot: Shot): { x: number; y: number } | null {
  const adjustedX = isFiniteNumber(shot.xCordAdjusted) ? shot.xCordAdjusted : null;
  const adjustedY = isFiniteNumber(shot.yCordAdjusted) ? shot.yCordAdjusted : null;
  if (adjustedX !== null && adjustedY !== null) {
    return { x: adjustedX, y: adjustedY };
  }
  const rawX = isFiniteNumber(shot.xCord) ? shot.xCord : null;
  const rawY = isFiniteNumber(shot.yCord) ? shot.yCord : null;
  if (rawX === null || rawY === null) {
    return null;
  }
  // MoneyPuck adjusted coordinates and Puck Nightly raw coordinates both attack right.
  return rawX < 0 ? null : { x: rawX, y: rawY };
}

function isOffensiveZone(point: { x: number; y: number }): boolean {
  return (
    point.x >= SHOT_MAP_OFFENSIVE_ZONE_X &&
    point.x <= SHOT_MAP_MAX_X &&
    Math.abs(point.y) <= SHOT_MAP_HALF_WIDTH
  );
}

function playerName(
  playersById: ReadonlyMap<number, PlayerRef>,
  playerId: number | null,
): string {
  if (playerId === null) {
    return 'Unknown shooter';
  }
  return playersById.get(playerId)?.name ?? `Player ${playerId}`;
}

function collectMappedShots(teamShots: readonly Shot[]): MappedShot[] {
  const mapped: MappedShot[] = [];
  for (const shot of teamShots) {
    const xg = nonNegativeNumber(shot.xg);
    const coords = mapShotCoordinates(shot);
    if (xg === null || !coords || !isOffensiveZone(coords)) {
      continue;
    }
    mapped.push({
      x: coords.x,
      y: coords.y,
      xg,
      goal: shot.goal === true,
      distanceFeet: nonNegativeNumber(shot.distanceFeet),
      playerId: Number.isInteger(shot.playerId) ? (shot.playerId as number) : null,
    });
  }
  return mapped;
}

function createHexbinGenerator() {
  return hexbin<MappedShot>()
    .x((shot) => shot.x)
    .y((shot) => shot.y)
    .radius(SHOT_MAP_HEX_RADIUS)
    .extent([
      [0, -SHOT_MAP_HALF_WIDTH],
      [SHOT_MAP_MAX_X, SHOT_MAP_HALF_WIDTH],
    ]);
}

function aggregateBin(
  bin: HexbinBin<MappedShot>,
  index: number,
  playersById: ReadonlyMap<number, PlayerRef>,
): Omit<ShotMapBin, 'intensity'> {
  const attempts = bin.length;
  const goals = bin.filter((shot) => shot.goal).length;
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
    goals,
    xg,
    leadingShooter: {
      playerId: leading.playerId,
      name: playerName(playersById, leading.playerId),
      attempts: leading.attempts,
      xg: leading.xg,
    },
  };
}

function buildBins(
  mappedShots: MappedShot[],
  playersById: ReadonlyMap<number, PlayerRef>,
): { bins: ShotMapBin[]; hexPath: string; maxBinXg: number; colorCeiling: number } {
  const hexbinGenerator = createHexbinGenerator();
  const rawBins = hexbinGenerator(mappedShots);
  const minBinAttempts =
    mappedShots.length >= SHOT_MAP_LOW_COUNT_THRESHOLD ? 2 : 1;
  const thinnedBins = rawBins.filter((bin) => bin.length >= minBinAttempts);
  const displayBins = thinnedBins.length > 0 ? thinnedBins : rawBins;
  const uncoloredBins = displayBins.map((bin, index) =>
    aggregateBin(bin, index, playersById),
  );
  const maxBinXg = Math.max(...uncoloredBins.map((bin) => bin.xg), 0);
  const positiveBinXg = uncoloredBins.map((bin) => bin.xg).filter((xg) => xg > 0);
  const quantileCeiling = quantile(positiveBinXg, 0.9) ?? maxBinXg;
  const colorCeiling = Math.max(quantileCeiling, 0.0001);
  const intensityScale = scaleLinear()
    .domain([0, colorCeiling])
    .range([0, 1])
    .clamp(true);
  const bins = uncoloredBins
    .map((bin) => ({
      ...bin,
      intensity: Number(intensityScale(bin.xg).toFixed(3)),
    }))
    .sort((left, right) => left.xg - right.xg || left.id.localeCompare(right.id));

  return {
    bins,
    hexPath: hexbinGenerator.hexagon(),
    maxBinXg,
    colorCeiling,
  };
}

function buildStats(
  mappedShots: readonly MappedShot[],
  metadata: ProviderValueMetadata,
): ShotMapStats {
  const mappedGoals = mappedShots.filter((shot) => shot.goal).length;
  const expectedGoals = mappedShots.reduce((total, shot) => total + shot.xg, 0);
  const distances = mappedShots.map((shot) => shot.distanceFeet);
  const missingDistance = distances.some((distance) => distance === null);
  const distanceValues = distances.filter((distance): distance is number => distance !== null);
  const averageShotDistanceFeet = missingDistance
    ? unavailableMetric<number>(
        'Average shot distance unavailable: one or more shot attempts are missing distanceFeet.',
        metadata,
      )
    : derivedMetric(
        distanceValues.reduce((total, distance) => total + distance, 0) / distanceValues.length,
        metadata,
      );

  const highDangerXgShare = missingDistance
    ? unavailableMetric<number>(
        'High-danger xG share unavailable: one or more shot attempts are missing distanceFeet.',
        metadata,
      )
    : expectedGoals <= 0
      ? unavailableMetric<number>(
          'High-danger xG share unavailable: mapped xG total is zero.',
          metadata,
        )
      : derivedMetric(
          mappedShots
            .filter(
              (shot) =>
                (shot.distanceFeet ?? Number.POSITIVE_INFINITY) <=
                HIGH_DANGER_DISTANCE_FEET,
            )
            .reduce((total, shot) => total + shot.xg, 0) / expectedGoals,
          metadata,
        );

  return {
    attempts: derivedMetric(mappedShots.length, metadata),
    mappedGoals: derivedMetric(mappedGoals, metadata),
    expectedGoals: derivedMetric(expectedGoals, metadata),
    averageShotDistanceFeet,
    highDangerXgShare,
  };
}

export function buildShotMapPreview(
  snapshot: ProviderSnapshot,
  teamAbbrev: string,
  options: ShotMapPreviewOptions = {},
): MetricResult<ShotMapPreviewData> {
  const normalized = teamAbbrev.trim().toUpperCase();
  const metadata = snapshotMetadata(snapshot);
  if (!snapshot.capabilities.shotLevel) {
    return unavailableMetric<ShotMapPreviewData>(
      `Provider ${snapshot.providerId} does not publish shot-level xG data (shotLevel capability unavailable).`,
      metadata,
    );
  }

  const teamShots = snapshot.shots.filter(
    (shot) => shot.teamAbbrev.trim().toUpperCase() === normalized,
  );
  if (teamShots.length === 0) {
    return unavailableMetric<ShotMapPreviewData>(
      `No shot attempt records are available for ${normalized}.`,
      metadata,
    );
  }

  const playersById = new Map(
    (options.players ?? []).map((player) => [player.playerId, player] as const),
  );
  const mappedShots = collectMappedShots(teamShots);
  if (mappedShots.length === 0) {
    return unavailableMetric<ShotMapPreviewData>(
      `No shot attempt records for ${normalized} have valid offensive zone coordinates and xG values.`,
      metadata,
    );
  }

  const { bins, hexPath, maxBinXg, colorCeiling } = buildBins(mappedShots, playersById);
  const result: ShotMapPreviewData = {
    metadata,
    teamAbbrev: normalized,
    totalAttempts: teamShots.length,
    mappedAttempts: mappedShots.length,
    skippedAttempts: teamShots.length - mappedShots.length,
    bins,
    hexPath,
    maxBinXg,
    colorCeiling,
    stats: buildStats(mappedShots, metadata),
  };

  return derivedMetric(result, metadata);
}
