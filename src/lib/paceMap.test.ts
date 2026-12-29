import { describe, expect, it } from 'vitest';
import leagueJson from '../../public/data/league.json';
import type { LeagueIndex } from '../types/data';
import { buildStandings } from './standings';
import {
  PACE_MAP_COMPACT_BREAKPOINT,
  PACE_MAP_COMPACT_LABEL_LIMIT,
  PACE_MAP_LABEL_LIMIT,
  PACE_MAP_POINTS_DOMAIN,
  buildPaceMap,
  createPaceMapGeometry,
  findNearestPaceMapTeam,
  layoutPaceMapLabels,
  paceMapPointPosition,
  paceMapRadiusRange,
  selectPaceMapLabelTeams,
} from './paceMap';

const baseLeague = leagueJson as unknown as LeagueIndex;
const buildPaceMapFor = (league: LeagueIndex = baseLeague) =>
  buildPaceMap(buildStandings(league));

function boxesOverlap(
  left: { left: number; top: number; right: number; bottom: number },
  right: { left: number; top: number; right: number; bottom: number },
): boolean {
  return (
    left.left < right.right &&
    left.right > right.left &&
    left.top < right.bottom &&
    left.bottom > right.top
  );
}

describe('pace map data', () => {
  it('builds model-agnostic pace data for all 32 teams with averages and rankings', () => {
    const data = buildPaceMapFor(baseLeague);
    expect(data).not.toBeNull();
    expect(data!.teams).toHaveLength(32);
    expect(data!.snapshotDate).toBe(baseLeague.snapshotDate);
    expect(data!.average.gfPerGame).toBeCloseTo(3.177440894326053, 10);
    expect(data!.average.gaPerGame).toBeCloseTo(3.1726496917383145, 10);

    const edmonton = data!.teams.find((team) => team.teamAbbrev === 'EDM');
    expect(edmonton).toMatchObject({
      conferenceAbbrev: 'W',
      divisionName: 'Pacific',
      points: 58,
      record: '27-8-4',
      qualified: true,
      seed: { label: 'D1', type: 'division' },
    });
    expect(edmonton?.goalsForPerGame).toBeCloseTo(141 / 39, 10);
    expect(edmonton?.goalsAgainstPerGame).toBeCloseTo(105 / 39, 10);
    expect(edmonton?.goalDifferentialPerGame).toBeCloseTo(36 / 39, 10);
    expect(edmonton?.team.name).toBe('Edmonton Oilers');
    expect(edmonton?.goalDifferential).toBe(36);
    expect(edmonton?.logo).toContain('EDM_light.svg');

    const vancouver = data!.teams.find((team) => team.teamAbbrev === 'VAN');
    expect(vancouver?.qualified).toBe(false);
    expect(vancouver?.seed).toBeNull();
    expect(data!.teams[0]?.teamAbbrev).toBe('EDM');
    expect(data!.domains.x[0]).toBeLessThan(2.473684210526316);
    expect(data!.domains.x[1]).toBeGreaterThan(4);
    expect(data!.domains.y[0]).toBeLessThan(2.138888888888889);
    expect(data!.domains.y[1]).toBeGreaterThan(4.230769230769231);
  });

  it('returns null when no standings rows are available', () => {
    expect(buildPaceMapFor({ ...baseLeague, standings: [] })).toBeNull();
  });

  it('ignores the active provider configuration because it reads only standings data', () => {
    const noProviders: LeagueIndex = { ...baseLeague, providers: [] };
    const withoutProviderFields: LeagueIndex = {
      ...baseLeague,
      providers: baseLeague.providers.map((provider) => ({
        ...provider,
        status: 'unavailable',
        reason: 'Provider disabled',
        capabilities: null,
        href: null,
      })),
    };
    expect(buildPaceMapFor(noProviders)).toEqual(buildPaceMapFor(baseLeague));
    expect(buildPaceMapFor(withoutProviderFields)).toEqual(buildPaceMapFor(baseLeague));
  });
});

describe('pace map geometry', () => {
  const data = buildPaceMapFor(baseLeague)!;

  it('inverts the GA/GP axis so lower goals against sits higher on screen', () => {
    const geometry = createPaceMapGeometry(data, 800);
    const edmonton = data.teams.find((team) => team.teamAbbrev === 'EDM')!;
    const vancouver = data.teams.find((team) => team.teamAbbrev === 'VAN')!;
    const edmontonPosition = paceMapPointPosition(edmonton, geometry);
    const vancouverPosition = paceMapPointPosition(vancouver, geometry);

    expect(edmontonPosition.y).toBeLessThan(vancouverPosition.y);
    expect(edmontonPosition.x).toBeGreaterThan(vancouverPosition.x);
    expect(geometry.plotTop).toBeLessThan(edmontonPosition.y);
    expect(geometry.plotBottom).toBeGreaterThan(vancouverPosition.y);
    expect(geometry.xScale(data.average.gfPerGame)).toBeGreaterThan(geometry.plotLeft);
    expect(geometry.yScale(data.average.gaPerGame)).toBeGreaterThan(geometry.plotTop);
    expect(geometry.yScale(data.average.gaPerGame)).toBeLessThan(geometry.plotBottom);
  });

  it('uses sqrt point radius ranges for desktop and compact layouts', () => {
    expect(paceMapRadiusRange(800)).toEqual([5, 13]);
    expect(paceMapRadiusRange(PACE_MAP_COMPACT_BREAKPOINT)).toEqual([4, 9]);
    expect(paceMapRadiusRange(PACE_MAP_COMPACT_BREAKPOINT + 1)).toEqual([5, 13]);
    expect(PACE_MAP_POINTS_DOMAIN).toEqual([20, 58]);

    const desktop = createPaceMapGeometry(data, 800);
    const compact = createPaceMapGeometry(data, 390);
    expect(desktop.compact).toBe(false);
    expect(compact.compact).toBe(true);
    const edmonton = data.teams.find((team) => team.teamAbbrev === 'EDM')!;
    const vancouver = data.teams.find((team) => team.teamAbbrev === 'VAN')!;
    expect(paceMapPointPosition(edmonton, desktop).radius).toBeGreaterThan(
      paceMapPointPosition(vancouver, desktop).radius,
    );
    expect(paceMapPointPosition(edmonton, desktop).radius).toBeLessThanOrEqual(13);
    expect(paceMapPointPosition(edmonton, compact).radius).toBeLessThanOrEqual(9);
    expect(paceMapPointPosition(vancouver, compact).radius).toBeGreaterThanOrEqual(4);
  });

  it('finds the nearest team bubble within the hit padding', () => {
    const geometry = createPaceMapGeometry(data, 800);
    const edmonton = data.teams.find((team) => team.teamAbbrev === 'EDM')!;
    const position = paceMapPointPosition(edmonton, geometry);

    expect(
      findNearestPaceMapTeam(data.teams, { x: position.x, y: position.y }, geometry)?.teamAbbrev,
    ).toBe('EDM');
    expect(
      findNearestPaceMapTeam(
        data.teams,
        { x: position.x + 1, y: position.y + 1 },
        geometry,
        2,
      )?.teamAbbrev,
    ).toBe('EDM');
    expect(
      findNearestPaceMapTeam(data.teams, { x: 0, y: 0 }, geometry, 2),
    ).toBeNull();
  });
});

describe('pace map labels', () => {
  const data = buildPaceMapFor(baseLeague)!;

  it('labels the top 10 teams by points on desktop and top 6 on phones', () => {
    const desktop = selectPaceMapLabelTeams(data.teams, 800);
    expect(desktop).toHaveLength(PACE_MAP_LABEL_LIMIT);
    expect(desktop.slice(0, 3).map((team) => team.teamAbbrev)).toEqual([
      'EDM',
      'CAR',
      'MIN',
    ]);
    expect(desktop.map((team) => team.teamAbbrev)).toContain('STL');
    expect(desktop.map((team) => team.teamAbbrev)).not.toContain('NSH');

    const compact = selectPaceMapLabelTeams(data.teams, 390);
    expect(compact).toHaveLength(PACE_MAP_COMPACT_LABEL_LIMIT);
    expect(compact.map((team) => team.teamAbbrev)).toEqual([
      'EDM',
      'CAR',
      'MIN',
      'NJD',
      'OTT',
      'COL',
    ]);
  });

  it('flips right-edge labels to the left and keeps labels inside the plot without overlaps', () => {
    for (const width of [390, 800]) {
      const geometry = createPaceMapGeometry(data, width);
      const labels = layoutPaceMapLabels(data.teams, geometry);
      expect(labels).toHaveLength(
        width <= PACE_MAP_COMPACT_BREAKPOINT
          ? PACE_MAP_COMPACT_LABEL_LIMIT
          : PACE_MAP_LABEL_LIMIT,
      );
      for (const label of labels) {
        expect(label.box.left).toBeGreaterThanOrEqual(geometry.margin.left - 1);
        expect(label.box.right).toBeLessThanOrEqual(width - geometry.margin.right + 1);
        expect(label.box.top).toBeGreaterThanOrEqual(geometry.margin.top - 1);
        expect(label.box.bottom).toBeLessThanOrEqual(
          geometry.height - geometry.margin.bottom + 1,
        );
      }
      for (let left = 0; left < labels.length; left += 1) {
        for (let right = left + 1; right < labels.length; right += 1) {
          expect(
            boxesOverlap(labels[left].box, labels[right].box),
            `${labels[left].team.teamAbbrev} overlaps ${labels[right].team.teamAbbrev} at ${width}px`,
          ).toBe(false);
        }
      }
      if (width <= PACE_MAP_COMPACT_BREAKPOINT) {
        const rightEdge = labels.find((label) => label.team.teamAbbrev === 'NJD');
        expect(rightEdge?.anchor).toBe('end');
        expect(rightEdge?.dx).toBeLessThan(0);
      }
    }
  });
});
