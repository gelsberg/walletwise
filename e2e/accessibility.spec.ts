import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { startSampleAccount } from './helpers';

const PUBLIC_PAGES = ['/welcome', '/login', '/register', '/privacy'];
const APP_PAGES = ['/', '/budget', '/transactions', '/portfolio', '/goals', '/net-worth', '/investments', '/reports', '/simulator', '/assistant', '/notifications', '/settings'];

async function scan(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400); // let charts and lazy content settle
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${path} · ${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

for (const theme of ['light', 'dark'] as const) {
  test(`no serious accessibility problems (WCAG 2.2 AA, ${theme} mode)`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript((t) => localStorage.setItem('sw-theme', t), theme);
    const problems: string[] = [];
    for (const path of PUBLIC_PAGES) problems.push(...(await scan(page, path)));
    await startSampleAccount(page);
    for (const path of APP_PAGES) problems.push(...(await scan(page, path)));
    expect(problems, problems.join('\n')).toEqual([]);
  });
}

test('dialogs have no serious accessibility problems', async ({ page }) => {
  await startSampleAccount(page);
  const check = async (label: string) => {
    await expect(page.getByRole('dialog')).toBeVisible();
    const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${label} · ${v.id}: ${v.help}`);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    return bad;
  };
  const problems: string[] = [];
  await page.goto('/');
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  problems.push(...(await check('Add expense')));
  await page.getByRole('button', { name: 'Customise dashboard' }).click();
  problems.push(...(await check('Customise dashboard')));
  await page.goto('/net-worth');
  await page.getByRole('button', { name: 'Add an item' }).click();
  problems.push(...(await check('Net worth item')));
  await page.goto('/goals');
  await page.getByRole('button', { name: 'New goal' }).click();
  problems.push(...(await check('New goal')));
  expect(problems, problems.join('\n')).toEqual([]);
});
