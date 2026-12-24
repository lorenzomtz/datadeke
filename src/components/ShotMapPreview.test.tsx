import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  PlayerIndex,
  ProviderMeta,
  ProviderSnapshot,
  Shot,
} from '../types/data';
import ShotMapPreview from './ShotMapPreview';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'shot-map-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};
const CAPABILITIES = {
  shotLevel: true,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
};

function moneyPuckMeta(overrides: Partial<ProviderMeta> = {}): ProviderMeta {
  const base = league.providers.find((provider) => provider.providerId === 'moneypuck');
  if (!base) {
    throw new Error('MoneyPuck metadata missing');
  }
  return {
    ...base,
    capabilities: { ...CAPABILITIES },
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    ...overrides,
  };
}

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    playerId: 101,
    xg: 0.4,
    distanceFeet: 10,
    goal: true,
    xCordAdjusted: 80,
    yCordAdjusted: 0,
    ...overrides,
  };
}

function fixtures() {
  const snapshot: ProviderSnapshot = {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: { ...CAPABILITIES },
    attribution: { ...META.attribution },
    teams: [],
    games: [],
    skaters: [],
    goalies: [],
    shots: [
      shot({ xCordAdjusted: 80, yCordAdjusted: 0, xg: 0.4, goal: true, distanceFeet: 10 }),
      shot({ xCordAdjusted: 80.5, yCordAdjusted: 0.5, xg: 0.3, goal: false, distanceFeet: 15 }),
      shot({
        playerId: 102,
        xCordAdjusted: 80,
        yCordAdjusted: 0,
        xg: 0.2,
        goal: false,
        distanceFeet: 25,
      }),
      shot({
        playerId: 102,
        xCordAdjusted: 40,
        yCordAdjusted: -10,
        xg: 0.1,
        goal: false,
        distanceFeet: 40,
      }),
      shot({
        playerId: 102,
        xCord: 70,
        yCord: -5,
        xCordAdjusted: undefined,
        yCordAdjusted: undefined,
        xg: 0.2,
        goal: false,
        distanceFeet: 20,
      }),
      shot({ xCordAdjusted: 15, xg: 0.9 }),
    ],
  };
  const playerIndex: PlayerIndex = {
    schemaVersion: 1,
    season: league.season,
    generatedAt: META.syncedAt,
    snapshotDate: league.snapshotDate,
    count: 2,
    players: [
      {
        playerId: 101,
        name: 'Alex Shooter',
        initials: 'AS',
        teamAbbrev: 'ANA',
        sweaterNumber: 10,
        positionCode: 'C',
        positionGroup: 'forward',
        headshotUrl: null,
        active: true,
        href: 'players/101.json',
      },
      {
        playerId: 102,
        name: 'Second Shooter',
        initials: 'SS',
        teamAbbrev: 'ANA',
        sweaterNumber: 11,
        positionCode: 'L',
        positionGroup: 'forward',
        headshotUrl: null,
        active: true,
        href: 'players/102.json',
      },
    ],
  };
  return { snapshot, playerIndex };
}

function dataSource(options: {
  meta?: ProviderMeta;
  snapshot?: ProviderSnapshot;
  playerIndex?: PlayerIndex;
} = {}): LeagueDataSource {
  const base = fixtures();
  const meta = options.meta ?? moneyPuckMeta();
  return {
    loadLeague: async () => ({
      ...league,
      providers: [meta, ...league.providers.filter((provider) => provider.providerId !== 'moneypuck')],
    }),
    loadProvider: async () => options.snapshot ?? base.snapshot,
    loadPlayerIndex: async () => options.playerIndex ?? base.playerIndex,
  };
}

function renderPreview(source: LeagueDataSource) {
  return render(
    <TeamProvider dataSource={source} activeModelId="moneypuck">
      <ShotMapPreview />
    </TeamProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/overview');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ShotMapPreview', () => {
  it('renders the offensive-zone rink, hex bins, legend, stats, tooltip, and Shot Lab CTA', async () => {
    renderPreview(dataSource());

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Shot-map xG density preview' }),
    ).toBeTruthy();
    const rink = await screen.findByRole('img', {
      name: 'Offensive-zone shot xG density rink for Anaheim Ducks',
    });
    expect(rink).toBeTruthy();
    expect(rink.querySelector('.shot-map__boards')?.getAttribute('d')).toContain(
      'A28,28,0,0,1,100,-14.5',
    );
    expect(rink.querySelector('.shot-map__blue-line')).not.toBeNull();
    expect(rink.querySelector('.shot-map__crease')?.getAttribute('d')).toBe(
      'M89,-4L84.5,-4A6,6,0,0,0,84.5,4L89,4Z',
    );
    expect(rink.querySelector('.shot-map__net')).not.toBeNull();
    expect(rink.querySelectorAll('.shot-map__trapezoid')).toHaveLength(2);
    const bins = rink.querySelectorAll('.shot-map__bin');
    expect(bins.length).toBeGreaterThan(0);
    const binFills = Array.from(bins).map((bin) => bin.getAttribute('style') ?? '');
    expect(binFills.every((fill) => fill.includes('--dd-heat-'))).toBe(true);
    expect(binFills.some((fill) => fill.includes('--dd-heat-low'))).toBe(true);
    expect(binFills.some((fill) => fill.includes('--dd-heat-high'))).toBe(true);
    const binOpacities = Array.from(bins).map((bin) =>
      Number(bin.getAttribute('fill-opacity')),
    );
    expect(binOpacities.every((opacity) => opacity >= 0.15 && opacity <= 0.95)).toBe(true);
    expect(Math.max(...binOpacities) - Math.min(...binOpacities)).toBeGreaterThan(0.5);

    expect(screen.getByText('Low xG')).toBeTruthy();
    expect(screen.getByText('High xG')).toBeTruthy();
    const legendRamp = document.querySelector('.shot-map__legend-ramp');
    const legendStyle = legendRamp?.getAttribute('style') ?? '';
    expect(legendStyle).toContain('--dd-heat-low');
    expect(legendStyle).toContain('--dd-heat-mid');
    expect(legendStyle).toContain('--dd-heat-high');
    expect(screen.getByText(/0–.* xG per bin/)).toBeTruthy();
    const stats = screen.getByLabelText('Shot-map summary statistics');
    expect(within(stats).getByText('Attempts')).toBeTruthy();
    expect(within(stats).getByText('5')).toBeTruthy();
    expect(within(stats).getByText('Mapped goals')).toBeTruthy();
    expect(within(stats).getByText('Expected goals')).toBeTruthy();
    expect(within(stats).getByText('1.2')).toBeTruthy();
    expect(within(stats).getByText('Avg shot distance')).toBeTruthy();
    expect(within(stats).getByText('22.0 ft')).toBeTruthy();
    expect(within(stats).getByText('High-danger xG share (<25 ft, ±45°)')).toBeTruthy();
    expect(within(stats).getByText('75%')).toBeTruthy();

    const shotLab = screen.getByRole('link', { name: 'Open Shot Lab' });
    expect(shotLab.getAttribute('href')).toBe('#/shot-lab');
    expect(screen.getAllByRole('link', { name: 'xG data: MoneyPuck.com' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/model shot-map-model-1 · synced 2026-12-24/).length).toBeGreaterThan(0);

    const surface = screen.getByRole('group', {
      name: 'Inspect shot-map xG bins for Anaheim Ducks',
    });
    expect(surface.getAttribute('tabindex')).toBe('0');
    fireEvent.focus(surface);
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toMatch(/Shot bin/);
    expect(tooltip.textContent).toContain('Leading shooter');
    expect(tooltip.textContent).toContain('xG sum');
    fireEvent.keyDown(surface, { key: 'ArrowLeft' });
    await screen.findByRole('tooltip');
    fireEvent.keyDown(surface, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows unavailable without a Shot Lab CTA when a shot-level model has no mapped shots', async () => {
    const base = fixtures();
    renderPreview(dataSource({ snapshot: { ...base.snapshot, shots: [] } }));

    expect(
      await screen.findByText('No shot attempt records are available for ANA.'),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open Shot Lab' })).toBeNull();
  });

  it('shows a capability notice with a shot-level model switch when aggregate-only', async () => {
    const meta = moneyPuckMeta({ capabilities: { ...CAPABILITIES, shotLevel: false } });
    const puckMeta = moneyPuckMeta({
      providerId: 'pucknightly',
      name: 'Puck Nightly',
      modelVersion: 'nightly-1',
      attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
      href: 'providers/pucknightly.json',
    });
    const base = fixtures();
    const snapshot = {
      ...base.snapshot,
      capabilities: { ...CAPABILITIES, shotLevel: false },
      shots: [],
    };
    const source = dataSource({ meta, snapshot });
    source.loadLeague = async () => ({
      ...league,
      providers: [meta, puckMeta],
    });
    renderPreview(source);

    expect(await screen.findByText(/does not publish the shotLevel Capability/i)).toBeTruthy();
    const switchGroup = screen.getByRole('group', { name: 'Switch to a shot-level model' });
    expect(within(switchGroup).getByRole('button', { name: 'Puck Nightly' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: /Offensive-zone shot xG density rink/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open Shot Lab' })).toBeNull();
  });
});
