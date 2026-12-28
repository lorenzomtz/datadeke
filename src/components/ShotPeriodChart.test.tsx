import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderValueMetadata, Shot } from '../types/data';
import ShotPeriodChart, {
  SHOT_PERIOD_MAX_GOAL_PIPS,
} from './ShotPeriodChart';

const METADATA: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'shot-period-model-1',
  syncedAt: '2026-12-24T18:41:12.226Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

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

const SHOTS: Shot[] = [
  shot({ shotId: 1, period: 1, xg: 0.4, goal: true }),
  shot({ shotId: 2, period: 1, xg: 0.15 }),
  shot({ shotId: 3, period: 2, xg: 0.2, goal: true }),
  shot({ shotId: 4, period: 3, xg: 0.3 }),
];

function props(overrides: Partial<ComponentProps<typeof ShotPeriodChart>> = {}) {
  return {
    shots: SHOTS,
    perspective: 'for' as const,
    perspectiveLabel: 'For',
    teamName: 'Anaheim Ducks',
    periodFilter: 'all' as const,
    metadata: METADATA,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ShotPeriodChart', () => {
  it('renders the period xG column chart with value labels, goal pips, legend, and source', async () => {
    render(<ShotPeriodChart {...props()} />);

    expect(
      screen.getByRole('heading', { level: 2, name: 'Expected goals by period' }),
    ).toBeTruthy();
    const figure = screen.getByRole('figure');
    expect(figure.getAttribute('data-perspective')).toBe('for');
    expect(
      screen.getByLabelText('Expected goals by period legend').textContent,
    ).toContain('xG');
    expect(
      screen.getByLabelText('Expected goals by period legend').textContent,
    ).toContain('goals');

    const chart = await screen.findByRole('img', {
      name: 'Expected goals by period for Anaheim Ducks · For',
    });
    expect(chart.getAttribute('aria-description')).toContain(
      'xG data: MoneyPuck.com · model shot-period-model-1',
    );
    expect(chart.textContent).toContain('1st');
    expect(chart.textContent).toContain('2nd');
    expect(chart.textContent).toContain('3rd');
    expect(chart.textContent).not.toContain('OT');

    const barGroup = chart.querySelector('.period-chart__bar');
    expect(barGroup?.getAttribute('fill')).toBe('var(--dd-perspective-for)');
    expect(chart.querySelectorAll('.period-chart__bar rect')).toHaveLength(3);
    const values = Array.from(chart.querySelectorAll('.period-chart__value text')).map(
      (node) => node.textContent,
    );
    expect(values).toEqual(['0.55', '0.20', '0.30']);
    const pipGroup = chart.querySelector('.period-chart__goal-pip');
    expect(pipGroup?.getAttribute('fill')).toBe('var(--dd-perspective-for)');
    expect(chart.querySelectorAll('.period-chart__goal-pip circle')).toHaveLength(2);

    expect(screen.getByText(/model shot-period-model-1/)).toBeTruthy();
    expect(screen.getByText(/synced 2026-12-24/)).toBeTruthy();
  });

  it('uses the against accent and includes OT only when overtime data exists', async () => {
    const { rerender } = render(
      <ShotPeriodChart {...props({ perspective: 'against', perspectiveLabel: 'Against' })} />,
    );
    const againstChart = await screen.findByRole('img', {
      name: 'Expected goals by period for Anaheim Ducks · Against',
    });
    expect(
      againstChart.querySelector('.period-chart__bar')?.getAttribute('fill'),
    ).toBe('var(--dd-perspective-against)');
    expect(againstChart.textContent).not.toContain('OT');

    rerender(
      <ShotPeriodChart
        {...props({
          shots: [...SHOTS, shot({ shotId: 5, period: 4, xg: 0.5 })],
        })}
      />,
    );
    const overtimeChart = await screen.findByRole('img', {
      name: 'Expected goals by period for Anaheim Ducks · For',
    });
    expect(overtimeChart.textContent).toContain('OT');
    expect(overtimeChart.querySelector('.period-chart__bar')?.getAttribute('fill')).toBe(
      'var(--dd-perspective-for)',
    );
  });

  it('shows an empty state for a zero-attempt selection without NaN or Infinity', () => {
    render(<ShotPeriodChart {...props({ shots: [] })} />);

    expect(screen.getByText('No period xG for these filters')).toBeTruthy();
    expect(
      screen.queryByRole('img', { name: /Expected goals by period for/ }),
    ).toBeNull();
    expect(document.body.textContent).not.toContain('NaN');
    expect(document.body.textContent).not.toContain('Infinity');
  });

  it('bounds goal pips and shows an overflow count for high-scoring periods', async () => {
    const shots = Array.from({ length: 9 }, (_, index) =>
      shot({ shotId: index + 1, period: 1, xg: 0.1, goal: true }),
    );
    render(<ShotPeriodChart {...props({ shots })} />);

    const chart = await screen.findByRole('img', {
      name: 'Expected goals by period for Anaheim Ducks · For',
    });
    expect(chart.querySelectorAll('.period-chart__goal-pip circle')).toHaveLength(
      SHOT_PERIOD_MAX_GOAL_PIPS,
    );
    expect(chart.querySelector('.period-chart__goal-overflow')?.textContent).toBe('+4');
    expect(chart.textContent).not.toContain('NaN');
  });

  it('keeps the period filter OT context visible in the chart labels', async () => {
    render(
      <ShotPeriodChart
        {...props({
          shots: [shot({ shotId: 1, period: 4, xg: 0.5, goal: true })],
          periodFilter: 'ot',
        })}
      />,
    );

    const chart = await screen.findByRole('img', {
      name: 'Expected goals by period for Anaheim Ducks · For',
    });
    const values = Array.from(chart.querySelectorAll('.period-chart__value text')).map(
      (node) => node.textContent,
    );
    expect(values).toEqual(['—', '—', '—', '0.50']);
    expect(chart.querySelectorAll('.period-chart__goal-pip circle')).toHaveLength(1);
    expect(within(chart).queryByText('NaN')).toBeNull();
  });

  it('attaches ResizeObserver again when returning from an empty selection', async () => {
    let callback: ResizeObserverCallback | null = null;
    const observe = vi.fn();
    const disconnect = vi.fn();
    class ResizeObserverMock {
      constructor(next: ResizeObserverCallback) {
        callback = next;
      }
      observe() {
        observe();
      }
      unobserve() {}
      disconnect() {
        disconnect();
      }
    }
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);

    try {
      const { rerender, unmount } = render(
        <ShotPeriodChart {...props({ shots: [] })} />,
      );
      expect(screen.getByText('No period xG for these filters')).toBeTruthy();
      expect(callback).toBeNull();

      rerender(<ShotPeriodChart {...props()} />);
      const chart = await screen.findByRole('img', {
        name: 'Expected goals by period for Anaheim Ducks · For',
      });
      await waitFor(() => expect(chart.getAttribute('width')).toBe('360'));
      expect(observe).toHaveBeenCalled();
      expect(callback).not.toBeNull();
      unmount();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      globalThis.ResizeObserver = original;
    }
  });

  it('redraws to the measured container width via ResizeObserver', async () => {
    let callback: ResizeObserverCallback | null = null;
    const disconnect = vi.fn();
    class ResizeObserverMock {
      constructor(next: ResizeObserverCallback) {
        callback = next;
      }
      observe() {}
      unobserve() {}
      disconnect() {
        disconnect();
      }
    }
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
    const widthSpy = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockReturnValue(720);

    try {
      const { unmount } = render(<ShotPeriodChart {...props()} />);
      const initialChart = await screen.findByRole('img', {
        name: 'Expected goals by period for Anaheim Ducks · For',
      });
      expect(initialChart.getAttribute('width')).toBe('720');
      expect(callback).not.toBeNull();

      widthSpy.mockReturnValue(360);
      act(() => {
        callback?.(
          [
            {
              target: document.querySelector('.period-chart__plot')!,
              contentRect: { width: 360 } as DOMRectReadOnly,
            } as ResizeObserverEntry,
          ],
          {} as ResizeObserver,
        );
      });
      const resized = await screen.findByRole('img', {
        name: 'Expected goals by period for Anaheim Ducks · For',
      });
      expect(resized.getAttribute('width')).toBe('360');
      unmount();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      globalThis.ResizeObserver = original;
    }
  });
});
