import { expect, test } from '@playwright/test';
import { startSampleAccount, uniqueEmail } from './helpers';

test('a new user signs up, sets up their income and gets a budget, then logs an expense', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Priya Raman');
  await page.getByLabel('Email').fill(uniqueEmail('journey'));
  await page.getByLabel('Password', { exact: true }).fill('secret123');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByLabel('Take-home pay per month').fill('52000');
  await page.getByRole('button', { name: /Continue/ }).click();
  // Commitments, lifestyle and goals are optional.
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.getByRole('button', { name: 'Finish & build my budget' }).click();

  await expect(page).toHaveURL(/\/budget/);
  await expect(page.getByText(/₹52,000/).first()).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount').fill('349');
  await dialog.getByLabel('Description').fill('Swiggy dinner');
  await dialog.getByLabel('Category').selectOption({ label: 'Dining Out' });
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Swiggy dinner')).toBeVisible();
});

test('sample data: look around, add to net worth, and sign out to delete it', async ({ page }) => {
  await startSampleAccount(page);
  await expect(page.getByRole('heading', { name: 'Net worth' })).toBeVisible();

  await page.getByRole('link', { name: 'Net worth' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Net worth' })).toBeVisible();
  await page.getByRole('button', { name: 'Add an item' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Gold coins');
  await dialog.getByLabel('Type', { exact: true }).selectOption({ label: 'Gold & jewellery' });
  await dialog.getByLabel('Worth today').fill('45000');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Gold coins')).toBeVisible();
  // 64,000 + 1,18,000 + 4,300 + 45,000 − 17,600
  await expect(page.getByText('₹2,13,700').first()).toBeVisible();

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/(login|welcome)/);
  await page.goto('/net-worth');
  await expect(page).toHaveURL(/\/(login|welcome)/);
});

test('security notice: a failed-sign-in burst shows up for the account owner', async ({ page, request }) => {
  const email = uniqueEmail('notice');
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Owner');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('secret123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await expect(page).not.toHaveURL(/\/onboarding/);
  for (let i = 0; i < 5; i++) await request.post('/api/auth/login', { data: { email, password: 'wrong-pass1' } });
  await page.goto('/notifications');
  await expect(page.getByText('Several failed sign-in attempts')).toBeVisible();
  await expect(page.getByLabel('Security').first()).toBeVisible();
});
