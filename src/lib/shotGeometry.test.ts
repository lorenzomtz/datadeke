import { describe, expect, it } from 'vitest';
import {
  HIGH_DANGER_DISTANCE_FEET,
  HIGH_DANGER_HALF_ANGLE_DEGREES,
  SHOT_NET_X,
  isHighDangerShot,
  normalizeShotCoordinates,
  shotAngleFromCenterDegrees,
} from './shotGeometry';

describe('shot geometry', () => {
  it('normalizes adjusted shot coordinates and falls back to attack-right raw coordinates', () => {
    expect(
      normalizeShotCoordinates({
        xCordAdjusted: 80,
        yCordAdjusted: -4,
        xCord: -20,
        yCord: 25,
      }),
    ).toEqual({ x: 80, y: -4 });
    expect(
      normalizeShotCoordinates({
        xCordAdjusted: undefined,
        yCordAdjusted: undefined,
        xCord: 70,
        yCord: -5,
      }),
    ).toEqual({ x: 70, y: -5 });
    expect(
      normalizeShotCoordinates({
        xCordAdjusted: undefined,
        yCordAdjusted: undefined,
        xCord: -70,
        yCord: 5,
      }),
    ).toBeNull();
    expect(
      normalizeShotCoordinates({
        xCordAdjusted: 80,
        yCordAdjusted: undefined,
        xCord: 70,
        yCord: 5,
      }),
    ).toEqual({ x: 70, y: 5 });
  });

  it('measures shot angle from the center line through the net at x = 89', () => {
    expect(SHOT_NET_X).toBe(89);
    expect(shotAngleFromCenterDegrees({ x: 79, y: 0 })).toBeCloseTo(0);
    expect(shotAngleFromCenterDegrees({ x: 80, y: 9 })).toBeCloseTo(45);
    expect(shotAngleFromCenterDegrees({ x: 80, y: -9 })).toBeCloseTo(45);
    expect(shotAngleFromCenterDegrees({ x: 70, y: 0 })).toBeCloseTo(0);
    expect(shotAngleFromCenterDegrees({ x: 80, y: 10 })).toBeGreaterThan(45);
    expect(shotAngleFromCenterDegrees({ x: 90, y: 0 })).toBeCloseTo(180);
  });

  it('classifies high-danger shots at or under 25 ft and within 45 degrees incl. boundaries', () => {
    expect(HIGH_DANGER_DISTANCE_FEET).toBe(25);
    expect(HIGH_DANGER_HALF_ANGLE_DEGREES).toBe(45);
    expect(isHighDangerShot(24.99, { x: 80, y: 0 })).toBe(true);
    expect(isHighDangerShot(25, { x: 80, y: 0 })).toBe(true);
    expect(isHighDangerShot(25.01, { x: 80, y: 0 })).toBe(false);
    expect(isHighDangerShot(10, { x: 70, y: 19 })).toBe(true);
    expect(isHighDangerShot(10, { x: 70, y: -19 })).toBe(true);
    // Decimal coordinates that are mathematically exactly 45° remain included.
    expect(isHighDangerShot(20, { x: 70.2, y: 18.8 })).toBe(true);
    expect(isHighDangerShot(20, { x: 70.2, y: -18.8 })).toBe(true);
    expect(isHighDangerShot(10, { x: 70, y: 19.1 })).toBe(false);
    expect(isHighDangerShot(20, { x: 70.2, y: 18.81 })).toBe(false);
    expect(isHighDangerShot(15, { x: 89, y: 0 })).toBe(true);
  });
});
