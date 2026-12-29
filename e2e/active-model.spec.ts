import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

test('default model, keyboard switching, persistence, attribution, and no blended data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA#/overview');

  await expect(page).toHaveURL(/model=moneypuck/);
  await expect(page.getByRole('heading', { level: 1, name: 'Anaheim Ducks' })).toBeVisible();
  const moneyPuckCredit = page.getByRole('link', { name: 'xG data: MoneyPuck.com' }).first();
  await expect(moneyPuckCredit).toBeVisible();
  await expect(moneyPuckCredit).toHaveAttribute('href', 'https://moneypuck.com/');
  await expect(page.locator('.overview-team-header__model')).toContainText(
    'model moneypuck-xg-2026-2027',
  );
  await expect(page.locator('.overview-team-header__model')).toContainText('synced 2026-12-24');
  expect(await page.evaluate(() => localStorage.getItem('datadeke:active-model'))).toBe(
    'moneypuck',
  );

  const trigger = page.getByRole('button', { name: /^Model MoneyPuck/ });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Select active model' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitemradio')).toHaveCount(4);
  await expect(menu.getByRole('menuitemradio', { name: /MoneyPuck/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitemradio', { name: /Puck Nightly/ })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(/\?team=ANA&model=pucknightly#\/overview/);
  await expect(page.getByRole('button', { name: /^Model Puck Nightly/ })).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('datadeke:active-model'))).toBe(
    'pucknightly',
  );
  const puckCredit = page.getByRole('link', {
    name: 'Source: Puck Nightly (pucknightly.com)',
  }).first();
  await expect(puckCredit).toBeVisible();
  await expect(puckCredit).toHaveAttribute('href', 'https://pucknightly.com/');
  await expect(page.locator('.overview-team-header__model')).toContainText(
    'model xg:v1.0@2026-12-21',
  );
  await expect(page.locator('.overview-team-header__model')).toContainText('synced 2026-12-24');
  await expect(page.getByRole('link', { name: 'xG data: MoneyPuck.com' })).toHaveCount(0);

  await page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Shot Lab', exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · For' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Filtered attempt count' })).toHaveText(
    /[\d,]+ attempts?/,
  );
  await expect(
    page.getByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' }).first(),
  ).toBeVisible();
  await expect(page.locator('.shot-lab__credit')).toContainText('model xg:v1.0@2026-12-21');
  await expect(page.getByRole('link', { name: 'xG data: MoneyPuck.com' })).toHaveCount(0);

  await page.reload();
  await expect(page).toHaveURL(/model=pucknightly/);
  await expect(page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · For' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' }).first(),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('datadeke:active-model'))).toBe(
    'pucknightly',
  );
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('unavailable and unknown URL models fall back to the default with explicit notices', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const errors = collectPageErrors(page);

  await page.goto('/?team=ANA&model=naturalstattrick#/overview');
  const unavailableNotice = page.locator('.model-fallback-notice');
  await expect(unavailableNotice).toBeVisible();
  await expect(unavailableNotice).toContainText('Natural Stat Trick is unavailable');
  await expect(unavailableNotice).toContainText(
    /rejected the configured access key|not approved yet/i,
  );
  await expect(unavailableNotice).toContainText('MoneyPuck is now the active model.');
  await expect(page).toHaveURL(/model=moneypuck/);
  expect(await page.evaluate(() => localStorage.getItem('datadeke:active-model'))).toBe(
    'moneypuck',
  );
  await expect(
    page.getByRole('link', { name: 'xG data: MoneyPuck.com' }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Natural Stat Trick (naturalstattrick.com)' }),
  ).toHaveCount(0);

  await page.goto('/?team=ANA&model=not-a-model#/overview');
  const unknownNotice = page.locator('.model-fallback-notice');
  await expect(unknownNotice).toBeVisible();
  await expect(unknownNotice).toContainText('Unknown model “not-a-model”');
  await expect(unknownNotice).toContainText('MoneyPuck is now the active model.');
  await expect(page).toHaveURL(/model=moneypuck/);
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('model comparison shows per-provider values, attribution, and coverage exclusions without blending', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/models');

  const table = page.getByRole('table', {
    name: 'Model comparison for xG for across teams',
  });
  await expect(table).toBeVisible({ timeout: 30000 });
  await expect(table.locator('tbody tr')).toHaveCount(32);

  const headers = table.locator('thead th');
  await expect(headers).toHaveCount(4);
  const headerText = (await headers.allTextContents()).join(' | ');
  expect(headerText).toContain('MoneyPuck');
  expect(headerText).toContain('onice.dev');
  expect(headerText).toContain('Puck Nightly');
  expect(headerText).not.toMatch(/average|blended/i);
  await expect(
    headers.filter({ has: page.getByRole('link', { name: 'xG data: MoneyPuck.com' }) }),
  ).toHaveCount(1);
  await expect(
    headers.filter({ has: page.getByRole('link', { name: 'Data: onice.dev' }) }),
  ).toHaveCount(1);
  await expect(
    headers.filter({
      has: page.getByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' }),
    }),
  ).toHaveCount(1);
  expect(headerText).toContain('moneypuck-xg-2026-2027');
  expect(headerText).toContain('onice-metrics-3');

  const anaheimRow = table.locator('tbody tr').filter({ hasText: 'Anaheim Ducks' });
  await expect(anaheimRow).toHaveCount(1);
  const cells = anaheimRow.locator('td');
  await expect(cells).toHaveCount(4);
  for (const index of [1, 2, 3]) {
    await expect(cells.nth(index)).toHaveText(/^\d+\.\d{2}(provider|derived)?$/);
  }
  expect(await cells.nth(1).textContent()).not.toBe(await cells.nth(2).textContent());
  expect(await cells.nth(2).textContent()).not.toBe(await cells.nth(3).textContent());

  const coverage = page.getByRole('region', { name: 'Provider coverage' });
  const items = coverage.locator('.comparison-coverage__item');
  await expect(items).toHaveCount(4);
  await expect(coverage.locator('[data-provider-id="moneypuck"][data-included="true"]')).toBeVisible();
  await expect(coverage.locator('[data-provider-id="onice"][data-included="true"]')).toBeVisible();
  await expect(coverage.locator('[data-provider-id="pucknightly"][data-included="true"]')).toBeVisible();
  const nst = coverage.locator('[data-provider-id="naturalstattrick"][data-included="false"]');
  await expect(nst).toBeVisible();
  await expect(nst).toContainText('Excluded');
  await expect(nst).toContainText(
    /rejected the configured access key|not approved yet/i,
  );

  const chart = page.locator('svg[aria-label*="Provider comparison scatter for xG for"]');
  await expect(chart).toBeVisible();
  await expect(chart).toHaveAttribute(
    'aria-label',
    /MoneyPuck versus onice\.dev and Puck Nightly/,
  );
  await expect(chart).toHaveAttribute('aria-description', /descriptive model differences/);
  const legend = page.locator('.comparison-legend');
  await expect(legend).toContainText('onice.dev');
  await expect(legend).toContainText('Puck Nightly');
  await expect(page.getByText(/never interpolated, blended, or filled/)).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
