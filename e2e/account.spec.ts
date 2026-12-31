import { expect, test } from '@playwright/test';

test('the account page asks signed-out visitors to sign in', async ({ page }) => {
  const external: string[] = [];
  page.on('request', request => {
    const host = new URL(request.url()).hostname;
    if (host !== '127.0.0.1' && host !== 'localhost') external.push(request.url());
  });
  const response = await page.goto('/settings/account', { waitUntil: 'networkidle' });
  expect(response!.status()).toBe(200);
  await expect(page).toHaveTitle('Account · MUSAIX Pro');
  await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sign in to manage your account' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true }).last()).toHaveAttribute('href', '/sign-in?next=/settings/account');
  await expect(page.getByRole('button', { name: 'Delete account' })).toHaveCount(0);
  expect(external).toEqual([]);
});

test('account deletion and Drive disconnect refuse signed-out requests', async ({ request }) => {
  const deletion = await request.post('/api/account/delete', { data: { confirm: 'DELETE' } });
  expect(deletion.status()).toBe(401);
  const disconnect = await request.delete('/api/google/drive');
  expect(disconnect.status()).toBe(401);
});

test('the front door confirms a deleted account', async ({ page }) => {
  await page.goto('/?account=deleted');
  await expect(page.getByRole('status').filter({ hasText: 'Your account and its saved data have been deleted.' })).toBeVisible();
});
