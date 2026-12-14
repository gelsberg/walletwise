import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { askForFeedbackAfterSignIn, SignInFeedbackPrompt } from '@/features/feedback/feedback-dialog';
import { demoUser, mockApi, renderWithProviders } from '@/test/utils';

const TITLE = 'What would you like us to improve?';

describe('SignInFeedbackPrompt', () => {
  afterEach(() => sessionStorage.clear());

  it('asks after sign-in and sends the answer with the chosen area', async () => {
    const { calls } = mockApi({
      'GET /auth/me': demoUser,
      'GET /feedback/prompt': { show: true },
      'POST /feedback': (_url: URL, init: RequestInit) => new Response(init.body as string, { status: 201, headers: { 'Content-Type': 'application/json' } }),
    });
    askForFeedbackAfterSignIn();
    renderWithProviders(<SignInFeedbackPrompt />, { route: '/budget' });

    expect(await screen.findByRole('dialog', { name: TITLE }, { timeout: 3000 })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByText('Tell us a little more (at least 3 characters)')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Budget planning' }));
    await userEvent.type(screen.getByLabelText('Your suggestion'), 'Copy last month’s budget');
    await userEvent.click(screen.getByRole('button', { name: 'Send feedback' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const post = calls.find((c) => c.method === 'POST' && c.path === '/feedback');
    expect(post?.body).toEqual({ message: 'Copy last month’s budget', area: 'BUDGET', page: '/budget' });
    expect(calls.some((c) => c.path === '/feedback/prompt/dismiss')).toBe(false);
  });

  it('records a dismissal when the user picks "Not now"', async () => {
    const { calls } = mockApi({
      'GET /auth/me': demoUser,
      'GET /feedback/prompt': { show: true },
      'POST /feedback/prompt/dismiss': { success: true },
    });
    askForFeedbackAfterSignIn();
    renderWithProviders(<SignInFeedbackPrompt />);

    await screen.findByRole('dialog', { name: TITLE }, { timeout: 3000 });
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/feedback/prompt/dismiss')).toBe(true));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not ask on an ordinary page load (no fresh sign-in)', async () => {
    const { calls } = mockApi({ 'GET /auth/me': demoUser, 'GET /feedback/prompt': { show: true } });
    renderWithProviders(<SignInFeedbackPrompt />);
    await waitFor(() => expect(calls.some((c) => c.path === '/auth/me')).toBe(true));
    expect(calls.some((c) => c.path === '/feedback/prompt')).toBe(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
