import { describe, expect, it } from 'vitest';
import type {
  PlayerRef,
  ProviderValueMetadata,
  Shot,
} from '../types/data';
import {
  SHOT_MAP_DEFAULT_ZOOM,
  SHOT_MAP_MAX_MARKER_RADIUS,
  SHOT_MAP_MAX_ZOOM,
  SHOT_MAP_MIN_MARKER_RADIUS,
  SHOT_MAP_MIN_ZOOM,
  SHOT_MAP_UNKNOWN_XG_RADIUS,
  SHOT_MAP_ZOOM_STEP,
  buildShotMapData,
  buildShotMapGameDates,
  clampShotMapZoom,
  findShotMarkerAtPoint,
  formatShotClock,
  formatShotDistance,
  formatShotMapDate,
  formatShotMapZoom,
  formatShotSituation,
  formatShotType,
  formatShotXg,
  isShotMapPointVisible,
  placeShotMapTooltip,
  resolveShotOutcome,
  rinkPointFromClientPoint,
  shotMapViewBoxForZoom,
  shotMarkerSummary,
} from './shotMap';

const METADATA: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'moneypuck-xg-2026-2027',
  syncedAt: '2026-12-24T18:41:12.226Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function player(playerId: number, name: string, teamAbbrev = 'ANA'): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(' ')
      .map((part) => part[0])
      .join(''),
    teamAbbrev,
    sweaterNumber: null,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
  };
}

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...METADATA,
    attribution: { ...METADATA.attribution },
    gameId: 2026020021,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'VGK',
    playerId: 8478421,
    period: 1,
    timeSeconds: 263,
    xg: 0.1,
    distanceFeet: 18,
    shotDistance: 18.4,
    onGoal: true,
    goal: false,
    outcome: 'shot-on-goal',
    shotType: 'WRIST',
    situation: '5on5',
    emptyNet: false,
    xCordAdjusted: 72,
    yCordAdjusted: 7,
    ...overrides,
  };
}

describe('shot map data', () => {
  it('builds markers from mapped attempts, sizes by sqrt xG, and keeps blocked xG unavailable', () => {
    const shots: Shot[] = [
      shot({
        shotId: 1,
        xg: 0.5,
        goal: true,
        onGoal: true,
        outcome: 'goal',
        xCordAdjusted: 80,
        yCordAdjusted: -5,
      }),
      shot({
        shotId: 2,
        xg: 0.125,
        playerId: 8478422,
        xCordAdjusted: 75,
        yCordAdjusted: 5,
      }),
      shot({
        shotId: 3,
        xg: 0.02,
        outcome: 'miss',
        onGoal: false,
        xCordAdjusted: 60,
        yCordAdjusted: 0,
        shotType: null,
        distanceFeet: undefined,
      }),
      shot({
        shotId: 4,
        xg: null,
        outcome: 'blocked',
        onGoal: false,
        xCordAdjusted: 70,
        yCordAdjusted: 0,
        playerId: undefined,
      }),
      shot({
        shotId: 5,
        xg: 0.3,
        xCordAdjusted: undefined,
        yCordAdjusted: undefined,
        xCord: undefined,
        yCord: undefined,
      }),
    ];

    const data = buildShotMapData(shots, METADATA, {
      players: [player(8478421, 'Cutter Gauthier'), player(8478422, 'Leo Carlsson')],
      gameDates: new Map([[2026020021, '2026-10-02']]),
    });

    expect(data.totalAttempts).toBe(5);
    expect(data.mappedAttempts).toBe(4);
    expect(data.unmappedAttempts).toBe(1);
    expect(data.maxXg).toBe(0.5);
    expect(data.metadata).toBe(METADATA);
    expect(data.markers).toHaveLength(4);

    const blocked = data.markers.find((marker) => marker.shotId === 4)!;
    expect(blocked.outcome).toBe('blocked');
    expect(blocked.xg).toBeNull();
    expect(blocked.radius).toBe(SHOT_MAP_UNKNOWN_XG_RADIUS);
    expect(blocked.playerName).toBe('Unknown shooter');
    expect(blocked.teamAbbrev).toBe('ANA');

    const goal = data.markers.find((marker) => marker.shotId === 1)!;
    expect(goal).toMatchObject({
      outcome: 'goal',
      playerId: 8478421,
      playerName: 'Cutter Gauthier',
      teamAbbrev: 'ANA',
      opponentTeamAbbrev: 'VGK',
      period: 1,
      timeSeconds: 263,
      situation: '5on5',
      shotType: 'WRIST',
      distanceFeet: 18,
      xg: 0.5,
      x: 80,
      y: -5,
      gameId: 2026020021,
      date: '2026-10-02',
    });
    expect(goal.radius).toBeCloseTo(SHOT_MAP_MAX_MARKER_RADIUS);

    const onGoal = data.markers.find((marker) => marker.shotId === 2)!;
    expect(onGoal.outcome).toBe('shot-on-goal');
    expect(onGoal.playerName).toBe('Leo Carlsson');
    // sqrt(0.125 / 0.5) = 0.5 of the way between min and max radius.
    expect(onGoal.radius).toBeCloseTo(
      SHOT_MAP_MIN_MARKER_RADIUS +
        (SHOT_MAP_MAX_MARKER_RADIUS - SHOT_MAP_MIN_MARKER_RADIUS) * 0.5,
    );

    const miss = data.markers.find((marker) => marker.shotId === 3)!;
    expect(miss.outcome).toBe('miss');
    expect(miss.shotType).toBeNull();
    expect(miss.distanceFeet).toBeNull();

    // Markers sort ascending by xG so the highest-danger attempt is last.
    expect(data.markers.map((marker) => marker.shotId)).toEqual([4, 3, 2, 1]);
  });

  it('handles empty or zero-xG attempts without NaN radii', () => {
    const empty = buildShotMapData([], METADATA);
    expect(empty).toMatchObject({
      markers: [],
      totalAttempts: 0,
      mappedAttempts: 0,
      unmappedAttempts: 0,
      maxXg: 0,
    });

    const noXg = buildShotMapData(
      [
        shot({ shotId: 1, xg: 0 }),
        shot({ shotId: 2, xg: undefined, outcome: 'blocked', onGoal: false }),
      ],
      METADATA,
    );
    expect(noXg.maxXg).toBe(0);
    expect(noXg.markers).toHaveLength(2);
    for (const marker of noXg.markers) {
      expect(Number.isFinite(marker.radius)).toBe(true);
      expect(marker.radius).toBeGreaterThan(0);
    }
    expect(noXg.markers.find((marker) => marker.shotId === 1)!.radius).toBe(
      SHOT_MAP_MIN_MARKER_RADIUS,
    );
    expect(noXg.markers.find((marker) => marker.shotId === 2)!.radius).toBe(
      SHOT_MAP_UNKNOWN_XG_RADIUS,
    );
  });

  it('sizes blocked attempts by provider xG while keeping missing-xG blocked markers fixed', () => {
    const data = buildShotMapData(
      [
        shot({ shotId: 1, xg: 0.5, outcome: 'blocked', onGoal: false }),
        shot({ shotId: 2, xg: 0.1, outcome: 'blocked', onGoal: false }),
        shot({ shotId: 3, xg: null, outcome: 'blocked', onGoal: false }),
      ],
      METADATA,
    );
    expect(data.markers.find((marker) => marker.shotId === 1)!.radius).toBe(
      SHOT_MAP_MAX_MARKER_RADIUS,
    );
    const lowerBlocked = data.markers.find((marker) => marker.shotId === 2)!;
    expect(lowerBlocked.radius).toBeGreaterThan(SHOT_MAP_MIN_MARKER_RADIUS);
    expect(lowerBlocked.radius).toBeLessThan(SHOT_MAP_MAX_MARKER_RADIUS);
    expect(data.markers.find((marker) => marker.shotId === 3)!.radius).toBe(
      SHOT_MAP_UNKNOWN_XG_RADIUS,
    );
  });

  it('falls back to raw attack-right coordinates and normalizes team abbreviations', () => {
    const data = buildShotMapData(
      [
        shot({
          shotId: 1,
          teamAbbrev: ' ana ',
          opponentTeamAbbrev: ' vgk ',
          xCordAdjusted: undefined,
          yCordAdjusted: undefined,
          xCord: 70,
          yCord: -5,
        }),
        shot({
          shotId: 2,
          xCordAdjusted: undefined,
          yCordAdjusted: undefined,
          xCord: -70,
          yCord: 5,
        }),
      ],
      METADATA,
    );
    expect(data.markers).toHaveLength(1);
    expect(data.markers[0]).toMatchObject({
      x: 70,
      y: -5,
      teamAbbrev: 'ANA',
      opponentTeamAbbrev: 'VGK',
    });
    expect(data.unmappedAttempts).toBe(1);
  });

  it('classifies outcomes from explicit outcomes and goal/onGoal flags', () => {
    expect(resolveShotOutcome(shot({ outcome: 'goal', goal: true, onGoal: true }))).toBe('goal');
    expect(resolveShotOutcome(shot({ goal: true, outcome: undefined, onGoal: false }))).toBe(
      'goal',
    );
    expect(resolveShotOutcome(shot({ outcome: 'shot-on-goal', goal: false, onGoal: true }))).toBe(
      'shot-on-goal',
    );
    expect(resolveShotOutcome(shot({ outcome: undefined, goal: false, onGoal: true }))).toBe(
      'shot-on-goal',
    );
    expect(resolveShotOutcome(shot({ outcome: 'miss', goal: false, onGoal: false }))).toBe('miss');
    expect(resolveShotOutcome(shot({ outcome: undefined, goal: false, onGoal: false }))).toBe(
      'miss',
    );
    expect(resolveShotOutcome(shot({ outcome: 'blocked', goal: false, onGoal: false }))).toBe(
      'blocked',
    );
  });

  it('maps game ids to official dates and ignores invalid schedule rows', () => {
    const dates = buildShotMapGameDates([
      { id: 1, gameDate: '2026-10-02' },
      { id: 2, gameDate: ' 2026-10-04 ' },
      { id: 3, gameDate: '' },
      { id: 4, gameDate: 'not-a-date' },
    ]);
    expect([...dates.entries()]).toEqual([
      [1, '2026-10-02'],
      [2, '2026-10-04'],
    ]);
    expect(buildShotMapGameDates(null).size).toBe(0);
  });
});

describe('shot map formatting', () => {
  it('formats game clock from elapsed game seconds', () => {
    expect(formatShotClock(1, 263)).toBe('1st · 4:23 elapsed');
    expect(formatShotClock(2, 1202)).toBe('2nd · 0:02 elapsed');
    expect(formatShotClock(3, 3599)).toBe('3rd · 19:59 elapsed');
    expect(formatShotClock(4, 3604)).toBe('OT · 0:04 elapsed');
    expect(formatShotClock(2, null)).toBe('2nd · Time unavailable');
    expect(formatShotClock(null, null)).toBe('Unavailable');
    expect(formatShotClock(undefined, 263)).toBe('Period unavailable · 4:23 elapsed');
  });

  it('formats situation, type, distance, xG, date, and accessible summaries', () => {
    expect(formatShotSituation('5on5')).toBe('5-on-5');
    expect(formatShotSituation('5on4')).toBe('Power play');
    expect(formatShotSituation('4on5')).toBe('Shorthanded');
    expect(formatShotSituation('other')).toBe('Other');
    expect(formatShotSituation(undefined)).toBe('Unavailable');

    expect(formatShotType(' wrist ')).toBe('WRIST');
    expect(formatShotType(null)).toBe('Unavailable');

    expect(formatShotDistance(18.04)).toBe('18.0 ft');
    expect(formatShotDistance(undefined, 18.44)).toBe('18.4 ft');
    expect(formatShotDistance(undefined, undefined)).toBe('Unavailable');

    expect(formatShotXg(0.1234)).toBe('0.123');
    expect(formatShotXg(null)).toBe('Unavailable');

    expect(formatShotMapDate('2026-10-02')).toBe('Oct 2, 2026');
    expect(formatShotMapDate(null)).toBe('Unavailable');
    expect(formatShotMapDate('not-a-date')).toBe('Unavailable');

    const data = buildShotMapData(
      [shot({ shotId: 7, playerId: undefined, xg: null, outcome: 'blocked', onGoal: false })],
      METADATA,
      { gameDates: new Map([[2026020021, '2026-10-02']]) },
    );
    const summary = shotMarkerSummary(data.markers[0], METADATA);
    expect(summary).toContain('Unknown shooter');
    expect(summary).toContain('ANA');
    expect(summary).toContain('Blocked');
    expect(summary).toContain('1st · 4:23 elapsed');
    expect(summary).toContain('5-on-5');
    expect(summary).toContain('xG unavailable');
    expect(summary).toContain('Oct 2, 2026');
    expect(summary).toContain('xG data: MoneyPuck.com');
  });
});

describe('shot map interaction geometry', () => {
  const markers = buildShotMapData(
    [
      shot({ shotId: 1, xg: 0.1, xCordAdjusted: 50, yCordAdjusted: 0 }),
      shot({ shotId: 2, xg: 0.5, xCordAdjusted: 80, yCordAdjusted: 0 }),
    ],
    METADATA,
  ).markers;

  it('converts client coordinates to rink coordinates and rejects zero-size frames', () => {
    expect(
      rinkPointFromClientPoint(50, 0, { left: 0, top: 0, width: 100, height: 85 }),
    ).toEqual({ x: 50, y: -42.5 });
    expect(
      rinkPointFromClientPoint(100, 85, { left: 0, top: 0, width: 100, height: 85 }),
    ).toEqual({ x: 100, y: 42.5 });
    expect(
      rinkPointFromClientPoint(160, 20, { left: 100, top: 20, width: 0, height: 85 }),
    ).toBeNull();
  });

  it('finds the nearest marker within hit padding and returns null outside markers', () => {
    expect(findShotMarkerAtPoint(markers, { x: 51, y: 0 })?.shotId).toBe(1);
    expect(findShotMarkerAtPoint(markers, { x: 77, y: 0 })?.shotId).toBe(2);
    expect(findShotMarkerAtPoint(markers, { x: 65, y: 0 })).toBeNull();
    expect(findShotMarkerAtPoint(markers, { x: 80, y: 10 })).toBeNull();
  });

  it('places the tooltip beside the marker and clamps it within the chart frame', () => {
    const frame = { width: 700, height: 595 };
    const tooltip = { width: 250, height: 190 };

    const center = placeShotMapTooltip({
      marker: { x: 50, y: 0 },
      frame,
      tooltip,
    });
    expect(center.placement).toBe('right');
    expect(center.vertical).toBe('above');
    expect(center.left).toBeCloseTo(360);
    expect(center.top).toBeCloseTo(97.5);

    const rightEdge = placeShotMapTooltip({
      marker: { x: 90, y: -30 },
      frame,
      tooltip,
    });
    expect(rightEdge.placement).toBe('left');
    expect(rightEdge.vertical).toBe('below');
    expect(rightEdge.left).toBeCloseTo(370);
    expect(rightEdge.top).toBeCloseTo(97.5);

    const narrow = placeShotMapTooltip({
      marker: { x: 50, y: 0 },
      frame: { width: 320, height: 272 },
      tooltip: { width: 304, height: 190 },
    });
    expect(narrow.placement).toBe('inside');
    expect(narrow.vertical).toBe('middle');
    expect(narrow.left).toBeGreaterThanOrEqual(8);
    expect(narrow.left + Math.min(304, 320 - 16)).toBeLessThanOrEqual(320 - 8);
    expect(narrow.top).toBeGreaterThanOrEqual(8);
    expect(narrow.top + 190).toBeLessThanOrEqual(272 - 8);
  });

  it('clamps the tooltip inside the visible viewport when the tall frame is scrolled', () => {
    const scrolled = placeShotMapTooltip({
      marker: { x: 50, y: -12.14 },
      frame: { width: 700, height: 700 },
      tooltip: { width: 250, height: 190 },
      viewport: {
        width: 1024,
        height: 600,
        frameLeft: 0,
        frameTop: -100,
      },
    });
    // Frame-relative "above" would be 50px, which lands above the viewport
    // because the frame top is scrolled 100px out of view.
    expect(scrolled.vertical).toBe('below');
    expect(scrolled.top).toBeGreaterThanOrEqual(108);
    expect(scrolled.top + 190).toBeLessThanOrEqual(700 - 8);
    expect(-100 + scrolled.top).toBeGreaterThanOrEqual(8);
    expect(-100 + scrolled.top + 190).toBeLessThanOrEqual(600 - 8);
  });
});

describe('shot map zoom', () => {
  it('clamps zoom between the configured min and max levels and formats labels', () => {
    expect(SHOT_MAP_MIN_ZOOM).toBe(0.75);
    expect(SHOT_MAP_DEFAULT_ZOOM).toBe(1);
    expect(SHOT_MAP_MAX_ZOOM).toBe(4);
    expect(SHOT_MAP_ZOOM_STEP).toBe(0.25);
    expect(clampShotMapZoom(0)).toBe(0.75);
    expect(clampShotMapZoom(-3)).toBe(0.75);
    expect(clampShotMapZoom(Number.NaN)).toBe(0.75);
    expect(clampShotMapZoom(2.25)).toBe(2.25);
    expect(clampShotMapZoom(10)).toBe(4);
    expect(formatShotMapZoom(0.75)).toBe('0.75×');
    expect(formatShotMapZoom(1)).toBe('1×');
    expect(formatShotMapZoom(1.25)).toBe('1.25×');
    expect(formatShotMapZoom(1.5)).toBe('1.5×');
    expect(formatShotMapZoom(4)).toBe('4×');
  });

  it('zooms toward the offensive slot while staying inside the rink bounds', () => {
    expect(shotMapViewBoxForZoom(0.75)).toEqual({
      x: -16.667,
      y: -56.667,
      width: 133.333,
      height: 113.333,
    });
    expect(shotMapViewBoxForZoom(1)).toEqual({ x: 0, y: -42.5, width: 100, height: 85 });
    expect(shotMapViewBoxForZoom(2)).toEqual({ x: 50, y: -21.25, width: 50, height: 42.5 });
    expect(shotMapViewBoxForZoom(4)).toEqual({
      x: 67.5,
      y: -10.625,
      width: 25,
      height: 21.25,
    });
    expect(shotMapViewBoxForZoom(1.5)).toEqual({
      x: 33.333,
      y: -28.333,
      width: 66.667,
      height: 56.667,
    });
    expect(shotMapViewBoxForZoom(2.25)).toEqual({
      x: 55.556,
      y: -18.889,
      width: 44.444,
      height: 37.778,
    });
    expect(shotMapViewBoxForZoom(99)).toEqual(shotMapViewBoxForZoom(4));
    expect(shotMapViewBoxForZoom(0)).toEqual(shotMapViewBoxForZoom(0.75));
    const zoomed = shotMapViewBoxForZoom(1.5);
    expect(zoomed.width / zoomed.height).toBeCloseTo(100 / 85, 2);
  });

  it('maps pointer coordinates and tooltip anchors through the zoomed viewBox', () => {
    const viewBox = shotMapViewBoxForZoom(2);
    expect(
      rinkPointFromClientPoint(
        0,
        0,
        { left: 0, top: 0, width: 100, height: 85 },
        viewBox,
      ),
    ).toEqual({ x: 50, y: -21.25 });
    expect(
      rinkPointFromClientPoint(
        100,
        85,
        { left: 0, top: 0, width: 100, height: 85 },
        viewBox,
      ),
    ).toEqual({ x: 100, y: 21.25 });

    const centered = placeShotMapTooltip({
      marker: { x: 75, y: 0 },
      frame: { width: 700, height: 595 },
      tooltip: { width: 250, height: 190 },
      viewBox,
    });
    expect(centered.placement).toBe('right');
    expect(centered.vertical).toBe('above');
    expect(centered.left).toBeCloseTo(360);
    expect(centered.top).toBeCloseTo(97.5);

    const zoomedEdge = placeShotMapTooltip({
      marker: { x: 90, y: 0 },
      frame: { width: 700, height: 595 },
      tooltip: { width: 250, height: 190 },
      viewBox,
    });
    expect(zoomedEdge.placement).toBe('left');
    expect(zoomedEdge.left).toBeCloseTo(300);
    expect(zoomedEdge.top).toBeCloseTo(97.5);
  });

  it('detects points visible inside the zoomed viewBox with an optional margin', () => {
    const viewBox = shotMapViewBoxForZoom(2);
    expect(isShotMapPointVisible({ x: 50, y: 0 }, viewBox)).toBe(true);
    expect(isShotMapPointVisible({ x: 49, y: 0 }, viewBox)).toBe(false);
    expect(isShotMapPointVisible({ x: 48.5, y: 0 }, viewBox, 2)).toBe(true);
    expect(isShotMapPointVisible({ x: 100, y: 21.25 }, viewBox)).toBe(true);
    expect(isShotMapPointVisible({ x: 101, y: 0 }, viewBox)).toBe(false);
  });
});
