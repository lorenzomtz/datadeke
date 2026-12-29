import { scaleLinear, scaleSqrt } from 'd3-scale';
import type { LeagueIndex } from '../types/data';
import { buildStandings, compareStandings, type StandingsTeam } from './standings';

export const PACE_MAP_POINTS_DOMAIN: [number, number] = [20, 58];
export const PACE_MAP_LABEL_LIMIT = 10;
export const PACE_MAP_COMPACT_LABEL_LIMIT = 6;
export const PACE_MAP_HEIGHT = 460;
export const PACE_MAP_COMPACT_HEIGHT = 380;
export const PACE_MAP_COMPACT_BREAKPOINT = 520;

export interface PaceMapTeam extends StandingsTeam {
  goalsForPerGame: number;
  goalsAgainstPerGame: number;
  goalDifferentialPerGame: number;
  points: number;
  wins: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifferential: number;
  pointPctg: number;
  logo: string;
}

export interface PaceMapData {
  teams: PaceMapTeam[];
  average: {
    gfPerGame: number;
    gaPerGame: number;
  };
  domains: {
    x: [number, number];
    y: [number, number];
  };
  snapshotDate: string;
}

function paddedDomain(
  values: readonly number[],
  fallback: [number, number],
): [number, number] {
  if (values.length === 0) {
    return fallback;
  }
  let min = Math.min(...values);
  let max = Math.max(...values);
  let span = max - min;
  if (!Number.isFinite(span) || span <= 0) {
    span = Math.max(Math.abs(max) * 0.2, 0.5);
  }
  const padding = span * 0.1;
  min -= padding;
  max += padding;
  return min < max ? [min, max] : fallback;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function isPaceEligible(
  team: StandingsTeam,
): team is StandingsTeam & {
  goalsForPerGame: number;
  goalsAgainstPerGame: number;
  goalDifferentialPerGame: number;
} {
  return (
    team.goalsForPerGame !== null &&
    Number.isFinite(team.goalsForPerGame) &&
    team.goalsAgainstPerGame !== null &&
    Number.isFinite(team.goalsAgainstPerGame) &&
    team.goalDifferentialPerGame !== null &&
    Number.isFinite(team.goalDifferentialPerGame)
  );
}

export function buildPaceMap(league: LeagueIndex): PaceMapData | null {
  const standings = buildStandings(league);
  const teams: PaceMapTeam[] = standings.teams
    .filter(isPaceEligible)
    .map((team) => ({
      ...team,
      name: team.team.name,
      points: team.row.points,
      wins: team.row.wins,
      goalsFor: team.row.goalsFor,
      goalsAgainst: team.row.goalsAgainst,
      goalDifferential: team.row.goalDifferential,
      pointPctg: team.row.pointPctg,
      logo: team.team.logos.light,
    }))
    .sort((left, right) => compareStandings(left.row, right.row));

  if (teams.length === 0) {
    return null;
  }

  return {
    teams,
    average: {
      gfPerGame: mean(teams.map((team) => team.goalsForPerGame)),
      gaPerGame: mean(teams.map((team) => team.goalsAgainstPerGame)),
    },
    domains: {
      x: paddedDomain(
        teams.map((team) => team.goalsForPerGame),
        [2, 4.5],
      ),
      y: paddedDomain(
        teams.map((team) => team.goalsAgainstPerGame),
        [2, 4.5],
      ),
    },
    snapshotDate: league.snapshotDate,
  };
}

export interface PaceMapGeometry {
  width: number;
  height: number;
  compact: boolean;
  margin: { top: number; right: number; bottom: number; left: number };
  plotLeft: number;
  plotRight: number;
  plotTop: number;
  plotBottom: number;
  radiusRange: [number, number];
  xScale: (value: number) => number;
  yScale: (value: number) => number;
  radiusScale: (value: number) => number;
}

export function paceMapRadiusRange(width: number): [number, number] {
  return width <= PACE_MAP_COMPACT_BREAKPOINT ? [4, 9] : [5, 13];
}

export function createPaceMapGeometry(
  data: Pick<PaceMapData, 'domains'>,
  width: number,
): PaceMapGeometry {
  const compact = width <= PACE_MAP_COMPACT_BREAKPOINT;
  const height = compact ? PACE_MAP_COMPACT_HEIGHT : PACE_MAP_HEIGHT;
  const margin = {
    top: compact ? 24 : 28,
    right: compact ? 16 : 28,
    bottom: compact ? 48 : 52,
    left: compact ? 58 : 64,
  };
  const plotLeft = margin.left;
  const plotRight = Math.max(plotLeft + 1, width - margin.right);
  const plotTop = margin.top;
  const plotBottom = Math.max(plotTop + 1, height - margin.bottom);
  const radiusRange = paceMapRadiusRange(width);
  const xScale = scaleLinear().domain(data.domains.x).range([plotLeft, plotRight]);
  const yScale = scaleLinear()
    .domain([data.domains.y[1], data.domains.y[0]])
    .range([plotBottom, plotTop]);
  const radiusScale = scaleSqrt()
    .domain(PACE_MAP_POINTS_DOMAIN)
    .range(radiusRange)
    .clamp(true);

  return {
    width,
    height,
    compact,
    margin,
    plotLeft,
    plotRight,
    plotTop,
    plotBottom,
    radiusRange,
    xScale: (value) => xScale(value),
    yScale: (value) => yScale(value),
    radiusScale: (value) => radiusScale(value),
  };
}

export interface PaceMapPointPosition {
  x: number;
  y: number;
  radius: number;
}

export function paceMapPointPosition(
  team: Pick<PaceMapTeam, 'goalsForPerGame' | 'goalsAgainstPerGame' | 'points'>,
  geometry: PaceMapGeometry,
): PaceMapPointPosition {
  return {
    x: geometry.xScale(team.goalsForPerGame),
    y: geometry.yScale(team.goalsAgainstPerGame),
    radius: geometry.radiusScale(team.points),
  };
}

export function findNearestPaceMapTeam(
  teams: readonly PaceMapTeam[],
  point: { x: number; y: number },
  geometry: PaceMapGeometry,
  padding = 4,
): PaceMapTeam | null {
  let nearest: PaceMapTeam | null = null;
  let nearestEdge = Number.POSITIVE_INFINITY;
  for (const candidate of teams) {
    const position = paceMapPointPosition(candidate, geometry);
    const edge = Math.hypot(position.x - point.x, position.y - point.y) - position.radius;
    if (edge > padding) {
      continue;
    }
    if (
      edge < nearestEdge ||
      (edge === nearestEdge &&
        nearest !== null &&
        candidate.teamAbbrev.localeCompare(nearest.teamAbbrev) < 0)
    ) {
      nearest = candidate;
      nearestEdge = edge;
    }
  }
  return nearest;
}

export function selectPaceMapLabelTeams(
  teams: readonly PaceMapTeam[],
  width: number,
): PaceMapTeam[] {
  const limit =
    width <= PACE_MAP_COMPACT_BREAKPOINT
      ? PACE_MAP_COMPACT_LABEL_LIMIT
      : PACE_MAP_LABEL_LIMIT;
  return [...teams]
    .sort((left, right) => compareStandings(left.row, right.row))
    .slice(0, limit);
}

export interface PaceMapLabelBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PaceMapLabelPlacement {
  team: PaceMapTeam;
  teamAbbrev: string;
  dx: number;
  dy: number;
  anchor: 'start' | 'middle' | 'end';
  box: PaceMapLabelBox;
}

type LabelAnchor = PaceMapLabelPlacement['anchor'];

function labelBox(
  position: PaceMapPointPosition,
  width: number,
  height: number,
  anchor: LabelAnchor,
  dx: number,
  dy: number,
): PaceMapLabelBox {
  const centerX = position.x + dx;
  const left =
    anchor === 'start'
      ? centerX
      : anchor === 'end'
        ? centerX - width
        : centerX - width / 2;
  const top = position.y + dy - height / 2;
  return { left, top, right: left + width, bottom: top + height };
}

function fits(
  box: PaceMapLabelBox,
  geometry: PaceMapGeometry,
): boolean {
  return (
    box.left >= geometry.plotLeft - 1 &&
    box.right <= geometry.plotRight + 1 &&
    box.top >= geometry.plotTop - 1 &&
    box.bottom <= geometry.plotBottom + 1
  );
}

function overlapArea(left: PaceMapLabelBox, right: PaceMapLabelBox): number {
  const width = Math.min(left.right, right.right) - Math.max(left.left, right.left);
  const height = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top);
  return width > 0 && height > 0 ? width * height : 0;
}

function candidateLabelPlacements(
  position: PaceMapPointPosition,
  width: number,
  height: number,
  geometry: PaceMapGeometry,
): Array<{ anchor: LabelAnchor; dx: number; dy: number; box: PaceMapLabelBox }> {
  const gap = 3;
  const stepY = height + 2;
  const stepX = width + 4;
  const offsetsY = [0, -stepY, stepY, -2 * stepY, 2 * stepY, -3 * stepY, 3 * stepY];
  const raw: Array<{ anchor: LabelAnchor; dx: number; dy: number }> = [];
  for (const dy of offsetsY) {
    raw.push({ anchor: 'start', dx: position.radius + gap, dy });
    raw.push({ anchor: 'end', dx: -(position.radius + gap), dy });
  }
  raw.push({
    anchor: 'middle',
    dx: 0,
    dy: -(position.radius + gap + height / 2),
  });
  raw.push({
    anchor: 'middle',
    dx: 0,
    dy: position.radius + gap + height / 2,
  });
  for (const dx of [stepX, -stepX, 2 * stepX, -2 * stepX]) {
    raw.push({
      anchor: 'middle',
      dx,
      dy: -(position.radius + gap + height / 2),
    });
    raw.push({
      anchor: 'middle',
      dx,
      dy: position.radius + gap + height / 2,
    });
  }
  for (const dy of offsetsY) {
    raw.push({ anchor: 'start', dx: position.radius + gap, dy });
    raw.push({ anchor: 'end', dx: -(position.radius + gap), dy });
  }
  return raw.map((candidate) => ({
    ...candidate,
    box: labelBox(position, width, height, candidate.anchor, candidate.dx, candidate.dy),
  })).filter((candidate) => fits(candidate.box, geometry));
}

export function layoutPaceMapLabels(
  teams: readonly PaceMapTeam[],
  geometry: PaceMapGeometry,
): PaceMapLabelPlacement[] {
  const fontSize = geometry.compact ? 9 : 10;
  const charWidth = fontSize * 0.64;
  const labelHeight = fontSize + 2;
  const selected = selectPaceMapLabelTeams(teams, geometry.width);
  const placed: PaceMapLabelPlacement[] = [];

  for (const team of selected) {
    const position = paceMapPointPosition(team, geometry);
    const labelWidth = team.teamAbbrev.length * charWidth;
    const candidates = candidateLabelPlacements(position, labelWidth, labelHeight, geometry);
    const nonOverlapping = candidates.find((candidate) =>
      placed.every((existing) => overlapArea(candidate.box, existing.box) === 0),
    );
    const best =
      nonOverlapping ??
      [...candidates].sort((left, right) => {
        const leftOverlap = placed.reduce(
          (total, existing) => total + overlapArea(left.box, existing.box),
          0,
        );
        const rightOverlap = placed.reduce(
          (total, existing) => total + overlapArea(right.box, existing.box),
          0,
        );
        return leftOverlap - rightOverlap;
      })[0] ??
      {
        anchor: 'middle' as const,
        dx: position.radius + 3,
        dy: 0,
        box: labelBox(position, labelWidth, labelHeight, 'middle', position.radius + 3, 0),
      };
    placed.push({
      team,
      teamAbbrev: team.teamAbbrev,
      dx: best.dx,
      dy: best.dy,
      anchor: best.anchor,
      box: best.box,
    });
  }

  return placed;
}
