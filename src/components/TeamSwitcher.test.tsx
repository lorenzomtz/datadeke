import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../fixtures/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import { TEAM_STORAGE_KEY } from '../lib/teamSelection';
import type {
  LeagueIndex,
  ProviderMeta,
  ProviderSnapshot,
  ProviderTeamRecord,
} from '../types/data';
import TeamSwitcher from './TeamSwitcher';

const baseLeague = leagueJson as unknown as LeagueIndex;

const moneypuckMeta: ProviderMeta = {
  providerId: 'moneypuck',
  name: 'MoneyPuck',
  status: 'available',
  reason: null,
  modelVersion: 'money-model-1',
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

const pucknightlyMeta: ProviderMeta = {
  ...moneypuckMeta,
  providerId: 'pucknightly',
  name: 'Puck Nightly',
  modelVersion: 'nightly-model-2',
  attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
  href: 'providers/pucknightly.json',
};

const leagueWithProviders: LeagueIndex = {
  ...baseLeague,
  providers: [moneypuckMeta, pucknightlyMeta],
};

function teamRecord(
  meta: ProviderMeta,
  teamAbbrev: string,
  xgFor: number,
  xgAgainst: number,
): ProviderTeamRecord {
  return {
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    attribution: meta.attribution,
    teamAbbrev,
    xgFor,
    xgAgainst,
  };
}

function snapshotFor(meta: ProviderMeta, records: ProviderTeamRecord[]): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: baseLeague.season,
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    capabilities: meta.capabilities!,
    attribution: meta.attribution,
    teams: records,
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
  };
}

const snapshots = {
  moneypuck: snapshotFor(moneypuckMeta, [
    teamRecord(moneypuckMeta, 'EDM', 60, 40),
    teamRecord(moneypuckMeta, 'TOR', 45, 55),
  ]),
  pucknightly: snapshotFor(pucknightlyMeta, [teamRecord(pucknightlyMeta, 'EDM', 30, 70)]),
};

function createDataSource(): LeagueDataSource {
  return {
    loadLeague: vi.fn(async () => leagueWithProviders),
    loadProvider: vi.fn(async (meta: ProviderMeta) => snapshots[meta.providerId as keyof typeof snapshots]),
  };
}

function renderSwitcher(
  source: LeagueDataSource,
  activeModelId?: string | null,
): ReturnType<typeof render> {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <TeamProvider dataSource={source} activeModelId={activeModelId}>
        {children}
      </TeamProvider>
    );
  }
  return render(
    <Wrapper>
      <TeamSwitcher />
    </Wrapper>,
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

describe('TeamSwitcher', () => {
  it('shows the active team in a menu button and lists all 32 teams grouped by division', async () => {
    const source = createDataSource();
    renderSwitcher(source);

    const trigger = await screen.findByRole('button', {
      name: 'Team Anaheim Ducks 18-18-3 39 pts',
    });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.textContent).toContain('Team');
    expect(within(trigger).queryByRole('img')).toBeNull();
    const triggerLogo = trigger.querySelector('img');
    expect(triggerLogo?.getAttribute('alt')).toBe('');
    expect(triggerLogo?.getAttribute('aria-hidden')).toBe('true');

    fireEvent.click(trigger);
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('true'));

    const menu = screen.getByRole('menu', { name: 'Select a team' });
    expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(32);
    expect(within(menu).getByRole('group', { name: 'Eastern · Atlantic' })).toBeTruthy();
    expect(within(menu).getByRole('group', { name: 'Western · Pacific' })).toBeTruthy();

    await waitFor(() =>
      expect(
        within(menu).getByRole('menuitemradio', {
          name: /^Edmonton Oilers 27-8-4 58 pts xG 60%/,
        }),
      ).toBeTruthy(),
    );
    const oilersOption = within(menu).getByRole('menuitemradio', {
      name: /^Edmonton Oilers 27-8-4 58 pts xG 60%/,
    });
    expect(within(oilersOption).getByText('xG 60%')).toBeTruthy();
    expect(within(oilersOption).getByRole('img', { name: 'Edmonton Oilers logo' })).toBeTruthy();

    const mapleLeafs = within(menu).getByRole('menuitemradio', {
      name: /^Toronto Maple Leafs 12-21-6 30 pts xG 45%/,
    });
    expect(within(mapleLeafs).getByText('xG 45%')).toBeTruthy();

    expect(screen.getByRole('link', { name: 'xG data: MoneyPuck.com' })).toBeTruthy();
    expect(screen.getByText('model money-model-1')).toBeTruthy();
    expect(screen.getByText('synced 2026-12-22')).toBeTruthy();
    expect(screen.getByText(`League snapshot ${baseLeague.snapshotDate}`)).toBeTruthy();
    expect(screen.getByText('xG 60%')).toBeTruthy();
    expect(screen.getAllByText('xG —').length).toBeGreaterThan(0);
  });

  it('searches by full name, common name, and abbreviation and shows an empty state', async () => {
    const source = createDataSource();
    renderSwitcher(source);
    const trigger = await screen.findByRole('button', { name: /Team Anaheim Ducks/ });
    fireEvent.click(trigger);
    const search = await screen.findByRole('searchbox', { name: 'Search teams' });

    fireEvent.change(search, { target: { value: 'Edmonton Oilers' } });
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(1);
    expect(screen.getByRole('menuitemradio', { name: /^Edmonton Oilers/ })).toBeTruthy();

    fireEvent.change(search, { target: { value: 'Maple Leafs' } });
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(1);
    expect(screen.getByRole('menuitemradio', { name: /^Toronto Maple Leafs/ })).toBeTruthy();

    fireEvent.change(search, { target: { value: 'mtl' } });
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(1);
    expect(screen.getByRole('menuitemradio', { name: /^Montréal Canadiens|^Montreal Canadiens/i })).toBeTruthy();

    fireEvent.change(search, { target: { value: 'no such club' } });
    expect(screen.queryAllByRole('menuitemradio')).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toContain('No teams match');
  });

  it('selects a team with the mouse, updates context, persists it, and returns focus', async () => {
    const source = createDataSource();
    renderSwitcher(source);
    const trigger = await screen.findByRole('button', { name: /Team Anaheim Ducks/ });
    fireEvent.click(trigger);
    const oilers = await screen.findByRole('menuitemradio', { name: /^Edmonton Oilers/ });
    fireEvent.click(oilers);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Team Edmonton Oilers 27-8-4 58 pts' }),
      ).toBeTruthy(),
    );
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Team Edmonton Oilers 27-8-4 58 pts' }),
    );
    expect(new URLSearchParams(window.location.search).get('team')).toBe('EDM');
    expect(new URLSearchParams(window.location.search).get('model')).toBe('moneypuck');
    expect(window.localStorage.getItem(TEAM_STORAGE_KEY)).toBe('EDM');

    fireEvent.click(screen.getByRole('button', { name: 'Team Edmonton Oilers 27-8-4 58 pts' }));
    const selected = await screen.findByRole('menuitemradio', { name: /^Edmonton Oilers/ });
    expect(selected.getAttribute('aria-checked')).toBe('true');
  });

  it('supports arrow and Enter keyboard navigation, Escape, and focus return', async () => {
    const source = createDataSource();
    renderSwitcher(source);
    const trigger = await screen.findByRole('button', { name: /Team Anaheim Ducks/ });
    trigger.focus();

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    await waitFor(() => expect(screen.getByRole('menu')).toBeTruthy());
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('role')).toBe('menuitemradio'),
    );
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Boston Bruins/);

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Buffalo Sabres/);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Boston Bruins/);

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Team Buffalo Sabres 19-13-5 43 pts' }),
      ).toBeTruthy(),
    );
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Team Buffalo Sabres 19-13-5 43 pts' }),
    );

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    await waitFor(() => expect(screen.getByRole('menu')).toBeTruthy());
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Vegas Golden Knights/),
    );
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Team Buffalo Sabres 19-13-5 43 pts' }),
    );
  });

  it('moves from search to results and selects the first result with Enter', async () => {
    const source = createDataSource();
    renderSwitcher(source);
    const trigger = await screen.findByRole('button', { name: /Team Anaheim Ducks/ });
    fireEvent.click(trigger);
    const search = await screen.findByRole('searchbox', { name: 'Search teams' });
    fireEvent.change(search, { target: { value: 'Oilers' } });

    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Edmonton Oilers/);

    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Team Edmonton Oilers 27-8-4 58 pts' }),
      ).toBeTruthy(),
    );
  });

  it('closes when clicking outside and shows neutral xG badges when no active model is available', async () => {
    const source = createDataSource();
    renderSwitcher(source, null);
    const trigger = await screen.findByRole('button', { name: /Team Anaheim Ducks/ });
    fireEvent.click(trigger);
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByText('xG —')).toHaveLength(32);
    expect(screen.getByText(/xG share — · no active team-capable model/)).toBeTruthy();

    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('reports loading and failure states for active-model xG data', async () => {
    let rejectProvider!: (error: Error) => void;
    const pendingProvider = new Promise<ProviderSnapshot>((_, reject) => {
      rejectProvider = reject;
    });
    const source = createDataSource();
    source.loadProvider = vi.fn(async () => pendingProvider);
    renderSwitcher(source, 'moneypuck');
    const trigger = await screen.findByRole('button', { name: /Team Anaheim Ducks/ });
    fireEvent.click(trigger);
    await waitFor(() =>
      expect(screen.getByText(/Loading xG share from MoneyPuck/)).toBeTruthy(),
    );

    rejectProvider(new Error('provider file unavailable'));
    await waitFor(() =>
      expect(
        screen.getByText(/xG share — · could not load MoneyPuck \(provider file unavailable\)/),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(/no active team-capable model/)).toBeNull();
  });

  it('updates xG badges and attribution when the active model changes', async () => {
    const source = createDataSource();
    let model: string | null = 'moneypuck';
    function Wrapper() {
      return (
        <TeamProvider dataSource={source} activeModelId={model}>
          <TeamSwitcher />
        </TeamProvider>
      );
    }
    const view = render(<Wrapper />);
    const trigger = await screen.findByRole('button', { name: /Team Anaheim Ducks/ });
    fireEvent.click(trigger);
    await waitFor(() =>
      expect(screen.getByRole('menuitemradio', { name: /^Edmonton Oilers.*xG 60%/ })).toBeTruthy(),
    );
    expect(screen.getByRole('link', { name: 'xG data: MoneyPuck.com' })).toBeTruthy();

    model = 'pucknightly';
    view.rerender(<Wrapper />);
    await waitFor(() =>
      expect(screen.getByRole('menuitemradio', { name: /^Edmonton Oilers.*xG 30%/ })).toBeTruthy(),
    );
    expect(screen.getByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' })).toBeTruthy();
    expect(screen.getByRole('menuitemradio', { name: /^Toronto Maple Leafs.*xG —/ })).toBeTruthy();
  });
});
