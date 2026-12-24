import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectPageErrors, expectNoDocumentOverflow } from './helpers';

for (const viewport of VIEWPORTS) {
  test(`Recent form card renders and reflows at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);
    await page.goto('/?team=ANA&model=moneypuck#/overview');

    await expect(page.getByRole('heading', { name: 'Recent form' })).toBeVisible();
    await expect(page.getByText('Last 5 · 3-2-0')).toBeVisible();
    const list = page.getByRole('list', {
      name: 'Last five completed games for Anaheim Ducks',
    });
    await expect(list).toBeVisible();
    const rows = list.getByRole('listitem');
    await expect(rows).toHaveCount(5);

    const first = rows.nth(0);
    await expect(first.getByText('W', { exact: true })).toBeVisible();
    await expect(first.getByText('Dec 22, 2026')).toBeVisible();
    await expect(first.getByText('vs', { exact: true })).toBeVisible();
    await expect(first.getByText('Golden Knights')).toBeVisible();
    await expect(first.getByRole('img', { name: 'Golden Knights logo' })).toBeVisible();
    await expect(first.getByText('3–1')).toBeVisible();
    await expect(first.getByText('xGF 4.38')).toBeVisible();
    await expect(first.getByText('xGA 2.77')).toBeVisible();

    const second = rows.nth(1);
    await expect(second.getByText('L', { exact: true })).toBeVisible();
    await expect(second.getByText('@', { exact: true })).toBeVisible();
    await expect(second.getByText('Oilers')).toBeVisible();
    await expect(second.getByText('2–3')).toBeVisible();
    await expect(second.getByText('xGF 4.84')).toBeVisible();
    await expect(second.getByText('xGA 4.02')).toBeVisible();

    const footer = page.getByLabel('Recent form standings for Anaheim Ducks');
    await expect(footer).toContainText('Current streak');
    await expect(footer).toContainText('W1');
    await expect(footer).toContainText('Last 10');
    await expect(footer).toContainText('6-3-1');
    await expect(footer).toContainText('Division rank');
    await expect(footer).toContainText('4th in Pacific');

    await expect(
      page.getByText(
        'Official results, dates, and standings: NHL snapshot · 2026-12-24. xGF–xGA: active model game log.',
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'xG data: MoneyPuck.com' }).first(),
    ).toBeVisible();
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Recent form xG values update when the active model changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/overview');

  const list = page.getByRole('list', {
    name: 'Last five completed games for Anaheim Ducks',
  });
  const first = list.getByRole('listitem').nth(0);
  await expect(first.getByText('xGF 4.38')).toBeVisible();
  await expect(first.getByText('xGA 2.77')).toBeVisible();

  await page.getByRole('button', { name: 'Model: MoneyPuck' }).click();
  await page.getByRole('menuitemradio', { name: /Puck Nightly/ }).click();
  await expect(page).toHaveURL(/\?team=ANA&model=pucknightly#\/overview/);

  const updatedList = page.getByRole('list', {
    name: 'Last five completed games for Anaheim Ducks',
  });
  await expect(updatedList).toBeVisible();
  const updatedFirst = updatedList.getByRole('listitem').nth(0);
  await expect(updatedFirst.getByText('xGF 4.13')).toBeVisible();
  await expect(updatedFirst.getByText('xGA 2.34')).toBeVisible();
  await expect(updatedFirst.getByText('3–1')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' }).first(),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('Recent form remains usable while switching models at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/overview');

  await expect(page.getByRole('heading', { name: 'Recent form' })).toBeVisible();
  await expectNoDocumentOverflow(page);

  await page.getByRole('button', { name: 'Model: MoneyPuck' }).click();
  await page.getByRole('menuitemradio', { name: /Puck Nightly/ }).click();
  await expect(page).toHaveURL(/\?team=ANA&model=pucknightly#\/overview/);
  await expect(page.getByText('xGF 4.13')).toBeVisible();
  await expect(page.getByText('xGA 2.34')).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Recent form follows the selected team', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/?team=EDM&model=moneypuck#/overview');

  await expect(page.getByText('Last 5 · 4-1-0')).toBeVisible();
  const list = page.getByRole('list', {
    name: 'Last five completed games for Edmonton Oilers',
  });
  await expect(list).toBeVisible();
  const first = list.getByRole('listitem').nth(0);
  await expect(first.getByText('Ducks')).toBeVisible();
  await expect(first.getByText('3–2')).toBeVisible();
  const footer = page.getByLabel('Recent form standings for Edmonton Oilers');
  await expect(footer).toContainText('W3');
  await expect(footer).toContainText('9-1-0');
  await expect(footer).toContainText('1st in Pacific');
});
