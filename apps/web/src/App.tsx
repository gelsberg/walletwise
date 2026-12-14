import { LoaderCircle } from 'lucide-react';
import * as React from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router';
import { AppShell } from '@/components/layout/app-shell';
import { ErrorState } from '@/components/common';
import { useAuth } from '@/features/auth/auth-context';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage, VerifyEmailPage } from '@/features/auth/auth-pages';
import { FirstSalaryPage } from '@/features/landing/first-salary-page';
import { LandingPage } from '@/features/landing/landing-page';
import { syncThemeToPath } from '@/lib/theme';

const lazy = <T,>(loader: () => Promise<T>, name: keyof T) =>
  React.lazy(() => loader().then((m) => ({ default: m[name] as unknown as React.ComponentType })));

const PrivacyPage = lazy(() => import('@/features/legal/legal-pages'), 'PrivacyPage');
const CookiesPage = lazy(() => import('@/features/legal/legal-pages'), 'CookiesPage');
const ContactPage = lazy(() => import('@/features/legal/legal-pages'), 'ContactPage');
const OnboardingPage = lazy(() => import('@/features/onboarding/onboarding-page'), 'OnboardingPage');
const DashboardPage = lazy(() => import('@/features/dashboard/dashboard-page'), 'DashboardPage');
const BudgetPage = lazy(() => import('@/features/budget/budget-page'), 'BudgetPage');
const BudgetHistoryPage = lazy(() => import('@/features/budget/budget-history-page'), 'BudgetHistoryPage');
const PortfolioPage = lazy(() => import('@/features/portfolio/portfolio-page'), 'PortfolioPage');
const TransactionsPage = lazy(() => import('@/features/transactions/transactions-page'), 'TransactionsPage');
const SalaryPage = lazy(() => import('@/features/salary/salary-page'), 'SalaryPage');
const CommitmentsPage = lazy(() => import('@/features/commitments/commitments-page'), 'CommitmentsPage');
const GoalsPage = lazy(() => import('@/features/goals/goals-page'), 'GoalsPage');
const GoalDetailPage = lazy(() => import('@/features/goals/goal-detail-page'), 'GoalDetailPage');
const InvestmentsPage = lazy(() => import('@/features/investments/investments-page'), 'InvestmentsPage');
const NetWorthPage = lazy(() => import('@/features/net-worth/net-worth-page'), 'NetWorthPage');
const AssistantPage = lazy(() => import('@/features/assistant/assistant-page'), 'AssistantPage');
const AssistantHistoryPage = lazy(() => import('@/features/assistant/assistant-history-page'), 'AssistantHistoryPage');
const SimulatorPage = lazy(() => import('@/features/simulator/simulator-page'), 'SimulatorPage');
const ReportsPage = lazy(() => import('@/features/reports/reports-page'), 'ReportsPage');
const NotificationsPage = lazy(() => import('@/features/notifications/notifications-page'), 'NotificationsPage');
const SettingsPage = lazy(() => import('@/features/settings/settings-page'), 'SettingsPage');

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="Loading">
      <LoaderCircle className="size-6 animate-spin text-primary" />
    </div>
  );
}

function PageLoader() {
  return (
    <div className="flex h-64 items-center justify-center" role="status" aria-label="Loading">
      <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
    </div>
  );
}

function Suspended({ children }: { children: React.ReactNode }) {
  return <React.Suspense fallback={<PageLoader />}>{children}</React.Suspense>;
}

/** Signed-in users only; unfinished onboarding is completed first. */
function RequireAuth({ allowIncompleteOnboarding = false }: { allowIncompleteOnboarding?: boolean }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  // Signed-out visitors to the home page see the landing page; deep links go to sign-in.
  if (!user) return location.pathname === '/' ? <Navigate to="/welcome" replace /> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!allowIncompleteOnboarding && !user.onboardingCompleted) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

function PublicOnly() {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  if (user) return <Navigate to={user.onboardingCompleted ? '/' : '/onboarding'} replace />;
  return <Outlet />;
}

/** Keeps the theme's default in step with the page: dark on the landing and sign-in pages, light in the app. */
function ThemeRouteSync() {
  const { pathname } = useLocation();
  React.useLayoutEffect(() => syncThemeToPath(pathname), [pathname]);
  return <Outlet />;
}

function RouteError() {
  return (
    <div className="mx-auto max-w-lg p-8">
      <ErrorState error={new Error('This page failed to load. Refresh to try again.')} onRetry={() => window.location.reload()} />
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <ThemeRouteSync />,
    errorElement: <RouteError />,
    children: [
      {
        element: <PublicOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      { path: '/welcome', element: <LandingPage /> },
      // Public for everyone, signed in or not.
      { path: '/privacy', element: <Suspended><PrivacyPage /></Suspended> },
      { path: '/cookies', element: <Suspended><CookiesPage /></Suspended> },
      { path: '/contact', element: <Suspended><ContactPage /></Suspended> },
      { path: '/first-salary', element: <FirstSalaryPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/verify-email', element: <VerifyEmailPage /> },
      {
        element: <RequireAuth allowIncompleteOnboarding />,
        children: [{ path: '/onboarding', element: <Suspended><OnboardingPage /></Suspended> }],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: <Suspended><DashboardPage /></Suspended> },
              { path: 'budget', element: <Suspended><BudgetPage /></Suspended> },
              { path: 'budget/history', element: <Suspended><BudgetHistoryPage /></Suspended> },
              { path: 'portfolio', element: <Suspended><PortfolioPage /></Suspended> },
              { path: 'transactions', element: <Suspended><TransactionsPage /></Suspended> },
              { path: 'salary', element: <Suspended><SalaryPage /></Suspended> },
              { path: 'commitments', element: <Suspended><CommitmentsPage /></Suspended> },
              { path: 'goals', element: <Suspended><GoalsPage /></Suspended> },
              { path: 'goals/:id', element: <Suspended><GoalDetailPage /></Suspended> },
              { path: 'investments', element: <Suspended><InvestmentsPage /></Suspended> },
              { path: 'net-worth', element: <Suspended><NetWorthPage /></Suspended> },
              { path: 'assistant', element: <Suspended><AssistantPage /></Suspended> },
              { path: 'assistant/history', element: <Suspended><AssistantHistoryPage /></Suspended> },
              { path: 'assistant/:id', element: <Suspended><AssistantPage /></Suspended> },
              { path: 'simulator', element: <Suspended><SimulatorPage /></Suspended> },
              { path: 'reports', element: <Suspended><ReportsPage /></Suspended> },
              { path: 'notifications', element: <Suspended><NotificationsPage /></Suspended> },
              { path: 'settings', element: <Suspended><SettingsPage /></Suspended> },
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
