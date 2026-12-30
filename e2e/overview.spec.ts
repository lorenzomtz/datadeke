import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectPageErrors, expectNoDocumentOverflow } from './helpers';

const EXPECTED_COLUMNS: Record<(typeof VIEWPORTS)[number]['width'], number> = {
  390: 1,
  768: 2,
  1024: 2,
  1280: 4,
  1440: 4,
};

for (const viewport of VIEWPORTS) {
  test(`Overview KPI cards reflow to ${EXPECTED_COLUMNS[viewport.width]} column(s) at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);
    await page.goto('/#/overview');

    await expect(page.getByRole('heading', { level: 1, name: 'Anaheim Ducks' })).toBeVisible();
    expect(await page.getByText('18-18-3', { exact: true }).count()).toBeGreaterThan(0);
    expect(await page.getByText('39 pts', { exact: true }).count()).toBeGreaterThan(0);
    expect(await page.getByText('#21 of 32', { exact: true }).count()).toBeGreaterThan(0);

    const kpiList = page.getByRole('list', { name: 'Team KPI snapshot' });
    await expect(kpiList).toBeVisible();
    await expect(kpiList.getByRole('listitem')).toHaveCount(4);
    await expect(kpiList.getByRole('heading', { name: 'xG share' })).toBeVisible();
    await expect(kpiList.getByRole('heading', { name: 'xGF per game' })).toBeVisible();
    await expect(kpiList.getByRole('heading', { name: 'xGA per game' })).toBeVisible();
    await expect(kpiList.getByRole('heading', { name: 'Finishing' })).toBeVisible();
    await expect(
      kpiList.getByRole('img', { name: /xG share donut: xG for/ }),
    ).toBeVisible();
    await expect(
      kpiList.getByRole('img', { name: /Rolling 5-game xGF per game/ }),
    ).toBeVisible();
    await expect(
      kpiList.getByRole('img', { name: /Rolling 5-game xGA per game/ }),
    ).toBeVisible();
    await expect(
      kpiList.getByRole('img', { name: /Cumulative game-log goals − xG/ }),
    ).toBeVisible();
    await expect(kpiList.getByText('Lower is better', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Team overview' }).getByRole('link', { name: 'xG data: MoneyPuck.com' }),
    ).toBeVisible();

    const columnCount = await kpiList.evaluate((element) => {
      const columns = getComputedStyle(element).gridTemplateColumns.trim();
      return columns ? columns.split(/\s+/).length : 0;
    });
    expect(columnCount).toBe(EXPECTED_COLUMNS[viewport.width]);
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Overview shows game-log sparklines for a team without seeded fixture data', async ({
  page,
}) => {
  const errors = collectPageErrors(page);
  await page.goto('/?team=TOR&model=moneypuck#/overview');

  await expect(page.getByRole('heading', { level: 1, name: 'Toronto Maple Leafs' })).toBeVisible();
  const kpiList = page.getByRole('list', { name: 'Team KPI snapshot' });
  await expect(kpiList.getByRole('img', { name: /Rolling 5-game xGF per game/ })).toBeVisible();
  await expect(kpiList.getByRole('img', { name: /Rolling 5-game xGA per game/ })).toBeVisible();
  await expect(
    kpiList.getByRole('img', { name: /Cumulative game-log goals − xG/ }),
  ).toBeVisible();
  await expect(page.getByText('Sparkline unavailable')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Overview header updates when the selected team changes', async ({ page }) => {
  const errors = collectPageErrors(page);
  await page.goto('/?team=EDM#/overview');

  await expect(page.getByRole('heading', { level: 1, name: 'Edmonton Oilers' })).toBeVisible();
  expect(await page.getByText('27-8-4', { exact: true }).count()).toBeGreaterThan(0);
  expect(await page.getByText('58 pts', { exact: true }).count()).toBeGreaterThan(0);
  expect(await page.getByText('#1 of 32', { exact: true }).count()).toBeGreaterThan(0);
  await expect(page.getByRole('list', { name: 'Team KPI snapshot' })).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
