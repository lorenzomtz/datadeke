import { expect, type Page } from '@playwright/test';

export const SHOT_LAB_URL = '/?team=ANA&model=moneypuck#/shot-lab';

export const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'small-tablet', width: 768, height: 900 },
  { name: 'tablet', width: 1024, height: 768 },
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

export function selectByLabel(page: Page, label: string) {
  return page.getByRole('combobox', { name: label, exact: true });
}

export async function chooseSegment(
  page: Page,
  groupName: string,
  optionName: string,
) {
  await page
    .getByRole('group', { name: groupName })
    .getByText(optionName, { exact: true })
    .click();
}

export function collectPageErrors(page: Page): string[] {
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

export async function expectNoDocumentOverflow(page: Page): Promise<void> {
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
