import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

const PLAYERS_URL = '/?team=ANA&model=moneypuck#/players';

test('Players finishing scatter renders, filters, inspects, and selects bubbles', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(PLAYERS_URL);

  await expect(page.getByRole('heading', { level: 1, name: 'Players' })).toBeVisible();
  const chart = page.getByRole('img', {
    name: 'Finishing scatter for Anaheim Ducks · Selected team',
  });
  await expect(chart).toBeVisible({ timeout: 15000 });
  const counts = page.getByRole('status', { name: 'Scatter counts' });
  await expect(counts).toContainText('28 skaters shown');
  await expect(counts).toContainText('18 Fwd');
  await expect(counts).toContainText('10 Def');
  await expect(page.locator('.finishing-scatter__dot circle')).toHaveCount(28);
  await expect(page.locator('.finishing-scatter__label text')).toHaveCount(5);
  await expect(chart).toContainText('EXPECTED FINISHING');
  const legend = page.getByRole('group', { name: 'Finishing scatter legend' });
  await expect(legend).toContainText('Forwards');
  await expect(legend).toContainText('Defense');
  await expect(legend).toContainText('Bubble size = total xG');

  const position = page.getByRole('group', { name: 'Position' });
  await position.getByText('Fwd', { exact: true }).click();
  await expect(counts).toContainText('18 skaters shown');
  await expect(counts).toContainText('18 Fwd');
  await expect(page.locator('.finishing-scatter__dot circle')).toHaveCount(18);

  const bubble = page.locator('.finishing-scatter__dot circle').first();
  const box = await bubble.boundingBox();
  expect(box).not.toBeNull();
  const centerX = box!.x + box!.width / 2;
  const centerY = box!.y + box!.height / 2;
  await page.mouse.move(centerX, centerY);
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('GP');
  await expect(tooltip).toContainText('xG / 60');
  await expect(tooltip).toContainText('Finishing / 60');
  await expect(page.locator('.finishing-scatter__hint')).toContainText(
    'Click a bubble to select player',
  );
  await page.mouse.click(centerX, centerY);
  await expect(page.locator('.finishing-scatter__selection-ring')).toHaveCount(1);
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Players finishing scatter reflows without overflow at mobile width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = collectPageErrors(page);
  await page.goto(PLAYERS_URL);

  const chart = page.getByRole('img', {
    name: 'Finishing scatter for Anaheim Ducks · Selected team',
  });
  await expect(chart).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('status', { name: 'Scatter counts' })).toContainText(
    '28 skaters shown',
  );
  const chartBox = await chart.boundingBox();
  expect(chartBox).not.toBeNull();
  expect(chartBox!.width).toBeLessThanOrEqual(390);
  await expect(
    page.getByRole('group', { name: 'Finishing scatter legend' }),
  ).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
