import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { AuthProvider } from '@/features/auth/auth-context';

export type Handler = (url: URL, init: RequestInit) => unknown | Promise<unknown>;

/** Routes fetch calls to handlers keyed by "METHOD /path" (without the /api prefix). */
export function mockApi(routes: Record<string, Handler | object>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init.method ?? 'GET').toUpperCase();
    const path = url.pathname.replace(/^\/api/, '');
    calls.push({ method, path, body: init.body && typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const route = routes[`${method} ${path}`];
    if (route === undefined) return new Response(JSON.stringify({ statusCode: 404, message: `No mock for ${method} ${path}` }), { status: 404 });
    const result = typeof route === 'function' ? await (route as Handler)(url, init) : route;
    if (result instanceof Response) return result;
    return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

export const demoUser = {
  user: {
    id: 'u1',
    email: 'test@example.com',
    name: 'Test User',
    emailVerified: true,
    onboardingCompleted: true,
    createdAt: '2026-01-01T00:00:00Z',
    preferences: { currency: 'INR', locale: 'en-IN', timezone: 'Asia/Kolkata', yearBasis: 'CALENDAR' },
  },
  csrfToken: 'csrf-test-token',
};

export function renderWithProviders(ui: React.ReactElement, { route = '/', withAuth = true } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>{withAuth ? <AuthProvider>{ui}</AuthProvider> : ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}
