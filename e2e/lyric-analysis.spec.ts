import { test, expect } from '@playwright/test';
import path from 'node:path';

test('lyric analysis runs on the Audio page while signed out', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/audio');
  await expect(page.getByRole('heading', { name: 'Lyric analysis' })).toBeVisible();
  await page.getByLabel('Lyrics', { exact: true }).fill('[Verse 1]\nCold case on the streets at night\nI keep my circle tight, I keep my vision bright\n\n[Hook]\nNo L, no L\nNo L, no L');
  await expect(page.getByRole('heading', { name: 'Verse 1' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hook' })).toBeVisible();
  await page.getByLabel('Tempo (BPM)').fill('92');
  await expect(page.getByText('Syllables per beat', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear lyrics' }).click();
  await expect(page.getByText('Your analysis shows up here as you paste or type.')).toBeVisible();
  expect(errors).toEqual([]);
});
