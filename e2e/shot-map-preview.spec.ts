import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectPageErrors, expectNoDocumentOverflow } from './helpers';

for (const viewport of VIEWPORTS) {
  test(`Shot-map preview renders and reflows at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);
    await page.goto('/#/overview');

    await expect(page.getByRole('heading', { name: 'Shot-map xG density preview' })).toBeVisible();
    const rink = page.getByRole('img', {
      name: 'Offensive-zone shot xG density rink for Anaheim Ducks',
    });
    await expect(rink).toBeVisible();
    await expect(rink.locator('.shot-map__bin').first()).toBeVisible();
    await expect(rink.locator('.shot-map__blue-line')).toHaveCount(1);
    await expect(page.getByLabel('Shot-map summary statistics')).toContainText('Attempts');
    await expect(page.getByLabel('Shot-map summary statistics')).toContainText(
      'High-danger xG share (≤20 ft)',
    );
    await expect(page.getByRole('link', { name: 'Open Shot Lab' })).toHaveAttribute(
      'href',
      '#/shot-lab',
    );
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Shot-map bin hover shows tooltip and CTA opens Shot Lab', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/#/overview');

  const rink = page.getByRole('img', {
    name: 'Offensive-zone shot xG density rink for Anaheim Ducks',
  });
  await expect(rink).toBeVisible();
  await rink.locator('.shot-map__bin').last().hover();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('xG sum');
  await expect(tooltip).toContainText('Leading shooter');

  await page.getByRole('link', { name: 'Open Shot Lab' }).click();
  await expect(page).toHaveURL(/#\/shot-lab/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shot Lab');
  expect(errors).toEqual([]);
});
