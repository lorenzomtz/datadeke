import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import { ACTIVE_MODEL_STORAGE_KEY } from '../lib/modelSelection';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  ProviderMeta,
  ProviderSnapshot,
  ProviderTeamRecord,
} from '../types/data';
import ModelAttributionChip from './ModelAttributionChip';
import ModelSelector, { ModelSelectionList } from './ModelSelector';

const baseLeague = leagueJson as unknown as LeagueIndex;

const capabilitiesByProvider = {
  moneypuck: {
    shotLevel: true,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: true,
  },
  naturalstattrick: {
    shotLevel: false,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: false,
  },
  onice: {
    shotLevel: false,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: false,
  },
  pucknightly: {
    shotLevel: true,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: true,
  },
} as const;

const moneypuckMeta: ProviderMeta = {
  providerId: 'moneypuck',
  name: 'MoneyPuck',
  status: 'available',
  reason: null,
  modelVersion: 'money-model-3',
  syncedAt: '2026-12-22T12:00:00.000Z',
  capabilities: { ...capabilitiesByProvider.moneypuck },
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
  capabilities: { ...capabilitiesByProvider.naturalstattrick },
  attribution: {
    text: 'Natural Stat Trick (naturalstattrick.com)',
    url: 'https://www.naturalstattrick.com/',
  },
  tableContext: {
    tableType: 'aggregate-tables',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
    settings: { sit: 'all', rate: 'n' },
    tables: {
      team: { tableType: 'Team Season Totals' },
      skater: { tableType: 'Player Season Totals (Individual)' },
      goalie: { tableType: 'Player Season Totals (Goalies)' },
      gameLog: { tableType: 'Team Game Log' },
    },
  },
  href: 'providers/naturalstattrick.json',
};

const oniceMeta: ProviderMeta = {
  providerId: 'onice',
  name: 'onice.dev',
  status: 'unavailable',
  reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
  modelVersion: null,
  syncedAt: null,
  capabilities: null,
  attribution: { text: 'Data: onice.dev', url: 'https://onice.dev/' },
  href: null,
};

const leagueWithProviders: LeagueIndex = {
  ...baseLeague,
  providers: [moneypuckMeta, naturalStatTrickMeta, oniceMeta],
};

function teamRecord(meta: ProviderMeta, xgFor: number, xgAgainst: number): ProviderTeamRecord {
  return {
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    attribution: { ...meta.attribution },
    teamAbbrev: 'EDM',
    xgFor,
    xgAgainst,
  };
}

function snapshotFor(meta: ProviderMeta, record: ProviderTeamRecord): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: baseLeague.season,
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    capabilities: { ...meta.capabilities! },
    attribution: { ...meta.attribution },
    teams: [record],
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
  };
}

function createDataSource(overrides: Partial<LeagueDataSource> = {}): LeagueDataSource {
  return {
    loadLeague: vi.fn(async () => leagueWithProviders),
    loadProvider: vi.fn(async (meta: ProviderMeta) => {
      if (meta.providerId === 'naturalstattrick') {
        return snapshotFor(meta, teamRecord(meta, 30, 70));
      }
      return snapshotFor(meta, teamRecord(meta, 60, 40));
    }),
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
  window.history.replaceState(null, '', '/?team=ANA#/overview');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ModelSelector', () => {
  it('shows the active model, opens an accessible menu with metadata and capabilities, and switches persisted models', async () => {
    const source = createDataSource();
    render(
      <Wrapper source={source}>
        <ModelSelector />
        <ModelAttributionChip />
      </Wrapper>,
    );

    const trigger = await screen.findByRole('button', { name: /Model: MoneyPuck/ });
    expect(trigger.textContent).toContain('MoneyPuck');
    expect(trigger.textContent).toContain('money-model-3');
    expect(document.querySelector('[data-slot="model-selector"]')).toBeTruthy();

    const attribution = document.querySelector('[data-slot="model-attribution"]');
    expect(attribution?.textContent).toContain('Model: MoneyPuck');
    expect(attribution?.textContent).toContain('money-model-3');
    expect(attribution?.textContent).toContain('synced Dec 22');
    expect(screen.getByRole('link', { name: 'xG data: MoneyPuck.com' }).getAttribute('href')).toBe(
      'https://moneypuck.com/',
    );
    expect(
      screen.getAllByRole('link', { name: /Model Hub/ })[0].getAttribute('href'),
    ).toBe('#/models');

    fireEvent.click(trigger);
    const menu = await screen.findByRole('menu', { name: 'Select active model' });
    const options = within(menu).getAllByRole('menuitemradio');
    expect(options).toHaveLength(4);

    const activeOption = within(menu).getByRole('menuitemradio', { name: /MoneyPuck/ });
    expect(activeOption.getAttribute('aria-checked')).toBe('true');
    expect(activeOption.textContent).toContain('Enabled');
    expect(activeOption.textContent).toContain('Public download');
    expect(activeOption.textContent).toContain('synced Dec 22');
    expect(activeOption.textContent).toContain('Shot-level xG');

    const nstOption = within(menu).getByRole('menuitemradio', { name: /Natural Stat Trick/ });
    expect(nstOption.textContent).toContain('Configured');
    expect(nstOption.textContent).toContain('Free key');
    expect(nstOption.textContent).toContain('synced Dec 21');

    const oniceOption = within(menu).getByRole('menuitemradio', { name: /onice\.dev/ });
    expect(oniceOption.getAttribute('aria-disabled')).toBe('true');
    expect(oniceOption.textContent).toContain('Unconfigured');
    expect(oniceOption.textContent).toContain('Missing ONICE_API_KEY');

    const disabledOption = within(menu).getByRole('menuitemradio', { name: /Puck Nightly/ });
    expect(disabledOption.getAttribute('aria-disabled')).toBe('true');
    expect(disabledOption.textContent).toContain('Disabled');
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(disabledOption);

    fireEvent.click(oniceOption);
    expect(new URLSearchParams(window.location.search).get('model')).toBe('moneypuck');

    fireEvent.click(nstOption);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Model: Natural Stat Trick/ })).toBeTruthy(),
    );
    expect(new URLSearchParams(window.location.search).get('model')).toBe('naturalstattrick');
    expect(new URLSearchParams(window.location.search).get('team')).toBe('ANA');
    expect(window.localStorage.getItem(ACTIVE_MODEL_STORAGE_KEY)).toBe('naturalstattrick');
    await waitFor(() =>
      expect(document.querySelector('[data-slot="model-attribution"]')?.textContent).toContain(
        'nst-model-2',
      ),
    );
    expect(
      screen.getByRole('link', { name: 'Natural Stat Trick (naturalstattrick.com)' }),
    ).toBeTruthy();
    const tableContext = document.querySelector('[data-slot="model-table-context"]');
    expect(tableContext?.textContent).toContain('Team Season Totals');
    expect(tableContext?.textContent).toContain('sit=all');
  });

  it('shows loading and provider validation error states cleanly with retry', async () => {
    let rejectProvider!: (error: Error) => void;
    const pending = new Promise<ProviderSnapshot>((_, reject) => {
      rejectProvider = reject;
    });
    const source = createDataSource({
      loadProvider: vi.fn(async () => pending),
    });
    render(
      <Wrapper source={source}>
        <ModelSelector />
        <ModelAttributionChip />
      </Wrapper>,
    );

    const loadingTrigger = await screen.findByRole('button', { name: /MoneyPuck/ });
    await waitFor(() =>
      expect(loadingTrigger.getAttribute('aria-busy')).toBe('true'),
    );
    await waitFor(() =>
      expect(document.querySelector('[data-slot="model-attribution"]')?.textContent).toMatch(
        /loading/i,
      ),
    );

    rejectProvider(new Error('Provider snapshot payload is malformed.'));
    await waitFor(() =>
      expect(screen.getByText(/Provider snapshot payload is malformed/)).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole('button', { name: /MoneyPuck/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/malformed/i);
    expect(within(alert).getByRole('button', { name: 'Retry model data' })).toBeTruthy();
  });

  it('supports inline radio selection for the Model Hub section', async () => {
    const source = createDataSource();
    render(
      <Wrapper source={source}>
        <ModelSelectionList />
      </Wrapper>,
    );

    const group = await screen.findByRole('group', { name: 'Active model' });
    await waitFor(() =>
      expect((within(group).getByRole('radio', { name: /MoneyPuck/ }) as HTMLInputElement).checked).toBe(
        true,
      ),
    );
    const onice = within(group).getByRole('radio', { name: /onice\.dev/ }) as HTMLInputElement;
    expect(onice.disabled).toBe(true);
    expect(within(group).getByText('Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).')).toBeTruthy();

    fireEvent.click(within(group).getByRole('radio', { name: /Natural Stat Trick/ }));
    await waitFor(() =>
      expect(
        (within(group).getByRole('radio', { name: /Natural Stat Trick/ }) as HTMLInputElement)
          .checked,
      ).toBe(true),
    );
    expect(new URLSearchParams(window.location.search).get('model')).toBe('naturalstattrick');
  });
});
