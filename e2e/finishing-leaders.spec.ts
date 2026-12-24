import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

test('Finishing leaders renders top five rows, footer attribution, and navigates to Players', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto('/#/overview');

  await expect(page.getByRole('heading', { name: 'Finishing leaders' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'All players' })).toHaveAttribute(
    'href',
    '#/players',
  );
  const list = page.getByRole('list', { name: 'Top finishing leaders' });
  await expect(list.getByRole('listitem')).toHaveCount(5);
  await expect(list.getByText(/derived/i)).toHaveCount(0);
  const first = list.getByRole('link').first();
  await expect(first).toContainText(/[0-9]+ GP/);
  await expect(first).toContainText(/[+-]?[0-9]+\.[0-9]/);

  const card = page.locator('.finishing-leaders__card');
  await expect(card).toContainText('Team total');
  await expect(card).toContainText(/goals on .+ xG/);
  await expect(card).toContainText(/G−xG is derived/i);
  await expect(card).toContainText('model moneypuck-xg-2026-2027');
  await expect(card.getByRole('link', { name: 'xG data: MoneyPuck.com' })).toBeVisible();

  await expect(first).toHaveAttribute('href', '#/players');
  await first.click();
  await expect(page).toHaveURL(/#\/players/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Players');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Finishing leaders row activation works with keyboard and reflows on phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = collectPageErrors(page);
  await page.goto('/#/overview');

  const list = page.getByRole('list', { name: 'Top finishing leaders' });
  await expect(list.getByRole('listitem')).toHaveCount(5);
  await expectNoDocumentOverflow(page);

  const second = list.getByRole('link').nth(1);
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/players/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Players');
  expect(errors).toEqual([]);
});
