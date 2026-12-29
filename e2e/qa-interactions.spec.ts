import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

test('keyboard-only navigation, skip link, visible focus, and page changes work', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/#/overview');
  await expect(page.getByRole('heading', { level: 1, name: 'Anaheim Ducks' })).toBeVisible();

  await page.keyboard.press('Tab');
  const skipLink = page.locator('.skip-link');
  await expect(skipLink).toBeFocused();
  const skipStyle = await skipLink.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      transform: style.transform,
    };
  });
  expect(skipStyle.outlineStyle).toBe('solid');
  expect(skipStyle.outlineWidth).toBeGreaterThanOrEqual(2);
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();

  await page.goto('/#/overview');
  await expect(page.getByRole('heading', { level: 1, name: 'Anaheim Ducks' })).toBeVisible();
  await page.keyboard.press('Tab'); // Skip to content
  await page.keyboard.press('Tab'); // Brand
  await page.keyboard.press('Tab'); // Overview
  await page.keyboard.press('Tab'); // Shot Lab
  const shotLabLink = page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Shot Lab', exact: true });
  await expect(shotLabLink).toBeFocused();
  const linkFocus = await shotLabLink.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      focusVisible: element.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
    };
  });
  expect(linkFocus.focusVisible).toBe(true);
  expect(linkFocus.outlineStyle).toBe('solid');
  expect(linkFocus.outlineWidth).toBeGreaterThanOrEqual(2);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Shot Lab' })).toBeVisible();
  await expect(page).toHaveURL(/#\/shot-lab/);
  await expect(
    page.getByRole('navigation', { name: 'Primary' }).getByRole('link', {
      name: 'Shot Lab',
      exact: true,
    }),
  ).toHaveAttribute('aria-current', 'page');

  expect(errors).toEqual([]);
});

test('Players leaderboard sorting and row selection work from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/players');

  const table = page.getByRole('table', { name: 'League-wide skater leaderboard' });
  await expect(table).toBeVisible({ timeout: 20000 });
  const playerHeader = table.getByRole('button', { name: 'Player' });
  await playerHeader.focus();
  await page.keyboard.press('Enter');
  await expect(table.getByRole('columnheader', { name: 'Player' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  await page.keyboard.press('Enter');
  await expect(table.getByRole('columnheader', { name: 'Player' })).toHaveAttribute(
    'aria-sort',
    'descending',
  );

  const rows = table.locator('tbody tr');
  const secondRowName = await rows.nth(1).locator('.leaderboard__name').textContent();
  expect(secondRowName).toBeTruthy();
  await rows.nth(1).focus();
  await page.keyboard.press(' ');
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: 'Player card' })).toBeVisible();
  await expect(
    page.locator('.player-card__name'),
  ).toHaveText(secondRowName ?? '');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Standings pace map exposes touch tooltips on a touch device', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/standings');

  const chart = page.getByRole('img', { name: /League pace map for 32 teams/ });
  await expect(chart).toBeVisible();
  const bubble = page.locator('.pace-map__dot path').first();
  const box = await bubble.boundingBox();
  expect(box).not.toBeNull();
  await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('Edmonton Oilers');
  await expect(tooltip).toContainText('D1 · Division seed');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('league snapshot error and retry recover the page cleanly', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  let leagueRequests = 0;
  await page.route('**/snapshots/*/league.json', async (route) => {
    leagueRequests += 1;
    if (leagueRequests === 1) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'unavailable' }),
      });
      return;
    }
    await route.continue();
  });
  const errors = collectPageErrors(page);
  await page.goto('/#/standings');

  const alert = page.getByRole('alert').filter({ hasText: 'League standings unavailable' });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('HTTP 503');
  await alert.getByRole('button', { name: 'Retry snapshot' }).click();
  await expect(
    page.getByText('NHL standings snapshot · 2026-12-24', { exact: true }),
  ).toBeVisible();
  await expect(page.locator('.pace-map__dot path')).toHaveCount(32);
  expect(leagueRequests).toBeGreaterThanOrEqual(2);
  await expectNoDocumentOverflow(page);
  // The injected 503 is the expected league failure; no app or runtime errors.
  expect(
    errors.filter(
      (error) =>
        !/Failed to load resource: the server responded with a status of 503/.test(error),
    ),
  ).toEqual([]);
});

test('provider snapshot failure shows an error state and recovers on retry', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  let providerRequests = 0;
  await page.route('**/snapshots/*/providers/moneypuck/teams.json', async (route) => {
    providerRequests += 1;
    if (providerRequests === 1) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'unavailable' }),
      });
      return;
    }
    await route.continue();
  });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/overview');

  const errorState = page
    .getByRole('alert')
    .filter({ hasText: 'Active model snapshot unavailable' });
  await expect(errorState).toBeVisible({ timeout: 30000 });
  await expect(errorState).toContainText('HTTP 503');
  await errorState.getByRole('button', { name: 'Retry snapshot' }).click();
  await expect(page.getByRole('list', { name: 'Team KPI snapshot' })).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByText('Active model snapshot unavailable')).toHaveCount(0);
  expect(providerRequests).toBeGreaterThanOrEqual(2);
  await expectNoDocumentOverflow(page);
  // The injected 503 is the expected provider failure; no app or runtime errors.
  expect(
    errors.filter(
      (error) =>
        !/Failed to load resource: the server responded with a status of 503/.test(error),
    ),
  ).toEqual([]);
});

test('loading state is announced while the league snapshot is in flight', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.route('**/snapshots/*/league.json', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.goto('/#/standings');
  const loading = page.getByText('Loading league standings');
  await expect(loading).toBeVisible();
  await expect(loading.locator('xpath=ancestor::*[@data-state]').first()).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await expect(
    page.getByText('NHL standings snapshot · 2026-12-24', { exact: true }),
  ).toBeVisible();
});
