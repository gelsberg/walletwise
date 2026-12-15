import { expect, type Page } from '@playwright/test';

/** Starts a sample-data account from the sign-in page and waits for the dashboard. */
export async function startSampleAccount(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Try it with sample data' }).click();
  await expect(page.getByRole('note', { name: 'Sample data' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Aarav');
}

export const uniqueEmail = (prefix: string) => `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;

/** Widest element edge beyond the viewport, if the page scrolls sideways. */
export async function sidewaysOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}
