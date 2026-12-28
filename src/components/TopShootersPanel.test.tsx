import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PlayerRef, ProviderValueMetadata, Shot } from '../types/data';
import TopShootersPanel, {
  type TopShootersPanelProps,
} from './TopShootersPanel';

const METADATA: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'top-shooters-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function player(
  playerId: number,
  name: string,
  teamAbbrev: string,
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

const PLAYERS: PlayerRef[] = [
  player(101, 'Alex Shooter', 'ANA', {
    positionCode: 'C',
    headshotUrl: 'https://assets.nhle.com/mugs/101.png',
  }),
  player(102, 'Blake Shooter', 'ANA', { positionCode: 'D' }),
  player(201, 'Connor Opponent', 'EDM', { positionCode: 'C' }),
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
    period: 1,
    timeSeconds: 120,
    xg: 0.25,
    distanceFeet: 18,
    onGoal: true,
    goal: false,
    shotType: 'WRIST',
    situation: '5on5',
    emptyNet: false,
    xCordAdjusted: 70,
    yCordAdjusted: 0,
    ...overrides,
  };
}

const FOR_SHOTS: Shot[] = [
  shot({ shotId: 1, playerId: 101, xg: 0.4, goal: true }),
  shot({ shotId: 2, playerId: 101, xg: 0.2 }),
  shot({ shotId: 3, playerId: 102, xg: 0.3, goal: true }),
];

function props(overrides: Partial<TopShootersPanelProps> = {}): TopShootersPanelProps {
  return {
    shots: FOR_SHOTS,
    players: PLAYERS,
    perspective: 'for',
    perspectiveLabel: 'For',
    selectedTeamName: 'Anaheim Ducks',
    selectedTeamAbbrev: 'ANA',
    metadata: METADATA,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe('TopShootersPanel', () => {
  it('renders the ranked shooter rows with identity, stats, scaled bars, accent, and source', () => {
    render(<TopShootersPanel {...props()} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Top shooters' })).toBeTruthy();
    expect(screen.getByText('For · ANA')).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Top shooters by expected goals' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);

    const first = rows[0];
    expect(within(first).getByText('1')).toBeTruthy();
    expect(within(first).getByRole('img', { name: 'Alex Shooter' }).tagName).toBe('IMG');
    expect(within(first).getByText('Alex Shooter')).toBeTruthy();
    expect(first.textContent).toContain('ANA · C');
    expect(first.textContent).toContain('2 attempts');
    expect(first.textContent).toContain('1 goal');
    expect(within(first).getByText('0.60 xG')).toBeTruthy();
    const firstBar = first.querySelector('.top-shooter__bar-fill') as HTMLElement;
    expect(firstBar.className).toContain('top-shooter__bar-fill--for');
    expect(firstBar.style.width).toBe('100%');

    const second = rows[1];
    expect(within(second).getByText('2')).toBeTruthy();
    expect(within(second).getByRole('img', { name: 'Blake Shooter' }).textContent).toBe('BS');
    expect(second.textContent).toContain('ANA · D');
    expect(second.textContent).toContain('1 attempt');
    expect(second.textContent).toContain('1 goal');
    expect(within(second).getByText('0.30 xG')).toBeTruthy();
    const secondBar = second.querySelector('.top-shooter__bar-fill') as HTMLElement;
    expect(Number.parseFloat(secondBar.style.width)).toBeCloseTo(50, 1);

    expect(screen.getByText(/model top-shooters-model-1/)).toBeTruthy();
    expect(screen.getByText(/synced 2026-12-24/)).toBeTruthy();
  });

  it('shows opponent teams and the against chip and accent', () => {
    render(
      <TopShootersPanel
        {...props({
          shots: [
            shot({
              teamAbbrev: 'EDM',
              opponentTeamAbbrev: 'ANA',
              playerId: 201,
              xg: 0.4,
            }),
          ],
          perspective: 'against',
          perspectiveLabel: 'Against',
        })}
      />,
    );

    expect(screen.getByText('Against · OPP')).toBeTruthy();
    const row = within(
      screen.getByRole('list', { name: 'Top shooters by expected goals' }),
    ).getAllByRole('listitem')[0];
    expect(row.textContent).toContain('Connor Opponent');
    expect(row.textContent).toContain('EDM · C');
    expect(row.querySelector('.top-shooter__bar-fill')?.className).toContain(
      'top-shooter__bar-fill--against',
    );
  });

  it('shows a clear empty message when no shooters match', () => {
    render(<TopShootersPanel {...props({ shots: [] })} />);

    expect(screen.getByText('No shooters match these filters')).toBeTruthy();
    expect(
      screen.queryByRole('list', { name: 'Top shooters by expected goals' }),
    ).toBeNull();
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('renders an image avatar and falls back to initials when an image fails', () => {
    render(<TopShootersPanel {...props()} />);
    const image = screen.getByRole('img', { name: 'Alex Shooter' });
    expect(image.tagName).toBe('IMG');
    fireEvent.error(image);
    expect(screen.getByRole('img', { name: 'Alex Shooter' }).textContent).toBe('AS');
  });
});
