import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('mobile menu and instructions fit the viewport', async ({ page }, testInfo) => {
  await expect(page.getByRole('heading', { name: 'HUSH BOUND' })).toBeVisible();
  const start = page.getByRole('button', { name: 'Begin the crossing' });
  await expect(start).toBeVisible();

  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    content: document.documentElement.scrollWidth,
    startBottom: document.querySelector('.start-button')?.getBoundingClientRect().bottom ?? 0,
    height: window.innerHeight,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.startBottom).toBeLessThanOrEqual(dimensions.height);

  await testInfo.attach('mobile-menu', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'How to play and settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Cross quietly.' })).toBeVisible();
  await page.getByRole('switch', { name: 'Reduce motion' }).click();
  await expect(page.getByRole('switch', { name: 'Reduce motion' })).toBeChecked();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('touch hold moves and release freezes the traveler', async ({ page, context }) => {
  await page.getByRole('button', { name: 'Begin the crossing' }).click();
  await expect(page.locator('.signal-heading')).toContainText('ROAM');
  const control = page.locator('.run-control');
  const bounds = await control.boundingBox();
  if (!bounds) throw new Error('Run control has no bounds');

  const client = await context.newCDPSession(page);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await expect(control).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.distance-row strong')).not.toHaveText('0');
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(control).toHaveAttribute('aria-pressed', 'false');

  const stoppedAt = await page.locator('.distance-row strong').textContent();
  await page.waitForTimeout(250);
  await expect(page.locator('.distance-row strong')).toHaveText(stoppedAt ?? '0');
});

test('pause freezes the timer and resumes safely', async ({ page }) => {
  await page.getByRole('button', { name: 'Begin the crossing' }).click();
  await expect(page.locator('.signal-heading')).toContainText('ROAM');
  await page.getByRole('button', { name: 'Pause game' }).click();
  await expect(page.getByRole('dialog', { name: 'Crossing paused' })).toBeVisible();
  const time = await page.locator('.timer strong').textContent();
  await page.waitForTimeout(400);
  await expect(page.locator('.timer strong')).toHaveText(time ?? '');
  await page.getByRole('button', { name: 'Resume crossing' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.run-control')).toHaveAttribute('aria-pressed', 'false');
});

test('landscape phone keeps the main control on screen', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.getByRole('button', { name: 'Begin the crossing' }).click();
  await expect(page.locator('.signal-heading')).toContainText('ROAM');
  const bounds = await page.locator('.run-control').boundingBox();
  expect(bounds).not.toBeNull();
  expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBeLessThanOrEqual(390);
});

test.describe('desktop completion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test('a full run opens the gate and unlocks the next path', async ({ page }) => {
    await page.addInitScript(() => {
      Math.random = () => 0.5;
    });
    await page.reload();
    await page.getByRole('button', { name: 'Begin the crossing' }).click();

    const deadline = Date.now() + 40_000;
    let completed = false;
    while (Date.now() < deadline) {
      if (await page.getByRole('heading', { name: 'The gate is open.' }).isVisible()) {
        completed = true;
        break;
      }
      const signal = await page.locator('.signal-heading').textContent();
      if (signal?.includes('ROAM')) await page.keyboard.down('Space');
      else await page.keyboard.up('Space');
      await page.waitForTimeout(45);
    }
    await page.keyboard.up('Space');

    expect(completed).toBe(true);
    await expect(page.getByRole('button', { name: 'Enter Ruins' })).toBeVisible();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('hushbound:progress:v1') ?? '{}'));
    expect(saved.unlocked).toBe(2);
    expect(saved.bestScores[0]).toBeGreaterThan(0);
  });
});
