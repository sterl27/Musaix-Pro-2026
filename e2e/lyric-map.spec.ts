import { expect, test } from '@playwright/test';
import { SAMPLE_LYRICS } from '../src/lib/lyric-map/sample';

const TRACK = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Harbor Lantern',
  lyrics: '[Verse]\nPaper boats on a quiet map\nI stack the lanterns, tap\n',
  styles: 'quiet folk',
  negativeTags: null,
  imageUrl: null,
  imageLargeUrl: null,
  audioUrl: null,
  videoUrl: null,
  modelVersion: 'v4',
  modelName: 'chirp-v4',
  durationSec: 90,
  createdAt: null,
  updatedAt: null,
  playCount: 1,
  likeCount: 2,
  commentCount: 0,
  artistName: 'Harbor Lane',
  artistHandle: 'harbor',
  personaId: null,
  personaName: null,
  parentIds: [],
  relationType: 'gen',
  isRemix: false,
  canRemix: true,
  concatHistory: [],
  metatags: [{ type: 'section', text: 'Verse', lineIndex: 0 }],
  sourceUrl: 'https://suno.com/song/11111111-1111-4111-8111-111111111111',
  raw: { booth_note: 'kept' },
};

test('lyric map shows the sample, then one imported song at a time', async ({ page }) => {
  const errors: string[] = [];
  const sunoHits: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname;
    if (host === 'suno.com' || host === 'www.suno.com') sunoHits.push(request.url());
  });
  await page.route('**/api/lyric-map/suno', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ track: TRACK }) });
  });

  await page.goto('/lyric-map');
  await expect(page.getByRole('heading', { name: 'One song, one rhyme map.' })).toBeVisible();
  await page.getByLabel('Lyrics', { exact: true }).fill(SAMPLE_LYRICS);
  const stats = page.getByRole('region', { name: 'Lyric map stats' });
  await expect(stats.getByText('Bars', { exact: true })).toBeVisible();
  await expect(stats.locator('dd').first()).toHaveText('8');
  await page.getByRole('button', { name: 'pack, 1' }).click();
  const panel = page.getByRole('region', { name: 'Bars for pack' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('mark[data-rhyme="internal"]')).toHaveText('stack');

  await page.getByLabel('Suno link').fill(TRACK.sourceUrl);
  await page.getByLabel('Suno link').press('Enter');
  await expect(page.getByRole('button', { name: 'Importing…' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Harbor Lantern', exact: true })).toBeVisible();
  await expect(stats.locator('dd').first()).toHaveText('2');
  await page.getByRole('button', { name: 'Pasted lyrics' }).click();
  await expect(stats.locator('dd').first()).toHaveText('8');
  await page.getByRole('button', { name: 'Harbor Lantern', exact: true }).click();
  await expect(stats.locator('dd').first()).toHaveText('2');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  expect((await downloadPromise).suggestedFilename()).toContain('suno-tracks-');
  await page.getByRole('button', { name: 'Details for Harbor Lantern' }).click();
  await expect(page.getByText('Song ID', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Metatags' })).toContainText('Verse');
  expect(sunoHits).toEqual([]);
  expect(errors).toEqual([]);
});

test('a failed Suno import shows the error on the page', async ({ page }) => {
  await page.route('**/api/lyric-map/suno', async (route) => {
    await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'private or not found' }) });
  });
  await page.goto('/lyric-map');
  await page.getByLabel('Suno link').fill('https://suno.com/song/00000000-0000-4000-8000-000000000001');
  await page.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('region', { name: 'Import from Suno' }).getByRole('alert')).toHaveText('private or not found');
});
