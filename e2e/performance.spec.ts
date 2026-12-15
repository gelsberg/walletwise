import { expect, test } from '@playwright/test';

/**
 * Cold load on a slow mobile connection (Chrome DevTools "Slow 4G": 150 ms latency, 1.6 Mbps down,
 * 750 kbps up, with 4× CPU slowdown). Budgets are generous for free hosting; the numbers are printed.
 */
test('the sign-in page is usable quickly on a slow connection', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const started = Date.now();
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  const ready = Date.now() - started;

  const transfer = await page.evaluate(() => {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const js = entries.filter((e) => e.name.endsWith('.js')).reduce((s, e) => s + e.transferSize, 0);
    const all = entries.reduce((s, e) => s + e.transferSize, 0) + (nav?.transferSize ?? 0);
    return { jsKB: Math.round(js / 1024), totalKB: Math.round(all / 1024), requests: entries.length + 1 };
  });
  console.log(`Slow 4G cold load: sign-in ready in ${ready} ms; ${transfer.totalKB} KB transferred (${transfer.jsKB} KB JS) in ${transfer.requests} requests`);
  expect(ready).toBeLessThan(8000);
  expect(transfer.jsKB).toBeLessThan(450);
});
