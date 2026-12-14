import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ExpenseFormDialog } from '@/features/transactions/expense-form-dialog';
import { monthsToTarget, suggestedMonthly } from '@/lib/goals';
import { demoUser, mockApi, renderWithProviders } from '@/test/utils';

const FOOD = '00000000-0000-4000-8000-000000000002';
const DINING = '00000000-0000-4000-8000-000000000011';
const routes = {
  'GET /auth/me': demoUser,
  'GET /categories': [
    { id: FOOD, userId: null, slug: 'food', name: 'Food & Groceries', kind: 'EXPENSE', icon: 'shopping-basket', color: '#000', isEssential: true },
    { id: DINING, userId: null, slug: 'dining', name: 'Dining Out', kind: 'EXPENSE', icon: 'utensils', color: '#000', isEssential: false },
  ],
  'GET /categories/suggest': { suggestion: { categoryId: DINING, source: 'keyword', basedOn: 'zomato' } },
};

describe('category suggestion in the expense form', () => {
  it('fills in a suggested category with a reason', async () => {
    mockApi(routes);
    renderWithProviders(<ExpenseFormDialog open onOpenChange={() => undefined} />);
    await screen.findByRole('option', { name: 'Dining Out' });
    await userEvent.type(screen.getByLabelText('Description'), 'Zomato dinner');
    await waitFor(() => expect(screen.getByLabelText('Category')).toHaveValue(DINING));
    expect(screen.getByText(/Suggested because it mentions “zomato”/)).toBeInTheDocument();
  });

  it('never overrides a category the person picked', async () => {
    const { calls } = mockApi(routes);
    renderWithProviders(<ExpenseFormDialog open onOpenChange={() => undefined} />);
    await screen.findByRole('option', { name: 'Dining Out' });
    await userEvent.selectOptions(screen.getByLabelText('Category'), FOOD);
    await userEvent.type(screen.getByLabelText('Description'), 'Zomato dinner');
    await new Promise((r) => setTimeout(r, 500));
    expect(screen.getByLabelText('Category')).toHaveValue(FOOD);
    expect(calls.some((c) => c.path === '/categories/suggest')).toBe(false);
  });
});

describe('goal monthly suggestion', () => {
  it('counts the current month, like the server', () => {
    expect(monthsToTarget('2027-09-15', '2026-12-15')).toBe(10);
    expect(monthsToTarget('2026-12-31', '2026-12-15')).toBe(1);
  });

  it('works out the monthly amount from target, saved amount and date', () => {
    // Laptop: ₹80,000 target, ₹20,000 saved, 10 months → ₹6,000 a month
    expect(suggestedMonthly(80000, 20000, '2027-09-30', '2026-12-15')).toEqual({ amount: 6000, months: 10, remaining: 60000 });
    expect(suggestedMonthly(10000, 0, '2027-02-01', '2026-12-15')?.amount).toBe(3400); // rounded up to the next 100
    expect(suggestedMonthly(10000, 10000, '2027-02-01', '2026-12-15')).toBeNull();
    expect(suggestedMonthly(10000, 0, '2026-12-01', '2026-12-15')).toBeNull();
  });
});
