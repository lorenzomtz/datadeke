import { formatInteger } from './numberFormat';
import type { PlayerRef, Shot } from '../types/data';

export const ALL_SHOOTERS = 'all';
export const SHOT_LAB_SHOOTER_SEARCH_THRESHOLD = 12;
export const SHOT_LAB_SHOOTER_OPTION_LIMIT = 25;

export const SHOT_LAB_PERSPECTIVES = ['for', 'against'] as const;
export type ShotLabPerspective = (typeof SHOT_LAB_PERSPECTIVES)[number];

export const SHOT_LAB_SITUATIONS = [
  'all',
  '5on5',
  'powerPlay',
  'shorthanded',
] as const;
export type ShotLabSituation = (typeof SHOT_LAB_SITUATIONS)[number];

export const SHOT_LAB_PERIODS = ['all', '1', '2', '3', 'ot'] as const;
export type ShotLabPeriod = (typeof SHOT_LAB_PERIODS)[number];

export const SHOT_LAB_VIEW_MODES = ['shots', 'xgHeat', 'both'] as const;
export type ShotLabViewMode = (typeof SHOT_LAB_VIEW_MODES)[number];

export interface ShotLabFilters {
  perspective: ShotLabPerspective;
  situation: ShotLabSituation;
  period: ShotLabPeriod;
  shooter: string;
  viewMode: ShotLabViewMode;
}

export const SHOT_LAB_DEFAULT_FILTERS: ShotLabFilters = {
  perspective: 'for',
  situation: 'all',
  period: 'all',
  shooter: ALL_SHOOTERS,
  viewMode: 'both',
};

export const SHOT_LAB_PERSPECTIVE_LABELS: Record<ShotLabPerspective, string> = {
  for: 'For',
  against: 'Against',
};

export const SHOT_LAB_SITUATION_LABELS: Record<ShotLabSituation, string> = {
  all: 'All',
  '5on5': '5-on-5',
  powerPlay: 'Power play',
  shorthanded: 'Shorthanded',
};

export const SHOT_LAB_SITUATION_SUMMARY_LABELS: Record<ShotLabSituation, string> = {
  ...SHOT_LAB_SITUATION_LABELS,
  all: 'All situations',
};

export const SHOT_LAB_PERIOD_LABELS: Record<ShotLabPeriod, string> = {
  all: 'All periods',
  '1': '1st',
  '2': '2nd',
  '3': '3rd',
  ot: 'Overtime',
};

export const SHOT_LAB_VIEW_MODE_LABELS: Record<ShotLabViewMode, string> = {
  shots: 'Shots',
  xgHeat: 'xG heat',
  both: 'Both',
};

const SITUATION_VALUES: Record<
  Exclude<ShotLabSituation, 'all'>,
  NonNullable<Shot['situation']>
> = {
  '5on5': '5on5',
  powerPlay: '5on4',
  shorthanded: '4on5',
};

function normalizeTeamAbbrev(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function validPlayerId(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : null;
}

function safeXg(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}

export function isShotLabPerspectiveShot(
  shot: Shot,
  teamAbbrev: string,
  perspective: ShotLabPerspective,
): boolean {
  const selectedTeam = normalizeTeamAbbrev(teamAbbrev);
  const shotTeam = normalizeTeamAbbrev(shot.teamAbbrev);
  if (perspective === 'for') {
    return shotTeam === selectedTeam;
  }
  return (
    shotTeam !== selectedTeam &&
    normalizeTeamAbbrev(shot.opponentTeamAbbrev) === selectedTeam
  );
}

export function shotLabShooterKey(shot: Shot): string {
  const playerId = validPlayerId(shot.playerId);
  const teamAbbrev = normalizeTeamAbbrev(shot.teamAbbrev) || 'UNK';
  return playerId === null
    ? `unknown:${teamAbbrev}`
    : `player:${playerId}:${teamAbbrev}`;
}

export function isDefaultShotLabFilters(filters: ShotLabFilters): boolean {
  return (
    filters.perspective === SHOT_LAB_DEFAULT_FILTERS.perspective &&
    filters.situation === SHOT_LAB_DEFAULT_FILTERS.situation &&
    filters.period === SHOT_LAB_DEFAULT_FILTERS.period &&
    filters.shooter === SHOT_LAB_DEFAULT_FILTERS.shooter &&
    filters.viewMode === SHOT_LAB_DEFAULT_FILTERS.viewMode
  );
}

export function filterShotLabShots(
  shots: readonly Shot[],
  teamAbbrev: string,
  filters: ShotLabFilters,
): Shot[] {
  const period =
    filters.period === 'all'
      ? null
      : filters.period === 'ot'
        ? 4
        : Number(filters.period);
  const situation =
    filters.situation === 'all' ? null : SITUATION_VALUES[filters.situation];

  return shots.filter((shot) => {
    if (!isShotLabPerspectiveShot(shot, teamAbbrev, filters.perspective)) {
      return false;
    }
    if (situation !== null && shot.situation !== situation) {
      return false;
    }
    if (period !== null && shot.period !== period) {
      return false;
    }
    if (
      filters.shooter !== ALL_SHOOTERS &&
      shotLabShooterKey(shot) !== filters.shooter
    ) {
      return false;
    }
    return true;
  });
}

export interface ShotLabShooterOption {
  key: string;
  playerId: number | null;
  name: string;
  teamAbbrev: string;
  label: string;
  attempts: number;
  xg: number;
}

export function buildShotLabShooterOptions(
  shots: readonly Shot[],
  teamAbbrev: string,
  perspective: ShotLabPerspective,
  players?: readonly PlayerRef[] | null,
): ShotLabShooterOption[] {
  const playersById = new Map(
    (players ?? []).map((player) => [player.playerId, player] as const),
  );
  const totals = new Map<
    string,
    {
      key: string;
      playerId: number | null;
      teamAbbrev: string;
      attempts: number;
      xg: number;
    }
  >();

  for (const shot of shots) {
    if (!isShotLabPerspectiveShot(shot, teamAbbrev, perspective)) {
      continue;
    }
    const playerId = validPlayerId(shot.playerId);
    const shotTeamAbbrev = normalizeTeamAbbrev(shot.teamAbbrev) || 'UNK';
    const key = shotLabShooterKey(shot);
    const current = totals.get(key) ?? {
      key,
      playerId,
      teamAbbrev: shotTeamAbbrev,
      attempts: 0,
      xg: 0,
    };
    current.attempts += 1;
    current.xg += safeXg(shot.xg);
    totals.set(key, current);
  }

  return [...totals.values()]
    .map((entry) => {
      const player =
        entry.playerId === null ? undefined : playersById.get(entry.playerId);
      const trimmedName =
        typeof player?.name === 'string' ? player.name.trim() : '';
      const name =
        trimmedName ||
        (entry.playerId === null
          ? 'Unknown shooter'
          : `Player ${entry.playerId}`);
      return {
        ...entry,
        name,
        label: `${name} (${entry.teamAbbrev})`,
      };
    })
    .sort(
      (left, right) =>
        right.attempts - left.attempts ||
        right.xg - left.xg ||
        left.name.localeCompare(right.name) ||
        left.teamAbbrev.localeCompare(right.teamAbbrev) ||
        left.key.localeCompare(right.key),
    );
}

export function filterShotLabShooterOptions(
  options: readonly ShotLabShooterOption[],
  query: string,
): ShotLabShooterOption[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return [...options];
  }
  return options.filter(
    (option) =>
      option.label.toLowerCase().includes(needle) ||
      option.name.toLowerCase().includes(needle) ||
      option.teamAbbrev.toLowerCase().includes(needle) ||
      (option.playerId !== null && String(option.playerId).includes(needle)),
  );
}

export function formatShotLabAttemptCount(count: number): string {
  const normalized =
    Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  const formatted = formatInteger(normalized);
  return `${formatted} ${normalized === 1 ? 'attempt' : 'attempts'}`;
}
