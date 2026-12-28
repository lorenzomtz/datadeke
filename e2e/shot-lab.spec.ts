import { expect, test } from '@playwright/test';
import {
  SHOT_LAB_URL,
  VIEWPORTS,
  chooseSegment,
  collectPageErrors,
  expectNoDocumentOverflow,
  selectByLabel,
} from './helpers';

for (const viewport of VIEWPORTS) {
  test(`Shot Lab filters render and wrap at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);
    await page.goto(SHOT_LAB_URL);

    await expect(page.getByRole('heading', { level: 1, name: 'Shot Lab' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · For' }),
    ).toBeVisible();
    const attemptPill = page.getByRole('status', { name: 'Filtered attempt count' });
    await expect(attemptPill).toHaveText('1,624 attempts');
    await expect(page.getByRole('radio', { name: 'For' })).toBeChecked();
    await expect(selectByLabel(page, 'Situation')).toHaveValue('all');
    await expect(selectByLabel(page, 'Period')).toHaveValue('all');
    await expect(selectByLabel(page, 'Shooter')).toHaveValue('all');
    await expect(
      page.getByRole('searchbox', { name: 'Search shooters' }),
    ).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Both' })).toBeChecked();
    await expect(page.getByRole('button', { name: 'Reset filters' })).toBeDisabled();
    await expect(page.getByLabel('Current Shot Lab selection')).toHaveText(
      'Anaheim Ducks · For · All · All periods · All shooters · Both view',
    );
    await expect(page.getByRole('link', { name: 'xG data: MoneyPuck.com' }).first()).toBeVisible();

    const summary = page.getByRole('region', { name: 'Shot summary' });
    await expect(summary).toBeVisible();
    await expect(summary).toContainText('ANA · For');
    await expect(
      summary.getByText('Anaheim Ducks · All situations · All periods'),
    ).toBeVisible();
    const summaryMetric = (label: string) =>
      summary
        .locator('.dd-stat-grid__item')
        .filter({ has: page.locator(`dt:text-is("${label}")`) })
        .locator('dd');
    await expect(summaryMetric('Attempts')).toHaveText('1,624');
    await expect(summaryMetric('Shots on goal')).toHaveText('1,046');
    await expect(summaryMetric('Goals')).toHaveText('140');
    await expect(summaryMetric('Expected goals')).toHaveText('121.75');
    await expect(summaryMetric('Goals − xG')).toHaveText('+18.25');
    await expect(summaryMetric('Shooting %')).toHaveText('13.4%');
    await expect(summaryMetric('Average distance')).toHaveText('32.5 ft');
    await expect(summaryMetric('High-danger attempts')).toHaveText('392');
    await expect(
      summary.getByText(
        'Metrics are derived by DataDeke from 1,624 attempts of active-model shot records (model moneypuck-xg-2026-2027).',
      ),
    ).toBeVisible();
    await expect(summary.getByText(/Goals − xG = goals minus expected goals/i)).toBeVisible();
    await expect(summary.getByText(/Shooting % = goals divided by shots on goal/i)).toBeVisible();
    await expect(summary.getByText(/DataDeke high-danger rule: at or under 25 feet/i)).toBeVisible();

    await selectByLabel(page, 'Situation').selectOption('5on5');
    await expect(attemptPill).toHaveText('1,260 attempts');
    await expect(summaryMetric('Attempts')).toHaveText('1,260');
    await expect(summaryMetric('Goals')).toHaveText('87');
    await expect(summaryMetric('Expected goals')).toHaveText('76.77');
    await expect(summaryMetric('Goals − xG')).toHaveText('+10.23');
    await selectByLabel(page, 'Period').selectOption('1');
    await expect(attemptPill).toHaveText('409 attempts');
    await expect(summaryMetric('Attempts')).toHaveText('409');
    await expect(summaryMetric('Goals')).toHaveText('30');
    await expect(summaryMetric('Expected goals')).toHaveText('24.60');
    await expect(summaryMetric('Goals − xG')).toHaveText('+5.40');
    await expect(page.getByRole('button', { name: 'Reset filters' })).toBeEnabled();

    await selectByLabel(page, 'Period').selectOption('ot');
    await expect(attemptPill).toHaveText('0 attempts');
    await expect(summaryMetric('Attempts')).toHaveText('—');
    await expect(summaryMetric('Shooting %')).toHaveText('—');
    await expect(summary.locator('.dd-stat-grid__unavailable')).toHaveCount(8);
    await expect(
      summary.getByText(/No shot attempts match these filters/i),
    ).toBeVisible();
    await expectNoDocumentOverflow(page);

    await page.getByRole('button', { name: 'Reset filters' }).click();
    await expect(attemptPill).toHaveText('1,624 attempts');

    await chooseSegment(page, 'Perspective', 'Against');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · Against' }),
    ).toBeVisible();
    await expect(summary).toContainText('OPP · Against');
    await expect(
      summary.getByText('Anaheim Ducks opponents · All situations · All periods'),
    ).toBeVisible();
    await expect(summaryMetric('Attempts')).toHaveText('1,535');
    // Team/model reset behavior is verified below; here reset to defaults first.
    await page.getByRole('button', { name: 'Reset filters' }).click();
    await expect(attemptPill).toHaveText('1,624 attempts');
    await expect(page.getByRole('button', { name: 'Reset filters' })).toBeDisabled();
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('Shot Lab filters update counts, shooter options, search, view, and reset', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const attemptPill = page.getByRole('status', { name: 'Filtered attempt count' });
  await expect(attemptPill).toHaveText('1,624 attempts');

  await selectByLabel(page, 'Situation').selectOption('5on5');
  await selectByLabel(page, 'Period').selectOption('1');
  await expect(attemptPill).toHaveText('409 attempts');

  await chooseSegment(page, 'View', 'xG heat');
  await expect(page.getByLabel('Current Shot Lab selection')).toContainText('xG heat view');
  await selectByLabel(page, 'Shooter').selectOption({ label: 'Cutter Gauthier (ANA)' });
  await expect(attemptPill).toHaveText('47 attempts');

  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(attemptPill).toHaveText('1,624 attempts');
  await expect(page.getByRole('button', { name: 'Reset filters' })).toBeDisabled();

  await chooseSegment(page, 'Perspective', 'Against');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · Against' }),
  ).toBeVisible();
  await expect(attemptPill).toHaveText('1,535 attempts');
  const shooterSelect = selectByLabel(page, 'Shooter');
  const shooterOptions = await shooterSelect.locator('option').allTextContents();
  expect(shooterOptions).toContain('Joel Farabee (CGY)');
  expect(shooterOptions).not.toContain('Cutter Gauthier (ANA)');

  await page.getByRole('searchbox', { name: 'Search shooters' }).fill('draisaitl');
  await expect(shooterSelect.locator('option')).toHaveCount(2);
  await shooterSelect.selectOption({ label: 'Leon Draisaitl (EDM)' });
  await expect(attemptPill).toHaveText('17 attempts');
  await selectByLabel(page, 'Situation').selectOption('5on5');
  await expect(attemptPill).toHaveText('8 attempts');
  await selectByLabel(page, 'Period').selectOption('1');
  await expect(attemptPill).toHaveText('1 attempt');

  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(attemptPill).toHaveText('1,624 attempts');
  await expect(page.getByRole('searchbox', { name: 'Search shooters' })).toHaveValue('');
  await expect(page.getByRole('radio', { name: 'For' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Both' })).toBeChecked();
  expect(errors).toEqual([]);
});

test('Shot Lab resets filters when the selected team changes', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  await chooseSegment(page, 'Perspective', 'Against');
  await selectByLabel(page, 'Situation').selectOption('powerPlay');
  await expect(page.getByRole('status', { name: 'Filtered attempt count' })).toHaveText(
    '181 attempts',
  );

  await page.getByRole('button', { name: /^Team: Anaheim Ducks/ }).click();
  await page.getByRole('menuitemradio', { name: /^Edmonton Oilers/ }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Edmonton Oilers · For' }),
  ).toBeVisible();
  await expect(page.getByRole('status', { name: 'Filtered attempt count' })).toHaveText(
    '1,558 attempts',
  );
  await expect(page.getByRole('radio', { name: 'For' })).toBeChecked();
  await expect(selectByLabel(page, 'Situation')).toHaveValue('all');
  await expect(page.getByRole('button', { name: 'Reset filters' })).toBeDisabled();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Shot Lab resets filters when the active model changes', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  await chooseSegment(page, 'Perspective', 'Against');
  await selectByLabel(page, 'Situation').selectOption('5on5');
  await expect(page.getByRole('status', { name: 'Filtered attempt count' })).toHaveText(
    '1,220 attempts',
  );

  await page.getByRole('button', { name: 'Model: MoneyPuck' }).click();
  await page.getByRole('menuitemradio', { name: /Puck Nightly/ }).click();
  await expect(page).toHaveURL(/\?team=ANA&model=pucknightly#\/shot-lab/);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · For' }),
  ).toBeVisible();
  await expect(
    page.getByRole('status', { name: 'Filtered attempt count' }),
  ).toHaveText(/attempts$/);
  await expect(page.getByRole('radio', { name: 'For' })).toBeChecked();
  await expect(selectByLabel(page, 'Situation')).toHaveValue('all');
  await expect(page.getByRole('button', { name: 'Reset filters' })).toBeDisabled();
  await expect(
    page.getByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' }).first(),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('Shot Lab period chart renders filtered xG, goals, OT, perspective accents, and empty state', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const chart = page.getByRole('img', {
    name: 'Expected goals by period for Anaheim Ducks · For',
  });
  await expect(chart).toBeVisible();
  await expect(chart.locator('.period-chart__bar rect')).toHaveCount(4);
  await expect(chart.locator('.period-chart__value text')).toHaveText([
    '34.04',
    '41.96',
    '44.03',
    '1.72',
  ]);
  await expect(chart.locator('.period-chart__goal-pip circle')).toHaveCount(17);
  await expect(chart.locator('.period-chart__goal-overflow text')).toHaveText([
    '+40',
    '+33',
    '+50',
  ]);
  const pipBounds = await chart.evaluate((svg) => {
    const svgRect = svg.getBoundingClientRect();
    return {
      svg: {
        top: svgRect.top,
        bottom: svgRect.bottom,
        left: svgRect.left,
        right: svgRect.right,
      },
      pips: Array.from(svg.querySelectorAll('.period-chart__goal-pip circle')).map(
        (circle) => {
          const rect = circle.getBoundingClientRect();
          return {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
          };
        },
      ),
    };
  });
  expect(pipBounds.pips).toHaveLength(17);
  for (const pip of pipBounds.pips) {
    expect(pip.top).toBeGreaterThanOrEqual(pipBounds.svg.top - 0.5);
    expect(pip.bottom).toBeLessThanOrEqual(pipBounds.svg.bottom + 0.5);
    expect(pip.left).toBeGreaterThanOrEqual(pipBounds.svg.left - 0.5);
    expect(pip.right).toBeLessThanOrEqual(pipBounds.svg.right + 0.5);
  }
  await expect(chart.locator('.period-chart__bar')).toHaveAttribute(
    'fill',
    'var(--dd-perspective-for)',
  );
  const legend = page.getByLabel('Expected goals by period legend');
  await expect(legend).toContainText('xG');
  await expect(legend).toContainText('goals');

  await selectByLabel(page, 'Situation').selectOption('5on5');
  await expect(chart.locator('.period-chart__bar rect')).toHaveCount(3);
  await expect(chart.locator('.period-chart__value text')).toHaveText([
    '24.60',
    '29.65',
    '22.52',
  ]);
  await expect(chart).not.toContainText('OT');

  await page.getByRole('button', { name: 'Reset filters' }).click();
  await chooseSegment(page, 'Perspective', 'Against');
  const againstChart = page.getByRole('img', {
    name: 'Expected goals by period for Anaheim Ducks · Against',
  });
  await expect(againstChart).toBeVisible();
  await expect(againstChart.locator('.period-chart__bar')).toHaveAttribute(
    'fill',
    'var(--dd-perspective-against)',
  );

  await page.getByRole('button', { name: 'Reset filters' }).click();
  await chooseSegment(page, 'Perspective', 'For');
  await selectByLabel(page, 'Situation').selectOption('5on5');
  await selectByLabel(page, 'Period').selectOption('ot');
  await expect(page.getByText('No period xG for these filters')).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Shot Lab top shooters rank filtered shooters, switch opponent context, and show empty state', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const panel = page.getByRole('region', { name: 'Top shooters' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('For · ANA')).toBeVisible();
  const rows = panel.locator('.top-shooter');
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText('Cutter Gauthier');
  await expect(rows.nth(0)).toContainText('ANA · L · 237 attempts · 31 goals');
  await expect(rows.nth(0)).toContainText('17.51 xG');
  await expect(rows.nth(0).locator('.top-shooter__bar-fill')).toHaveAttribute('style', /width: 100%/);
  await expect(rows.nth(1)).toContainText('Beckett Sennecke');
  await expect(rows.nth(1)).toContainText('16.01 xG');
  await expect(panel).toContainText('model moneypuck-xg-2026-2027');
  await expect(panel).toContainText('synced 2026-12-24');

  await chooseSegment(page, 'Perspective', 'Against');
  await expect(panel.getByText('Against · OPP')).toBeVisible();
  await expect(rows.nth(0)).toContainText('Leon Draisaitl');
  await expect(rows.nth(0)).toContainText('EDM · C');
  await expect(rows.nth(0)).toContainText('1.84 xG');
  await expect(rows.nth(0).locator('.top-shooter__bar-fill')).toHaveClass(
    /top-shooter__bar-fill--against/,
  );

  await chooseSegment(page, 'Perspective', 'For');
  await selectByLabel(page, 'Situation').selectOption('5on5');
  await selectByLabel(page, 'Period').selectOption('ot');
  await expect(panel.getByText('No shooters match these filters')).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Shot Lab shot log ranks attempts, excludes empty-net attempts, and collapses mobile columns', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const panel = page.getByRole('region', { name: 'Shot log', exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Top 8 of 1605')).toBeVisible();
  await expect(
    panel.getByText('19 empty-net attempts excluded from the ranking.'),
  ).toBeVisible();
  const table = panel.getByRole('table', {
    name: 'Shot log of the most dangerous filtered attempts',
  });
  const headers = table.getByRole('columnheader');
  await expect(headers).toHaveText([
    'Shooter',
    'Period',
    'Situation',
    'Shot type',
    'Distance (ft)',
    'xG',
    'Result',
  ]);
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(8);
  await expect(rows.nth(0)).toContainText('Judd Caulfield');
  await expect(rows.nth(0)).toContainText('ANA · R');
  await expect(rows.nth(0)).toContainText('2nd · 16:19');
  await expect(rows.nth(0)).toContainText('5-on-5');
  await expect(rows.nth(0)).toContainText('4.1 ft');
  await expect(rows.nth(0)).toContainText('0.635');
  await expect(rows.nth(0)).toContainText('Goal');
  await expect(rows.nth(2)).toContainText('Beckett Sennecke');
  await expect(rows.nth(2)).toContainText('0.530');
  await expect(panel).toContainText('xG data: MoneyPuck.com');
  await expect(panel).toContainText('model moneypuck-xg-2026-2027');
  await expect(panel).toContainText('synced 2026-12-24');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SHOT_LAB_URL);
  const mobileTable = page
    .getByRole('region', { name: 'Shot log', exact: true })
    .getByRole('table', {
      name: 'Shot log of the most dangerous filtered attempts',
    });
  await expect(mobileTable).toBeVisible();
  const secondaryHeaders = mobileTable.locator('th[data-priority="secondary"]');
  await expect(secondaryHeaders).toHaveCount(3);
  await expect(secondaryHeaders.first()).toBeHidden();
  const primaryHeaders = mobileTable.locator('th[data-priority="primary"]');
  await expect(primaryHeaders).toHaveCount(4);
  await expect(primaryHeaders.first()).toBeVisible();
  const mobileCells = mobileTable.locator('tbody tr').first().locator('td');
  await expect(mobileCells).toHaveCount(7);
  await expect(mobileCells.nth(2)).toBeHidden();
  await expect(mobileCells.nth(3)).toBeHidden();
  await expect(mobileCells.nth(4)).toBeHidden();
  await expect(mobileCells.nth(0)).toBeVisible();
  await expect(mobileCells.nth(1)).toBeVisible();
  await expect(mobileCells.nth(5)).toBeVisible();
  await expect(mobileCells.nth(6)).toBeVisible();
  const wrap = await mobileTable.locator('..').evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(wrap.scrollWidth).toBeLessThanOrEqual(wrap.clientWidth + 1);
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Shot Lab shows a page-level capability state for aggregate-only models', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=onice#/shot-lab');

  await expect(page.getByText(/does not publish shot-level xG/i)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Perspective' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reset filters' })).toHaveCount(0);
  const switchGroup = page.getByRole('group', { name: 'Switch to a shot-level model' });
  await expect(switchGroup.getByRole('button', { name: 'MoneyPuck' })).toBeVisible();

  await switchGroup.getByRole('button', { name: 'MoneyPuck' }).click();
  await expect(page).toHaveURL(/\?team=ANA&model=moneypuck#\/shot-lab/);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · For' }),
  ).toBeVisible();
  await expect(page.getByRole('group', { name: 'Perspective' })).toBeVisible();
  await expect(
    page.getByRole('status', { name: 'Filtered attempt count' }),
  ).toHaveText('1,624 attempts');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
