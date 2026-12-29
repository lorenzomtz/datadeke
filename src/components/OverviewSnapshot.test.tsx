import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '../fixtures/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  ProviderGameRecord,
  ProviderMeta,
  ProviderSnapshot,
  ProviderTeamRecord,
} from '../types/data';
import OverviewSnapshot from './OverviewSnapshot';

const league = leagueJson as unknown as LeagueIndex;
const ALL_CAPABILITIES = {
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
    throw new Error('MoneyPuck metadata is missing from the league fixture.');
  }
  return {
    ...base,
    capabilities: { ...ALL_CAPABILITIES },
    modelVersion: 'overview-model-1',
    syncedAt: '2026-12-23T12:00:00.000Z',
    ...overrides,
  };
}

function snapshot(
  meta: ProviderMeta,
  overrides: Partial<ProviderSnapshot> = {},
  teamOverrides: Partial<Record<string, Partial<ProviderTeamRecord>>> = {},
): ProviderSnapshot {
  const capabilities = { ...(meta.capabilities ?? ALL_CAPABILITIES) };
  const teams = league.teams.map((team): ProviderTeamRecord => ({
    providerId: 'moneypuck',
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-23T12:00:00.000Z',
    attribution: { ...meta.attribution },
    teamAbbrev: team.abbrev,
    xgFor: 100,
    xgAgainst: 70,
    goalsFor: 100,
    goalsAgainst: 70,
    gamesPlayed: 50,
    ...(teamOverrides[team.abbrev] ?? {}),
  }));
  const games: ProviderGameRecord[] = [1, 2, 3, 4, 5, 6].map((index) => ({
    providerId: 'moneypuck',
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-23T12:00:00.000Z',
    attribution: { ...meta.attribution },
    gameId: 2026020000 + index,
    homeTeamAbbrev: 'ANA',
    awayTeamAbbrev: 'BOS',
    xgHome: index,
    xgAway: index * 0.5,
    goalsHome: index * 2,
    goalsAway: 0,
  }));
  return {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-23T12:00:00.000Z',
    capabilities,
    attribution: { ...meta.attribution },
    teams,
    games,
    skaters: [],
    goalies: [],
    shots: [],
    ...overrides,
  };
}

function dataSource(
  meta: ProviderMeta,
  providerSnapshot: ProviderSnapshot,
): LeagueDataSource {
  return {
    loadLeague: async () => ({
      ...league,
      providers: league.providers.map((provider) =>
        provider.providerId === 'moneypuck' ? meta : provider,
      ),
    }),
    loadProvider: async (requested) => {
      if (requested.providerId !== 'moneypuck') {
        throw new Error(`Unexpected provider ${requested.providerId}`);
      }
      return providerSnapshot;
    },
  };
}

function renderOverview(meta: ProviderMeta, providerSnapshot: ProviderSnapshot) {
  return render(
    <TeamProvider dataSource={dataSource(meta, providerSnapshot)} activeModelId="moneypuck">
      <OverviewSnapshot />
    </TeamProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/overview');
});

afterEach(() => {
  cleanup();
});

describe('OverviewSnapshot', () => {
  it('renders the selected team header, attribution, and four active-model KPI cards', async () => {
    const meta = moneyPuckMeta();
    renderOverview(
      meta,
      snapshot(meta, {}, {
        ANA: {
          xgFor: 21,
          xgAgainst: 10.5,
          goalsFor: 42,
          gamesPlayed: 6,
        },
      }),
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Anaheim Ducks' })).toBeTruthy();
    expect(screen.getByText('18-18-3')).toBeTruthy();
    expect(screen.getByText('39 pts')).toBeTruthy();
    expect(screen.getByText('#21 of 32')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'xG data: MoneyPuck.com' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('model overview-model-1').length).toBeGreaterThan(0);
    expect(await screen.findByText('Derived from active-model xG and official goals.')).toBeTruthy();
    expect(screen.getByText('derived')).toBeTruthy();

    const kpiList = await screen.findByRole('list', { name: 'Team KPI snapshot' });
    const cards = within(kpiList).getAllByRole('listitem');
    expect(cards).toHaveLength(4);

    const shareCard = cards[0];
    expect(within(shareCard).getByRole('heading', { name: 'xG share' })).toBeTruthy();
    expect(within(shareCard).getByText('67%')).toBeTruthy();
    expect(
      within(shareCard).getByRole('img', {
        name: 'xG share donut: xG for 21.0 (67%), xG against 10.5 (33%)',
      }),
    ).toBeTruthy();
    expect(within(shareCard).getByText('xG for')).toBeTruthy();
    expect(within(shareCard).getByText('21.0')).toBeTruthy();
    expect(within(shareCard).getByText('xG against')).toBeTruthy();
    expect(within(shareCard).getByText('10.5')).toBeTruthy();

    const xgForCard = cards[1];
    expect(within(xgForCard).getByRole('heading', { name: 'xGF per game' })).toBeTruthy();
    expect(within(xgForCard).getByText('3.50')).toBeTruthy();
    expect(within(xgForCard).getByText('+1.45')).toBeTruthy();
    expect(within(xgForCard).getByText(/above league avg 2\.05/)).toBeTruthy();
    expect(within(xgForCard).getByText(/all 32 teams/)).toBeTruthy();
    expect(within(xgForCard).getByText('+1.45').className).toContain('dd-badge--success');
    expect(
      within(xgForCard).getByRole('img', { name: /Rolling 5-game xGF per game/ }),
    ).toBeTruthy();

    const xgAgainstCard = cards[2];
    expect(within(xgAgainstCard).getByRole('heading', { name: 'xGA per game' })).toBeTruthy();
    expect(within(xgAgainstCard).getByText('Lower is better')).toBeTruthy();
    expect(within(xgAgainstCard).getByText('1.75')).toBeTruthy();
    expect(within(xgAgainstCard).getByText('+0.34')).toBeTruthy();
    expect(within(xgAgainstCard).getByText(/above league avg 1\.41/)).toBeTruthy();
    expect(within(xgAgainstCard).getByText('+0.34').className).toContain('dd-badge--danger');
    expect(
      within(xgAgainstCard).getByRole('img', { name: /Rolling 5-game xGA per game/ }),
    ).toBeTruthy();

    const finishingCard = cards[3];
    expect(within(finishingCard).getByRole('heading', { name: 'Finishing' })).toBeTruthy();
    expect(within(finishingCard).getByText('Official goals − provider xG')).toBeTruthy();
    expect(within(finishingCard).getByText('+21.0')).toBeTruthy();
    expect(
      within(finishingCard).getByRole('img', { name: /Cumulative game-log goals − xG/ }),
    ).toBeTruthy();
  });

  it('discloses partial league-average coverage in the per-game cards', async () => {
    const meta = moneyPuckMeta();
    renderOverview(
      meta,
      snapshot(meta, {}, { BOS: { gamesPlayed: undefined } }),
    );

    await screen.findByRole('heading', { level: 1, name: 'Anaheim Ducks' });
    expect((await screen.findAllByText(/31 of 32 teams/)).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/missing BOS/).length).toBeGreaterThanOrEqual(2);
  });

  it('shows an unavailable state with attribution and supported-models link when team xG is missing', async () => {
    const capabilities = { ...ALL_CAPABILITIES, team: false };
    const meta = moneyPuckMeta({ capabilities });
    renderOverview(meta, snapshot(meta));

    await screen.findByRole('heading', { level: 1, name: 'Anaheim Ducks' });
    expect(screen.queryByRole('list', { name: 'Team KPI snapshot' })).toBeNull();
    expect(screen.getByText(/does not publish team xG data/i)).toBeTruthy();
    const supported = screen.getByRole('link', { name: 'View supported models' });
    expect(supported.getAttribute('href')).toBe('#/models');
    expect(screen.getAllByText(/Active model:/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/model overview-model-1/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'xG data: MoneyPuck.com' }).length).toBeGreaterThan(0);
  });

  it('keeps team values but omits sparklines with a link to models when game logs are missing', async () => {
    const capabilities = { ...ALL_CAPABILITIES, gameLog: false };
    const meta = moneyPuckMeta({ capabilities });
    renderOverview(meta, snapshot(meta));

    const kpiList = await screen.findByRole('list', { name: 'Team KPI snapshot' });
    const cards = within(kpiList).getAllByRole('listitem');
    expect(within(cards[1]).getByText('2.00')).toBeTruthy();
    expect(within(cards[1]).queryByRole('img', { name: /Rolling 5-game xGF/ })).toBeNull();
    expect(within(cards[1]).getByText(/Sparkline unavailable/i)).toBeTruthy();
    expect(within(cards[1]).getByRole('link', { name: /supported models/i }).getAttribute('href')).toBe(
      '#/models',
    );
    expect(within(cards[2]).queryByRole('img', { name: /Rolling 5-game xGA/ })).toBeNull();
    expect(within(cards[3]).getByText('0.0')).toBeTruthy();
    expect(within(cards[3]).queryByRole('img', { name: /Cumulative game-log/ })).toBeNull();
  });
});
