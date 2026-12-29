import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

const STANDINGS_URL = '/?team=ANA&model=moneypuck#/standings';

test('Conference standings tables render all 32 teams with seeds, qualified rows, bars, L10, and streaks', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(STANDINGS_URL);

  const east = page.getByRole('table', { name: 'Eastern Conference standings' });
  const west = page.getByRole('table', { name: 'Western Conference standings' });
  await expect(east).toBeVisible();
  await expect(west).toBeVisible();
  await expect(east.locator('tbody tr')).toHaveCount(16);
  await expect(west.locator('tbody tr')).toHaveCount(16);
  await expect(east.locator('tr.standings-row--qualified')).toHaveCount(8);
  await expect(west.locator('tr.standings-row--qualified')).toHaveCount(8);

  const headers = await east.locator('thead th').allTextContents();
  expect(headers).toEqual(['#', 'Team', 'GP', 'W', 'L', 'OTL', 'PTS', 'Goal diff', 'L10', 'Strk']);
  expect(await east.locator('thead th').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('scope')))).toEqual(
    Array(10).fill('col'),
  );

  const carolina = east.locator('tbody tr').first();
  await expect(carolina).toContainText('CAR');
  await expect(carolina).toContainText('D1');
  await expect(carolina).toContainText('L1');
  await expect(carolina).toContainText('+66');
  await expect(carolina).toContainText('7–3–0');
  await expect(carolina).toHaveClass(/standings-row--qualified/);
  await expect(carolina.locator('.standings-seed--division')).toBeVisible();
  await expect(carolina.locator('.dd-badge--danger')).toBeVisible();

  // A wild card with more points is ranked ahead of a division seed; badges are not ordering claims.
  const eastRows = east.locator('tbody tr');
  const buffaloIndex = await eastRows.evaluateAll((rows) =>
    rows.findIndex((row) => row.textContent?.includes('BUF')),
  );
  const islandersIndex = await eastRows.evaluateAll((rows) =>
    rows.findIndex((row) => row.textContent?.includes('NYI')),
  );
  expect(buffaloIndex).toBeGreaterThanOrEqual(0);
  expect(islandersIndex).toBeGreaterThan(buffaloIndex);
  await expect(eastRows.nth(buffaloIndex)).toContainText('WC2');
  await expect(eastRows.nth(buffaloIndex).locator('.standings-seed--wildcard')).toBeVisible();
  await expect(eastRows.nth(islandersIndex)).toContainText('D3');
  await expect(east.locator('tr.standings-row--qualified').nth(0)).toBeVisible();

  const edmonton = west.locator('tbody tr').first();
  await expect(edmonton).toContainText('EDM');
  await expect(edmonton).toContainText('D1');
  await expect(edmonton).toContainText('W3');
  await expect(edmonton).toContainText('+36');
  await expect(edmonton).toContainText('9–1–0');
  await expect(edmonton.locator('.dd-badge--success')).toBeVisible();
  const oilersFill = edmonton.locator('.standings-goal-diff__fill');
  await expect(oilersFill).toHaveAttribute('data-sign', 'positive');
  expect(await oilersFill.evaluate((element) => (element as HTMLElement).style.left)).toBe('50%');
  expect(
    Number.parseFloat(await oilersFill.evaluate((element) => (element as HTMLElement).style.width)),
  ).toBeCloseTo((36 / 66) * 50, 2);

  const vancouver = west.locator('tbody tr').filter({ hasText: 'VAN' });
  await expect(vancouver).toContainText('−63');
  await expect(vancouver).toHaveClass(/standings-row--outside/);
  await expect(vancouver.locator('.standings-goal-diff__fill')).toHaveAttribute('data-sign', 'negative');

  const lightning = east.locator('tbody tr').filter({ hasText: 'TBL' });
  await expect(lightning).toContainText('OT1');
  await expect(lightning.locator('.dd-badge--warning')).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Eastern Conference' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Western Conference' })).toBeVisible();
  await expect(page.getByText('8 qualified').first()).toBeVisible();

  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Conference tables collapse secondary columns below 760px and fit without horizontal scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = collectPageErrors(page);
  await page.goto(STANDINGS_URL);

  for (const name of ['Eastern Conference standings', 'Western Conference standings']) {
    const table = page.getByRole('table', { name });
    await expect(table).toBeVisible();
    const secondaryHeaders = table.locator('th[data-priority="secondary"]');
    const secondaryCells = table.locator('td[data-priority="secondary"]');
    await expect(secondaryHeaders).toHaveCount(4);
    await expect(secondaryCells).toHaveCount(64);
    for (const header of await secondaryHeaders.all()) {
      await expect(header).toBeHidden();
    }
    await expect(secondaryCells.first()).toBeHidden();

    const primaryHeaderTexts = await table
      .locator('th[data-priority="primary"]')
      .allTextContents();
    expect(primaryHeaderTexts).toEqual(['#', 'Team', 'GP', 'PTS', 'Goal diff', 'Strk']);
    const primaryHeaders = table.locator('th[data-priority="primary"]');
    await expect(primaryHeaders).toHaveCount(6);
    for (const header of await primaryHeaders.all()) {
      await expect(header).toBeVisible();
    }

    const wrapper = table.locator('..');
    const widths = await wrapper.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(widths.scrollWidth).toBeLessThanOrEqual(widths.clientWidth + 1);

    const firstCells = table.locator('tbody tr').first().locator('td');
    await expect(firstCells.nth(0)).toBeVisible();
    await expect(firstCells.nth(1)).toBeVisible();
    await expect(firstCells.nth(2)).toBeVisible();
    await expect(firstCells.nth(3)).toBeHidden();
    await expect(firstCells.nth(6)).toBeVisible();
    await expect(firstCells.nth(7)).toBeVisible();
    await expect(firstCells.nth(8)).toBeHidden();
    await expect(firstCells.nth(9)).toBeVisible();
    await expect(firstCells.nth(7).locator('.standings-goal-diff__track')).toBeVisible();
  }

  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Conference tables show secondary columns at the 760px breakpoint', async ({ page }) => {
  await page.goto(STANDINGS_URL);
  const table = page.getByRole('table', { name: 'Eastern Conference standings' });
  const secondaryHeader = table.locator('th[data-priority="secondary"]').first();

  await page.setViewportSize({ width: 759, height: 900 });
  await expect(secondaryHeader).toBeHidden();

  await page.setViewportSize({ width: 760, height: 900 });
  await expect(secondaryHeader).toBeVisible();
  await expectNoDocumentOverflow(page);
});
