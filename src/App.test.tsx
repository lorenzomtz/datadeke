import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import packageJson from '../package.json';
import App from './App';

function navigateTo(hash: string): void {
  window.history.replaceState(null, '', hash);
  window.dispatchEvent(new Event('hashchange'));
}

describe('App shell and routing', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.scrollTo = vi.fn();
    document.head.innerHTML = '';
    document.title = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the shell chrome and normalizes the initial route to Overview', async () => {
    render(<App />);

    await waitFor(() => expect(window.location.hash).toBe('#/overview'));

    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });
    const overviewLink = within(primaryNav).getByRole('link', { name: /Overview/ });
    expect(overviewLink.getAttribute('href')).toBe('#/overview');
    expect(overviewLink.getAttribute('aria-current')).toBe('page');

    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Public models/i);
    expect(document.querySelector('[data-slot="team-switcher"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="model-selector"]')).not.toBeNull();
    expect(screen.getByText(/Snapshot · Not synced/)).not.toBeNull();
    expect(document.title).toBe('Overview · DataDeke');

    const teamSlot = document.querySelector('[data-slot="team-switcher"]');
    const modelSlot = document.querySelector('[data-slot="model-selector"]');
    expect(teamSlot?.textContent).toContain('All 32 teams');
    expect(modelSlot?.textContent).toContain('Not selected');

    const sidebar = screen.getByLabelText('Workspace sidebar');
    expect(sidebar.textContent).toContain('No snapshot yet');
    expect(sidebar.textContent).toContain('4 public models');
    expect(sidebar.textContent).toContain(`v${packageJson.version}`);
  });

  it.each([
    ['#/overview', 'Overview · DataDeke', 'Overview', /Public models/i],
    ['#/shot-lab', 'Shot Lab · DataDeke', 'Shot Lab', /^Shot Lab$/],
    ['#/players', 'Players · DataDeke', 'Players', /^Players$/],
    ['#/standings', 'Standings · DataDeke', 'Standings', /^Standings$/],
    ['#/models', 'Model Hub · DataDeke', 'Model Hub', /^Model Hub$/],
  ] as const)('loads %s directly', async (hash, title, pageName, headingPattern) => {
    window.history.replaceState(null, '', hash);
    render(<App />);

    await waitFor(() => expect(window.location.hash).toBe(hash));
    expect(document.title).toBe(title);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(headingPattern);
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
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Public models/i);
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
});
