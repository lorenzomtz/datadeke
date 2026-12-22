import { expect, test, type Locator, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 1024, height: 768 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

const PAGES = [
  { name: 'Overview', route: 'overview', heading: /Public models/i },
  { name: 'Shot Lab', route: 'shot-lab', heading: 'Shot Lab' },
  { name: 'Players', route: 'players', heading: 'Players' },
  { name: 'Standings', route: 'standings', heading: 'Standings' },
  { name: 'Model Hub', route: 'models', heading: 'Model Hub' },
] as const;

const PAGE_LINKS = PAGES.map((page) => ({ name: page.name, href: `#/${page.route}` }));

function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  return errors;
}

async function expectNoDocumentOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const root = document.documentElement;
    return {
      rootClientWidth: root.clientWidth,
      rootScrollWidth: root.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
    };
  });

  expect(metrics.rootScrollWidth, 'documentElement horizontal overflow').toBeLessThanOrEqual(
    metrics.rootClientWidth,
  );
  expect(metrics.bodyScrollWidth, 'body horizontal overflow').toBeLessThanOrEqual(
    metrics.rootClientWidth,
  );
}

async function expectNavLinks(nav: Locator): Promise<void> {
  const links = nav.getByRole('link');
  await expect(links).toHaveCount(PAGE_LINKS.length);
  const hrefs = await links.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('href')),
  );
  expect(hrefs).toEqual(PAGE_LINKS.map((link) => link.href));
  for (const link of PAGE_LINKS) {
    await expect(nav.getByRole('link', { name: link.name, exact: true })).toBeVisible();
  }
}

for (const viewport of VIEWPORTS) {
  test(`Pages fit and expose responsive navigation at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);

    for (const pageDefinition of PAGES) {
      await page.goto(`/#/${pageDefinition.route}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(pageDefinition.heading);
      await expectNoDocumentOverflow(page);
    }

    await page.goto('/#/overview');
    const mobileNav = page.getByRole('navigation', { name: 'Mobile primary', exact: true });
    const sidebar = page.getByRole('complementary', { name: 'Workspace sidebar', exact: true });
    const primaryNav = page.getByRole('navigation', { name: 'Primary', exact: true });

    if (viewport.width < 1024) {
      await expect(mobileNav).toBeVisible();
      await expect(sidebar).toBeHidden();
      await expect(primaryNav).toBeHidden();
      await expectNavLinks(mobileNav);
    } else {
      await expect(sidebar).toBeVisible();
      await expect(primaryNav).toBeVisible();
      await expect(mobileNav).toBeHidden();
      await expectNavLinks(primaryNav);
    }

    expect(errors).toEqual([]);
  });
}

const PREVIEW_TEXTS = [
  'Layout and actions',
  'Card title',
  'Quiet surface',
  'Snapshot · Not synced',
  'Accent chip',
  'Muted chip',
  'Neutral',
  'Info',
  'Synced',
  'Warning',
  'Error',
  'Unavailable',
  'All 32 teams',
  'Loading league snapshot',
  'No rows',
  'Sync failed',
  'Shot-level xG unavailable',
  'Shot map unavailable',
  'xG data: MoneyPuck.com · synced Dec 20',
  'Oilers · Dec 20',
] as const;

const PREVIEW_CONTROLS = [
  ['button', 'Preview primary action'],
  ['button', 'Preview ghost action'],
  ['link', 'Preview link action'],
  ['button', 'Danger action'],
  ['button', 'Disabled action'],
  ['button', 'All 32 teams'],
  ['button', 'Secondary pill'],
  ['button', 'Disabled pill'],
  ['img', 'Alex Hughes'],
  ['img', 'Edmonton Oilers logo'],
  ['group', 'Perspective'],
  ['combobox', 'Provider'],
  ['searchbox', 'Search players'],
  ['note', 'MoneyPuck provider notice'],
  ['tooltip', ''],
] as const;

const PHONE_COLLAPSE_MAX_WIDTH = 680;

for (const viewport of VIEWPORTS) {
  test(`preview primitives render without overflow or console errors at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);

    await page.goto('/design-system.html');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/design system preview/i);

    for (const text of PREVIEW_TEXTS) {
      await expect(page.getByText(text, { exact: true }), text).toBeVisible();
    }
    for (const [role, name] of PREVIEW_CONTROLS) {
      const locator = name ? page.getByRole(role, { name, exact: true }) : page.getByRole(role);
      await expect(locator, `${role} ${name}`).toBeVisible();
    }
    await expect(
      page.getByRole('status').filter({ hasText: 'Shot map unavailable' }),
    ).toBeVisible();

    const table = page.getByRole('table', { name: 'Preview skater xG' });
    await expect(table).toBeVisible();
    await expect(table.locator('th[data-priority="primary"]').first()).toBeVisible();

    const secondaryHeaders = table.locator('th[data-priority="secondary"]');
    const secondaryCells = table.locator('td[data-priority="secondary"]');
    await expect(secondaryHeaders).toHaveCount(2);

    if (viewport.width <= PHONE_COLLAPSE_MAX_WIDTH) {
      await expect(secondaryHeaders.first()).toBeHidden();
      await expect(secondaryCells.first()).toBeHidden();
    } else {
      await expect(secondaryHeaders.first()).toBeVisible();
      await expect(secondaryCells.first()).toBeVisible();
    }

    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('collapses DataTable secondary columns at the 680px phone breakpoint', async ({ page }) => {
  await page.goto('/design-system.html');
  const table = page.getByRole('table', { name: 'Preview skater xG' });
  const secondaryHeader = table.locator('th[data-priority="secondary"]').first();
  const secondaryCell = table.locator('td[data-priority="secondary"]').first();

  await page.setViewportSize({ width: 680, height: 800 });
  await expect(secondaryHeader).toBeHidden();
  await expect(secondaryCell).toBeHidden();

  await page.setViewportSize({ width: 681, height: 800 });
  await expect(secondaryHeader).toBeVisible();
  await expect(secondaryCell).toBeVisible();
});

for (const viewport of VIEWPORTS) {
  test(`shows a visible :focus-visible outline on keyboard focus at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/design-system.html');
    await page.keyboard.press('Tab');

    const button = page.getByRole('button', { name: 'Preview primary action' });
    await expect(button).toBeFocused();
    const focus = await button.evaluate((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        focusVisible: element.matches(':focus-visible'),
        outlineStyle: style.outlineStyle,
        outlineWidth: Number.parseFloat(style.outlineWidth),
        outlineColor: style.outlineColor,
        top: rect.top,
        bottom: rect.bottom,
        viewportHeight: window.innerHeight,
      };
    });

    expect(focus.focusVisible).toBe(true);
    expect(focus.outlineStyle).toBe('solid');
    expect(focus.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(focus.outlineColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(focus.bottom).toBeGreaterThan(0);
    expect(focus.top).toBeLessThan(focus.viewportHeight);
  });

  test(`removes loading spinner animation with reduced motion at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/design-system.html');

    const spinner = page.locator('.dd-state--loading .dd-state__icon');
    await expect(spinner).toBeVisible();
    await expect
      .poll(() => spinner.evaluate((element) => getComputedStyle(element).animationName))
      .toBe('dd-spin');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect
      .poll(() => spinner.evaluate((element) => getComputedStyle(element).animationName))
      .toBe('none');
  });
}
