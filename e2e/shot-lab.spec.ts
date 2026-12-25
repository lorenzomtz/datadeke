import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectPageErrors, expectNoDocumentOverflow } from './helpers';

const SHOT_LAB_URL = '/?team=ANA&model=moneypuck#/shot-lab';

function selectByLabel(page: import('@playwright/test').Page, label: string) {
  return page.getByRole('combobox', { name: label, exact: true });
}

async function chooseSegment(
  page: import('@playwright/test').Page,
  groupName: string,
  optionName: string,
) {
  await page
    .getByRole('group', { name: groupName })
    .getByText(optionName, { exact: true })
    .click();
}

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

    await selectByLabel(page, 'Situation').selectOption('5on5');
    await expect(attemptPill).toHaveText('1,260 attempts');
    await selectByLabel(page, 'Period').selectOption('1');
    await expect(attemptPill).toHaveText('409 attempts');
    await expect(page.getByRole('button', { name: 'Reset filters' })).toBeEnabled();

    await chooseSegment(page, 'Perspective', 'Against');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Anaheim Ducks · Against' }),
    ).toBeVisible();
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

test('Shot Lab shows a page-level capability state for aggregate-only models', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/?team=ANA&model=onice#/shot-lab');

  await expect(page.getByText(/does not publish the shotLevel Capability/i)).toBeVisible();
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
