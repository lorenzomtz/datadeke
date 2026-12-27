import type { Shot } from '../types/data';

export const SHOT_NET_X = 89;
const SHOT_NET_Y = 0;
export const HIGH_DANGER_DISTANCE_FEET = 25;
export const HIGH_DANGER_HALF_ANGLE_DEGREES = 45;
const ANGLE_EPSILON_DEGREES = 1e-9;

export interface ShotPoint {
  x: number;
  y: number;
}

type ShotCoordinateFields = Pick<
  Shot,
  'xCordAdjusted' | 'yCordAdjusted' | 'xCord' | 'yCord'
>;

function finiteCoordinate(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function normalizeShotCoordinates(shot: ShotCoordinateFields): ShotPoint | null {
  const adjustedX = finiteCoordinate(shot.xCordAdjusted);
  const adjustedY = finiteCoordinate(shot.yCordAdjusted);
  if (adjustedX !== null && adjustedY !== null) {
    return { x: adjustedX, y: adjustedY };
  }
  const rawX = finiteCoordinate(shot.xCord);
  const rawY = finiteCoordinate(shot.yCord);
  if (rawX === null || rawY === null || rawX < 0) {
    return null;
  }
  return { x: rawX, y: rawY };
}

export function shotAngleFromCenterDegrees(point: ShotPoint): number {
  return (
    (Math.atan2(
      Math.abs(point.y - SHOT_NET_Y),
      SHOT_NET_X - point.x,
    ) *
      180) /
    Math.PI
  );
}

export function isHighDangerShot(distanceFeet: number, point: ShotPoint): boolean {
  return (
    distanceFeet >= 0 &&
    distanceFeet <= HIGH_DANGER_DISTANCE_FEET &&
    shotAngleFromCenterDegrees(point) <=
      HIGH_DANGER_HALF_ANGLE_DEGREES + ANGLE_EPSILON_DEGREES
  );
}
