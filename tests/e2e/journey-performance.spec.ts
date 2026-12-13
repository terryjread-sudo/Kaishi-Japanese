import { expect, test } from '@playwright/test';

test.setTimeout(60_000);

async function waitForJourneyContent(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.locator('#journey')).toHaveClass(/active/);
  await expect(page.locator('#journeyHistoryTrack .experimental-timeline-item').first()).toBeVisible();
  await expect(page.locator('body')).not.toHaveClass(/journey-render-pending/);
}

test('Journey navigation and preview cancellation render without a prolonged blank state', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();
  await waitForJourneyContent(page);

  const cancellationTimes: number[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByRole('button', { name: 'Continue lesson', exact: true }).first().click();
    await expect(page.locator('#journeySessionPreviewDialog')).toBeVisible();
    await page.evaluate(() => performance.mark('journey-cancel-start'));
    await page.getByRole('button', { name: 'Not now', exact: true }).click();
    await waitForJourneyContent(page);
    cancellationTimes.push(await page.evaluate(() => performance.now() - performance.getEntriesByName('journey-cancel-start').at(-1)!.startTime));
  }

  const navigationTimes: number[] = [];
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  for (let attempt = 0; attempt < 3; attempt++) {
    await nav.locator('[data-experimental-nav="collection"]').click();
    await expect(page.locator('#collection')).toHaveClass(/active/);
    await page.evaluate(() => performance.mark('journey-nav-start'));
    await nav.locator('[data-experimental-nav="journey"]').click();
    await waitForJourneyContent(page);
    navigationTimes.push(await page.evaluate(() => performance.now() - performance.getEntriesByName('journey-nav-start').at(-1)!.startTime));
  }

  console.log(`Journey transitions (ms) ${JSON.stringify({ cancellation: cancellationTimes, navigation: navigationTimes })}`);
  const median = (times: number[]) => [...times].sort((left, right) => left - right)[Math.floor(times.length / 2)]!;
  expect(median(cancellationTimes)).toBeLessThan(1800);
  expect(median(navigationTimes)).toBeLessThan(1800);
});

test('character settings keep one character-elements section after repeated visits', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();
  const settings = page.locator('#journey [data-experimental-settings-trigger]');
  for (let visit = 0; visit < 4; visit++) {
    if (visit > 0) await page.locator('#settingsBack').click();
    await settings.click();
    await page.locator('#settingsTab-character').click();
    await expect(page.locator('#avatarPicker .character-elements')).toHaveCount(1);
    await page.evaluate(() => document.dispatchEvent(new Event('kaishi-runtime-config-changed')));
    await expect(page.locator('#avatarPicker .character-elements')).toHaveCount(1);
  }
});
