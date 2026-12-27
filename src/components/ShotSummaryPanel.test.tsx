import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProviderValueMetadata, Shot } from '../types/data';
import ShotSummaryPanel, { type ShotSummaryPanelProps } from './ShotSummaryPanel';

const METADATA: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'shot-summary-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...METADATA,
    attribution: { ...METADATA.attribution },
    shotId: 1,
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'EDM',
    playerId: 101,
    period: 1,
    xg: 0.1,
    distanceFeet: 18,
    onGoal: true,
    goal: false,
    xCordAdjusted: 70,
    yCordAdjusted: 0,
    ...overrides,
  };
}

const SHOTS: Shot[] = [
  shot({ shotId: 1, goal: true, onGoal: true, xg: 0.4, distanceFeet: 10, xCordAdjusted: 80, yCordAdjusted: 0 }),
  shot({ shotId: 2, goal: false, onGoal: true, xg: 0.3, distanceFeet: 20, xCordAdjusted: 70, yCordAdjusted: 10 }),
  shot({ shotId: 3, goal: false, onGoal: false, xg: 0.1, distanceFeet: 40, xCordAdjusted: 60, yCordAdjusted: 20 }),
  shot({ shotId: 4, goal: false, onGoal: false, xg: 0.2, distanceFeet: 25, xCordAdjusted: 70, yCordAdjusted: 0 }),
];

function panelProps(
  overrides: Partial<ShotSummaryPanelProps> = {},
): ShotSummaryPanelProps {
  return {
    shots: SHOTS,
    metadata: METADATA,
    selection: {
      teamName: 'Anaheim Ducks',
      teamAbbrev: 'ANA',
      perspective: 'for',
      perspectiveLabel: 'For',
      situationLabel: '5-on-5',
      periodLabel: '1st',
    },
    ...overrides,
  };
}

function metricValue(grid: HTMLElement, label: string): string {
  const labelNode = within(grid).getByText(label);
  const item = labelNode.closest('.dd-stat-grid__item');
  const unavailable = item?.querySelector('.dd-stat-grid__unavailable');
  if (unavailable) {
    return unavailable.textContent?.trim() ?? '';
  }
  const value = item?.querySelector('dd');
  return value?.textContent?.trim() ?? '';
}

afterEach(() => {
  cleanup();
});

describe('ShotSummaryPanel', () => {
  it('renders the eight derived metrics with perspective, selection, and model labels', () => {
    render(<ShotSummaryPanel {...panelProps()} />);

    expect(
      screen.getByRole('heading', { level: 2, name: 'Shot summary' }),
    ).toBeTruthy();
    expect(screen.getByText('ANA · For').className).toContain('dd-chip');
    const grid = screen.getByLabelText('Shot summary metrics for Anaheim Ducks');
    expect(grid.tagName.toLowerCase()).toBe('dl');
    expect(screen.getByText('Anaheim Ducks · 5-on-5 · 1st')).toBeTruthy();

    expect(metricValue(grid, 'Attempts')).toBe('4');
    expect(metricValue(grid, 'Shots on goal')).toBe('2');
    expect(metricValue(grid, 'Goals')).toBe('1');
    expect(metricValue(grid, 'Expected goals')).toBe('1.00');
    expect(metricValue(grid, 'Goals − xG')).toBe('0.00');
    expect(metricValue(grid, 'Shooting %')).toBe('50.0%');
    expect(metricValue(grid, 'Average distance')).toBe('23.8 ft');
    expect(metricValue(grid, 'High-danger attempts')).toBe('3');

    expect(
      screen.getByText(
        'Metrics are derived by DataDeke from 4 attempts of active-model shot records (model shot-summary-model-1).',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Goals − xG = goals minus expected goals/i)).toBeTruthy();
    expect(screen.getByText(/Shooting % = goals divided by shots on goal/i)).toBeTruthy();
    expect(
      screen.getByText(/DataDeke high-danger rule: at or under 25 feet/i),
    ).toBeTruthy();
    expect(screen.getByText(/Expected goals = sum\(shot xg\)/i)).toBeTruthy();
    expect(screen.getByText(/Average distance = mean\(distanceFeet\)/i)).toBeTruthy();
    expect(screen.getByText('More metric definitions')).toBeTruthy();
  });

  it('labels the against perspective as OPP and includes the shooter selection', () => {
    const { rerender } = render(<ShotSummaryPanel {...panelProps()} />);
    rerender(
      <ShotSummaryPanel
        {...panelProps({
          selection: {
            teamName: 'Anaheim Ducks',
            teamAbbrev: 'ANA',
            perspective: 'against',
            perspectiveLabel: 'Against',
            situationLabel: 'Power play',
            periodLabel: '3rd',
            shooterLabel: 'Connor Opponent (EDM)',
          },
        })}
      />,
    );

    expect(screen.getByText('OPP · Against')).toBeTruthy();
    expect(
      screen.getByText(
        'Anaheim Ducks opponents · Power play · 3rd · Connor Opponent (EDM)',
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText('Shot summary metrics for Anaheim Ducks opponents'),
    ).toBeTruthy();
  });

  it('shows dashes and an empty-state note for a zero-attempt selection', () => {
    render(<ShotSummaryPanel {...panelProps({ shots: [] })} />);

    const grid = screen.getByLabelText('Shot summary metrics for Anaheim Ducks');
    expect(within(grid).getAllByText('—')).toHaveLength(8);
    expect(within(grid).queryByText('0')).toBeNull();
    const alert = screen.getByRole('status');
    expect(alert.textContent).toContain('No shot attempts match these filters');
    expect(alert.textContent).toContain('dashes');
    expect(
      screen.getByText(
        'Metrics are derived by DataDeke from active-model shot records (model shot-summary-model-1).',
      ),
    ).toBeTruthy();
  });

  it('shows a dash instead of NaN for shooting percentage when no shots reach the net', () => {
    render(
      <ShotSummaryPanel
        {...panelProps({
          shots: [
            shot({ shotId: 1, onGoal: false, goal: false, xg: 0.2 }),
            shot({ shotId: 2, onGoal: false, goal: false, xg: 0.3 }),
          ],
        })}
      />,
    );

    const grid = screen.getByLabelText('Shot summary metrics for Anaheim Ducks');
    expect(metricValue(grid, 'Attempts')).toBe('2');
    expect(metricValue(grid, 'Shots on goal')).toBe('0');
    expect(metricValue(grid, 'Shooting %')).toBe('—');
    expect(grid.textContent).not.toContain('NaN');
    const alert = screen.getByRole('status');
    expect(alert.textContent).toContain('Some metrics are unavailable');
    expect(alert.textContent).toMatch(
      /Shooting percentage unavailable: shots on goal is zero/i,
    );
  });

  it('relabels the active model version when metadata changes', () => {
    const { rerender } = render(<ShotSummaryPanel {...panelProps()} />);
    expect(screen.getByText(/model shot-summary-model-1/)).toBeTruthy();

    rerender(
      <ShotSummaryPanel
        {...panelProps({
          metadata: {
            ...METADATA,
            providerId: 'pucknightly',
            modelVersion: 'pucknightly-model-2',
            syncedAt: '2026-12-25T00:00:00.000Z',
            attribution: {
              text: 'Source: Puck Nightly (pucknightly.com)',
              url: 'https://pucknightly.com/',
            },
          },
        })}
      />,
    );

    expect(screen.getByText(/model pucknightly-model-2/)).toBeTruthy();
    expect(screen.queryByText(/model shot-summary-model-1/)).toBeNull();
  });

  it('keeps metrics that are available when another shot field is missing', () => {
    render(
      <ShotSummaryPanel
        {...panelProps({
          shots: [
            shot({ shotId: 1, xg: 0.3 }),
            shot({ shotId: 2, xg: undefined }),
          ],
        })}
      />,
    );

    const grid = screen.getByLabelText('Shot summary metrics for Anaheim Ducks');
    expect(metricValue(grid, 'Attempts')).toBe('2');
    expect(metricValue(grid, 'Expected goals')).toBe('—');
    expect(metricValue(grid, 'Goals − xG')).toBe('—');
    expect(metricValue(grid, 'Shots on goal')).toBe('2');
    const alert = screen.getByRole('status');
    expect(alert.textContent).toContain('Some metrics are unavailable');
    expect(alert.textContent).toMatch(/Expected goals unavailable: .*xg/i);
  });
});
