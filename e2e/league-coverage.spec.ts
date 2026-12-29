import { expect, test, type APIRequestContext } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

type LeagueTeam = { abbrev: string; name: string };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function loadTeams(request: APIRequestContext): Promise<LeagueTeam[]> {
  const pointerResponse = await request.get('/data/current.json');
  expect(pointerResponse.ok()).toBe(true);
  const pointer = (await pointerResponse.json()) as { snapshotId: string };
  const response = await request.get(
    `/data/snapshots/${pointer.snapshotId}/league.json`,
  );
  expect(response.ok()).toBe(true);
  const league = (await response.json()) as { teams: LeagueTeam[] };
  return league.teams;
}

test.describe.configure({ mode: 'parallel' });

for (const chunkIndex of [0, 1, 2, 3]) {
  test(`all 32 teams cover Overview, Shot Lab, and Players (chunk ${chunkIndex + 1} of 4)`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const errors = collectPageErrors(page);
    const teams = await loadTeams(request);
    expect(teams).toHaveLength(32);
    const chunk = teams.slice(chunkIndex * 8, chunkIndex * 8 + 8);

    await page.goto('/?team=ANA&model=moneypuck#/overview');
    await expect(page.getByRole('heading', { level: 1, name: 'Anaheim Ducks' })).toBeVisible({
      timeout: 20000,
    });

    for (const team of chunk) {
      await page.getByRole('button', { name: /^Team / }).click();
      const option = page.getByRole('menuitemradio', {
        name: new RegExp(`^${escapeRegExp(team.name)} `),
      });
      await expect(option).toBeVisible();
      await option.click();
      await expect(
        page.getByRole('button', {
          name: new RegExp(`^Team ${escapeRegExp(team.name)} `),
        }),
      ).toBeVisible();
      await page.evaluate(() => {
        window.location.hash = '#/overview';
      });
      await expect(
        page.getByRole('heading', { level: 1, name: team.name, exact: true }),
      ).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole('list', { name: 'Team KPI snapshot' })).toBeVisible({
        timeout: 20000,
      });
      await expect(page.locator('.dd-state--error')).toHaveCount(0);

      await page.evaluate(() => {
        window.location.hash = '#/shot-lab';
      });
      await expect(
        page.getByRole('heading', { level: 2, name: `${team.name} · For`, exact: true }),
      ).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole('status', { name: 'Filtered attempt count' })).toHaveText(
        /[\d,]+ attempts?/,
        { timeout: 20000 },
      );
      await expect(page.locator('.dd-state--error')).toHaveCount(0);

      await page.evaluate(() => {
        window.location.hash = '#/players';
      });
      await expect(
        page.getByRole('img', {
          name: `Finishing scatter for ${team.name} · Selected team`,
        }),
      ).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole('status', { name: 'Scatter counts' })).toHaveText(
        /[1-9]\d* skaters? shown/,
        { timeout: 20000 },
      );
      await expect(
        page.getByRole('table', { name: 'League-wide skater leaderboard' }),
      ).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole('region', { name: 'Player card' })).toBeVisible();
      await expect(page.locator('.dd-state--error')).toHaveCount(0);
    }

    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Players all-league scope covers skaters from all 32 teams', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  const teams = await loadTeams(request);
  await page.goto('/?team=ANA&model=moneypuck#/players');

  const scope = page.getByRole('group', { name: 'Leaderboard scope' });
  await expect(scope).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('status', { name: 'Leaderboard result count' })).toHaveText(
    'Showing 28 of 28 skaters',
    { timeout: 20000 },
  );
  await scope.getByText('All 32 teams', { exact: true }).click();
  await expect(page.getByRole('status', { name: 'Leaderboard result count' })).toHaveText(
    'Showing 692 of 692 skaters',
    { timeout: 30000 },
  );
  await expect(page.getByText(/All 32 teams · minimum 10 GP/)).toBeVisible();

  const table = page.getByRole('table', { name: 'League-wide skater leaderboard' });
  const covered = await table.locator('tbody tr td:first-child').evaluateAll((cells) => {
    const abbrevs = new Set<string>();
    for (const cell of cells) {
      const match = cell.textContent?.match(/([A-Z]{3}) · #/);
      if (match) {
        abbrevs.add(match[1]);
      }
    }
    return [...abbrevs].sort();
  });
  expect(covered).toEqual([...teams.map((team) => team.abbrev)].sort());
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('asset loading falls back to initials and abbreviations when NHL assets fail', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('https://assets.nhle.com/**', (route) => route.abort());
  const errors = collectPageErrors(page);

  await page.goto('/?team=ANA&model=moneypuck#/overview');
  await expect(page.getByRole('heading', { level: 1, name: 'Anaheim Ducks' })).toBeVisible({
    timeout: 20000,
  });
  const trigger = page.getByRole('button', { name: /^Team Anaheim Ducks/ });
  await expect(trigger.locator('[role="img"][aria-label="Anaheim Ducks logo"]')).toHaveText(
    'ANA',
  );
  await trigger.click();
  const options = page.getByRole('menuitemradio');
  await expect(options).toHaveCount(32);
  const fallbacks = await options.evaluateAll((nodes) =>
    nodes.map((node) => {
      const logo = node.querySelector('[role="img"]');
      return {
        label: logo?.getAttribute('aria-label') ?? '',
        text: (logo?.textContent ?? '').trim(),
      };
    }),
  );
  expect(fallbacks).toHaveLength(32);
  expect(
    fallbacks.every(
      (fallback) => /^[A-Z]{3}$/.test(fallback.text) && / logo$/.test(fallback.label),
    ),
  ).toBe(true);
  expect(new Set(fallbacks.map((fallback) => fallback.text)).size).toBe(32);
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    window.location.hash = '#/shot-lab';
  });
  await expect(page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · For' })).toBeVisible({
    timeout: 20000,
  });
  await expect(
    page.locator('.team-switcher__trigger [role="img"][aria-label="Anaheim Ducks logo"]'),
  ).toHaveText('ANA');

  await page.evaluate(() => {
    window.location.hash = '#/players';
  });
  const card = page.getByRole('region', { name: 'Player card' });
  await expect(card.getByRole('heading', { level: 3, name: 'Cutter Gauthier' })).toBeVisible({
    timeout: 30000,
  });
  const hero = card.locator('.player-card__hero');
  await expect(hero.locator('[role="img"][aria-label="Cutter Gauthier"]')).toHaveText('CG');
  await expect(hero.locator('[role="img"][aria-label="Anaheim Ducks logo"]')).toHaveText('ANA');
  await expect(page.locator('.player-card__hero img')).toHaveCount(0);
  await expectNoDocumentOverflow(page);
  // The aborted image requests are the expected asset failures; no app errors.
  expect(errors.filter((error) => !/Failed to load resource/.test(error))).toEqual([]);
});
