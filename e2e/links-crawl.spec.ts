import { expect, test } from '@playwright/test';

/** Every page route a visitor can open, plus the styled 404. */
const routes = [
  '/', '/home', '/features', '/workflow', '/get-started', '/studio', '/audio', '/canvas', '/research', '/visualizer',
  '/brief', '/sign-in', '/sign-up', '/forgot-password', '/reset-password', '/investors', '/privacy', '/terms',
  '/cockpit', '/architecture', '/settings/account', '/this-route-does-not-exist',
];

test('every link on every route resolves, and no link is a dead #', async ({ page, request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const targets = new Map<string, Set<string>>();
  const problems: string[] = [];

  for (const route of routes) {
    await page.goto(route, { waitUntil: 'networkidle' });
    const links = await page.locator('a').evaluateAll(anchors =>
      anchors.map(a => ({ href: a.getAttribute('href'), text: (a.textContent || a.getAttribute('aria-label') || '').trim() }))
    );
    for (const { href, text } of links) {
      if (href === null || href.trim() === '' || href.trim() === '#') {
        problems.push(`${route}: dead link "${text}" (href=${JSON.stringify(href)})`);
        continue;
      }
      if (href.startsWith('#')) {
        const found = await page.evaluate(id => !!document.getElementById(decodeURIComponent(id)), href.slice(1));
        if (!found) problems.push(`${route}: missing anchor ${href}`);
        continue;
      }
      const url = new URL(href, origin);
      if (url.origin !== origin) continue;
      if (/^(mailto|tel|javascript):/.test(href)) continue;
      const key = url.pathname + url.search + url.hash;
      if (!targets.has(key)) targets.set(key, new Set());
      targets.get(key)!.add(route);
    }

    const title = await page.title();
    if (!title.includes('MUSAIX Pro')) problems.push(`${route}: title "${title}" does not name MUSAIX Pro`);
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    if (!description) problems.push(`${route}: no meta description`);
  }

  for (const [target, from] of targets) {
    const [pathAndQuery, hash] = target.split('#');
    const response = await request.get(pathAndQuery || '/', { maxRedirects: 5 });
    if (response.status() >= 400) problems.push(`${target} -> ${response.status()} (linked from ${[...from].join(', ')})`);
    if (hash) {
      await page.goto(pathAndQuery || '/', { waitUntil: 'networkidle' });
      const found = await page.evaluate(id => !!document.getElementById(decodeURIComponent(id)), hash);
      if (!found) problems.push(`${target}: missing anchor (linked from ${[...from].join(', ')})`);
    }
  }

  expect(targets.size).toBeGreaterThan(10);
  expect(problems).toEqual([]);
});

test('each workspace nav item goes to the same place on every page', async ({ page }) => {
  const expected = ['/studio', '/audio', '/canvas', '/research', '/visualizer', '/brief'];
  for (const route of routes.filter(r => r !== '/' && r !== '/this-route-does-not-exist')) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    const hrefs = await page.getByRole('navigation', { name: 'Workspace' }).locator('a').evaluateAll(as => as.map(a => a.getAttribute('href')));
    expect(hrefs, route).toEqual(expected);
    await expect(page.locator('header a.bc-brand'), route).toHaveAttribute('href', '/home');
  }
});

test('the footer links Privacy and Terms on every page, and sign-in and sign-up link both', async ({ page }) => {
  for (const route of routes.filter(r => r !== '/')) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    const footer = page.getByRole('navigation', { name: 'Footer' });
    await expect(footer.locator('a[href="/privacy"]'), route).toHaveCount(1);
    await expect(footer.locator('a[href="/terms"]'), route).toHaveCount(1);
  }
  for (const route of ['/sign-in', '/sign-up']) {
    await page.goto(route);
    await expect(page.locator('.auth-card a[href="/privacy"]')).toHaveCount(1);
    await expect(page.locator('.auth-card a[href="/terms"]')).toHaveCount(1);
  }
});

test('the sitemap lists public pages only and every listed URL loads', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  const paths = [...xml.matchAll(/<loc>https:\/\/sterlai\.com([^<]*)<\/loc>/g)].map(m => m[1] || '/');
  expect(paths).toContain('/architecture');
  for (const excluded of ['/brief', '/cockpit', '/reset-password', '/sign-in', '/sign-up', '/forgot-password']) {
    expect(paths, excluded).not.toContain(excluded);
  }
  for (const path of paths) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
  }
});
