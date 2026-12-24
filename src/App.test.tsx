import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../public/data/league.json';
import packageJson from '../package.json';
import App from './App';

function navigateTo(hash: string): void {
  window.history.replaceState(null, '', hash);
  window.dispatchEvent(new Event('hashchange'));
}

describe('App shell and routing', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    window.scrollTo = vi.fn();
    document.head.innerHTML = '';
    document.title = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => leagueJson,
      })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders the shell chrome and normalizes the initial route to Overview', async () => {
    render(<App />);

    await waitFor(() => expect(window.location.hash).toBe('#/overview'));

    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });
    const overviewLink = within(primaryNav).getByRole('link', { name: /Overview/ });
    expect(overviewLink.getAttribute('href')).toBe('#/overview');
    expect(overviewLink.getAttribute('aria-current')).toBe('page');

    expect(
      (await screen.findByRole('heading', { level: 1, name: 'Anaheim Ducks' })).textContent,
    ).toBe('Anaheim Ducks');
    expect(document.querySelector('[data-slot="team-switcher"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="model-selector"]')).not.toBeNull();
    await waitFor(() =>
      expect(screen.getByText(`Snapshot · ${leagueJson.snapshotDate}`)).toBeTruthy(),
    );
    expect(document.title).toBe('Overview · DataDeke');

    const teamButton = await screen.findByRole('button', {
      name: 'Team: Anaheim Ducks, 18-18-3, 39 pts',
    });
    expect(teamButton.textContent).toContain('Team');
    expect(teamButton.textContent).toContain('Anaheim Ducks');
    const modelSlot = document.querySelector('[data-slot="model-selector"]');
    expect(modelSlot?.textContent).toContain('MoneyPuck');

    const sidebar = screen.getByLabelText('Workspace sidebar');
    await waitFor(() => expect(sidebar.textContent).toContain('League snapshot loaded'));
    expect(sidebar.textContent).toContain('All 32 teams');
    expect(sidebar.textContent).toContain('1344 games');
    expect(sidebar.textContent).toContain('934 players');
    expect(sidebar.textContent).toContain(leagueJson.snapshotDate);
    expect(sidebar.textContent).toContain('4 public models');
    expect(sidebar.textContent).toContain(`v${packageJson.version}`);
  });

  it.each([
    ['#/overview', 'Overview · DataDeke', 'Overview', /Anaheim Ducks/],
    ['#/shot-lab', 'Shot Lab · DataDeke', 'Shot Lab', /^Shot Lab$/],
    ['#/players', 'Players · DataDeke', 'Players', /^Players$/],
    ['#/standings', 'Standings · DataDeke', 'Standings', /^Standings$/],
    ['#/models', 'Model Hub · DataDeke', 'Model Hub', /^Model Hub$/],
  ] as const)('loads %s directly', async (hash, title, pageName, headingPattern) => {
    window.history.replaceState(null, '', hash);
    render(<App />);

    await waitFor(() => expect(window.location.hash).toBe(hash));
    expect(document.title).toBe(title);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toMatch(headingPattern);
    expect(screen.getByRole('status', { name: 'Page change announcement' }).textContent).toBe(pageName);
    const activeLink = within(screen.getByRole('navigation', { name: 'Primary' }))
      .getAllByRole('link')
      .find((link) => link.getAttribute('aria-current') === 'page');
    expect(activeLink?.getAttribute('href')).toBe(hash);
  });

  it('resets scroll position immediately when the active page changes', async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo;
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/overview'));

    scrollTo.mockClear();
    act(() => {
      navigateTo('#/players');
    });

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' });
  });

  it('renders the derived-analytics formula reference on Model Hub', async () => {
    window.history.replaceState(null, '', '#/models');
    render(<App />);

    await waitFor(() => expect(window.location.hash).toBe('#/models'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Model Hub');
    expect(
      screen.getByRole('heading', { name: 'How DataDeke derives comparison metrics' }),
    ).not.toBeNull();
    const formulaTable = screen.getByRole('table', {
      name: 'Derived analytics formulas and provenance',
    });
    expect(within(formulaTable).getByText('xG share')).not.toBeNull();
    expect(screen.getByText(/never fits, trains, tunes, calibrates, or blends/i)).not.toBeNull();
  });

  it('keeps the Standings page copy league-wide', async () => {
    window.history.replaceState(null, '', '#/standings');
    render(<App />);

    await waitFor(() => expect(window.location.hash).toBe('#/standings'));
    expect(screen.getByText(/League-wide standings, pace, and cut-line insights across all 32 teams/i)).not.toBeNull();
  });

  it('navigates pages via hashchange and updates active state, metadata, and live announcement', async () => {
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/overview'));

    act(() => {
      navigateTo('#/shot-lab');
    });

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Shot Lab');
    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(primaryNav).getByRole('link', { name: /Shot Lab/ }).getAttribute('aria-current')).toBe('page');
    expect(within(primaryNav).getByRole('link', { name: /Overview/ }).getAttribute('aria-current')).toBeNull();
    expect(document.title).toBe('Shot Lab · DataDeke');
    expect(screen.getByRole('status', { name: 'Page change announcement' }).textContent).toBe('Shot Lab');
  });

  it('normalizes unknown routes to Overview and replaces the invalid hash', async () => {
    window.history.replaceState(null, '', '#/not-a-page');
    render(<App />);

    await waitFor(() => expect(window.location.hash).toBe('#/overview'));
    expect(
      (await screen.findByRole('heading', { level: 1, name: 'Anaheim Ducks' })).textContent,
    ).toBe('Anaheim Ducks');
    expect(screen.getByRole('status', { name: 'Page change announcement' }).textContent).toBe('Overview');
  });

  it('renders capability labels from normalized provider metadata on Overview', async () => {
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/overview'));

    const capabilityLists = screen.getAllByRole('list', { name: /capabilities$/i });
    expect(capabilityLists).toHaveLength(4);
    const naturalStatTrick = screen.getByRole('list', {
      name: 'Natural Stat Trick capabilities',
    });
    expect(within(naturalStatTrick).queryByText('Shot-level xG')).toBeNull();
    expect(within(naturalStatTrick).getByText('Game log')).not.toBeNull();
    expect(within(naturalStatTrick).getByText('Situation splits')).not.toBeNull();
    const moneyPuck = screen.getByRole('list', { name: 'MoneyPuck capabilities' });
    expect(within(moneyPuck).getByText('Shot-level xG')).not.toBeNull();
  });

  it('exposes all five page links in desktop and mobile navigation', async () => {
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/overview'));

    for (const navName of ['Primary', 'Mobile primary']) {
      const nav = screen.getByRole('navigation', { name: navName });
      const links = within(nav).getAllByRole('link');
      expect(links.map((link) => link.getAttribute('href'))).toEqual([
        '#/overview',
        '#/shot-lab',
        '#/players',
        '#/standings',
        '#/models',
      ]);
    }
  });

  it('shows the selected team context on Overview, Shot Lab, and Players but not Standings or Model Hub', async () => {
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/overview'));
    await screen.findByRole('button', { name: /Team: Anaheim Ducks/ });

    for (const hash of ['#/overview', '#/shot-lab', '#/players']) {
      act(() => {
        navigateTo(hash);
      });
      const bar = screen.getByRole('region', { name: 'Selected team context' });
      expect(within(bar).getByText('Anaheim Ducks')).not.toBeNull();
      expect(within(bar).getByText(/18-18-3 · 39 pts/)).not.toBeNull();
      expect(
        within(bar).getByText(new RegExp(`League snapshot ${leagueJson.snapshotDate}`)),
      ).not.toBeNull();
    }

    for (const hash of ['#/standings', '#/models']) {
      act(() => {
        navigateTo(hash);
      });
      expect(screen.queryByRole('region', { name: 'Selected team context' })).toBeNull();
    }
  });

  it('keeps the active model attribution in the shell and falls back with a visible notice', async () => {
    const moneyPuckMeta = {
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
    const providerSnapshot = {
      schemaVersion: 1,
      season: leagueJson.season,
      providerId: 'moneypuck',
      modelVersion: 'money-model-1',
      syncedAt: '2026-12-22T12:00:00.000Z',
      capabilities: moneyPuckMeta.capabilities,
      attribution: moneyPuckMeta.attribution,
      teams: [],
      games: [],
      skaters: [],
      goalies: [],
      shots: [],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input);
        return {
          ok: true,
          status: 200,
          json: async () =>
            url.endsWith('/league.json')
              ? { ...leagueJson, providers: [moneyPuckMeta] }
              : providerSnapshot,
        };
      }),
    );
    window.history.replaceState(null, '', '/?team=ANA&model=missing#/overview');
    render(<App />);

    await waitFor(() =>
      expect(screen.getByText(/Unknown model “missing”/)).toBeTruthy(),
    );
    expect(new URLSearchParams(window.location.search).get('model')).toBe('moneypuck');
    expect(new URLSearchParams(window.location.search).get('team')).toBe('ANA');
    const attribution = document.querySelector('[data-slot="model-attribution"]');
    expect(attribution?.textContent).toContain('Model: MoneyPuck');
    expect(attribution?.textContent).toContain('money-model-1');
    expect(attribution?.textContent).toContain('synced Dec 22');
    expect(
      screen.getAllByRole('link', { name: 'xG data: MoneyPuck.com' })[0].getAttribute('href'),
    ).toBe('https://moneypuck.com/');

    act(() => {
      navigateTo('#/models');
    });
    expect(document.querySelector('[data-slot="model-attribution"]')?.textContent).toContain(
      'MoneyPuck',
    );
    const group = screen.getByRole('group', { name: 'Active model' });
    await waitFor(() =>
      expect(
        (within(group).getByRole('radio', { name: /MoneyPuck/ }) as HTMLInputElement).checked,
      ).toBe(true),
    );

    act(() => {
      navigateTo('#/overview');
    });
    expect(new URLSearchParams(window.location.search).get('model')).toBe('moneypuck');
    expect(new URLSearchParams(window.location.search).get('team')).toBe('ANA');
  });

  it('updates team context across team Pages and keeps the selection across route changes', async () => {
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/overview'));
    const trigger = await screen.findByRole('button', { name: /Team: Anaheim Ducks/ });
    fireEvent.click(trigger);
    const oilers = await screen.findByRole('menuitemradio', { name: /^Edmonton Oilers/ });
    fireEvent.click(oilers);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Team: Edmonton Oilers, 27-8-4, 58 pts' }),
      ).toBeTruthy(),
    );
    expect(new URLSearchParams(window.location.search).get('team')).toBe('EDM');
    expect(new URLSearchParams(window.location.search).get('model')).toBe('moneypuck');
    const overviewBar = screen.getByRole('region', { name: 'Selected team context' });
    expect(within(overviewBar).getByText('Edmonton Oilers')).not.toBeNull();

    act(() => {
      navigateTo('#/shot-lab');
    });
    expect(screen.getByRole('button', { name: 'Team: Edmonton Oilers, 27-8-4, 58 pts' })).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Selected team context' })).getByText(
        'Edmonton Oilers',
      ),
    ).not.toBeNull();

    act(() => {
      navigateTo('#/standings');
    });
    expect(screen.getByText(/League-wide standings, pace, and cut-line insights/i)).not.toBeNull();
    expect(screen.queryByRole('region', { name: 'Selected team context' })).toBeNull();
  });
});
