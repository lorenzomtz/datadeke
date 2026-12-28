import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PlayerRef, ProviderValueMetadata, Shot } from '../types/data';
import ShotLogPanel, { type ShotLogPanelProps } from './ShotLogPanel';

const METADATA: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'shot-log-model-1',
  syncedAt: '2026-12-24T18:41:12.226Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function player(
  playerId: number,
  name: string,
  teamAbbrev = 'ANA',
  positionCode = 'C',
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
    positionCode,
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
  };
}

const PLAYERS = [
  player(101, 'Alex Shooter', 'ANA', 'L'),
  player(201, 'Connor Opponent', 'EDM', 'D'),
];

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...METADATA,
    attribution: { ...METADATA.attribution },
    shotId: 1,
    gameId: 2026020021,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'EDM',
    playerId: 101,
    period: 3,
    timeSeconds: 3492,
    xg: 0.4,
    distanceFeet: 22.5,
    shotDistance: 22.5,
    onGoal: true,
    goal: true,
    outcome: 'goal',
    shotType: 'snap',
    situation: '5on4',
    emptyNet: false,
    ...overrides,
  };
}

function props(overrides: Partial<ShotLogPanelProps> = {}): ShotLogPanelProps {
  return {
    shots: [
      shot({ shotId: 1, xg: 0.4 }),
      shot({
        shotId: 2,
        playerId: 201,
        teamAbbrev: 'EDM',
        opponentTeamAbbrev: 'ANA',
        period: 4,
        timeSeconds: 3604,
        xg: 0.2,
        goal: false,
        onGoal: false,
        outcome: 'blocked',
        shotType: 'wrist',
        situation: '5on5',
        distanceFeet: 35,
        shotDistance: 35,
      }),
      shot({ shotId: 3, xg: 0.9, emptyNet: true }),
      shot({ shotId: 4, xg: 0.8, emptyNet: true }),
    ],
    players: PLAYERS,
    metadata: METADATA,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe('ShotLogPanel', () => {
  it('renders the ranked shot log table with all columns, values, result pills, and footnotes', () => {
    render(<ShotLogPanel {...props()} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Shot log' })).toBeTruthy();
    expect(screen.getByText('Top 2 of 2')).toBeTruthy();
    const table = screen.getByRole('table', {
      name: 'Shot log of the most dangerous filtered attempts',
    });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual([
      'Shooter',
      'Period',
      'Situation',
      'Shot type',
      'Distance (ft)',
      'xG',
      'Result',
    ]);

    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    const firstCells = within(rows[0]).getAllByRole('cell');
    expect(firstCells[0].textContent).toContain('Alex Shooter');
    expect(firstCells[0].textContent).toContain('ANA · L');
    expect(firstCells[1].textContent).toBe('3rd · 18:12');
    expect(firstCells[2].textContent).toBe('Power play');
    expect(firstCells[3].textContent).toBe('SNAP');
    expect(firstCells[4].textContent).toBe('22.5 ft');
    expect(firstCells[5].textContent).toBe('0.400');
    expect(firstCells[6].textContent).toBe('Goal');
    expect(firstCells[5].className).toContain('dd-table__cell--right');
    expect(firstCells[4].className).toContain('dd-table__cell--right');

    const secondCells = within(rows[1]).getAllByRole('cell');
    expect(secondCells[0].textContent).toContain('Connor Opponent');
    expect(secondCells[0].textContent).toContain('EDM · D');
    expect(secondCells[1].textContent).toBe('OT · 0:04');
    expect(secondCells[5].textContent).toBe('0.200');
    expect(secondCells[6].textContent).toBe('Blocked');

    expect(
      screen.getByText('2 empty-net attempts excluded from the ranking.'),
    ).toBeTruthy();
    const source = document.querySelector('.shot-log__source');
    expect(source?.textContent).toContain('xG data: MoneyPuck.com');
    expect(source?.textContent).toContain('model shot-log-model-1');
    expect(source?.textContent).toContain('synced 2026-12-24');

    expect(firstCells[2].getAttribute('data-priority')).toBe('secondary');
    expect(firstCells[3].getAttribute('data-priority')).toBe('secondary');
    expect(firstCells[4].getAttribute('data-priority')).toBe('secondary');
    expect(firstCells[0].getAttribute('data-priority')).toBe('primary');
    expect(firstCells[1].getAttribute('data-priority')).toBe('primary');
    expect(firstCells[5].getAttribute('data-priority')).toBe('primary');
    expect(firstCells[6].getAttribute('data-priority')).toBe('primary');
  });

  it('shows empty-net attempts only and omits exclusion wording when no other attempts exist', () => {
    render(
      <ShotLogPanel
        {...props({
          shots: [
            shot({ shotId: 1, xg: 0.4, emptyNet: true }),
            shot({ shotId: 2, xg: 0.2, emptyNet: true }),
          ],
        })}
      />,
    );

    expect(screen.getByText('Top 2 of 2')).toBeTruthy();
    expect(screen.queryByText(/empty-net/i)).toBeNull();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(2);
  });

  it('shows an empty state when no attempts match', () => {
    render(<ShotLogPanel {...props({ shots: [] })} />);

    expect(screen.getByText('Top 0 of 0')).toBeTruthy();
    expect(screen.getByText('No shot attempts to rank')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(document.body.textContent).not.toContain('NaN');
    expect(document.body.textContent).not.toContain('Infinity');
  });

  it('shows unavailable xg as an em dash and keeps results labelled', () => {
    render(
      <ShotLogPanel
        {...props({
          shots: [
            shot({ shotId: 1, xg: null, outcome: 'shot-on-goal', goal: false, onGoal: true }),
            shot({ shotId: 2, xg: 0.2, outcome: 'miss', goal: false, onGoal: false }),
          ],
        })}
      />,
    );
    const cells = within(screen.getByRole('table'))
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell'));
    expect(cells[0][5].textContent).toBe('0.200');
    expect(cells[0][6].textContent).toBe('Missed');
    expect(cells[1][5].textContent).toBe('—');
    expect(cells[1][6].textContent).toBe('On goal');
  });
});
