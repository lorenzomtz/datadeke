import { describe, expect, it } from 'vitest';
import type { PlayerRef, Shot } from '../types/data';
import {
  TOP_SHOOTERS_LIMIT,
  buildTopShooters,
  formatTopShooterXg,
} from './topShooters';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'top-shooters-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...META,
    attribution: { ...META.attribution },
    shotId: 1,
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'EDM',
    playerId: 101,
    period: 1,
    xg: 0.1,
    onGoal: true,
    goal: false,
    ...overrides,
  };
}

function player(
  playerId: number,
  name: string,
  teamAbbrev = 'ANA',
  overrides: Partial<PlayerRef> = {},
): PlayerRef {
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
    ...overrides,
  };
}

describe('buildTopShooters', () => {
  it('groups filtered shots by shooter, sums xG, and sorts by xG with attempts, goals, and name tie-breaks', () => {
    const players = [
      player(101, 'Alex Shooter', 'ANA', {
        positionCode: 'C',
        headshotUrl: 'https://assets.nhle.com/mugs/101.png',
      }),
      player(102, 'Blake Shooter', 'ANA', { positionCode: 'D' }),
      player(103, 'Casey Shooter', 'ANA', { positionCode: 'L' }),
      player(104, 'Drew Shooter', 'ANA'),
      player(105, 'Ellis Shooter', 'ANA'),
      player(106, 'Frank Shooter', 'ANA'),
    ];
    const shots = [
      shot({ shotId: 1, playerId: 101, xg: 0.4, goal: true }),
      shot({ shotId: 2, playerId: 101, xg: 0.15 }),
      // Tie on xG with player 101; 101 wins the attempts tie-break.
      shot({ shotId: 3, playerId: 102, xg: 0.55, goal: true }),
      shot({ shotId: 4, playerId: 103, xg: 0.2 }),
      shot({ shotId: 5, playerId: 104, xg: 0.1 }),
      shot({ shotId: 6, playerId: 105, xg: 0.05 }),
      shot({ shotId: 7, playerId: 106, xg: 0.02 }),
    ];

    const data = buildTopShooters(shots, {
      players,
      perspective: 'for',
      selectedTeamAbbrev: 'ANA',
    });

    expect(data.totalShooters).toBe(6);
    expect(data.totalAttempts).toBe(7);
    expect(data.rows).toHaveLength(TOP_SHOOTERS_LIMIT);
    expect(data.rows.map((row) => row.name)).toEqual([
      'Alex Shooter',
      'Blake Shooter',
      'Casey Shooter',
      'Drew Shooter',
      'Ellis Shooter',
    ]);
    expect(data.rows.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(data.rows[0]).toMatchObject({
      key: 'player:101:ANA',
      playerId: 101,
      teamAbbrev: 'ANA',
      positionCode: 'C',
      headshotUrl: 'https://assets.nhle.com/mugs/101.png',
      attempts: 2,
      goals: 1,
    });
    expect(data.rows[0].xg).toBeCloseTo(0.55);
    expect(data.maxXg).toBeCloseTo(0.55);
    expect(data.rows[0].barPct).toBe(100);
    expect(data.rows[1].xg).toBeCloseTo(0.55);
    expect(data.rows[1].attempts).toBe(1);
    expect(data.rows[1].barPct).toBe(100);
    expect(data.rows[2].barPct).toBeCloseTo((0.2 / 0.55) * 100, 1);
  });

  it('uses name-ascending order and deterministic keys when tie-breaks match', () => {
    const players = [player(1, 'Zed', 'ANA'), player(2, 'Amy', 'ANA')];
    const shots = [
      shot({ shotId: 1, playerId: 2, xg: 0.2 }),
      shot({ shotId: 2, playerId: 1, xg: 0.2 }),
    ];
    const data = buildTopShooters(shots, { players });
    // Same xG, attempts, goals: name ascending.
    expect(data.rows.map((row) => row.name)).toEqual(['Amy', 'Zed']);
    expect(data.rows[1].key).not.toBe(data.rows[0].key);
  });

  it('keeps same-name players on different teams separate and shows opponent teams for Against', () => {
    const players = [
      player(201, 'Same Name', 'EDM', { positionCode: 'C' }),
      player(202, 'Same Name', 'VGK', { positionCode: 'D' }),
    ];
    const shots = [
      shot({ shotId: 1, teamAbbrev: 'EDM', opponentTeamAbbrev: 'ANA', playerId: 201, xg: 0.3 }),
      shot({ shotId: 2, teamAbbrev: 'VGK', opponentTeamAbbrev: 'ANA', playerId: 202, xg: 0.2 }),
      shot({ shotId: 3, teamAbbrev: 'EDM', opponentTeamAbbrev: 'ANA', playerId: 201, xg: 0.1 }),
    ];

    const data = buildTopShooters(shots, {
      players,
      perspective: 'against',
      selectedTeamAbbrev: 'ANA',
    });
    expect(data.rows).toHaveLength(2);
    expect(data.rows.map((row) => [row.key, row.teamAbbrev, row.positionCode])).toEqual([
      ['player:201:EDM', 'EDM', 'C'],
      ['player:202:VGK', 'VGK', 'D'],
    ]);
    expect(data.rows[0].key).not.toBe(data.rows[1].key);
  });

  it('uses a stable name-and-team fallback key for players without numeric IDs', () => {
    const shots = [
      shot({
        shotId: 1,
        teamAbbrev: 'EDM',
        opponentTeamAbbrev: 'ANA',
        playerId: undefined,
        playerName: 'Same Name',
        xg: 0.2,
      }),
      shot({
        shotId: 2,
        teamAbbrev: 'EDM',
        opponentTeamAbbrev: 'ANA',
        playerId: undefined,
        playerName: 'Same Name',
        xg: 0.1,
      }),
      shot({
        shotId: 3,
        teamAbbrev: 'VGK',
        opponentTeamAbbrev: 'ANA',
        playerId: undefined,
        playerName: 'Same Name',
        xg: 0.3,
      }),
      shot({
        shotId: 4,
        teamAbbrev: 'EDM',
        opponentTeamAbbrev: 'ANA',
        playerId: undefined,
        xg: 0.05,
      }),
    ];

    const data = buildTopShooters(shots, {
      perspective: 'against',
      selectedTeamAbbrev: 'ANA',
    });
    expect(data.rows.map((row) => row.key)).toEqual([
      'name:edm:same name',
      'name:vgk:same name',
      'unknown:edm',
    ]);
    expect(data.rows.map((row) => row.teamAbbrev)).toEqual(['EDM', 'VGK', 'EDM']);
    expect(data.rows[0].attempts).toBe(2);
    expect(data.rows[0].xg).toBeCloseTo(0.3);
    expect(data.rows[1].attempts).toBe(1);
    expect(data.rows[0].name).toBe('Same Name');
    expect(data.rows[2].name).toBe('Unknown shooter');
  });

  it('shows the active team for For perspective and falls back to player labels', () => {
    const data = buildTopShooters(
      [
        shot({ shotId: 1, playerId: 999, teamAbbrev: 'ANA', xg: 0.2 }),
        shot({ shotId: 2, playerId: undefined, teamAbbrev: 'ANA', xg: 0.1 }),
      ],
      { perspective: 'for', selectedTeamAbbrev: 'ANA' },
    );
    expect(data.rows.map((row) => [row.name, row.teamAbbrev, row.positionCode])).toEqual([
      ['Player 999', 'ANA', null],
      ['Unknown shooter', 'ANA', null],
    ]);
  });

  it('marks xG unavailable without zero-filling when a shooter has a missing xG attempt', () => {
    const data = buildTopShooters([
      shot({ shotId: 1, playerId: 101, xg: 0.3 }),
      shot({ shotId: 2, playerId: 101, xg: undefined }),
      shot({ shotId: 3, playerId: 102, xg: 0.2 }),
    ]);
    expect(data.rows.map((row) => row.name)).toEqual(['Player 102', 'Player 101']);
    expect(data.rows[0].xg).toBeCloseTo(0.2);
    expect(data.rows[1].xg).toBeNull();
    expect(formatTopShooterXg(data.rows[1].xg)).toBe('—');
    expect(data.rows[1].barPct).toBe(0);
    expect(data.maxXg).toBeCloseTo(0.2);
  });

  it('handles zero-shot selections and missing xG without NaN or Infinity', () => {
    const empty = buildTopShooters([]);
    expect(empty.rows).toEqual([]);
    expect(empty.totalShooters).toBe(0);
    expect(empty.totalAttempts).toBe(0);
    expect(empty.maxXg).toBe(0);

    const noXg = buildTopShooters([shot({ xg: null })]);
    expect(noXg.rows).toHaveLength(1);
    expect(noXg.rows[0].xg).toBeNull();
    expect(noXg.rows[0].barPct).toBe(0);
    expect(formatTopShooterXg(noXg.rows[0].xg)).toBe('—');
    expect(Number.isFinite(noXg.maxXg)).toBe(true);
  });

  it('formats xG values with two decimals', () => {
    expect(formatTopShooterXg(1.234)).toBe('1.23');
    expect(formatTopShooterXg(0)).toBe('0.00');
    expect(formatTopShooterXg(null)).toBe('—');
  });
});
