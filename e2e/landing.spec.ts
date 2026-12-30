import { expect, test } from '@playwright/test';

test('the front door is the Black & Champagne landing that leads into the app', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'MUSAIX Pro' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Audio player' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Feature Overview' })).toBeVisible();

  await page.locator('.mm-hero-actions').getByRole('link', { name: 'Get Started' }).click();
  await expect(page).toHaveURL(/\/get-started$/);
  await page.getByRole('link', { name: 'Go to Home' }).first().click();
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AI is the instrument, never the hand.' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Explore Features moves to the feature cards', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore Features' }).click();
  await expect(page).toHaveURL(/\/features$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Features' })).toBeVisible();
});
