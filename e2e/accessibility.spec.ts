import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoDocumentOverflow } from './helpers';

const PAGES = [
  { name: 'Overview', route: '/?team=ANA&model=moneypuck#/overview', heading: 'Anaheim Ducks' },
  { name: 'Shot Lab', route: '/?team=ANA&model=moneypuck#/shot-lab', heading: 'Shot Lab' },
  { name: 'Players', route: '/?team=ANA&model=moneypuck#/players', heading: 'Players' },
  { name: 'Standings', route: '/?team=ANA&model=moneypuck#/standings', heading: 'Standings' },
  { name: 'Model Hub', route: '/?team=ANA&model=moneypuck#/models', heading: 'Model Hub' },
] as const;

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  for (const pageDef of PAGES) {
    test(`${pageDef.name} has no serious or critical axe violations at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const errors = collectPageErrors(page);
      await page.goto(pageDef.route);
      await expect(
        page.getByRole('heading', { level: 1, name: pageDef.heading }),
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectNoDocumentOverflow(page);

      const results = await new AxeBuilder({ page }).analyze();
      const serious = results.violations.filter(
        (violation) => violation.impact === 'serious' || violation.impact === 'critical',
      );
      expect(
        serious.map(
          (violation) =>
            `${violation.id} (${violation.impact}): ${violation.nodes
              .map((node) => node.target.join(' '))
              .join(', ')}`,
        ),
      ).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}
