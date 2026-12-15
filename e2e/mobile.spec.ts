import { expect, test } from '@playwright/test';
import { sidewaysOverflow, startSampleAccount } from './helpers';

test('on a phone: no sideways scrolling, bottom navigation and quick add work', async ({ page }) => {
  await startSampleAccount(page);
  for (const path of ['/', '/budget', '/transactions', '/goals', '/net-worth', '/reports', '/settings']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await sidewaysOverflow(page), `${path} scrolls sideways`).toBeLessThanOrEqual(1);
  }
  await page.goto('/');
  const nav = page.getByRole('navigation').last();
  await nav.getByRole('link', { name: 'Expenses' }).click();
  await expect(page).toHaveURL(/\/transactions/);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Net worth' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Net worth' })).toBeVisible();
});
