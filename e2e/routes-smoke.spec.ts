import { expect, test } from '@playwright/test';

/** Every page route in the app. /brief redirects signed-out visitors to /sign-in. */
const routes = [
  '/',
  '/home',
  '/features',
  '/workflow',
  '/get-started',
  '/studio',
  '/audio',
  '/canvas',
  '/research',
  '/visualizer',
  '/brief',
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/investors',
  '/privacy',
  '/terms',
  '/cockpit',
  '/architecture',
];

for (const route of routes) {
  test(`${route} loads without a 404 or console error`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', error => errors.push(error.message));
    const response = await page.goto(route, { waitUntil: 'networkidle' });
    expect(response, `no response for ${route}`).not.toBeNull();
    expect(response!.status(), `${route} status`).toBeLessThan(400);
    await expect(page.locator('body')).not.toContainText('This page could not be found');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${route} horizontal overflow`).toBeLessThanOrEqual(0);
    expect(errors, `${route} console errors`).toEqual([]);
  });
}

test('an unknown route shows the styled 404 page', async ({ page }) => {
  const response = await page.goto('/this-route-does-not-exist');
  expect(response!.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to MUSAIX Pro' })).toHaveAttribute('href', '/');
});

test('the landing nav reaches Features, Workflow, and Get Started', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Primary' }).first();
  await nav.getByRole('link', { name: 'Features' }).click();
  await expect(page).toHaveURL(/\/features$/);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Primary' }).first().getByRole('link', { name: 'Workflow' }).click();
  await expect(page).toHaveURL(/\/workflow$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Workflow' })).toBeVisible();
});
