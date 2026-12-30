import { test, expect } from '@playwright/test';

test('track analysis stays honest when signed out', async ({ page }) => {
  await page.goto('/audio');
  await expect(page.getByRole('heading', { name: 'Track analysis' })).toBeVisible();
  await expect(page.getByText('Sign in, save a track, and analyze it here.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analyze track' })).toHaveCount(0);
  await expect(page.getByText('Audio analysis and metering are coming in a separate milestone.')).toHaveCount(0);
});
