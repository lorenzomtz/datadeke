import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectPageErrors, expectNoDocumentOverflow } from './helpers';

for (const viewport of VIEWPORTS) {
  test(`Goaltending card renders and reflows at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);
    await page.goto('/?team=ANA&model=moneypuck#/overview');

    await expect(page.getByRole('heading', { name: 'Goaltending (GSAx)' })).toBeVisible();
    const list = page.getByRole('list', { name: 'Goaltenders for Anaheim Ducks' });
    await expect(list).toBeVisible();
    await expect(list.getByRole('listitem')).toHaveCount(2);

    const dostal = list.getByRole('listitem').filter({ hasText: 'Lukas Dostal' });
    await expect(dostal.getByText('Starter')).toBeVisible();
    await expect(dostal.getByText('#1 · 19 GP')).toBeVisible();
    await expect(dostal.getByText('−12.93')).toBeVisible();
    await expect(dostal.getByText(/DataDeke derived · xG allowed − goals allowed/i)).toBeVisible();
    await expect(dostal.getByText('54.1')).toBeVisible();
    const dostalStats = dostal.getByLabel('Official NHL stats for Lukas Dostal');
    await expect(dostalStats.getByText('GAA')).toBeVisible();
    await expect(dostalStats.getByText('4.00', { exact: true })).toBeVisible();
    await expect(dostalStats.getByText('SV%')).toBeVisible();
    await expect(dostalStats.getByText('84.8%', { exact: true })).toBeVisible();
    await expect(dostalStats.getByText('Goals allowed')).toBeVisible();
    await expect(dostalStats.getByText('67', { exact: true })).toBeVisible();
    await expect(dostalStats.getByText('Saves')).toBeVisible();
    await expect(dostalStats.getByText('375', { exact: true })).toBeVisible();
    await expect(dostalStats.getByText('Shutouts')).toBeVisible();
    await expect(dostalStats.getByText('0', { exact: true })).toBeVisible();

    const husso = list.getByRole('listitem').filter({ hasText: 'Ville Husso' });
    await expect(husso.getByText('Backup')).toBeVisible();
    await expect(husso.getByText('−4.31')).toBeVisible();
    await expect(husso.getByText('39.6')).toBeVisible();

    await expect(
      page.getByText(/Showing the top 2 of 3 active roster goalies by games played/i),
    ).toBeVisible();
    await expect(page.getByText(/positive is good; negative is below expected/i)).toBeVisible();
    await expect(page.getByRole('link', { name: 'xG data: MoneyPuck.com' }).first()).toBeVisible();
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Goaltending values update when the active model changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/overview');

  const initialList = page.getByRole('list', { name: 'Goaltenders for Anaheim Ducks' });
  const initialDostal = initialList.getByRole('listitem').filter({ hasText: 'Lukas Dostal' });
  await expect(initialDostal.getByText('−12.93')).toBeVisible();
  await expect(initialDostal.getByText(/DataDeke derived/i)).toBeVisible();

  await page.getByRole('button', { name: /^Model MoneyPuck/ }).click();
  await page.getByRole('menuitemradio', { name: /Puck Nightly/ }).click();
  await expect(page).toHaveURL(/\?team=ANA&model=pucknightly#\/overview/);

  const updatedList = page.getByRole('list', { name: 'Goaltenders for Anaheim Ducks' });
  await expect(updatedList).toBeVisible({ timeout: 20000 });
  const updatedDostal = updatedList.getByRole('listitem').filter({ hasText: 'Lukas Dostal' });
  await expect(updatedDostal.getByText('−13.95')).toBeVisible();
  await expect(updatedDostal.getByText('Provider-published GSAx')).toBeVisible();
  await expect(updatedDostal.getByText('53.0')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
