import { expect, test } from '@playwright/test';

test('the front door is a full-screen hero that leads into the app', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Musaix Pro' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Audio player' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Enter' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AI is the instrument, never the hand.' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the front door still works with reduced motion', async ({ browser }) => {
  // The 3D stage can keep the main thread busy while it starts, so /home may
  // commit after the default 5s assertion window even though Enter was handled.
  test.setTimeout(45_000);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('main[data-ready="true"]')).toBeVisible();
  await expect(page.locator('main[data-stage="ready"], main[data-stage="failed"]')).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
  await context.close();
});
