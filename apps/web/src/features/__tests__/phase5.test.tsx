import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useAuth } from '@/features/auth/auth-context';
import { DemoBanner } from '@/features/demo/demo';
import { demoUser, mockApi, renderWithProviders } from '@/test/utils';

function WhoAmI() {
  const { status, user, signIn } = useAuth();
  return (
    <div>
      <p>status: {status}</p>
      <p>user: {user?.name ?? 'none'}</p>
      <button onClick={() => signIn(demoUser as never)}>sign in</button>
    </div>
  );
}

describe('Phase 5', () => {
  it('shows the signed-in user straight after signing in from a signed-out page (regression)', async () => {
    mockApi({ 'GET /auth/me': () => new Response(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }), { status: 401 }) });
    renderWithProviders(<WhoAmI />);
    expect(await screen.findByText('status: anonymous')).toBeInTheDocument();
    await act(async () => {
      screen.getByRole('button', { name: 'sign in' }).click();
    });
    await waitFor(() => expect(screen.getByText('user: Test User')).toBeInTheDocument());
    expect(screen.getByText('status: authenticated')).toBeInTheDocument();
  });

  it('labels a sample account on every page and offers a real account', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi({
      'GET /auth/me': { ...demoUser, user: { ...demoUser.user, isDemo: true, demoExpiresAt: '2026-12-16T00:00:00Z' } },
      'POST /auth/logout': { success: true },
    });
    renderWithProviders(<DemoBanner />);
    expect(await screen.findByRole('note', { name: 'Sample data' })).toHaveTextContent('You’re looking at sample data.');
    await user.click(screen.getByRole('button', { name: 'Create my own account' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/auth/logout')).toBe(true));
  });

  it('shows nothing for a normal account', async () => {
    mockApi({ 'GET /auth/me': demoUser });
    const { container } = renderWithProviders(<DemoBanner />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
