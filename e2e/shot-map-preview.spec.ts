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
    const binStyles = await rink.locator('.shot-map__bin').evaluateAll((bins) =>
      bins.map((bin) => ({
        style: bin.getAttribute('style') ?? '',
        opacity: Number(bin.getAttribute('fill-opacity')),
      })),
    );
    expect(binStyles.length).toBeGreaterThan(0);
    expect(binStyles.every((bin) => bin.style.includes('--dd-heat-'))).toBe(true);
    expect(binStyles.some((bin) => bin.style.includes('--dd-heat-low'))).toBe(true);
    expect(binStyles.some((bin) => bin.style.includes('--dd-heat-high'))).toBe(true);
    expect(
      binStyles.every((bin) => bin.opacity >= 0.35 && bin.opacity <= 0.95),
    ).toBe(true);
    const opacitySpread =
      Math.max(...binStyles.map((bin) => bin.opacity)) -
      Math.min(...binStyles.map((bin) => bin.opacity));
    expect(opacitySpread).toBeGreaterThan(0.5);
    const rampBackground = await page
      .locator('.shot-map__legend-ramp')
      .evaluate((element) => getComputedStyle(element).backgroundImage);
    expect(rampBackground).toContain('linear-gradient');
    await expect(rink.locator('.shot-map__blue-line')).toHaveCount(1);
    await expect(page.getByLabel('Shot-map summary statistics')).toContainText('Attempts');
    await expect(page.getByLabel('Shot-map summary statistics')).toContainText(
      'High-danger xG share (<25 ft, ±45°)',
    );
    await expect(page.getByRole('link', { name: 'Open Shot Lab' })).toHaveAttribute(
      'href',
      '#/shot-lab',
    );
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Aggregate-only model shows a capability notice with a shot-level switch', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?team=ANA&model=onice#/overview');

  await expect(page.getByText(/does not publish the shotLevel Capability/i)).toBeVisible();
  const switchGroup = page.getByRole('group', { name: 'Switch to a shot-level model' });
  await expect(switchGroup).toBeVisible();
  await expect(switchGroup.getByRole('button', { name: 'MoneyPuck' })).toBeVisible();
  await expect(
    page.getByRole('img', { name: /Offensive-zone shot xG density rink/ }),
  ).toHaveCount(0);

  await switchGroup.getByRole('button', { name: 'MoneyPuck' }).click();
  await expect(page).toHaveURL(/\?team=ANA&model=moneypuck#\/overview/);
  await expect(
    page.getByRole('img', {
      name: 'Offensive-zone shot xG density rink for Anaheim Ducks',
    }),
  ).toBeVisible();
});

test('Shot-map bin hover shows tooltip and CTA opens Shot Lab', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=moneypuck#/overview');

  const rink = page.getByRole('img', {
    name: 'Offensive-zone shot xG density rink for Anaheim Ducks',
  });
  await expect(rink).toBeVisible();
  await expect(rink.locator('.shot-map__boards')).toHaveAttribute(
    'd',
    /A28,28,0,0,1,100,-14\.5/,
  );
  await rink.scrollIntoViewIfNeeded();
  const binBox = await rink.locator('.shot-map__bin').last().boundingBox();
  expect(binBox).not.toBeNull();
  await page.mouse.move(binBox!.x + binBox!.width / 2, binBox!.y + binBox!.height / 2);
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('xG sum');
  await expect(tooltip).toContainText('Leading shooter');

  await page.getByRole('link', { name: 'Open Shot Lab' }).click();
  await expect(page).toHaveURL(/\?team=ANA&model=moneypuck#\/shot-lab/);
  const url = new URL(page.url());
  expect(url.searchParams.get('team')).toBe('ANA');
  expect(url.searchParams.get('model')).toBe('moneypuck');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shot Lab');
  expect(errors).toEqual([]);
});
