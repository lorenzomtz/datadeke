import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import { CAPABILITY_KEYS, CAPABILITY_LABELS } from '../lib/modelRegistry';
import type { LeagueIndex, ProviderMeta, ProviderSnapshot } from '../types/data';
import ModelHubPage from './ModelHubPage';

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

const providerMetas: ProviderMeta[] = [
  {
    providerId: 'moneypuck',
    name: 'MoneyPuck',
    status: 'available',
    reason: null,
    modelVersion: 'money-model-3',
    syncedAt: '2026-12-22T12:00:00.000Z',
    capabilities: { ...capabilitiesByProvider.moneypuck },
    attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
    href: 'providers/moneypuck.json',
  },
  {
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
    href: 'providers/naturalstattrick.json',
  },
  {
    providerId: 'onice',
    name: 'onice.dev',
    status: 'unavailable',
    reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
    modelVersion: null,
    syncedAt: null,
    capabilities: null,
    attribution: { text: 'Data: onice.dev', url: 'https://onice.dev/' },
    configStatus: 'unconfigured',
    href: null,
  },
  {
    providerId: 'pucknightly',
    name: 'Puck Nightly',
    status: 'unavailable',
    reason: 'Puck Nightly is disabled in this sync configuration.',
    modelVersion: null,
    syncedAt: null,
    capabilities: null,
    attribution: {
      text: 'Source: Puck Nightly (pucknightly.com)',
      url: 'https://pucknightly.com/',
    },
    configStatus: 'disabled',
    href: null,
  },
];

const league: LeagueIndex = {
  ...baseLeague,
  providers: providerMetas,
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

function createSource(): LeagueDataSource {
  return {
    loadLeague: vi.fn(async () => league),
    loadProvider: vi.fn(async (meta: ProviderMeta) => snapshotFor(meta)),
  };
}

function expectAttribute(element: Element, name: string, value: string): void {
  expect(element.getAttribute(name)).toBe(value);
}

function renderModelHub(): void {
  render(
    <TeamProvider dataSource={createSource()}>
      <ModelHubPage />
    </TeamProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/models');
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Model Hub provider documentation', () => {
  it('renders all four provider cards with status, links, capabilities, and provider-reported validation', async () => {
    renderModelHub();

    const cards = await screen.findAllByRole('article');
    expect(cards).toHaveLength(4);

    const moneyPuck = screen.getByRole('article', { name: 'MoneyPuck' });
    expect(within(moneyPuck).getByText('Enabled')).toBeTruthy();
    expect(within(moneyPuck).getByText('Active model')).toBeTruthy();
    expect(within(moneyPuck).getByText('Public download')).toBeTruthy();
    expect(within(moneyPuck).getByText('money-model-3')).toBeTruthy();
    expect(within(moneyPuck).getByText('Dec 22')).toBeTruthy();
    expect(within(moneyPuck).getByText('Provider-reported')).toBeTruthy();
    expectAttribute(
      within(moneyPuck).getByRole('link', { name: /MoneyPuck — About & How It Works/ }),
      'href',
      'https://moneypuck.com/about.htm',
    );
    expectAttribute(
      within(moneyPuck).getByRole('link', { name: /Methodology/ }),
      'href',
      'https://moneypuck.com/about.htm',
    );
    expectAttribute(
      within(moneyPuck).getByRole('link', { name: /xG data: MoneyPuck\.com/ }),
      'href',
      'https://moneypuck.com/',
    );
    expectAttribute(
      within(moneyPuck).getByRole('link', { name: /Terms & policy/ }),
      'href',
      'https://moneypuck.com/about.htm',
    );
    expect(within(moneyPuck).getByText('Shot-level xG')).toBeTruthy();

    const nst = screen.getByRole('article', { name: 'Natural Stat Trick' });
    expect(within(nst).getByText('Configured')).toBeTruthy();
    expect(within(nst).getByText('Free key')).toBeTruthy();
    expect(within(nst).getByText('Aggregate-only')).toBeTruthy();
    expect(within(nst).getByText('nst-model-2')).toBeTruthy();
    expect(within(nst).getByText(/Not published: Shot-level xG, Period splits\./)).toBeTruthy();
    expect(within(nst).getByText(/80 loads per 5 minutes/)).toBeTruthy();
    expectAttribute(
      within(nst).getByRole('link', { name: /Glossary/ }),
      'href',
      'https://www.naturalstattrick.com/glossary.php?lines=',
    );

    const onice = screen.getByRole('article', { name: 'onice.dev' });
    expect(within(onice).getByText('Unconfigured')).toBeTruthy();
    expect(within(onice).getByText(/Missing ONICE_API_KEY/)).toBeTruthy();
    expect(within(onice).getByText(/3,000 credits per month/)).toBeTruthy();
    expect(within(onice).getAllByText(/not official NHL statistics/)[0]).toBeTruthy();
    expectAttribute(
      within(onice).getByRole('link', { name: /Data: onice\.dev/ }),
      'href',
      'https://onice.dev/',
    );

    const puckNightly = screen.getByRole('article', { name: 'Puck Nightly' });
    expect(within(puckNightly).getByText('Disabled')).toBeTruthy();
    expect(within(puckNightly).getAllByText(/current-season open tables/i).length).toBeGreaterThan(0);
    expect(within(puckNightly).getAllByText(/CC BY 4\.0/).length).toBeGreaterThan(0);
  });

  it('opens keyboard-accessible setup guidance with credential names and local commands, never values', async () => {
    renderModelHub();

    const moneyPuck = await screen.findByRole('article', { name: 'MoneyPuck' });
    const moneyPuckToggle = within(moneyPuck).getByRole('button', {
      name: 'View MoneyPuck setup',
    });
    expect(moneyPuckToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(moneyPuckToggle);
    expect(moneyPuckToggle.getAttribute('aria-expanded')).toBe('true');
    const moneyPuckGuide = within(moneyPuck).getByRole('region', {
      name: 'MoneyPuck setup guidance',
    });
    expect(within(moneyPuck).getByText(/Listed public downloads only/)).toBeTruthy();
    expect(within(moneyPuckGuide).getByText(/No API key is required/)).toBeTruthy();
    expect(within(moneyPuckGuide).getByText('pnpm data --status')).toBeTruthy();

    const onice = screen.getByRole('article', { name: 'onice.dev' });
    fireEvent.click(within(onice).getByRole('button', { name: 'Fix onice.dev setup' }));
    const oniceGuide = within(onice).getByRole('region', {
      name: 'onice.dev setup guidance',
    });
    expect(within(oniceGuide).getByText('ONICE_API_KEY')).toBeTruthy();
    expect(within(oniceGuide).getByText('ONICE_API_KEY_FILE')).toBeTruthy();
    expect(oniceGuide.textContent).toMatch(/never displays credential values/i);
    expect(oniceGuide.textContent).not.toMatch(/secret|password/i);

    const puckNightly = screen.getByRole('article', { name: 'Puck Nightly' });
    const enableButton = within(puckNightly).getByRole('button', {
      name: 'Enable Puck Nightly',
    });
    fireEvent.click(enableButton);
    const puckGuide = within(puckNightly).getByRole('region', {
      name: 'Puck Nightly setup guidance',
    });
    expect(
      within(puckGuide).getByText('pnpm data --providers moneypuck,naturalstattrick,onice,pucknightly'),
    ).toBeTruthy();
  });

  it('renders the Capability matrix from registry flags and highlights aggregate-only providers', async () => {
    renderModelHub();

    await screen.findByRole('table', {
      name: 'Capability matrix across public model providers',
    });
    const table = screen.getByRole('table', {
      name: 'Capability matrix across public model providers',
    });
    expect(within(table).getAllByRole('row')).toHaveLength(5);

    for (const key of CAPABILITY_KEYS) {
      expect(within(table).getByRole('columnheader', { name: CAPABILITY_LABELS[key] })).toBeTruthy();
    }
    expect(
      within(table).getByLabelText('MoneyPuck Shot-level xG: supported'),
    ).toBeTruthy();
    expect(
      within(table).getByLabelText('Natural Stat Trick Shot-level xG: not published'),
    ).toBeTruthy();
    expect(
      within(table).getByLabelText('Natural Stat Trick Period splits: not published'),
    ).toBeTruthy();
    expect(
      within(table).getByLabelText('Puck Nightly Period splits: supported'),
    ).toBeTruthy();
    expect(within(table).getAllByText('Aggregate-only')).toHaveLength(2);
    expect(
      screen.getByText(/missing Capabilities never fall back to another provider/i),
    ).toBeTruthy();
  });

  it('explains how DataDeke uses public models and links to methodology, comparison, and formulas', async () => {
    renderModelHub();

    expect(
      screen.getByRole('heading', { name: 'A model consumer, not a model author' }),
    ).toBeTruthy();
    expect(screen.getByText(/does not fit, train, tune, calibrate, or publish/i)).toBeTruthy();
    expect(screen.getByText(/never scrapes human-facing pages/i)).toBeTruthy();
    expect(
      screen.getByText(/Public xG models use different shot features, training seasons/),
    ).toBeTruthy();
    expectAttribute(
      screen.getByRole('link', { name: /Puck Nightly methodology/ }),
      'href',
      'https://pucknightly.com/methodology/',
    );

    fireEvent.click(screen.getByRole('button', { name: /Compare public models/ }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { name: 'How DataDeke derives comparison metrics' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('table', { name: 'Derived analytics formulas and provenance' }),
    ).toBeTruthy();
  });

  it('shows loading and error states for provider documentation', async () => {
    let rejectLeague!: (error: Error) => void;
    const pending = new Promise<LeagueIndex>((_, reject) => {
      rejectLeague = reject;
    });
    render(
      <TeamProvider
        dataSource={{
          loadLeague: vi.fn(async () => pending),
          loadProvider: vi.fn(),
        }}
      >
        <ModelHubPage />
      </TeamProvider>,
    );

    expect(
      await screen.findByText('Loading provider status'),
    ).toBeTruthy();
    rejectLeague(new Error('League snapshot failed.'));
    await waitFor(() => expect(screen.getByText('Provider status unavailable')).toBeTruthy());
    expect(screen.getAllByText('League snapshot failed.').length).toBeGreaterThan(0);
  });
});
