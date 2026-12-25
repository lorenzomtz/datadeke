import { expect, test, type Page } from '@playwright/test';
import {
  SHOT_LAB_URL,
  VIEWPORTS,
  chooseSegment,
  collectPageErrors,
  expectNoDocumentOverflow,
  selectByLabel,
} from './helpers';

function rinkFor(page: Page, teamName: string, perspective = 'For') {
  return page.getByRole('img', {
    name: `Offensive-zone shot map rink for ${teamName} · ${perspective}`,
  });
}

async function scrollElementToViewportTop(
  page: Page,
  selector: string,
  offset: number,
) {
  await page.evaluate(
    ({ targetSelector, topOffset }) => {
      const root = document.documentElement;
      const previousBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      const element = document.querySelector(targetSelector);
      if (!element) {
        throw new Error(`missing element ${targetSelector}`);
      }
      window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - topOffset);
      root.style.scrollBehavior = previousBehavior;
    },
    { targetSelector: selector, topOffset: offset },
  );
}

for (const viewport of VIEWPORTS) {
  test(`Shot map renders the D3 rink, markers, legend, and source at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const errors = collectPageErrors(page);
    await page.goto(SHOT_LAB_URL);

    const rink = rinkFor(page, 'Anaheim Ducks');
    await expect(rink).toBeVisible();
    await expect(rink).toHaveAttribute('viewBox', '0 -42.5 100 85');
    await expect(rink.locator('.shot-map__boards')).toHaveCount(1);
    await expect(rink.locator('.shot-map__center-line')).toHaveCount(1);
    await expect(rink.locator('.shot-map__blue-line')).toHaveCount(1);
    await expect(rink.locator('.shot-map__goal-line')).toHaveCount(1);
    await expect(rink.locator('.shot-map__center-circle')).toHaveCount(1);
    await expect(rink.locator('.shot-map__faceoff-circle')).toHaveCount(2);
    await expect(rink.locator('.shot-map__faceoff-dot')).toHaveCount(2);
    await expect(rink.locator('.shot-map__hash-mark')).toHaveCount(8);
    await expect(rink.locator('.shot-map__crease')).toHaveCount(1);
    await expect(rink.locator('.shot-map__net')).toHaveCount(1);
    await expect(rink.locator('.shot-map__trapezoid')).toHaveCount(2);
    await expect(rink.locator('.shot-map__attack-arrow')).toHaveCount(1);
    await expect(rink.locator('.shot-map__attack-label')).toHaveText('Attack');
    await expect(rink.locator('.shot-map__markers')).toHaveAttribute(
      'clip-path',
      /url\(#/,
    );

    const markers = rink.locator('.shot-map__markers .shot-map__marker');
    await expect(markers).toHaveCount(1624);
    const markerSummary = await markers.evaluateAll((nodes) => {
      const outcomes: Record<string, number> = {};
      const sizes = nodes.map((node) => {
        const outcome = node.getAttribute('data-outcome') ?? '';
        outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
        const shape = node.querySelector('.shot-map__marker-shape');
        return {
          outcome,
          xg: node.getAttribute('data-xg'),
          radius: Number(shape?.getAttribute('data-radius')),
          core: node.querySelectorAll('.shot-map__marker-core').length,
        };
      });
      return { outcomes, sizes };
    });
    expect(markerSummary.outcomes).toEqual({
      miss: 578,
      'shot-on-goal': 906,
      goal: 140,
    });
    expect(markerSummary.sizes.every((marker) => marker.xg !== 'unavailable')).toBe(true);
    expect(
      markerSummary.sizes.every(
        (marker) => marker.radius >= 0.8 && marker.radius <= 2.4,
      ),
    ).toBe(true);
    expect(
      markerSummary.sizes.some((marker) => marker.radius === 2.4),
    ).toBe(true);
    const radii = markerSummary.sizes.map((marker) => marker.radius);
    const xgValues = markerSummary.sizes.map((marker) => Number(marker.xg));
    for (let index = 1; index < radii.length; index += 1) {
      expect(xgValues[index]).toBeGreaterThanOrEqual(xgValues[index - 1]);
      expect(radii[index]).toBeGreaterThanOrEqual(radii[index - 1]);
    }
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(1);
    const goalMarkers = markerSummary.sizes.filter((marker) => marker.outcome === 'goal');
    expect(goalMarkers).toHaveLength(140);
    expect(goalMarkers.every((marker) => marker.core === 1)).toBe(true);

    const legend = page.getByLabel('Shot map legend');
    await expect(legend).toContainText('Goal');
    await expect(legend).toContainText('Shot on goal');
    await expect(legend).toContainText('Missed');
    await expect(legend).toContainText('Blocked');
    await expect(legend).toContainText('Size = xG');
    await expect(legend.locator('.shot-map__legend-swatch')).toHaveCount(5);

    await expect(page.locator('.shot-map__note')).toContainText(
      '1,624 of 1,624 filtered attempts have valid rink coordinates.',
    );
    await expect(page.locator('.shot-map__note')).toContainText(
      'Attempts missing active-model xG use a fixed-size marker and never invent xG.',
    );
    await expect(page.locator('.shot-map__note')).toContainText(
      'The attack-direction cue points toward the net.',
    );
    const source = page.locator('.shot-map__source');
    await expect(source).toContainText('xG data: MoneyPuck.com');
    await expect(source).toContainText('model moneypuck-xg-2026-2027');
    await expect(source).toContainText('synced 2026-12-24');

    const rinkBox = await rink.boundingBox();
    expect(rinkBox).not.toBeNull();
    expect(rinkBox!.width / rinkBox!.height).toBeCloseTo(100 / 85, 1);
    await expectNoDocumentOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('shot tooltip shows attributed details and stays inside the chart card', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const rink = rinkFor(page, 'Anaheim Ducks');
  const target = rink.locator(
    '.shot-map__markers .shot-map__marker[data-shot-id="49991"]',
  );
  await expect(target).toBeVisible();
  await target.scrollIntoViewIfNeeded();
  const targetBox = await target.boundingBox();
  expect(targetBox).not.toBeNull();
  await page.mouse.move(
    targetBox!.x + targetBox!.width / 2,
    targetBox!.y + targetBox!.height / 2,
  );

  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('Leo Carlsson · ANA');
  for (const label of [
    'Period / time',
    'Situation',
    'Shot type',
    'Distance',
    'xG',
    'Outcome',
    'Date',
    'Provider',
  ]) {
    await expect(tooltip).toContainText(label);
  }
  await expect(tooltip).toContainText('3rd · 18:12 elapsed');
  await expect(tooltip).toContainText('Other');
  await expect(tooltip).toContainText('WRIST');
  await expect(tooltip).toContainText('9.2 ft');
  await expect(tooltip).toContainText('0.899');
  await expect(tooltip).toContainText('Goal');
  await expect(tooltip).toContainText('Dec 22, 2026');
  await expect(tooltip).toContainText('xG data: MoneyPuck.com');
  await expect(rink.locator('.shot-map__marker-focus')).toHaveCount(1);

  const frameBox = await page.locator('.shot-map__plot-frame').boundingBox();
  const tooltipBox = await page.locator('.shot-map__tooltip').boundingBox();
  expect(frameBox).not.toBeNull();
  expect(tooltipBox).not.toBeNull();
  expect(tooltipBox!.x).toBeGreaterThanOrEqual(frameBox!.x - 0.5);
  expect(tooltipBox!.y).toBeGreaterThanOrEqual(frameBox!.y - 0.5);
  expect(tooltipBox!.x + tooltipBox!.width).toBeLessThanOrEqual(
    frameBox!.x + frameBox!.width + 0.5,
  );
  expect(tooltipBox!.y + tooltipBox!.height).toBeLessThanOrEqual(
    frameBox!.y + frameBox!.height + 0.5,
  );
  expect(tooltipBox!.x).toBeGreaterThanOrEqual(0);
  expect(tooltipBox!.x + tooltipBox!.width).toBeLessThanOrEqual(1440);
  expect(tooltipBox!.y).toBeGreaterThanOrEqual(0);
  expect(tooltipBox!.y + tooltipBox!.height).toBeLessThanOrEqual(900);

  const surface = page.getByRole('group', {
    name: 'Inspect shot map for Anaheim Ducks',
  });
  await surface.focus();
  await expect(tooltip).toContainText('Leo Carlsson · ANA');
  await page.keyboard.press('Home');
  await expect(tooltip).toContainText('Tyson Hinds · ANA');
  await expect(tooltip).toContainText('2nd · 13:03 elapsed');
  await expect(tooltip).toContainText('54.0 ft');
  await expect(tooltip).toContainText('0.001');
  await expect(tooltip).toContainText('Shot on goal');
  await expect(tooltip).toContainText('Oct 10, 2026');
  await expect(page.locator('.shot-map__selection')).toContainText('Tyson Hinds (ANA)');

  await page.keyboard.press('End');
  await expect(tooltip).toContainText('Leo Carlsson · ANA');
  await page.keyboard.press('ArrowLeft');
  await expect(tooltip).toContainText('Nikita Nesterenko · ANA');
  await expect(tooltip).toContainText('0.826');
  await expect(tooltip).toContainText('Goal');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(rink.locator('.shot-map__marker-focus')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('clicking empty ice on the first interaction does not select a marker', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const frame = page.locator('.shot-map__plot-frame');
  await expect(frame).toBeVisible();
  await expect(page.locator('.shot-map__selection')).toContainText('No shot selected.');
  await scrollElementToViewportTop(page, '.shot-map__plot-frame', 240);
  const frameBox = await frame.boundingBox();
  expect(frameBox).not.toBeNull();
  // The rounded top-right corner of the offensive-zone rink is empty ice.
  await page.mouse.click(frameBox!.x + frameBox!.width - 8, frameBox!.y + 8);

  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(page.locator('.shot-map__selection')).toContainText('No shot selected.');
  await page.keyboard.press('Home');
  await expect(page.getByRole('tooltip')).toBeVisible();
  await expect(page.locator('.shot-map__selection')).toContainText('Tyson Hinds (ANA)');
  expect(errors).toEqual([]);
});

test('shot tooltip stays inside the viewport when the tall rink is scrolled', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const rink = rinkFor(page, 'Anaheim Ducks');
  await expect(rink).toBeVisible();
  const target = rink.locator(
    '.shot-map__markers .shot-map__marker[data-shot-id="49991"]',
  );
  await expect(target).toBeVisible();
  await scrollElementToViewportTop(
    page,
    '.shot-map__markers .shot-map__marker[data-shot-id="49991"]',
    120,
  );
  const box = await target.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(90);
  expect(box!.y).toBeLessThan(200);

  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('Leo Carlsson · ANA');
  await expect
    .poll(async () => {
      const tooltipBox = await page.locator('.shot-map__tooltip').boundingBox();
      return tooltipBox ? Math.round(tooltipBox.y) : -1;
    })
    .toBeGreaterThanOrEqual(8);

  const tooltipBox = await page.locator('.shot-map__tooltip').boundingBox();
  const frameBox = await page.locator('.shot-map__plot-frame').boundingBox();
  expect(tooltipBox).not.toBeNull();
  expect(frameBox).not.toBeNull();
  expect(tooltipBox!.y).toBeGreaterThanOrEqual(8 - 0.5);
  expect(tooltipBox!.y + tooltipBox!.height).toBeLessThanOrEqual(600 + 0.5);
  expect(tooltipBox!.y).toBeGreaterThanOrEqual(frameBox!.y - 0.5);
  expect(tooltipBox!.y + tooltipBox!.height).toBeLessThanOrEqual(
    frameBox!.y + frameBox!.height + 0.5,
  );
  expect(errors).toEqual([]);
});

test('Shot map markers track filters, perspective, resets, and stale tooltips', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const rink = rinkFor(page, 'Anaheim Ducks');
  const markers = rink.locator('.shot-map__markers .shot-map__marker');
  await expect(markers).toHaveCount(1624);

  const target = rink.locator(
    '.shot-map__markers .shot-map__marker[data-shot-id="49991"]',
  );
  await target.scrollIntoViewIfNeeded();
  const targetBox = await target.boundingBox();
  await page.mouse.move(
    targetBox!.x + targetBox!.width / 2,
    targetBox!.y + targetBox!.height / 2,
  );
  await expect(page.getByRole('tooltip')).toContainText('Leo Carlsson · ANA');

  await selectByLabel(page, 'Situation').selectOption('5on5');
  await expect(markers).toHaveCount(1260);
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  await selectByLabel(page, 'Period').selectOption('1');
  await expect(markers).toHaveCount(409);

  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(markers).toHaveCount(1624);

  await chooseSegment(page, 'Perspective', 'Against');
  const againstRink = rinkFor(page, 'Anaheim Ducks', 'Against');
  await expect(againstRink).toBeVisible();
  await expect(
    againstRink.locator('.shot-map__markers .shot-map__marker'),
  ).toHaveCount(1535);
  await expect(page.getByLabel('Current Shot Lab selection')).toContainText(
    'Anaheim Ducks · Against',
  );

  await selectByLabel(page, 'Situation').selectOption('powerPlay');
  await expect(
    againstRink.locator('.shot-map__markers .shot-map__marker'),
  ).toHaveCount(181);
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Shot map resets on team and model changes and never mixes model data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const rink = rinkFor(page, 'Anaheim Ducks');
  await expect(
    rink.locator('.shot-map__markers .shot-map__marker'),
  ).toHaveCount(1624);

  await page.getByRole('button', { name: /^Team: Anaheim Ducks/ }).click();
  await page.getByRole('menuitemradio', { name: /^Edmonton Oilers/ }).click();
  const edmonton = rinkFor(page, 'Edmonton Oilers');
  await expect(edmonton).toBeVisible();
  await expect(
    edmonton.locator('.shot-map__markers .shot-map__marker'),
  ).toHaveCount(1558);
  await expect(page.getByRole('button', { name: 'Reset filters' })).toBeDisabled();

  const edmontonSurface = page.getByRole('group', {
    name: 'Inspect shot map for Edmonton Oilers',
  });
  await edmontonSurface.focus();
  await expect(page.getByRole('tooltip')).toContainText('Connor McDavid · EDM');
  await expect(page.getByRole('tooltip')).toContainText('0.887');
  await expect(page.getByRole('tooltip')).toContainText('Dec 1, 2026');
  await expect(page.getByRole('tooltip')).toContainText('xG data: MoneyPuck.com');

  await page.getByRole('button', { name: 'Model: MoneyPuck' }).click();
  await page.getByRole('menuitemradio', { name: /Puck Nightly/ }).click();
  await expect(page).toHaveURL(/\?team=EDM&model=pucknightly#\/shot-lab/);
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  const nightlyRink = rinkFor(page, 'Edmonton Oilers');
  await expect(nightlyRink).toBeVisible();
  const nightlyMarkers = nightlyRink.locator(
    '.shot-map__markers .shot-map__marker',
  );
  await expect(nightlyMarkers).toHaveCount(1501);
  await expect(page.locator('.shot-map__note')).toContainText(
    '1,501 of 1,550 filtered attempts have valid rink coordinates.',
  );
  await expect(page.locator('.shot-map__note')).toContainText(
    '49 filtered attempts lacked valid rink coordinates and cannot be plotted.',
  );
  await expect(page.locator('.shot-map__source')).toContainText(
    'Source: Puck Nightly (pucknightly.com)',
  );
  await expect(page.locator('.shot-map__source')).not.toContainText('Source: Source:');
  await expect(page.getByRole('button', { name: 'Reset filters' })).toBeDisabled();

  await page
    .getByRole('group', { name: 'Inspect shot map for Edmonton Oilers' })
    .focus();
  await expect(page.getByRole('tooltip')).toContainText('Leon Draisaitl · EDM');
  await expect(page.getByRole('tooltip')).toContainText('0.973');
  await expect(page.getByRole('tooltip')).toContainText('Nov 7, 2026');
  await expect(page.getByRole('tooltip')).toContainText(
    'Source: Puck Nightly (pucknightly.com)',
  );
  await expect(page.getByRole('tooltip')).not.toContainText('Source: Source:');
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
});

test('Shot map renders for all 32 teams at 390, 1024, and 1440 px without overflow or stale nodes', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);
  await expect(rinkFor(page, 'Anaheim Ducks')).toBeVisible();

  const teams = await page.evaluate(async () => {
    const response = await fetch('/data/league.json');
    const league = (await response.json()) as {
      teams: Array<{ abbrev: string; name: string }>;
    };
    return league.teams.map((team) => ({ abbrev: team.abbrev, name: team.name }));
  });
  expect(teams).toHaveLength(32);

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const team of teams) {
      await page.evaluate((abbrev) => {
        const url = new URL(window.location.href);
        url.searchParams.set('team', abbrev);
        window.history.pushState(null, '', url);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, team.abbrev);

      const rink = rinkFor(page, team.name);
      await expect(rink).toBeVisible();
      await expect(rink.locator('.shot-map__hash-mark')).toHaveCount(8);
      await expect(rink.locator('.shot-map__markers')).toHaveAttribute(
        'clip-path',
        /url\(#/,
      );
      expect(
        await rink.locator('.shot-map__markers .shot-map__marker').count(),
      ).toBeGreaterThan(1000);
    }
    await expectNoDocumentOverflow(page);
  }
  expect(errors).toEqual([]);
});

test('Shot map supports touch inspection on mobile and keeps the tooltip in its card', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors = collectPageErrors(page);
  await page.goto(SHOT_LAB_URL);

  const rink = rinkFor(page, 'Anaheim Ducks');
  const target = rink.locator(
    '.shot-map__markers .shot-map__marker[data-shot-id="49991"]',
  );
  await expect(target).toBeVisible();
  await target.scrollIntoViewIfNeeded();
  const targetBox = await target.boundingBox();
  expect(targetBox).not.toBeNull();
  await page.touchscreen.tap(
    targetBox!.x + targetBox!.width / 2,
    targetBox!.y + targetBox!.height / 2,
  );

  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('Leo Carlsson · ANA');
  await expect(tooltip).toContainText('xG data: MoneyPuck.com');

  const frameBox = await page.locator('.shot-map__plot-frame').boundingBox();
  const tooltipBox = await page.locator('.shot-map__tooltip').boundingBox();
  expect(frameBox).not.toBeNull();
  expect(tooltipBox).not.toBeNull();
  expect(tooltipBox!.x).toBeGreaterThanOrEqual(frameBox!.x - 0.5);
  expect(tooltipBox!.y).toBeGreaterThanOrEqual(frameBox!.y - 0.5);
  expect(tooltipBox!.x + tooltipBox!.width).toBeLessThanOrEqual(
    frameBox!.x + frameBox!.width + 0.5,
  );
  expect(tooltipBox!.y + tooltipBox!.height).toBeLessThanOrEqual(
    frameBox!.y + frameBox!.height + 0.5,
  );
  await expectNoDocumentOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});
