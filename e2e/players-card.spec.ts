import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

const PLAYERS_URL = '/?team=ANA&model=moneypuck#/players';

test('Players player card renders the default skater and follows leaderboard and Overview selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(PLAYERS_URL);
  await expect(
    page.getByRole('link', { name: 'xG data: MoneyPuck.com' }).first(),
  ).toBeVisible();

  const card = page.getByRole('region', { name: 'Player card' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading', { level: 3, name: 'Cutter Gauthier' })).toBeVisible({
    timeout: 15000,
  });
  const hero = card.locator('.player-card__hero');
  await expect(hero).toContainText('Anaheim Ducks · Forward');
  await expect(hero).toContainText('#61 · L · ANA');
  expect(await hero.evaluate((element) => element.style.getPropertyValue('--player-card-team-primary'))).toBe('#F47A38');
  await expect(hero.getByRole('img', { name: 'Cutter Gauthier' })).toBeVisible();
  await expect(hero.getByRole('img', { name: 'Anaheim Ducks logo' })).toBeVisible();
  const tags = hero.getByLabel('Player summary tags');
  await expect(tags).toContainText('GP38');
  await expect(tags).toContainText('G31');
  await expect(tags).toContainText('A14');
  await expect(tags).toContainText('PTS45');

  const stats = card.getByLabel('Player stats for Cutter Gauthier');
  const stat = (label: string) =>
    stats.locator('.dd-stat-grid__item').filter({ has: page.locator(`dt:text-is("${label}")`) }).locator('dd');
  await expect(stat('xG')).toHaveText('17.48');
  await expect(stat('G−xG')).toHaveText('+13.5');
  await expect(stat('xG/60')).toHaveText('1.45');
  await expect(stat('Shooting %')).toHaveText('19.7%');
  await expect(stat('Finishing / 60')).toHaveText('+1.12');
  await expect(stat('Attempts')).toHaveText('237');
  await expect(card).toContainText('model moneypuck-xg-2026-2027');

  const map = card.getByRole('img', { name: 'Mini shot map for Cutter Gauthier' });
  await expect(map).toBeVisible();
  await expect(map.locator('.player-card__shot')).toHaveCount(237);
  await expect(card).toContainText('237 of 237 shot attempts mapped');
  const mapLegend = card.getByRole('group', { name: 'Mini shot map legend' });
  await expect(mapLegend).toContainText('Goal (31)');
  await expect(mapLegend).toContainText('Shot on goal (');
  await expect(mapLegend).toContainText('Missed (');
  await expect(mapLegend).toContainText('Blocked (');

  // Selecting a leaderboard row updates the player card.
  const leaderboard = page.getByRole('table', { name: 'League-wide skater leaderboard' });
  await leaderboard.getByRole('button', { name: 'Player' }).click();
  const stianRow = leaderboard.locator('tbody tr').filter({ hasText: 'Stian Solberg' });
  await stianRow.click();
  await expect(card.getByRole('heading', { level: 3, name: 'Stian Solberg' })).toBeVisible();
  await expect(card.getByText(/#50 · D · ANA/)).toBeVisible();
  await expect(card.getByRole('img', { name: 'Mini shot map for Stian Solberg' })).toBeVisible();
  await expect(card.getByRole('img', { name: 'Mini shot map for Stian Solberg' }).locator('.player-card__shot')).toHaveCount(48);
  await expect(stianRow).toHaveAttribute('aria-selected', 'true');

  // Overview finishing leaders click-through selects the same player on Players.
  await page.goto('/?team=ANA&model=moneypuck#/overview');
  const leaders = page.getByRole('list', { name: 'Top finishing leaders' });
  const secondLeader = leaders.getByRole('link').nth(1);
  const leaderName = (await secondLeader.locator('.finishing-leader__name').textContent())?.trim();
  expect(leaderName).toBeTruthy();
  await secondLeader.click();
  await expect(page).toHaveURL(/#\/players/);
  const selectedCard = page.getByRole('region', { name: 'Player card' });
  await expect(
    selectedCard.getByRole('heading', { level: 3, name: leaderName ?? '' }),
  ).toBeVisible({ timeout: 15000 });
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Players player card reflows without overflow on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = collectPageErrors(page);
  await page.goto(PLAYERS_URL);

  const card = page.getByRole('region', { name: 'Player card' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading', { level: 3, name: 'Cutter Gauthier' })).toBeVisible({
    timeout: 15000,
  });
  const map = card.getByRole('img', { name: 'Mini shot map for Cutter Gauthier' });
  await expect(map).toBeVisible();
  const mapBox = await map.boundingBox();
  expect(mapBox).not.toBeNull();
  expect(mapBox!.width).toBeLessThanOrEqual(390);
  await expect(card.getByLabel('Player summary tags')).toBeVisible();
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});
