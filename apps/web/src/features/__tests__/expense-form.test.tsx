import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ExpenseFormDialog } from '@/features/transactions/expense-form-dialog';
import { demoUser, mockApi, renderWithProviders } from '@/test/utils';

const FOOD = '00000000-0000-4000-8000-000000000002';
const routes = {
  'GET /auth/me': demoUser,
  'GET /categories': [{ id: FOOD, userId: null, slug: 'food', name: 'Food & Groceries', kind: 'EXPENSE', icon: 'shopping-basket', color: '#000', isEssential: true }],
};

describe('ExpenseFormDialog', () => {
  it('shows validation errors and does not submit an empty form', async () => {
    const { calls } = mockApi(routes);
    renderWithProviders(<ExpenseFormDialog open onOpenChange={() => undefined} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Add expense' }));
    expect(await screen.findByText('Amount is required')).toBeInTheDocument();
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContain('Choose a category');
    expect(screen.getByText('Add a short description')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('submits a normalised amount with the CSRF header', async () => {
    const { calls, fetchMock } = mockApi({ ...routes, 'POST /transactions': { id: 't1' } });
    renderWithProviders(<ExpenseFormDialog open onOpenChange={() => undefined} />);
    await screen.findByRole('option', { name: 'Food & Groceries' });
    await userEvent.type(screen.getByLabelText('Amount'), '1,250.50');
    await userEvent.selectOptions(screen.getByLabelText('Category'), FOOD);
    await userEvent.type(screen.getByLabelText('Description'), 'Weekly groceries');
    await userEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toBeTruthy());
    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.body).toMatchObject({ amount: '1250.50', categoryId: FOOD, description: 'Weekly groceries', paymentMethod: 'UPI', type: 'EXPENSE' });
    const init = fetchMock.mock.calls.find(([, i]) => (i as RequestInit)?.method === 'POST')![1] as RequestInit;
    expect((init.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-test-token');
  });

  it('sends one idempotency key per form, so a double-click cannot create two expenses', async () => {
    const { fetchMock } = mockApi({ ...routes, 'POST /transactions': { id: 't1' } });
    renderWithProviders(<ExpenseFormDialog open onOpenChange={() => undefined} />);
    await screen.findByRole('option', { name: 'Food & Groceries' });
    await userEvent.type(screen.getByLabelText('Amount'), '300');
    await userEvent.selectOptions(screen.getByLabelText('Category'), FOOD);
    await userEvent.type(screen.getByLabelText('Description'), 'Lunch');
    const button = screen.getByRole('button', { name: 'Add expense' });
    await userEvent.dblClick(button);
    await waitFor(() => expect(fetchMock.mock.calls.some(([, i]) => (i as RequestInit)?.method === 'POST')).toBe(true));
    const keys = fetchMock.mock.calls
      .filter(([, i]) => (i as RequestInit)?.method === 'POST')
      .map(([, i]) => ((i as RequestInit).headers as Record<string, string>)['Idempotency-Key']);
    expect(keys[0]).toMatch(/^[A-Za-z0-9-]{8,}$/);
    expect(new Set(keys).size).toBe(1);
  });
});
