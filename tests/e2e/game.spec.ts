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
  await expect(page.locator('main')).toHaveClass(/reduced-motion/);
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('touch hold moves and release freezes the traveler', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP touch stream is Chromium-specific');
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

test('unlocked endless mode starts a 60-second score attack', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('hushbound:progress:v1', JSON.stringify({
      unlocked: 2,
      bestScores: [3200, 0, 0, 0],
      sound: false,
      reduceMotion: false,
    }));
  });
  await page.reload();

  const endless = page.getByRole('button', { name: /Endless Night 60 sec/ });
  await expect(endless).toBeEnabled();
  await endless.click();
  await page.getByRole('button', { name: 'Enter the endless night' }).click();
  await expect(page.getByRole('region', { name: 'Endless Night game' })).toBeVisible();
  await expect(page.locator('.timer strong')).toHaveText('01:00');
  await expect(page.locator('.signal-heading')).toContainText('ROAM');

  await page.keyboard.down('Space');
  await expect(page.locator('.distance-row strong')).not.toHaveText('0');
  await page.keyboard.up('Space');
  await expect(page.locator('.distance-row')).toContainText('m travelled');
  await expect(page.locator('.distance-row')).toContainText('boost at 40 m');
});

test('space activates focused UI buttons without moving the traveler', async ({ page }) => {
  await page.getByRole('button', { name: 'Begin the crossing' }).click();
  await expect(page.locator('.signal-heading')).toContainText('ROAM');

  const mute = page.getByRole('button', { name: 'Mute sound' });
  await mute.focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Enable sound' })).toBeVisible();
  await expect(page.locator('.run-control')).toHaveAttribute('aria-pressed', 'false');

  const pause = page.getByRole('button', { name: 'Pause game' });
  await pause.focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('dialog', { name: 'Crossing paused' })).toBeVisible();

  const resume = page.getByRole('button', { name: 'Resume crossing' });
  await resume.focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const help = page.getByRole('button', { name: 'How to play and settings' });
  await help.focus();
  await page.keyboard.press('Space');
  const motion = page.getByRole('switch', { name: 'Reduce motion' });
  await motion.focus();
  await page.keyboard.press('Space');
  await expect(motion).toBeChecked();

  const gotIt = page.getByRole('button', { name: 'Got it' });
  await gotIt.focus();
  await page.keyboard.press('Space');
  const paths = page.getByRole('button', { name: 'Paths', exact: true });
  await paths.focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Begin the crossing' })).toBeFocused();
});

test('a second pointer cannot steal or release the active hold', async ({ page }) => {
  await page.getByRole('button', { name: 'Begin the crossing' }).click();
  await expect(page.locator('.signal-heading')).toContainText('ROAM');
  const control = page.locator('.run-control');
  await control.evaluate((element) => {
    const button = element as HTMLButtonElement;
    button.setPointerCapture = () => undefined;
    button.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', bubbles: true }));
    button.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch', bubbles: true }));
    button.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, pointerType: 'touch', bubbles: true }));
  });
  await expect(control).toHaveAttribute('aria-pressed', 'true');
  await control.evaluate((element) => {
    element.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', bubbles: true }));
  });
  await expect(control).toHaveAttribute('aria-pressed', 'false');
});

test('10 fps rendering preserves real-time movement speed', async ({ page }) => {
  await page.addInitScript(() => {
    window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 100);
    window.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
  });
  await page.reload();
  await page.getByRole('button', { name: 'Begin the crossing' }).click();
  await expect(page.locator('.signal-heading')).toContainText('ROAM');

  await page.keyboard.down('Space');
  await page.waitForTimeout(1100);
  await page.keyboard.up('Space');
  const distance = Number(await page.locator('.distance-row strong').textContent());
  expect(distance).toBeGreaterThanOrEqual(7);
});

test('strike feedback reports actual distance and remaining sparks', async ({ page }) => {
  await page.getByRole('button', { name: 'Begin the crossing' }).click();
  await expect(page.locator('.signal-heading')).toContainText('STILL', { timeout: 10_000 });
  await page.keyboard.down('Space');
  await expect(page.locator('.sparks')).toHaveAttribute('aria-label', '2 of 3 sparks remaining');
  await expect(page.locator('.sr-only[aria-live]')).toContainText('Movement seen. 0 metres lost. 2 sparks remaining.');
  await page.keyboard.up('Space');
});

for (const size of [{ width: 320, height: 568 }, { width: 320, height: 480 }]) {
  test(`small ${size.width}×${size.height} menu keeps both ends reachable`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.reload();
    const menu = page.locator('.menu-screen');
    const heading = await page.locator('.hero .eyebrow').boundingBox();
    expect((heading?.y ?? -1)).toBeGreaterThanOrEqual(0);

    await menu.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    const finalAction = await page.locator('.how-button').boundingBox();
    expect((finalAction?.y ?? 0) + (finalAction?.height ?? 0)).toBeLessThanOrEqual(size.height);

    await menu.evaluate((element) => { element.scrollTop = 0; });
    const top = await page.locator('.hero .eyebrow').boundingBox();
    expect((top?.y ?? -1)).toBeGreaterThanOrEqual(0);
  });
}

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

for (const size of [{ width: 568, height: 320 }, { width: 667, height: 375 }, { width: 844, height: 390 }]) {
  test(`${size.width}×${size.height} landscape keeps controls and timer separated`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.getByRole('button', { name: 'Begin the crossing' }).click();
    await expect(page.locator('.signal-heading')).toContainText('ROAM');
    const bounds = await page.locator('.run-control').boundingBox();
    expect(bounds).not.toBeNull();
    expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBeLessThanOrEqual(size.height);

    const level = await page.locator('.level-meta').boundingBox();
    const timer = await page.locator('.timer').boundingBox();
    expect(timer).not.toBeNull();
    expect((timer?.x ?? 0) + (timer?.width ?? 0)).toBeLessThanOrEqual(size.width);
    expect((timer?.x ?? 0) >= (level?.x ?? 0) + (level?.width ?? 0) || (timer?.y ?? 0) >= (level?.y ?? 0) + (level?.height ?? 0)).toBe(true);
  });
}

test('production game reloads offline after installation', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Offline service-worker check runs in Chromium');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.evaluate(() => document.fonts.ready);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'HUSH BOUND' })).toBeVisible();
  await page.getByRole('button', { name: 'Begin the crossing' }).click();
  await expect(page.getByRole('region', { name: 'Whispering Fields game' })).toBeVisible();
  await context.setOffline(false);
});

test.describe('desktop completion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test('a full run opens the gate and unlocks the next path', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Full completion is covered in Chromium; WebKit runs interaction smoke tests');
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

    const choosePath = page.getByRole('button', { name: 'Choose a path' });
    await choosePath.focus();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: 'Begin the crossing' })).toBeFocused();
    await expect(page.getByRole('button', { name: /Endless Night 60 sec/ })).toBeEnabled();
  });
});
