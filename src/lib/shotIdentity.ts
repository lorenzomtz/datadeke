import type { PlayerRef, Shot } from '../types/data';

export interface ShotShooterIdentity {
  playerId: number | null;
  name: string;
  teamAbbrev: string;
  positionCode: string | null;
  headshotUrl: string | null;
}

export function normalizeShotTeamAbbrev(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

export function validShotPlayerId(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : null;
}

export function shotProvidedPlayerName(shot: Shot): string | null {
  const record = shot as Record<string, unknown>;
  for (const field of ['playerName', 'shooterName']) {
    const value = record[field];
    if (typeof value === 'string' && value.trim()) {
      return value.trim().replace(/\s+/g, ' ');
    }
  }
  return null;
}

export function resolveShotShooterIdentity(
  shot: Shot,
  playersById: ReadonlyMap<number, PlayerRef>,
): ShotShooterIdentity {
  const playerId = validShotPlayerId(shot.playerId);
  const player = playerId === null ? undefined : playersById.get(playerId);
  return {
    playerId,
    name:
      (typeof player?.name === 'string' ? player.name.trim() : '') ||
      shotProvidedPlayerName(shot) ||
      (playerId === null ? 'Unknown shooter' : `Player ${playerId}`),
    teamAbbrev: normalizeShotTeamAbbrev(shot.teamAbbrev) || 'UNK',
    positionCode: player?.positionCode ?? null,
    headshotUrl: player?.headshotUrl ?? null,
  };
}
