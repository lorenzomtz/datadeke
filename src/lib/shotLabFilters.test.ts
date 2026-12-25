import { describe, expect, it } from 'vitest';
import type { PlayerRef, Shot } from '../types/data';
import {
  ALL_SHOOTERS,
  SHOT_LAB_DEFAULT_FILTERS,
  buildShotLabShooterOptions,
  filterShotLabShooterOptions,
  filterShotLabShots,
  formatShotLabAttemptCount,
  isDefaultShotLabFilters,
  shotLabShooterKey,
  type ShotLabFilters,
} from './shotLabFilters';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'shot-lab-model-1',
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
    situation: '5on5',
    emptyNet: false,
    onGoal: true,
    goal: false,
    ...overrides,
  };
}

function player(
  playerId: number,
  name: string,
  teamAbbrev: string,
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
  };
}

function filters(overrides: Partial<ShotLabFilters> = {}): ShotLabFilters {
  return { ...SHOT_LAB_DEFAULT_FILTERS, ...overrides };
}

const SHOTS: Shot[] = [
  shot({ shotId: 1, teamAbbrev: 'ANA', opponentTeamAbbrev: 'EDM', playerId: 101, situation: '5on5', period: 1, xg: 0.4, goal: true }),
  shot({ shotId: 2, teamAbbrev: 'ANA', opponentTeamAbbrev: 'EDM', playerId: 101, situation: '5on5', period: 2, xg: 0.3 }),
  shot({ shotId: 3, teamAbbrev: 'ANA', opponentTeamAbbrev: 'EDM', playerId: 102, situation: '5on4', period: 3, xg: 0.2 }),
  shot({ shotId: 4, teamAbbrev: 'ANA', opponentTeamAbbrev: 'EDM', playerId: 102, situation: '4on5', period: 4, xg: 0.1, emptyNet: true }),
  shot({ shotId: 5, teamAbbrev: 'ANA', opponentTeamAbbrev: 'EDM', playerId: undefined, situation: 'other', period: 4, xg: 0.05, emptyNet: true }),
  shot({ shotId: 6, teamAbbrev: 'EDM', opponentTeamAbbrev: 'ANA', playerId: 201, situation: '5on5', period: 2, xg: 0.25 }),
  shot({ shotId: 7, teamAbbrev: 'EDM', opponentTeamAbbrev: 'ANA', playerId: 201, situation: '5on4', period: 3, xg: 0.15 }),
  shot({ shotId: 8, teamAbbrev: 'VGK', opponentTeamAbbrev: 'ANA', playerId: 202, situation: 'other', period: 4, xg: 0.2, emptyNet: true }),
  shot({ shotId: 9, teamAbbrev: 'EDM', opponentTeamAbbrev: 'VGK', playerId: 201, situation: '5on5', period: 1, xg: 0.5 }),
];

describe('shot-lab filters', () => {
  it('starts at the documented defaults and detects non-default state', () => {
    expect(SHOT_LAB_DEFAULT_FILTERS).toEqual({
      perspective: 'for',
      situation: 'all',
      period: 'all',
      shooter: ALL_SHOOTERS,
      viewMode: 'both',
    });
    expect(isDefaultShotLabFilters(SHOT_LAB_DEFAULT_FILTERS)).toBe(true);
    expect(isDefaultShotLabFilters(filters({ perspective: 'against' }))).toBe(false);
    expect(isDefaultShotLabFilters(filters({ situation: '5on5' }))).toBe(false);
    expect(isDefaultShotLabFilters(filters({ period: 'ot' }))).toBe(false);
    expect(isDefaultShotLabFilters(filters({ shooter: 'player:101:ANA' }))).toBe(false);
    expect(isDefaultShotLabFilters(filters({ viewMode: 'xgHeat' }))).toBe(false);
  });

  it('filters For and Against perspectives against the selected team', () => {
    const forShots = filterShotLabShots(SHOTS, 'ANA', filters({ perspective: 'for' }));
    expect(forShots.map((entry) => entry.shotId)).toEqual([1, 2, 3, 4, 5]);

    const againstShots = filterShotLabShots(SHOTS, 'ANA', filters({ perspective: 'against' }));
    expect(againstShots.map((entry) => entry.shotId)).toEqual([6, 7, 8]);
  });

  it('filters situations including other and empty-net states under All', () => {
    const all = filterShotLabShots(SHOTS, 'ANA', filters());
    expect(all.some((entry) => entry.emptyNet === true && entry.situation === 'other')).toBe(true);

    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ situation: '5on5' })).map(
        (entry) => entry.shotId,
      ),
    ).toEqual([1, 2]);
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ situation: 'powerPlay' })).map(
        (entry) => entry.shotId,
      ),
    ).toEqual([3]);
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ situation: 'shorthanded' })).map(
        (entry) => entry.shotId,
      ),
    ).toEqual([4]);
  });

  it('filters periods including overtime', () => {
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ period: '1' })).map((entry) => entry.shotId),
    ).toEqual([1]);
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ period: '2' })).map((entry) => entry.shotId),
    ).toEqual([2]);
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ period: '3' })).map((entry) => entry.shotId),
    ).toEqual([3]);
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ period: 'ot' })).map((entry) => entry.shotId),
    ).toEqual([4, 5]);
  });

  it('filters shooters by stable player-and-team key including unknown shooters', () => {
    expect(shotLabShooterKey(SHOTS[0])).toBe('player:101:ANA');
    expect(shotLabShooterKey(SHOTS[4])).toBe('unknown:ANA');
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ shooter: 'player:101:ANA' })).map(
        (entry) => entry.shotId,
      ),
    ).toEqual([1, 2]);
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ shooter: 'unknown:ANA' })).map(
        (entry) => entry.shotId,
      ),
    ).toEqual([5]);
    expect(
      filterShotLabShots(SHOTS, 'ANA', filters({ perspective: 'against', shooter: 'player:201:EDM' })).map(
        (entry) => entry.shotId,
      ),
    ).toEqual([6, 7]);
  });

  it('builds shooter options for the chosen perspective sorted by attempts', () => {
    const players = [
      player(101, 'Alex Shooter', 'ANA'),
      player(102, 'Second Shooter', 'ANA'),
      player(201, ' Connor Opponent ', 'EDM'),
      player(202, 'Vegas Shooter', 'VGK'),
    ];

    const forOptions = buildShotLabShooterOptions(SHOTS, 'ANA', 'for', players);
    expect(forOptions.map((option) => [option.key, option.label, option.attempts])).toEqual([
      ['player:101:ANA', 'Alex Shooter (ANA)', 2],
      ['player:102:ANA', 'Second Shooter (ANA)', 2],
      ['unknown:ANA', 'Unknown shooter (ANA)', 1],
    ]);
    expect(forOptions[0].xg).toBeCloseTo(0.7);
    expect(forOptions[1].xg).toBeCloseTo(0.3);

    const againstOptions = buildShotLabShooterOptions(SHOTS, 'ANA', 'against', players);
    expect(againstOptions.map((option) => [option.key, option.label, option.attempts])).toEqual([
      ['player:201:EDM', 'Connor Opponent (EDM)', 2],
      ['player:202:VGK', 'Vegas Shooter (VGK)', 1],
    ]);
  });

  it('keeps same-name or traded players separated by player ID and team', () => {
    const players = [
      player(201, 'Same Name', 'EDM'),
      player(202, 'Same Name', 'VGK'),
    ];
    const shots = [
      shot({ shotId: 1, teamAbbrev: 'EDM', opponentTeamAbbrev: 'ANA', playerId: 201 }),
      shot({ shotId: 2, teamAbbrev: 'VGK', opponentTeamAbbrev: 'ANA', playerId: 202 }),
      shot({ shotId: 3, teamAbbrev: 'EDM', opponentTeamAbbrev: 'ANA', playerId: 201 }),
    ];
    const options = buildShotLabShooterOptions(shots, 'ANA', 'against', players);
    expect(options.map((option) => option.key)).toEqual([
      'player:201:EDM',
      'player:202:VGK',
    ]);
    expect(options.map((option) => option.label)).toEqual([
      'Same Name (EDM)',
      'Same Name (VGK)',
    ]);
  });

  it('builds opponent shooter options across every other team for all 32 selected teams', () => {
    const teams = [
      'ANA', 'BOS', 'BUF', 'CAR', 'CBJ', 'CGY', 'CHI', 'COL',
      'DAL', 'DET', 'EDM', 'FLA', 'LAK', 'MIN', 'MTL', 'NJD',
      'NSH', 'NYI', 'NYR', 'OTT', 'PHI', 'PIT', 'SEA', 'SJS',
      'STL', 'TBL', 'TOR', 'UTA', 'VAN', 'VGK', 'WPG', 'WSH',
    ];
    for (const [teamIndex, selectedTeam] of teams.entries()) {
      const opponents = teams.filter((team) => team !== selectedTeam);
      const shots = opponents.map((teamAbbrev, index) =>
        shot({
          shotId: teamIndex * 100 + index + 1,
          teamAbbrev,
          opponentTeamAbbrev: selectedTeam,
          playerId: 1000 + index,
        }),
      );
      const options = buildShotLabShooterOptions(shots, selectedTeam, 'against', null);
      expect(options, selectedTeam).toHaveLength(31);
      expect(new Set(options.map((option) => option.teamAbbrev)), selectedTeam).toEqual(
        new Set(opponents),
      );
      expect(
        options.find((option) => option.teamAbbrev === opponents[0])?.label,
        selectedTeam,
      ).toBe(`Player 1000 (${opponents[0]})`);
    }
  });

  it('filters shooter options by name, team, or player id', () => {
    const options = buildShotLabShooterOptions(SHOTS, 'ANA', 'for', [
      player(101, 'Alex Shooter', 'ANA'),
      player(102, 'Second Shooter', 'ANA'),
    ]);
    expect(
      filterShotLabShooterOptions(options, 'alex').map((option) => option.key),
    ).toEqual(['player:101:ANA']);
    expect(
      filterShotLabShooterOptions(options, 'ANA').map((option) => option.key),
    ).toEqual(['player:101:ANA', 'player:102:ANA', 'unknown:ANA']);
    expect(
      filterShotLabShooterOptions(options, '102').map((option) => option.key),
    ).toEqual(['player:102:ANA']);
    expect(filterShotLabShooterOptions(options, '   ')).toEqual(options);
    expect(filterShotLabShooterOptions(options, 'goalie')).toEqual([]);
  });

  it('formats attempt counts with singular and plural labels', () => {
    expect(formatShotLabAttemptCount(0)).toBe('0 attempts');
    expect(formatShotLabAttemptCount(1)).toBe('1 attempt');
    expect(formatShotLabAttemptCount(1624)).toBe('1,624 attempts');
  });
});
