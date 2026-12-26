import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectPageErrors, expectNoDocumentOverflow } from './helpers';

for (const viewport of VIEWPORTS) {
  test(`Expected-goals trend chart renders and reflows at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);
    await page.goto('/#/overview');

    await expect(
      page.locator('svg[aria-label*="Expected-goals trend for Anaheim Ducks: Rolling 5"]'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Expected-goals trend' })).toBeVisible();

    const modeGroup = page.getByRole('group', { name: 'Trend mode' });
    await expect(modeGroup.getByRole('radio', { name: 'Rolling 5' })).toBeChecked();
    await modeGroup.getByText('Per game', { exact: true }).click();
    await expect(
      page.locator('svg[aria-label*="Expected-goals trend for Anaheim Ducks: Per game"]'),
    ).toBeVisible();

    const surface = page.getByRole('group', {
      name: 'Inspect expected-goals trend for Anaheim Ducks',
    });
    await surface.scrollIntoViewIfNeeded();
    await surface.focus();
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Per game xGF (derived)');
    await expect(tooltip).toContainText('Result');
    await expect(tooltip).toContainText('Score');

    const frame = page.locator('.trend-chart__plot-frame');
    const frameBox = await frame.boundingBox();
    const tooltipBox = await tooltip.boundingBox();
    expect(frameBox).not.toBeNull();
    expect(tooltipBox).not.toBeNull();
    expect(tooltipBox!.x).toBeGreaterThanOrEqual(frameBox!.x);
    expect(tooltipBox!.y).toBeGreaterThanOrEqual(frameBox!.y);
    expect(tooltipBox!.x + tooltipBox!.width).toBeLessThanOrEqual(
      frameBox!.x + frameBox!.width + 0.5,
    );
    expect(tooltipBox!.y + tooltipBox!.height).toBeLessThanOrEqual(
      frameBox!.y + frameBox!.height + 0.5,
    );

    await surface.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tooltip).toBeVisible();
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Expected-goals trend follows the selected team', async ({ page }) => {
  const errors = collectPageErrors(page);
  await page.goto('/?team=EDM#/overview');

  await expect(
    page.locator('svg[aria-label*="Expected-goals trend for Edmonton Oilers: Rolling 5"]'),
  ).toBeVisible();
  await expect(page.getByLabel('Trend summary')).toContainText('Last 5 xGF');
  await expect(page.getByLabel('Trend summary')).toContainText('Attempts / game');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
