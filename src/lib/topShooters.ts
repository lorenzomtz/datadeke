import { scaleLinear } from 'd3-scale';
import type { PlayerRef, Shot } from '../types/data';
import { nonNegativeNumber } from './derivedAnalytics';
import { EMPTY_VALUE, formatDecimal } from './numberFormat';
import type { ShotLabPerspective } from './shotLabFilters';

export const TOP_SHOOTERS_LIMIT = 5;

export interface TopShooterRow {
  rank: number;
  key: string;
  playerId: number | null;
  name: string;
  teamAbbrev: string;
  positionCode: string | null;
  headshotUrl: string | null;
  attempts: number;
  goals: number;
  xg: number | null;
  barPct: number;
}

export interface TopShootersData {
  rows: TopShooterRow[];
  totalShooters: number;
  totalAttempts: number;
  maxXg: number;
}

export interface TopShootersOptions {
  players?: readonly PlayerRef[] | null;
  perspective?: ShotLabPerspective;
  selectedTeamAbbrev?: string | null;
}

interface ShooterTotals {
  key: string;
  playerId: number | null;
  name: string;
  teamAbbrev: string;
  attempts: number;
  goals: number;
  xgSum: number;
  missingXg: boolean;
}

function normalizeAbbrev(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function validPlayerId(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : null;
}

function shotName(shot: Shot): string | null {
  const record = shot as Record<string, unknown>;
  for (const field of ['playerName', 'shooterName']) {
    const value = record[field];
    if (typeof value === 'string' && value.trim()) {
      return value.trim().replace(/\s+/g, ' ');
    }
  }
  return null;
}

function resolveShooterKey(
  playerId: number | null,
  teamAbbrev: string,
  name: string,
): string {
  if (playerId !== null) {
    return `player:${playerId}:${teamAbbrev}`;
  }
  const normalizedTeam = teamAbbrev.toLowerCase();
  if (name !== 'Unknown shooter') {
    return `name:${normalizedTeam}:${normalizeName(name)}`;
  }
  return `unknown:${normalizedTeam}`;
}

export function formatTopShooterXg(xg: number | null): string {
  return xg === null ? EMPTY_VALUE : formatDecimal(xg, 2);
}

function compareShooters(left: TopShooterRow, right: TopShooterRow): number {
  if (left.xg === null && right.xg !== null) {
    return 1;
  }
  if (left.xg !== null && right.xg === null) {
    return -1;
  }
  if (left.xg !== null && right.xg !== null && left.xg !== right.xg) {
    return right.xg - left.xg;
  }
  if (left.attempts !== right.attempts) {
    return right.attempts - left.attempts;
  }
  if (left.goals !== right.goals) {
    return right.goals - left.goals;
  }
  return (
    left.name.localeCompare(right.name) ||
    left.teamAbbrev.localeCompare(right.teamAbbrev) ||
    left.key.localeCompare(right.key)
  );
}

export function buildTopShooters(
  shots: readonly Shot[],
  options: TopShootersOptions = {},
): TopShootersData {
  const playersById = new Map(
    (options.players ?? []).map((player) => [player.playerId, player] as const),
  );
  const selectedTeam = normalizeAbbrev(options.selectedTeamAbbrev);
  const perspective = options.perspective ?? 'for';
  const totals = new Map<string, ShooterTotals>();

  for (const shot of shots) {
    const playerId = validPlayerId(shot.playerId);
    const player = playerId === null ? undefined : playersById.get(playerId);
    const fallbackShotName = shotName(shot);
    const resolvedName =
      (typeof player?.name === 'string' ? player.name.trim() : '') ||
      fallbackShotName ||
      (playerId === null ? 'Unknown shooter' : `Player ${playerId}`);
    const shotTeam = normalizeAbbrev(shot.teamAbbrev) || 'UNK';
    const displayTeam =
      perspective === 'for' && selectedTeam ? selectedTeam : shotTeam;
    const key = resolveShooterKey(playerId, shotTeam, resolvedName);
    const current = totals.get(key) ?? {
      key,
      playerId,
      name: resolvedName,
      teamAbbrev: displayTeam,
      attempts: 0,
      goals: 0,
      xgSum: 0,
      missingXg: false,
    };
    current.name = resolvedName;
    current.teamAbbrev = displayTeam;
    current.attempts += 1;
    if (shot.goal === true) {
      current.goals += 1;
    }
    const xg = nonNegativeNumber(shot.xg);
    if (xg === null) {
      current.missingXg = true;
    } else {
      current.xgSum += xg;
    }
    totals.set(key, current);
  }

  const eligible = [...totals.values()]
    .map((entry) => {
      const player =
        entry.playerId === null ? undefined : playersById.get(entry.playerId);
      const row: Omit<TopShooterRow, 'rank' | 'barPct'> = {
        key: entry.key,
        playerId: entry.playerId,
        name: entry.name,
        teamAbbrev: entry.teamAbbrev,
        positionCode: player?.positionCode ?? null,
        headshotUrl: player?.headshotUrl ?? null,
        attempts: entry.attempts,
        goals: entry.goals,
        xg: entry.missingXg ? null : entry.xgSum,
      };
      return row;
    })
    .sort((left, right) =>
      compareShooters({ ...left, rank: 0, barPct: 0 }, { ...right, rank: 0, barPct: 0 }),
    );

  const top = eligible.slice(0, TOP_SHOOTERS_LIMIT);
  const maxXg = top.reduce(
    (max, row) => (row.xg !== null && row.xg > max ? row.xg : max),
    0,
  );
  const barScale =
    maxXg > 0
      ? scaleLinear().domain([0, maxXg]).range([0, 100]).clamp(true)
      : null;
  const rows: TopShooterRow[] = top.map((row, index) => ({
    ...row,
    rank: index + 1,
    barPct:
      row.xg === null || row.xg <= 0 || !barScale
        ? 0
        : Number(barScale(row.xg).toFixed(2)),
  }));

  return {
    rows,
    totalShooters: totals.size,
    totalAttempts: shots.length,
    maxXg,
  };
}
