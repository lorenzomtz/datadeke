import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type { LeagueIndex, ProviderMeta, ProviderSnapshot } from '../types/data';
import CapabilityGate from './CapabilityGate';

const baseLeague = leagueJson as unknown as LeagueIndex;

const moneypuckMeta: ProviderMeta = {
  providerId: 'moneypuck',
  name: 'MoneyPuck',
  status: 'available',
  reason: null,
  modelVersion: 'money-model-3',
  syncedAt: '2026-12-22T12:00:00.000Z',
  capabilities: {
    shotLevel: true,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: true,
  },
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
  href: 'providers/moneypuck.json',
};

const naturalStatTrickMeta: ProviderMeta = {
  providerId: 'naturalstattrick',
  name: 'Natural Stat Trick',
  status: 'available',
  reason: null,
  modelVersion: 'nst-model-2',
  syncedAt: '2026-12-21T12:00:00.000Z',
  capabilities: {
    shotLevel: false,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: false,
  },
  attribution: {
    text: 'Natural Stat Trick (naturalstattrick.com)',
    url: 'https://www.naturalstattrick.com/',
  },
  href: 'providers/naturalstattrick.json',
};

const leagueWithProviders: LeagueIndex = {
  ...baseLeague,
  providers: [moneypuckMeta, naturalStatTrickMeta],
};

function snapshotFor(meta: ProviderMeta): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: baseLeague.season,
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    capabilities: { ...meta.capabilities! },
    attribution: { ...meta.attribution },
    teams: [],
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
  };
}

function createSource(overrides: Partial<LeagueDataSource> = {}): LeagueDataSource {
  return {
    loadLeague: vi.fn(async () => leagueWithProviders),
    loadProvider: vi.fn(async (meta: ProviderMeta) => snapshotFor(meta)),
    ...overrides,
  };
}

function Wrapper({
  source,
  children,
}: {
  source: LeagueDataSource;
  children: ReactNode;
}): ReactNode {
  return <TeamProvider dataSource={source}>{children}</TeamProvider>;
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/shot-lab');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CapabilityGate', () => {
  it('renders children when the active model supports the capability', async () => {
    const source = createSource();
    render(
      <Wrapper source={source}>
        <CapabilityGate capability="shotLevel">
          <p>Shot-level workspace</p>
        </CapabilityGate>
      </Wrapper>,
    );

    expect(await screen.findByText('Shot-level workspace')).toBeTruthy();
  });

  it('shows an unavailable state naming the missing capability and switches to a supported model', async () => {
    window.history.replaceState(null, '', '/?team=ANA&model=naturalstattrick#/shot-lab');
    const source = createSource();
    render(
      <Wrapper source={source}>
        <CapabilityGate capability="shotLevel">
          <p>Shot-level workspace</p>
        </CapabilityGate>
      </Wrapper>,
    );

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Shot-level xG unavailable'),
    );
    const warning = screen.getByRole('status');
    expect(warning.textContent).toContain('Natural Stat Trick');
    expect(warning.textContent).toContain('shot-level xG');
    expect(screen.queryByText('Shot-level workspace')).toBeNull();

    const switcher = screen.getByRole('group', { name: 'Switch to a shot-level model' });
    expect(switcher.textContent).toContain('Switch to a shot-level model');
    const switchButton = screen.getByRole('button', { name: 'MoneyPuck' });
    fireEvent.click(switchButton);

    await waitFor(() => expect(screen.getByText('Shot-level workspace')).toBeTruthy());
    expect(new URLSearchParams(window.location.search).get('model')).toBe('moneypuck');
    expect(window.localStorage.getItem('datadeke:active-model')).toBe('moneypuck');
  });

  it('shows error and retry states when the active model snapshot fails', async () => {
    const loadProvider = vi.fn(async () => {
      throw new Error('Provider snapshot payload is malformed.');
    });
    window.history.replaceState(null, '', '/?team=ANA&model=moneypuck#/shot-lab');
    render(
      <Wrapper source={createSource({ loadProvider })}>
        <CapabilityGate capability="shotLevel">
          <p>Shot-level workspace</p>
        </CapabilityGate>
      </Wrapper>,
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/malformed/i);
    const retry = screen.getByRole('button', { name: 'Retry model data' });
    fireEvent.click(retry);
    await waitFor(() => expect(loadProvider.mock.calls.length).toBeGreaterThan(1));
  });

  it('shows an unavailable state when no model is active', async () => {
    const source = createSource({
      loadLeague: vi.fn(async () => ({ ...leagueWithProviders, providers: [] })),
    });
    render(
      <Wrapper source={source}>
        <CapabilityGate capability="shotLevel">
          <p>Shot-level workspace</p>
        </CapabilityGate>
      </Wrapper>,
    );

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toMatch(/Shot-level xG unavailable/i),
    );
    expect(screen.getByRole('status').textContent).toMatch(/No active model/i);
    expect(screen.queryByText('Shot-level workspace')).toBeNull();
  });
});
