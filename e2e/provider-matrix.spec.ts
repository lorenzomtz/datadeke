import { expect, test, type APIRequestContext } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

type LeagueData = {
  season: string;
  providers: Array<Record<string, unknown> & { providerId: string }>;
};
type OniceSlices = {
  teams: Array<Record<string, unknown>>;
  skaters: Array<Record<string, unknown>>;
  goalies: Array<Record<string, unknown>>;
  anaTeam: Record<string, unknown>;
};

async function snapshotBase(request: APIRequestContext): Promise<string> {
  const pointerResponse = await request.get('/data/current.json');
  expect(pointerResponse.ok()).toBe(true);
  const pointer = (await pointerResponse.json()) as { snapshotId: string };
  return `/data/snapshots/${pointer.snapshotId}`;
}

async function loadLeague(request: APIRequestContext): Promise<LeagueData> {
  const base = await snapshotBase(request);
  const response = await request.get(`${base}/league.json`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as LeagueData;
}

async function loadOniceSlices(request: APIRequestContext): Promise<OniceSlices> {
  const base = await snapshotBase(request);
  const [teamsResponse, skatersResponse, goaliesResponse, teamResponse] = await Promise.all([
    request.get(`${base}/providers/onice/teams.json`),
    request.get(`${base}/providers/onice/skaters.json`),
    request.get(`${base}/providers/onice/goalies.json`),
    request.get(`${base}/providers/onice/teams/ANA.json`),
  ]);
  for (const response of [teamsResponse, skatersResponse, goaliesResponse, teamResponse]) {
    expect(response.ok()).toBe(true);
  }
  const teams = (await teamsResponse.json()) as { teams: Array<Record<string, unknown>> };
  const skaters = (await skatersResponse.json()) as { skaters: Array<Record<string, unknown>> };
  const goalies = (await goaliesResponse.json()) as { goalies: Array<Record<string, unknown>> };
  return {
    teams: teams.teams,
    skaters: skaters.skaters,
    goalies: goalies.goalies,
    anaTeam: await teamResponse.json(),
  };
}

async function loadProviderData(request: APIRequestContext): Promise<{
  baseLeague: LeagueData;
  oniceSlices: OniceSlices;
}> {
  return {
    baseLeague: await loadLeague(request),
    oniceSlices: await loadOniceSlices(request),
  };
}

const NST_META = {
  providerId: 'naturalstattrick',
  name: 'Natural Stat Trick',
  status: 'available',
  reason: null,
  modelVersion: 'naturalstattrick-xg-2026-2027',
  syncedAt: '2026-12-24T18:41:15.000Z',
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
  tableContext: {
    tableType: 'aggregate-tables',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
    settings: { sit: 'all', score: 'all', rate: 'n', loc: 'B' },
  },
  href: 'providers/naturalstattrick/meta.json',
  configStatus: 'configured',
} as const;

function nstHeader(baseLeague: LeagueData) {
  return {
    schemaVersion: 1,
    season: baseLeague.season,
    providerId: NST_META.providerId,
    modelVersion: NST_META.modelVersion,
    syncedAt: NST_META.syncedAt,
    capabilities: { ...NST_META.capabilities },
    attribution: { ...NST_META.attribution },
  };
}

function stampForNst(record: Record<string, unknown>) {
  return {
    ...record,
    providerId: NST_META.providerId,
    modelVersion: NST_META.modelVersion,
    syncedAt: NST_META.syncedAt,
    attribution: { ...NST_META.attribution },
  };
}

function leagueWithNst(baseLeague: LeagueData) {
  return {
    ...baseLeague,
    providers: baseLeague.providers.map((provider) =>
      provider.providerId === 'naturalstattrick' ? NST_META : provider,
    ),
  };
}

function leagueWithOnice(baseLeague: LeagueData, patch: Record<string, unknown>) {
  return {
    ...baseLeague,
    providers: baseLeague.providers.map((provider) =>
      provider.providerId === 'onice' ? { ...provider, ...patch } : provider,
    ),
  };
}

test('MoneyPuck full shot-level flow keeps attribution, model metadata, and values coherent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/shot-lab');

  await expect(page.getByRole('heading', { level: 1, name: 'Shot Lab' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Filtered attempt count' })).toHaveText(
    '1,624 attempts',
  );
  const credit = page.getByRole('link', { name: 'xG data: MoneyPuck.com' }).first();
  await expect(credit).toBeVisible();
  await expect(credit).toHaveAttribute('href', 'https://moneypuck.com/');
  await expect(page.locator('.shot-lab__credit')).toContainText('model moneypuck-xg-2026-2027');
  await expect(page.locator('.shot-lab__credit')).toContainText('synced 2026-12-24');
  await expect(page.getByRole('group', { name: 'Perspective' })).toBeVisible();

  await page.goto('/?team=ANA&model=moneypuck#/models');
  const card = page.getByRole('article', { name: 'MoneyPuck' });
  await expect(card).toHaveAttribute('data-provider-status', 'enabled');
  await expect(card).toContainText('Active model');
  await expect(card).not.toContainText('Aggregate-only');
  await expect(card).toContainText('Shot-level xG');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Natural Stat Trick aggregate-only mock shows capability gaps, attribution, and table context', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { baseLeague, oniceSlices } = await loadProviderData(request);
  await page.route('**/snapshots/*/league.json', (route) =>
    route.fulfill({ json: leagueWithNst(baseLeague) }),
  );
  await page.route('**/snapshots/*/providers/naturalstattrick/teams.json', (route) =>
    route.fulfill({
      json: { ...nstHeader(baseLeague), teams: oniceSlices.teams.map(stampForNst) },
    }),
  );
  await page.route('**/snapshots/*/providers/naturalstattrick/skaters.json', (route) =>
    route.fulfill({
      json: { ...nstHeader(baseLeague), skaters: oniceSlices.skaters.map(stampForNst) },
    }),
  );
  await page.route('**/snapshots/*/providers/naturalstattrick/goalies.json', (route) =>
    route.fulfill({
      json: { ...nstHeader(baseLeague), goalies: oniceSlices.goalies.map(stampForNst) },
    }),
  );
  await page.route('**/snapshots/*/providers/naturalstattrick/teams/ANA.json', (route) =>
    route.fulfill({
      json: {
        ...nstHeader(baseLeague),
        ...(oniceSlices.anaTeam as Record<string, unknown>),
        schemaVersion: 1,
        season: baseLeague.season,
        providerId: NST_META.providerId,
        modelVersion: NST_META.modelVersion,
        syncedAt: NST_META.syncedAt,
        capabilities: { ...NST_META.capabilities },
        attribution: { ...NST_META.attribution },
      },
    }),
  );
  const errors = collectPageErrors(page);

  await page.goto('/?team=ANA&model=naturalstattrick#/shot-lab');
  await expect(page.getByRole('heading', { level: 1, name: 'Shot Lab' })).toBeVisible();
  await expect(page.getByText(/Natural Stat Trick is aggregate-only/i)).toBeVisible();
  await expect(page.getByText(/never filled from another provider/i)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Perspective' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reset filters' })).toHaveCount(0);
  const credit = page.getByRole('link', {
    name: 'Natural Stat Trick (naturalstattrick.com)',
  }).first();
  await expect(credit).toBeVisible();
  await expect(credit).toHaveAttribute('href', 'https://www.naturalstattrick.com/');
  await expect(page.locator('.shot-lab__credit')).toContainText(
    'model naturalstattrick-xg-2026-2027',
  );
  await expect(page.locator('.shot-lab__credit')).toContainText('synced 2026-12-24');
  const switches = page.getByRole('group', { name: 'Switch to a shot-level model' });
  await expect(switches.getByRole('button', { name: 'MoneyPuck' })).toBeVisible();
  await expect(switches.getByRole('button', { name: 'Puck Nightly' })).toBeVisible();

  await page.goto('/?team=ANA&model=naturalstattrick#/players');
  await expect(page.getByRole('heading', { level: 2, name: 'Finishing scatter' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'League-wide skater leaderboard' })).toBeVisible({
    timeout: 20000,
  });
  const card = page.getByRole('region', { name: 'Player card' });
  await expect(card).toBeVisible({ timeout: 20000 });
  await expect(card.getByText('Mini shot map unavailable')).toBeVisible();
  await expect(card.getByText(/aggregate-only and does not publish shot-level xG/i)).toBeVisible();
  await expect(page.getByRole('img', { name: /Mini shot map for/ })).toHaveCount(0);

  await page.goto('/?team=ANA&model=naturalstattrick#/models');
  const nstCard = page.getByRole('article', { name: 'Natural Stat Trick' });
  await expect(nstCard).toBeVisible();
  await expect(nstCard).toHaveAttribute('data-provider-status', 'configured');
  await expect(nstCard).toContainText('Aggregate-only');
  await expect(nstCard).toContainText('naturalstattrick-xg-2026-2027');
  await expect(nstCard).toContainText('Shot-level xG unavailable');
  await expect(
    page.getByRole('note', { name: 'Natural Stat Trick provider notice' }),
  ).toContainText(
    'Selected table context: aggregate tables · All strengths · All scores · Home & away · settings: sit=all, score=all, rate=n, loc=B',
  );
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('delivered onice.dev aggregate-only model shows capability state, credit, and free-plan terms', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=onice#/shot-lab');

  await expect(page.getByText(/onice\.dev is aggregate-only/i)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Perspective' })).toHaveCount(0);
  const credit = page.getByRole('link', { name: 'Data: onice.dev' }).first();
  await expect(credit).toBeVisible();
  await expect(credit).toHaveAttribute('href', 'https://onice.dev/');
  await expect(page.locator('.shot-lab__credit')).toContainText('model onice-metrics-3');
  await expect(page.locator('.shot-lab__credit')).toContainText('synced 2026-12-24');
  const switches = page.getByRole('group', { name: 'Switch to a shot-level model' });
  await expect(switches.getByRole('button', { name: 'MoneyPuck' })).toBeVisible();
  await expect(switches.getByRole('button', { name: 'Puck Nightly' })).toBeVisible();

  await page.goto('/?team=ANA&model=onice#/models');
  const card = page.getByRole('article', { name: 'onice.dev' });
  await expect(card).toHaveAttribute('data-provider-status', 'configured');
  await expect(card).toContainText('Aggregate-only');
  await expect(card).toContainText('Data: onice.dev');
  await expect(card).toContainText('3,000 credits per month');
  await expect(card).toContainText('not official NHL statistics');
  await card.getByText('Validation & access details').click();
  await expect(card).toContainText('Non-commercial use under onice.dev terms');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Puck Nightly shot-level open data shows CC BY 4.0 attribution and works across pages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=pucknightly#/shot-lab');

  await expect(page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · For' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Filtered attempt count' })).toHaveText(
    /[\d,]+ attempts?/,
  );
  const credit = page.getByRole('link', {
    name: 'Source: Puck Nightly (pucknightly.com)',
  }).first();
  await expect(credit).toBeVisible();
  await expect(credit).toHaveAttribute('href', 'https://pucknightly.com/');
  await expect(page.locator('.shot-lab__credit')).toContainText('model xg:v1.0@2026-12-21');
  await expect(page.locator('.shot-lab__credit')).toContainText('synced 2026-12-24');
  await expect(page.getByRole('group', { name: 'Perspective' })).toBeVisible();

  await page.goto('/?team=ANA&model=pucknightly#/models');
  const card = page.getByRole('article', { name: 'Puck Nightly' });
  await expect(card).toHaveAttribute('data-provider-status', 'enabled');
  await expect(card).toContainText('Shot-level xG');
  await expect(card).toContainText('CC BY 4.0');
  await card.getByText('Validation & access details').click();
  await expect(card).toContainText('Current-season open tables under CC BY 4.0 only');
  await expect(card).toContainText('Shootouts and blocked attempts are omitted');
  await expect(card).toContainText('Source: Puck Nightly (pucknightly.com)');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

const ONICE_UNAVAILABLE_STATES = [
  {
    name: 'missing key',
    patch: {
      status: 'unavailable',
      configStatus: 'unconfigured',
      reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
      modelVersion: null,
      syncedAt: null,
      capabilities: null,
      href: null,
    },
    expectedStatus: 'unconfigured',
    expectedNotice: /onice\.dev is unconfigured/i,
  },
  {
    name: 'credit and rate limit',
    patch: {
      status: 'unavailable',
      configStatus: 'configured',
      reason:
        'onice.dev free plan quota exceeded: 3,000 credits per month, 100 credits per day, and 30 calls per minute.',
      modelVersion: null,
      syncedAt: null,
      capabilities: null,
      href: null,
    },
    expectedStatus: 'unavailable',
    expectedNotice: /quota exceeded/i,
  },
  {
    name: 'plan denial',
    patch: {
      status: 'unavailable',
      configStatus: 'configured',
      reason:
        'onice.dev free plan does not allow paid-plan endpoints such as shots; use aggregate tables only.',
      modelVersion: null,
      syncedAt: null,
      capabilities: null,
      href: null,
    },
    expectedStatus: 'unavailable',
    expectedNotice: /free plan does not allow paid-plan endpoints/i,
  },
] as const;

test('onice.dev unavailable states fall back explicitly with actionable messaging', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const baseLeague = await loadLeague(request);
  let currentPatch: Record<string, unknown> = ONICE_UNAVAILABLE_STATES[0].patch;
  await page.route('**/snapshots/*/league.json', (route) =>
    route.fulfill({ json: leagueWithOnice(baseLeague, currentPatch) }),
  );
  const errors = collectPageErrors(page);

  for (const state of ONICE_UNAVAILABLE_STATES) {
    currentPatch = state.patch;
    await page.goto('/?team=ANA&model=onice#/models');
    await expect(page.getByRole('heading', { level: 1, name: 'Model Hub' })).toBeVisible();
    const notice = page.locator('.model-fallback-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(state.expectedNotice);
    await expect(notice).toContainText('MoneyPuck is now the active model.');
    await expect(page).toHaveURL(/model=moneypuck/);

    const card = page.getByRole('article', { name: 'onice.dev' });
    await expect(card).toHaveAttribute('data-provider-status', state.expectedStatus);
    await expect(card).toContainText(state.patch.reason);
    await expect(card).toContainText('Aggregate-only');
    const activeCard = page.getByRole('article', { name: 'MoneyPuck' });
    await expect(activeCard).toContainText('Active model');
    await expect(activeCard).not.toContainText('onice.dev calculations');
    expect(await page.evaluate(() => localStorage.getItem('datadeke:active-model'))).toBe(
      'moneypuck',
    );
  }

  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
