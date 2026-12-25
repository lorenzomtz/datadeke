import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SHOT_MAP_MAX_MARKER_RADIUS,
  SHOT_MAP_MIN_MARKER_RADIUS,
  SHOT_MAP_TOOLTIP_EDGE,
  SHOT_MAP_UNKNOWN_XG_RADIUS,
} from '../lib/shotMap';
import type {
  PlayerRef,
  ProviderValueMetadata,
  Shot,
} from '../types/data';
import ShotMapPanel, { type ShotMapPanelProps } from './ShotMap';

const METADATA: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'shot-map-model-1',
  syncedAt: '2026-12-24T18:41:12.226Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function player(playerId: number, name: string, teamAbbrev = 'ANA'): PlayerRef {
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

const PLAYERS = [
  player(101, 'Cutter Gauthier'),
  player(102, 'Leo Carlsson'),
  player(103, 'Troy Terry'),
];

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...METADATA,
    attribution: { ...METADATA.attribution },
    shotId: 1,
    gameId: 2026020021,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'VGK',
    playerId: 101,
    period: 1,
    timeSeconds: 263,
    xg: 0.5,
    distanceFeet: 18,
    shotDistance: 18.4,
    onGoal: true,
    goal: true,
    outcome: 'goal',
    shotType: 'WRIST',
    situation: '5on5',
    emptyNet: false,
    xCordAdjusted: 80,
    yCordAdjusted: -5,
    ...overrides,
  };
}

const SHOTS: Shot[] = [
  shot(),
  shot({
    shotId: 2,
    playerId: 102,
    xg: 0.125,
    goal: false,
    outcome: 'shot-on-goal',
    shotType: 'SNAP',
    situation: '5on4',
    period: 2,
    timeSeconds: 1202,
    xCordAdjusted: 75,
    yCordAdjusted: 8,
  }),
  shot({
    shotId: 3,
    playerId: 103,
    xg: 0.02,
    goal: false,
    onGoal: false,
    outcome: 'miss',
    shotType: null,
    distanceFeet: undefined,
    shotDistance: undefined,
    period: 4,
    timeSeconds: 3604,
    xCordAdjusted: 62,
    yCordAdjusted: -12,
  }),
  shot({
    shotId: 4,
    playerId: undefined,
    xg: null,
    goal: false,
    onGoal: false,
    outcome: 'blocked',
    xCordAdjusted: 70,
    yCordAdjusted: 2,
  }),
  shot({
    shotId: 5,
    xg: 0.3,
    xCordAdjusted: undefined,
    yCordAdjusted: undefined,
    xCord: undefined,
    yCord: undefined,
  }),
];

function renderShotMap(overrides: Partial<ShotMapPanelProps> = {}) {
  const props: ShotMapPanelProps = {
    shots: SHOTS,
    teamName: 'Anaheim Ducks',
    perspectiveLabel: 'For',
    metadata: METADATA,
    players: PLAYERS,
    gameDates: new Map([[2026020021, '2026-10-02']]),
    datesStatus: 'ready',
    ...overrides,
  };
  return render(<ShotMapPanel {...props} />);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ShotMapPanel', () => {
  it('renders the offensive-zone rink, outcome markers, legend, and source note', () => {
    const { container } = renderShotMap();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Interactive shot map' }),
    ).toBeTruthy();
    const rink = screen.getByRole('img', {
      name: 'Offensive-zone shot map rink for Anaheim Ducks · For',
    });
    expect(rink.getAttribute('viewBox')).toBe('0 -42.5 100 85');
    expect(rink.querySelector('.shot-map__boards')).not.toBeNull();
    expect(rink.querySelector('.shot-map__center-line')).not.toBeNull();
    expect(rink.querySelector('.shot-map__blue-line')).not.toBeNull();
    expect(rink.querySelector('.shot-map__goal-line')).not.toBeNull();
    expect(rink.querySelectorAll('.shot-map__faceoff-circle')).toHaveLength(2);
    expect(rink.querySelectorAll('.shot-map__faceoff-dot')).toHaveLength(2);
    expect(rink.querySelectorAll('.shot-map__hash-mark')).toHaveLength(8);
    expect(rink.querySelector('.shot-map__crease')).not.toBeNull();
    expect(rink.querySelector('.shot-map__net')).not.toBeNull();
    expect(rink.querySelectorAll('.shot-map__trapezoid')).toHaveLength(2);
    expect(rink.querySelector('.shot-map__attack-arrow')).not.toBeNull();
    expect(rink.querySelector('.shot-map__attack-label')?.textContent).toBe('Attack');
    expect(rink.querySelector('.shot-map__markers')?.getAttribute('clip-path')).toContain(
      'url(',
    );

    const markers = Array.from(
      container.querySelectorAll<SVGElement>('.shot-map__markers .shot-map__marker'),
    );
    expect(markers).toHaveLength(4);
    const byShot = new Map(markers.map((marker) => [marker.dataset.shotId, marker]));
    expect(byShot.get('1')?.dataset.outcome).toBe('goal');
    expect(byShot.get('1')?.dataset.xg).toBe('0.5');
    expect(byShot.get('2')?.dataset.outcome).toBe('shot-on-goal');
    expect(byShot.get('3')?.dataset.outcome).toBe('miss');
    expect(byShot.get('4')?.dataset.outcome).toBe('blocked');
    expect(byShot.get('4')?.dataset.xg).toBe('unavailable');

    const goalCircle = byShot.get('1')!.querySelector<SVGCircleElement>(
      '.shot-map__marker-shape',
    );
    const missCircle = byShot.get('3')!.querySelector<SVGCircleElement>(
      '.shot-map__marker-shape',
    );
    expect(Number(goalCircle?.getAttribute('r'))).toBeCloseTo(SHOT_MAP_MAX_MARKER_RADIUS);
    expect(Number(missCircle?.getAttribute('r'))).toBeGreaterThanOrEqual(
      SHOT_MAP_MIN_MARKER_RADIUS,
    );
    const blockedShape = byShot.get('4')!.querySelector<SVGPathElement>(
      '.shot-map__marker-shape',
    );
    expect(blockedShape?.tagName.toLowerCase()).toBe('path');
    expect(blockedShape?.dataset.radius).toBe(String(SHOT_MAP_UNKNOWN_XG_RADIUS));

    const legend = screen.getByLabelText('Shot map legend');
    expect(legend.textContent).toContain('Goal');
    expect(legend.textContent).toContain('Shot on goal');
    expect(legend.textContent).toContain('Missed');
    expect(legend.textContent).toContain('Blocked');
    expect(legend.textContent).toContain('Size = xG');

    expect(container.textContent).toContain(
      '4 of 5 filtered attempts have valid rink coordinates.',
    );
    expect(container.textContent).toContain(
      '1 filtered attempt lacked valid rink coordinates and cannot be plotted.',
    );
    expect(container.textContent).toContain(
      'Attempts missing active-model xG use a fixed-size marker and never invent xG.',
    );
    expect(container.textContent).toContain('xG data: MoneyPuck.com');
    expect(container.textContent).toContain('model shot-map-model-1');
    expect(container.textContent).toContain('synced 2026-12-24');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows clean loading, error, empty, and unavailable states', () => {
    const retry = vi.fn();
    const { rerender } = renderShotMap({ datesStatus: 'loading' });
    expect(screen.getByText('Loading shot map')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();

    rerender(
      <ShotMapPanel
        shots={SHOTS}
        teamName="Anaheim Ducks"
        perspectiveLabel="For"
        metadata={METADATA}
        players={PLAYERS}
        gameDates={null}
        datesStatus="error"
        datesError="Official game dates could not be loaded."
        onRetryDates={retry}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('Shot map unavailable');
    expect(screen.getByText('Official game dates could not be loaded.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry shot map' }));
    expect(retry).toHaveBeenCalledTimes(1);

    rerender(
      <ShotMapPanel
        shots={[]}
        teamName="Anaheim Ducks"
        perspectiveLabel="For"
        metadata={METADATA}
        players={PLAYERS}
        gameDates={null}
        datesStatus="ready"
      />,
    );
    expect(screen.getByText('No shots match these filters')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();

    rerender(
      <ShotMapPanel
        shots={[shot({ xCordAdjusted: undefined, yCordAdjusted: undefined, xCord: undefined, yCord: undefined })]}
        teamName="Anaheim Ducks"
        perspectiveLabel="For"
        metadata={METADATA}
        players={PLAYERS}
        gameDates={null}
        datesStatus="ready"
      />,
    );
    expect(screen.getByText('Shot map unavailable')).toBeTruthy();
    expect(
      screen.getByText('None of the 1 filtered attempt has valid rink coordinates.'),
    ).toBeTruthy();
  });

  it('inspects markers with keyboard focus, tooltip details, live summary, and Escape', async () => {
    renderShotMap();
    const surface = screen.getByRole('group', {
      name: 'Inspect shot map for Anaheim Ducks',
    });
    expect(surface.getAttribute('tabindex')).toBe('0');
    const instructionsId = surface.getAttribute('aria-describedby');
    expect(instructionsId).toBeTruthy();
    expect(document.getElementById(instructionsId!)?.textContent).toContain(
      'Hover, tap, or focus the rink',
    );

    fireEvent.focus(surface);
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.tagName.toLowerCase()).toBe('div');
    expect(tooltip.textContent).toContain('Cutter Gauthier · ANA');
    expect(tooltip.textContent).toContain('Period / time');
    expect(tooltip.textContent).toContain('1st · 4:23 elapsed');
    expect(tooltip.textContent).toContain('Situation');
    expect(tooltip.textContent).toContain('5-on-5');
    expect(tooltip.textContent).toContain('Shot type');
    expect(tooltip.textContent).toContain('WRIST');
    expect(tooltip.textContent).toContain('Distance');
    expect(tooltip.textContent).toContain('18.0 ft');
    expect(tooltip.textContent).toContain('xG');
    expect(tooltip.textContent).toContain('0.500');
    expect(tooltip.textContent).toContain('Goal');
    expect(tooltip.textContent).toContain('Oct 2, 2026');
    expect(tooltip.textContent).toContain('xG data: MoneyPuck.com');
    const tooltipElement = tooltip.parentElement as HTMLElement;
    const selection = () => document.querySelector('.shot-map__selection');
    expect(tooltipElement.getAttribute('data-placement')).toMatch(/^(left|right|inside)$/);
    expect(selection()?.textContent).toContain('Cutter Gauthier (ANA)');
    expect(selection()?.textContent).toContain('xG 0.500');
    const left = Number.parseFloat(tooltipElement.style.left);
    const top = Number.parseFloat(tooltipElement.style.top);
    const width = Number.parseFloat(tooltipElement.style.width);
    expect(left).toBeGreaterThanOrEqual(SHOT_MAP_TOOLTIP_EDGE);
    expect(top).toBeGreaterThanOrEqual(SHOT_MAP_TOOLTIP_EDGE);
    expect(left + width).toBeLessThanOrEqual(720 - SHOT_MAP_TOOLTIP_EDGE);

    fireEvent.keyDown(surface, { key: 'ArrowLeft' });
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('0.125'));
    expect(screen.getByRole('tooltip').textContent).toContain('Leo Carlsson · ANA');
    expect(screen.getByRole('tooltip').textContent).toContain('2nd · 0:02 elapsed');
    expect(screen.getByRole('tooltip').textContent).toContain('Power play');
    expect(screen.getByRole('tooltip').textContent).toContain('Shot on goal');

    fireEvent.keyDown(surface, { key: 'Home' });
    await waitFor(() =>
      expect(screen.getByRole('tooltip').textContent).toContain('Unknown shooter · ANA'),
    );
    expect(screen.getByRole('tooltip').textContent).toContain('Blocked');
    expect(screen.getByRole('tooltip').textContent).toContain('Unavailable');
    expect(screen.getByRole('tooltip').textContent).toContain('xGUnavailable');
    expect(selection()?.textContent).toContain('xG unavailable');

    fireEvent.keyDown(surface, { key: 'End' });
    await waitFor(() =>
      expect(screen.getByRole('tooltip').textContent).toContain('Cutter Gauthier · ANA'),
    );

    fireEvent.keyDown(surface, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(selection()?.textContent).not.toContain('Cutter Gauthier (ANA)');
    expect(selection()?.textContent).toContain('No shot selected.');
  });

  it('does not select a marker when the first click or tap is on empty ice', () => {
    renderShotMap();
    const surface = screen.getByRole('group', {
      name: 'Inspect shot map for Anaheim Ducks',
    });
    const rect = {
      left: 0,
      top: 0,
      width: 1000,
      height: 850,
      right: 1000,
      bottom: 850,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect);

    fireEvent.pointerDown(surface, { clientX: 400, clientY: 200, pointerType: 'mouse' });
    fireEvent.focus(surface);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(document.querySelector('.shot-map__selection')?.textContent).toContain(
      'No shot selected.',
    );

    fireEvent.keyDown(surface, { key: 'ArrowLeft' });
    expect(screen.getByRole('tooltip').textContent).toContain('Cutter Gauthier · ANA');
  });

  it('does not double-prefix attribution that already starts with Source', () => {
    const puckMeta: ProviderValueMetadata = {
      ...METADATA,
      providerId: 'pucknightly',
      attribution: {
        text: 'Source: Puck Nightly (pucknightly.com)',
        url: 'https://pucknightly.com/',
      },
    };
    const { container } = renderShotMap({ metadata: puckMeta });
    expect(container.textContent).toContain('Source: Puck Nightly (pucknightly.com)');
    expect(container.textContent).not.toContain('Source: Source:');
    fireEvent.focus(
      screen.getByRole('group', { name: 'Inspect shot map for Anaheim Ducks' }),
    );
    expect(screen.getByRole('tooltip').textContent).toContain(
      'Source: Puck Nightly (pucknightly.com)',
    );
    expect(screen.getByRole('tooltip').textContent).not.toContain('Source: Source:');
  });

  it('selects markers on pointer hover and clears the tooltip on pointer leave', () => {
    renderShotMap();
    const surface = screen.getByRole('group', {
      name: 'Inspect shot map for Anaheim Ducks',
    });
    const rect = {
      left: 0,
      top: 0,
      width: 1000,
      height: 850,
      right: 1000,
      bottom: 850,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect);

    // Goal marker at rink (80, -5): client (800, 375).
    fireEvent.pointerMove(surface, { clientX: 800, clientY: 375, pointerType: 'mouse' });
    let tooltip = screen.getByRole('tooltip');
    expect(tooltip.textContent).toContain('Cutter Gauthier · ANA');
    expect(tooltip.textContent).toContain('Goal');

    // Leo Carlsson's shot-on-goal at rink (75, 8): client (750, 505).
    fireEvent.pointerMove(surface, { clientX: 750, clientY: 505, pointerType: 'mouse' });
    tooltip = screen.getByRole('tooltip');
    expect(tooltip.textContent).toContain('Leo Carlsson · ANA');
    expect(tooltip.textContent).toContain('Shot on goal');

    // Empty ice clears the tooltip.
    fireEvent.pointerMove(surface, { clientX: 400, clientY: 200, pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.pointerMove(surface, { clientX: 800, clientY: 375, pointerType: 'mouse' });
    expect(screen.getByRole('tooltip').textContent).toContain('Cutter Gauthier');
    fireEvent.pointerLeave(surface, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.pointerDown(surface, { clientX: 700, clientY: 445, pointerType: 'touch' });
    expect(screen.getByRole('tooltip').textContent).toContain('Blocked');
  });

  it('clears the active marker when the filtered data changes', async () => {
    const { rerender } = renderShotMap();
    const surface = screen.getByRole('group', {
      name: 'Inspect shot map for Anaheim Ducks',
    });
    fireEvent.focus(surface);
    await screen.findByRole('tooltip');
    expect(screen.getByRole('tooltip').textContent).toContain('Cutter Gauthier');

    rerender(
      <ShotMapPanel
        shots={[SHOTS[1]]}
        teamName="Anaheim Ducks"
        perspectiveLabel="For"
        metadata={METADATA}
        players={PLAYERS}
        gameDates={new Map([[2026020021, '2026-10-02']])}
        datesStatus="ready"
      />,
    );
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(
      within(screen.getByLabelText('Shot map legend')).queryByText('Goal'),
    ).not.toBeNull();
    expect(screen.queryByText(/Cutter Gauthier \(ANA\)/)).toBeNull();
    expect(document.querySelector('.shot-map__selection')?.textContent).toContain(
      'No shot selected.',
    );
  });
});
