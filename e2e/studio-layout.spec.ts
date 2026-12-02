import { test, expect } from '@playwright/test';

for (const viewport of [{ width: 1280, height: 800 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
  test(`studio console fits ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/studio');
    await expect(page.getByRole('heading', { name: '2-Track Recorder' })).toBeVisible();
    const pads = page.getByRole('group', { name: 'Performance pads' }).getByRole('button');
    const boxes = await pads.evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { top: r.top, height: r.height }; }));
    expect(new Set(boxes.map(box => box.top)).size).toBe(1);
    expect(boxes.every(box => box.height <= 56)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator('.audio-dock:not(.studio-player)')).toHaveCount(0);
    if (viewport.width >= 1000) {
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
      await expect(page.getByRole('grid', { name: 'Step sequencer' })).toBeInViewport();
      await expect(page.getByTestId('export')).toBeInViewport();
      await expect(page.getByTestId('take-info')).toBeInViewport();
    }
    const cell = page.getByTestId('cell-clap-3');
    const before = await cell.getAttribute('aria-pressed');
    await cell.click();
    await expect(cell).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
    await page.getByRole('textbox', { name: 'Search patches' }).fill('does-not-exist');
    await expect(page.getByText('No matching grooves.')).toBeVisible();
  });
}
