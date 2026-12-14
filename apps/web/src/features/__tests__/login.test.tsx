import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LoginPage, RegisterPage } from '@/features/auth/auth-pages';
import { mockApi, renderWithProviders } from '@/test/utils';

const unauth = { 'GET /auth/me': () => new Response(JSON.stringify({ statusCode: 401, message: 'Please sign in' }), { status: 401 }) };

describe('LoginPage', () => {
  it('validates fields before calling the API', async () => {
    const { calls } = mockApi(unauth);
    renderWithProviders(<LoginPage />, { route: '/login' });
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/auth/login')).toBe(false);
  });

  it('shows the server error for wrong credentials', async () => {
    mockApi({ ...unauth, 'POST /auth/login': () => new Response(JSON.stringify({ statusCode: 401, message: 'Incorrect email or password' }), { status: 401 }) });
    renderWithProviders(<LoginPage />, { route: '/login' });
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrongpass1');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Incorrect email or password')).toBeInTheDocument();
  });
});

describe('RegisterPage', () => {
  it('enforces the password rule', async () => {
    mockApi(unauth);
    renderWithProviders(<RegisterPage />, { route: '/register' });
    await userEvent.type(await screen.findByLabelText('Full name'), 'Priya');
    await userEvent.type(screen.getByLabelText('Email'), 'priya@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'onlyletters');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(screen.getByText('Include at least one number')).toBeInTheDocument());
  });
});
