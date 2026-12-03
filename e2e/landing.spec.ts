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
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('main[data-ready="true"]')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/home$/);
  await context.close();
});

for (const path of ['/landing/b', '/landing/c']) {
  test(`concept ${path} renders without errors and leads into the app`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: 'Musaix Pro' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Enter' }).click();
    await expect(page).toHaveURL(/\/home$/);
    expect(errors).toEqual([]);
  });
}
