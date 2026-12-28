import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

const PLAYERS_URL = '/?team=ANA&model=moneypuck#/players';

test('Players skater leaderboard sorts, searches, selects, and switches to all 32 teams', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(PLAYERS_URL);

  const heading = page.getByRole('heading', {
    level: 2,
    name: 'League-wide skater leaderboard',
  });
  await expect(heading).toBeVisible();
  const count = page.getByRole('status', { name: 'Leaderboard result count' });
  await expect(count).toHaveText('Showing 28 of 28 skaters', { timeout: 15000 });
  await expect(page.getByText(/Anaheim Ducks · All skaters/)).toBeVisible();
  const table = page.getByRole('table', { name: 'League-wide skater leaderboard' });
  const headers = table.getByRole('columnheader');
  const headerTexts = await headers.evaluateAll((nodes) =>
    nodes.map((node) => (node.textContent ?? '').replace(/[▲▼↕]/g, '').trim()),
  );
  expect(headerTexts).toEqual([
    'Player',
    'Pos',
    'GP',
    'G',
    'A',
    'PTS',
    'xG',
    'G−xG',
    'xG/60',
    'SOG',
    'SH%',
  ]);
  const gmHeader = table.getByRole('columnheader', { name: 'G−xG' });
  await expect(gmHeader).toHaveAttribute('aria-sort', 'descending');
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(28);
  await expect(rows.nth(0)).toContainText('Cutter Gauthier');
  await expect(rows.nth(0)).toContainText('ANA · #');
  await expect(rows.nth(0)).toContainText('+13.5');
  await expect(rows.nth(1)).toContainText('Stian Solberg');
  await expect(rows.nth(1)).toContainText('+2.2');

  // Sort Player column: first click ascending, second descending.
  await table.getByRole('button', { name: 'Player' }).click();
  await expect(table.getByRole('columnheader', { name: 'Player' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  await expect(rows.nth(0)).toContainText('A.J. Greer');
  await table.getByRole('button', { name: 'Player' }).click();
  await expect(table.getByRole('columnheader', { name: 'Player' })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await expect(rows.nth(0)).not.toContainText('A.J. Greer');
  await table.getByRole('button', { name: 'G−xG' }).click();
  await expect(gmHeader).toHaveAttribute('aria-sort', 'descending');
  await expect(rows.nth(0)).toContainText('Cutter Gauthier');

  // Search and clear.
  const search = page.getByRole('searchbox', { name: 'Search skaters' });
  await search.fill('cutter');
  await expect(count).toHaveText('Showing 1 of 28 skaters');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table.locator('tbody tr').nth(0)).toContainText('Cutter Gauthier');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toHaveValue('');
  await expect(count).toHaveText('Showing 28 of 28 skaters');
  await expect(page.getByRole('button', { name: 'Clear search' })).toBeDisabled();

  // Row selection via click and keyboard.
  await table.locator('tbody tr').nth(0).click();
  await expect(table.locator('tbody tr').nth(0)).toHaveAttribute('aria-selected', 'true');
  await table.locator('tbody tr').nth(1).press('Enter');
  await expect(table.locator('tbody tr').nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(table.locator('tbody tr').nth(0)).toHaveAttribute('aria-selected', 'false');

  // All 32 teams with the 10 GP minimum, scrolling, and sticky header.
  const scope = page.getByRole('group', { name: 'Leaderboard scope' });
  await scope.getByText('All 32 teams', { exact: true }).click();
  await expect(count).toHaveText('Showing 692 of 692 skaters', { timeout: 15000 });
  await expect(page.getByText(/All 32 teams · minimum 10 GP/)).toBeVisible();
  const wrapper = page.locator('.leaderboard__table');
  await expect(wrapper).toHaveClass(/dd-table-wrap--scroll/);
  await expect(wrapper).toHaveClass(/dd-table-wrap--sticky/);
  await expect(table.locator('thead th').first()).toHaveCSS('position', 'sticky');

  // Empty search state.
  await search.fill('no-such-skater-xyz');
  await expect(count).toHaveText('Showing 0 of 692 skaters');
  await expect(page.getByText(/No skaters match/i)).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Players skater leaderboard keeps primary columns on mobile without overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = collectPageErrors(page);
  await page.goto(PLAYERS_URL);

  const table = page.getByRole('table', { name: 'League-wide skater leaderboard' });
  await expect(table).toBeVisible({ timeout: 15000 });
  const secondaryHeaders = table.locator('th[data-priority="secondary"]');
  await expect(secondaryHeaders).toHaveCount(7);
  await expect(secondaryHeaders.first()).toBeHidden();
  const primaryHeaders = table.locator('th[data-priority="primary"]');
  await expect(primaryHeaders).toHaveCount(4);
  const primaryTexts = await primaryHeaders.evaluateAll((nodes) =>
    nodes.map((node) => (node.textContent ?? '').replace(/[▲▼↕]/g, '').trim()),
  );
  expect(primaryTexts).toEqual(['Player', 'PTS', 'xG', 'G−xG']);
  for (const header of await primaryHeaders.all()) {
    await expect(header).toBeVisible();
  }
  const firstRowCells = table.locator('tbody tr').first().locator('td');
  await expect(firstRowCells.nth(0)).toBeVisible();
  await expect(firstRowCells.nth(2)).toBeHidden();
  await expect(firstRowCells.nth(5)).toBeVisible();
  await expect(firstRowCells.nth(6)).toBeVisible();
  await expect(firstRowCells.nth(7)).toBeVisible();
  const wrapper = page.locator('.leaderboard__table');
  const widths = await wrapper.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(widths.scrollWidth).toBeLessThanOrEqual(widths.clientWidth + 1);
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
