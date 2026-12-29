import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

const STANDINGS_URL = '/?team=ANA&model=moneypuck#/standings';

test('Standings pace map renders all 32 teams with legend, snapshot date, notes, and keyboard tooltip', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(STANDINGS_URL);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Standings');
  await expect(page.getByText('NHL standings snapshot · 2026-12-24', { exact: true })).toBeVisible();
  await expect(
    page.getByText(/model-agnostic and does not change with the active xG provider/i),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'League pace map' })).toBeVisible();

  const chart = page.getByRole('img', {
    name: /League pace map for 32 teams/,
  });
  await expect(chart).toBeVisible();
  await expect(page.locator('.pace-map__dot path')).toHaveCount(32);
  await expect(page.locator('.pace-map__average-rule')).toHaveCount(2);
  await expect(page.locator('.pace-map__label')).toHaveCount(10);
  await expect(chart).toContainText('CONTENDERS');
  await expect(chart).toContainText('DEFENSE FIRST');
  await expect(chart).toContainText('RUN & GUN');
  await expect(chart).toContainText('STRUGGLING');

  const legend = page.getByRole('group', { name: 'Pace map legend' });
  await expect(legend).toContainText('East (orange circles)');
  await expect(legend).toContainText('West (blue diamonds)');
  await expect(legend).toContainText('Bubble size = points');
  await expect(legend).toContainText('Dashed rules = league averages');
  await expect(page.getByText(/Official NHL standings snapshot · 2026-12-24/).first()).toBeVisible();

  // Hover the top-ranked Edmonton bubble.
  const edmonton = page.locator('.pace-map__dot path').first();
  const box = await edmonton.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('Edmonton Oilers');
  await expect(tooltip).toContainText('Western · Pacific');
  await expect(tooltip).toContainText('27-8-4');
  await expect(tooltip).toContainText('D1 · Division seed');
  await expect(tooltip).toContainText('3.62');
  await expect(tooltip).toContainText('2.69');
  await expect(tooltip).toContainText('+0.92');
  await expect(tooltip).toContainText('+36');
  await expect(page.locator('.pace-map__hover-ring')).toHaveCount(1);

  const inspector = page.getByRole('group', { name: 'Inspect league pace map' });
  await inspector.focus();
  await expect(tooltip).toContainText('Edmonton Oilers');
  await page.keyboard.press('ArrowRight');
  await expect(tooltip).toContainText('Carolina Hurricanes');
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);

  const dataDisclosure = page.getByText('View pace map data');
  await dataDisclosure.click();
  const table = page.getByRole('table', { name: 'League pace map data' });
  await expect(table.locator('tbody tr')).toHaveCount(32);
  await expect(table.locator('tbody tr').first()).toContainText('EDM');
  await expect(table.locator('tbody tr').first()).toContainText('3.62');

  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

for (const width of [390, 768, 1024, 1440]) {
  test(`Standings pace map fits ${width}px without overflow and adapts labels`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = collectPageErrors(page);
    await page.goto(STANDINGS_URL);

    const chart = page.getByRole('img', { name: /League pace map for 32 teams/ });
    await expect(chart).toBeVisible();
    await expect(page.locator('.pace-map__dot path')).toHaveCount(32);
    await expect(page.locator('.pace-map__label')).toHaveCount(width <= 520 ? 6 : 10);
    const chartBox = await chart.boundingBox();
    expect(chartBox).not.toBeNull();
    expect(chartBox!.width).toBeLessThanOrEqual(width);
    await expect(page.getByRole('group', { name: 'Pace map legend' })).toBeVisible();
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Standings pace map works unchanged when the selected provider is unavailable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=missing#/standings');

  await expect(page.getByText('NHL standings snapshot · 2026-12-24', { exact: true })).toBeVisible();
  await expect(page.locator('.pace-map__dot path')).toHaveCount(32);
  await expect(
    page.getByText(/model-agnostic and does not change with the active xG provider/i),
  ).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
