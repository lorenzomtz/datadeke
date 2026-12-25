import { describe, expect, it } from 'vitest';
import {
  OFFENSIVE_ZONE_RINK,
  RINK_GEOMETRY,
  SHOT_MAP_RINK_VIEWBOX,
} from './rinkGeometry';

describe('offensive-zone rink geometry', () => {
  it('uses a 100 by 85 foot offensive zone with 28-foot boards corners', () => {
    expect(SHOT_MAP_RINK_VIEWBOX).toEqual({ x: 0, y: -42.5, width: 100, height: 85 });
    expect(RINK_GEOMETRY.cornerRadius).toBe(28);
    expect(OFFENSIVE_ZONE_RINK.boards).toBe(
      'M0,-42.5L72,-42.5A28,28,0,0,1,100,-14.5L100,14.5A28,28,0,0,1,72,42.5L0,42.5Z',
    );
  });

  it('places lines, circles, crease, net, and trapezoid at normalized rink coordinates', () => {
    expect(OFFENSIVE_ZONE_RINK.centerLine).toBe('M0,-42.5L0,42.5');
    expect(OFFENSIVE_ZONE_RINK.blueLine).toBe('M25,-42.5L25,42.5');
    expect(OFFENSIVE_ZONE_RINK.goalLine).toBe('M89,-42.5L89,42.5');
    expect(OFFENSIVE_ZONE_RINK.centerCircle).toBe('M0,-15A15,15,0,1,1,0,15');
    expect(OFFENSIVE_ZONE_RINK.faceoffCircles[0]).toContain('M84,-22A15,15');
    expect(OFFENSIVE_ZONE_RINK.faceoffCircles[1]).toContain('M84,22A15,15');
    expect(OFFENSIVE_ZONE_RINK.crease).toBe('M89,-4L84.5,-4A6,6,0,0,0,84.5,4L89,4Z');
    expect(OFFENSIVE_ZONE_RINK.net).toMatch(/^M89\.8,-3L92\.2,-3/);
    expect(OFFENSIVE_ZONE_RINK.trapezoid).toEqual([
      'M89,-11L100,-14',
      'M89,11L100,14',
    ]);
  });

  it('marks faceoff hash marks and an attack-direction arrow', () => {
    expect(RINK_GEOMETRY.hashMarkLength).toBe(2);
    expect(RINK_GEOMETRY.hashMarkGap).toBeCloseTo(5 + 7 / 12);
    expect(OFFENSIVE_ZONE_RINK.faceoffHashes).toEqual([
      'M54,-26.79L54,-24.79',
      'M54,-19.21L54,-17.21',
      'M84,-26.79L84,-24.79',
      'M84,-19.21L84,-17.21',
      'M54,17.21L54,19.21',
      'M54,24.79L54,26.79',
      'M84,17.21L84,19.21',
      'M84,24.79L84,26.79',
    ]);
    expect(OFFENSIVE_ZONE_RINK.attackArrow).toBe(
      'M30,-37L46,-37M41.5,-39.5L46,-37L41.5,-34.5',
    );
    expect(OFFENSIVE_ZONE_RINK.offensiveZone).toBe(
      'M25,-42.5L72,-42.5A28,28,0,0,1,100,-14.5L100,14.5A28,28,0,0,1,72,42.5L25,42.5Z',
    );
  });
});
