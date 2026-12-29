import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

const STANDINGS_URL = '/?team=ANA&model=moneypuck#/standings';

test('League insights rail shows computed leaders, both cut lines, and playoff format footnote', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(STANDINGS_URL);

  await expect(page.getByRole('heading', { level: 2, name: 'League insights' })).toBeVisible();
  const rail = page.getByRole('region', { name: 'League insights' });
  await expect(rail.getByRole('heading', { level: 3, name: 'Best offense' })).toBeVisible();
  await expect(rail.getByRole('heading', { level: 3, name: 'Stingiest defense' })).toBeVisible();
  await expect(rail.getByRole('heading', { level: 3, name: 'Top record' })).toBeVisible();
  await expect(rail.getByRole('heading', { level: 3, name: 'Playoff cut line' })).toBeVisible();
  await expect(rail.locator('.standings-insight')).toHaveCount(4);

  await expect(rail).toContainText('NJD');
  await expect(rail).toContainText('New Jersey Devils');
  await expect(rail).toContainText('4.00');
  await expect(rail).toContainText('GF/GP');
  await expect(rail).toContainText('152 goals in 38 games');
  await expect(rail).toContainText('CAR');
  await expect(rail).toContainText('Carolina Hurricanes');
  await expect(rail).toContainText('2.14');
  await expect(rail).toContainText('GA/GP');
  await expect(rail).toContainText('77 goals allowed in 36 games');
  await expect(rail).toContainText('EDM');
  await expect(rail).toContainText('Edmonton Oilers');
  await expect(rail).toContainText('58');
  await expect(rail).toContainText('PTS');
  await expect(rail).toContainText('74.4% points percentage');

  await expect(rail).toContainText(
    'NYI holds the final place by 2 points over NYR (43 to 41 points).',
  );
  await expect(rail).toContainText(
    'SJS occupies its division’s third seed with 41 points, while UTA has 45 points and is the top team outside.',
  );
  const cutLines = rail.locator('.standings-cutline');
  await expect(cutLines).toHaveCount(2);
  await expect(cutLines.nth(0)).toHaveAttribute('data-branch', 'ahead');
  await expect(cutLines.nth(1)).toHaveAttribute('data-branch', 'behind');
  await expect(rail).toContainText('Eastern Conference');
  await expect(rail).toContainText('Western Conference');

  await expect(rail).toContainText(
    'Playoff format: top three teams in each division plus two wild cards per conference qualify, ordered by points with simplified tiebreakers (wins, goal differential, goals for).',
  );
  await expect(rail).toContainText('Official NHL standings snapshot · 2026-12-24');

  const paceMap = page.locator('.pace-map-panel');
  const paceBox = await paceMap.boundingBox();
  const railBox = await rail.boundingBox();
  expect(paceBox).not.toBeNull();
  expect(railBox).not.toBeNull();
  expect(railBox!.x).toBeGreaterThanOrEqual(paceBox!.x + paceBox!.width);
  expect(Math.abs(railBox!.y - paceBox!.y)).toBeLessThan(2);

  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

const EXPECTED_COLUMNS: Record<number, number> = {
  390: 1,
  768: 2,
  1024: 2,
  1440: 1,
};

for (const width of [390, 768, 1024, 1440]) {
  test(`League insights rail reflows at ${width}px without overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = collectPageErrors(page);
    await page.goto(STANDINGS_URL);

    const rail = page.getByRole('region', { name: 'League insights' });
    await expect(rail).toBeVisible();
    const paceMap = page.locator('.pace-map-panel');
    const paceBox = await paceMap.boundingBox();
    const railBox = await rail.boundingBox();
    expect(paceBox).not.toBeNull();
    expect(railBox).not.toBeNull();

    if (width >= 1280) {
      expect(railBox!.x).toBeGreaterThanOrEqual(paceBox!.x + paceBox!.width);
      expect(Math.abs(railBox!.y - paceBox!.y)).toBeLessThan(2);
    } else {
      expect(railBox!.y).toBeGreaterThanOrEqual(paceBox!.y + paceBox!.height);
      expect(Math.abs(railBox!.x - paceBox!.x)).toBeLessThan(2);
    }

    const columnCount = await rail.locator('.standings-insights__list').evaluate((element) => {
      const columns = getComputedStyle(element).gridTemplateColumns.trim();
      return columns ? columns.split(/\s+/).length : 0;
    });
    expect(columnCount).toBe(EXPECTED_COLUMNS[width]);

    const metrics = await rail.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
    expect(railBox!.width).toBeLessThanOrEqual(width);
    await expect(rail.locator('.standings-cutline__copy').first()).toBeVisible();
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}
