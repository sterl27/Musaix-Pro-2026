import { expect, test } from '@playwright/test';

const musaixTrack = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  title: 'Studio Sketch',
  handle: 'musaixpro',
  audioUrl: '/api/suno/stream?id=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  imageUrl: '',
  duration: 8,
  tags: ['ambient'],
  playCount: 1,
  upvoteCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  songUrl: 'https://suno.com/song/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
};

const s73rlTrack = {
  ...musaixTrack,
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  title: 'Night Drive',
  handle: 's73rl',
  audioUrl: '/api/suno/stream?id=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  tags: ['grime']
};

function wav(seconds = 8) {
  const rate = 16000;
  const data = Buffer.alloc(44 + rate * seconds * 2);
  data.write('RIFF');
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(data.length - 44, 40);
  for (let i = 0; i < rate * seconds; i++) data.writeInt16LE(Math.round(Math.sin(i * 2 * Math.PI * 220 / rate) * 2500), 44 + i * 2);
  return data;
}

test('floating Suno player switches accounts and plays a mocked clip', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.route('**/api/suno/library**', async route => {
    const handle = new URL(route.request().url()).searchParams.get('handle');
    const tracks = handle === 's73rl' ? [s73rlTrack] : [musaixTrack];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        account: { handle, displayName: handle, avatarUrl: '', clipCount: tracks.length, profileUrl: `https://suno.com/@${handle}` },
        tracks,
        error: null
      })
    });
  });
  await page.route('**/api/suno/stream**', async route => {
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: wav(8) });
  });

  await page.goto('/home');
  const player = page.getByRole('region', { name: 'Suno player' });
  await expect(player).toBeVisible();
  await expect(page.getByRole('region', { name: 'Audio player' })).toBeVisible();
  // Track buttons also carry the handle in their names, so look for the account
  // switches inside their own group.
  const accounts = player.getByRole('group', { name: 'Suno account' });

  await player.getByRole('button', { name: 'Expand Suno player' }).click();
  await expect(accounts.getByRole('button', { name: '@musaixpro' })).toHaveAttribute('aria-pressed', 'true');
  await player.getByRole('button', { name: 'Tracklist' }).click();
  await expect(player.getByRole('button', { name: /Studio Sketch/ })).toBeVisible();

  await accounts.getByRole('button', { name: '@s73rl' }).click();
  await expect(accounts.getByRole('button', { name: '@s73rl' })).toHaveAttribute('aria-pressed', 'true');
  await expect(player.getByText('No public clips on @musaixpro yet.')).toHaveCount(0);
  await expect(player.getByRole('button', { name: /Night Drive/ })).toBeVisible();

  await player.getByRole('button', { name: /Night Drive/ }).click();
  await expect(player.getByRole('button', { name: 'Pause Suno track' })).toBeVisible();
  await player.getByRole('button', { name: 'Pause Suno track' }).click();
  await expect(player.getByRole('button', { name: 'Play Suno track' })).toBeVisible();
  await player.getByRole('button', { name: 'Play Suno track' }).click();
  await expect(player.getByRole('button', { name: 'Pause Suno track' })).toBeVisible();
  await player.getByRole('slider', { name: 'Seek Suno track' }).fill('3');
  expect(errors).toEqual([]);
});

test('empty @musaixpro library falls back to @s73rl', async ({ page }) => {
  await page.route('**/api/suno/library**', async route => {
    const handle = new URL(route.request().url()).searchParams.get('handle');
    const tracks = handle === 's73rl' ? [s73rlTrack] : [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        account: { handle, displayName: handle, avatarUrl: '', clipCount: tracks.length, profileUrl: `https://suno.com/@${handle}` },
        tracks,
        error: tracks.length ? null : `No public clips on @${handle} yet.`
      })
    });
  });

  await page.goto('/home');
  const player = page.getByRole('region', { name: 'Suno player' });
  await expect(player).toBeVisible();
  await player.getByRole('button', { name: 'Expand Suno player' }).click();
  await expect(player.getByRole('button', { name: '@s73rl' })).toHaveAttribute('aria-pressed', 'true');
  await expect(player.getByText('No public clips on @musaixpro yet. Opened @s73rl.')).toBeVisible();
  await player.getByRole('button', { name: 'Tracklist' }).click();
  await expect(player.getByRole('button', { name: /Night Drive/ })).toBeVisible();

  await player.getByRole('button', { name: '@musaixpro' }).click();
  await expect(player.getByRole('button', { name: '@musaixpro' })).toHaveAttribute('aria-pressed', 'true');
  await expect(player.getByText('No public clips on @musaixpro yet.')).toBeVisible();
});
