import { expect, test } from '@playwright/test';
import { VIEWPORTS, collectPageErrors, expectNoDocumentOverflow } from './helpers';

for (const viewport of VIEWPORTS) {
  test(`team switcher menu fits the viewport and lists all 32 teams at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);
    await page.goto('/#/overview');

    const trigger = page.getByRole('button', { name: /^Team: Anaheim Ducks/ });
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = page.getByRole('menu', { name: 'Select a team' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitemradio')).toHaveCount(32);
    await expect(page.getByRole('group', { name: 'Eastern · Atlantic' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Western · Pacific' })).toBeVisible();
    const panel = page.locator('.team-switcher__panel');
    await expect(panel.getByText('League snapshot 2026-12-23')).toBeVisible();
    await expect(panel.getByText(/xG share derived from xG data: MoneyPuck\.com/)).toBeVisible();
    await expect(
      page.getByRole('menuitemradio', { name: /^Edmonton Oilers.*xG share 51%/ }),
    ).toBeVisible();

    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 0.5);

    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('selects a team by search, updates team context, and persists across routes and reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = collectPageErrors(page);
  await page.goto('/#/overview');

  const trigger = page.getByRole('button', { name: /^Team: Anaheim Ducks/ });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const search = page.getByRole('searchbox', { name: 'Search teams' });
  await search.fill('Oilers');
  const oilers = page.getByRole('menuitemradio', { name: /^Edmonton Oilers/ });
  await expect(page.getByRole('menuitemradio')).toHaveCount(1);
  await expect(oilers).toBeVisible();
  await oilers.click();

  const edmontonTrigger = page.getByRole('button', {
    name: 'Team: Edmonton Oilers, 27-8-4, 58 pts',
  });
  await expect(edmontonTrigger).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('team')).toBe('EDM');
  expect(new URL(page.url()).hash).toBe('#/overview');

  const overviewBar = page.getByRole('region', { name: 'Selected team context' });
  await expect(overviewBar).toContainText('Edmonton Oilers');
  await expect(overviewBar).toContainText('27-8-4 · 58 pts');
  await expect(overviewBar).toContainText('League snapshot 2026-12-23');
  await expectNoDocumentOverflow(page);

  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Team: Edmonton Oilers, 27-8-4, 58 pts' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Selected team context' })).toContainText(
    'Edmonton Oilers',
  );

  await page.evaluate(() => {
    window.location.hash = '#/shot-lab';
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shot Lab');
  await expect(
    page.getByRole('button', { name: 'Team: Edmonton Oilers, 27-8-4, 58 pts' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Selected team context' })).toContainText(
    'Edmonton Oilers',
  );

  await page.evaluate(() => {
    window.location.hash = '#/standings';
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Standings');
  await expect(page.getByRole('region', { name: 'Selected team context' })).toHaveCount(0);
  await expect(page.getByText(/League-wide standings, pace, and cut-line insights/i)).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('supports arrow and Enter navigation, Escape, and focus return in the browser', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const errors = collectPageErrors(page);
  await page.goto('/#/overview');

  const trigger = page.getByRole('button', { name: /^Team: Anaheim Ducks/ });
  await expect(trigger).toBeVisible();
  await trigger.focus();
  await page.keyboard.press('ArrowDown');

  const menu = page.getByRole('menu', { name: 'Select a team' });
  await expect(menu).toBeVisible();
  await expect(page.locator(':focus')).toHaveAccessibleName(/^Boston Bruins/);

  await page.keyboard.press('ArrowDown');
  await expect(page.locator(':focus')).toHaveAccessibleName(/^Buffalo Sabres/);
  await page.keyboard.press('ArrowUp');
  await expect(page.locator(':focus')).toHaveAccessibleName(/^Boston Bruins/);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');

  const sabresTrigger = page.getByRole('button', {
    name: 'Team: Buffalo Sabres, 19-13-5, 43 pts',
  });
  await expect(sabresTrigger).toBeVisible();
  await expect(sabresTrigger).toBeFocused();
  await expect(menu).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('team')).toBe('BUF');

  await page.keyboard.press('ArrowUp');
  await expect(menu).toBeVisible();
  await expect(page.locator(':focus')).toHaveAccessibleName(/^Vegas Golden Knights/);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(sabresTrigger).toBeFocused();
  expect(errors).toEqual([]);
});
test('opens, selects, and closes the team menu with touch taps', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors = collectPageErrors(page);
  await page.goto('/#/overview');

  const trigger = page.getByRole('button', { name: /^Team: Anaheim Ducks/ });
  await expect(trigger).toBeVisible();
  await trigger.tap();
  const menu = page.getByRole('menu', { name: 'Select a team' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitemradio')).toHaveCount(32);

  await page.getByRole('menuitemradio', { name: /^Edmonton Oilers/ }).tap();
  const edmontonTrigger = page.getByRole('button', {
    name: 'Team: Edmonton Oilers, 27-8-4, 58 pts',
  });
  await expect(edmontonTrigger).toBeVisible();
  await expect(menu).toHaveCount(0);

  await edmontonTrigger.tap();
  await expect(menu).toBeVisible();
  await page.touchscreen.tap(5, 500);
  await expect(menu).toHaveCount(0);
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});
