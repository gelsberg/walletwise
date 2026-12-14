import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { QuickAddProvider } from '@/components/layout/quick-add';
import { DashboardPage } from '@/features/dashboard/dashboard-page';
import type { Dashboard, MonthSnapshot } from '@/lib/types';
import { demoUser, mockApi, renderWithProviders } from '@/test/utils';

const snapshot: MonthSnapshot = {
  year: 2026,
  month: 12,
  label: 'December 2026',
  currency: 'INR',
  elapsedFraction: 0.1,
  income: { recorded: true, salaryRecordId: 's1', takeHome: '33000.00', additional: '0.00', total: '33000.00' },
  budget: { status: 'APPROVED', planId: 'p1', approvedVersionId: 'v1', approvedVersionNumber: 1, approvedAt: '2026-12-01', hasDraft: false, totalIncomeAtApproval: '33000.00', unallocated: '4000.00' },
  totals: {
    plannedTotal: '29000.00', plannedExpenses: '20000.00', actualExpenses: '21500.00', remainingExpenseBudget: '-1500.00',
    plannedSavings: '6000.00', actualSavings: '2000.00', plannedInvestments: '3000.00', actualInvestments: '0.00',
    leftInAccount: '9500.00', savingsRatePercent: 6.1, transactionCount: 4,
  },
  categories: [
    { categoryId: 'c1', name: 'Shopping & Personal', slug: 'shopping', icon: 'shopping-bag', color: '#000', planned: '1500.00', actual: '1800.00', remaining: '-300.00', percentUsed: 120, status: 'over', transactionCount: 2 },
  ],
  savings: [],
  investments: [],
  health: { status: 'AT_RISK', score: 40, label: 'Off track', reasons: ['Total spending is above your approved expense budget.'] },
};

const emptyTrend: Dashboard['trend'] = [];

function routes(dashboard: Partial<Dashboard>) {
  return {
    'GET /auth/me': demoUser,
    'GET /analytics/dashboard': { period: { year: 2026, month: 12, label: 'December 2026' }, isNewUser: false, snapshot, trend: emptyTrend, categories: [], goals: [], goalTotals: { target: '0', saved: '0', activeCount: 0 }, recentTransactions: [], ...dashboard },
    'GET /assistant/insights': { month: 'December 2026', unusualSpending: [], newSpendingCategories: [], largestExpenses: [], historyAvailable: false },
    'GET /analytics/monthly': { label: 'Dec 2026', months: 1, totals: { income: '0', expenses: '0', plannedExpenses: '0', savings: '0', investments: '0', leftInAccount: '0', savingsRatePercent: 0, averageMonthlyExpenses: '0', monthsWithData: 0 }, comparison: { previousLabel: '', income: null, expenses: null, savings: null, investments: null } },
    'GET /analytics/trends': { months: [] },
    'GET /analytics/categories': { total: '0', items: [] },
    'GET /categories': [],
  };
}

describe('DashboardPage', () => {
  it('shows a getting-started state for new users instead of fake numbers', async () => {
    mockApi(routes({ isNewUser: true }));
    renderWithProviders(<QuickAddProvider><DashboardPage /></QuickAddProvider>);
    expect(await screen.findByText('Welcome to Walletwise')).toBeInTheDocument();
    expect(screen.getByText(/nothing here is sample data/i)).toBeInTheDocument();
    expect(screen.queryByText('Monthly income')).not.toBeInTheDocument();
  });

  it('renders server totals, overspending and health', async () => {
    mockApi(routes({}));
    renderWithProviders(<QuickAddProvider><DashboardPage /></QuickAddProvider>);
    expect(await screen.findByText('₹33,000')).toBeInTheDocument();
    // Overspending is the headline: the amount over, not a negative "left to spend".
    expect(screen.getByText('Over your spending budget by')).toBeInTheDocument();
    expect(screen.getByText('₹1,500')).toBeInTheDocument();
    expect(screen.getAllByText('Off track').length).toBeGreaterThan(0);
    // The over-budget category is listed first and says by how much.
    expect(screen.getByText('Over budget by ₹300')).toBeInTheDocument();
    expect(screen.getByText('1 needs attention · shown first')).toBeInTheDocument();
    expect(screen.getByText('Unspent money, not counted as savings')).toBeInTheDocument();
  });

  it('shows an error state with retry when the API fails', async () => {
    mockApi({ ...routes({}), 'GET /analytics/dashboard': () => new Response(JSON.stringify({ statusCode: 500, message: 'Something went wrong. Please try again.' }), { status: 500 }) });
    renderWithProviders(<QuickAddProvider><DashboardPage /></QuickAddProvider>);
    expect(await screen.findByText('Couldn’t load this', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('shows insights, upcoming payments and last month’s review from the server', async () => {
    mockApi(
      routes({
        insights: [{ id: 'pace', tone: 'warning', text: 'You’ve spent 50% more than at this point in November 2026 (₹6,000 vs ₹4,000).', link: '/transactions' }],
        upcoming: [{ id: 'r1', name: 'Netflix', amount: 649, amountText: '₹649', dueDate: '2099-01-01', source: 'recurring' }],
        lastMonth: { label: 'November 2026', year: 2026, month: 11, income: '40000', spent: '30000', planned: '28000', saved: '6000', savingsRatePercent: 15, healthLabel: 'Watch your spending', overCategories: ['Shopping'] },
      }),
    );
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText('What stands out')).toBeInTheDocument();
    expect(screen.getByText(/50% more than at this point in November 2026/)).toBeInTheDocument();
    expect(screen.getByText('Coming up')).toBeInTheDocument();
    expect(screen.getByText('Netflix')).toBeInTheDocument();
    expect(screen.getByText('November 2026 in review')).toBeInTheDocument();
    expect(screen.getByText('₹2,000 over plan')).toBeInTheDocument();
  });

  it('hides cards the user turned off and shows net worth as an estimate', async () => {
    mockApi(
      routes({
        layout: { order: [], hidden: ['goals'] },
        netWorth: { hasItems: true, assets: '200000.00', liabilities: '50000.00', netWorth: '150000.00', change: { amount: 10000, since: 'November 2026' }, staleCount: 1 },
      }),
    );
    renderWithProviders(<QuickAddProvider><DashboardPage /></QuickAddProvider>);
    expect(await screen.findByText('Net worth')).toBeInTheDocument();
    expect(screen.getByText('₹1,50,000')).toBeInTheDocument();
    expect(screen.getByText('From values you entered · an estimate')).toBeInTheDocument();
    expect(screen.getByText(/since November 2026/)).toHaveTextContent('Up ₹10,000 since November 2026');
    expect(screen.getByText(/1 value is over 3 months old/)).toBeInTheDocument();
    expect(screen.queryByText('Savings goals')).not.toBeInTheDocument();
  });

  it('saves a new card order and hidden cards from the customise dialog', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi({ ...routes({ layout: { order: [], hidden: [] } }), 'PATCH /preferences': {} });
    renderWithProviders(<QuickAddProvider><DashboardPage /></QuickAddProvider>);
    await user.click(await screen.findByRole('button', { name: 'Customise dashboard' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Move Recent expenses up' }));
    await user.click(within(dialog).getByRole('switch', { name: 'Income vs spending' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      dashboardOrder: ['insights', 'upcoming', 'categories', 'goals', 'cashflow', 'recent', 'netWorth'],
      dashboardHidden: ['cashflow'],
    });
    await waitFor(() => expect(screen.queryByText('Income vs spending')).not.toBeInTheDocument());
  });
});
