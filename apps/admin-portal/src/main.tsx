import { lazy, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { EmptyState, installReleaseRecovery } from '@platform/ui';
import { RouteError } from './app/route-error';
import { SessionProvider } from './app/session';
import { Shell } from './app/shell';
import { LoginPage } from './features/auth/login-page';
import { OverviewPage } from './features/overview/overview-page';
import './index.css';

const TenantsPage = lazy(() =>
  import('./features/tenants/tenants-page').then((m) => ({ default: m.TenantsPage })),
);
const TenantDetailPage = lazy(() =>
  import('./features/tenants/tenant-detail-page').then((m) => ({ default: m.TenantDetailPage })),
);

const PlansPage = lazy(() =>
  import('./features/plans/plans-page').then((m) => ({ default: m.PlansPage })),
);
const BillingPage = lazy(() =>
  import('./features/billing/billing-page').then((m) => ({ default: m.BillingPage })),
);
const SupportPage = lazy(() =>
  import('./features/support/support-page').then((m) => ({ default: m.SupportPage })),
);
const AuditPage = lazy(() =>
  import('./features/audit/audit-page').then((m) => ({ default: m.AuditPage })),
);
const SettingsPage = lazy(() =>
  import('./features/settings/settings-page').then((m) => ({ default: m.SettingsPage })),
);

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 15_000 } },
});

const router = createBrowserRouter(
  [
    {
      errorElement: <RouteError />,
      children: [
        { path: '/login', element: <LoginPage /> },
        {
          element: <Shell />,
          children: [
            { index: true, element: <OverviewPage /> },
            { path: 'businesses', element: <TenantsPage /> },
            { path: 'businesses/:id', element: <TenantDetailPage /> },
            { path: 'plans', element: <PlansPage /> },
            { path: 'billing', element: <BillingPage /> },
            { path: 'support', element: <SupportPage /> },
            { path: 'audit', element: <AuditPage /> },
            { path: 'settings', element: <SettingsPage /> },
            {
              path: '*',
              element: (
                <EmptyState title="Page not found" body="Use the menu to get back on track." />
              ),
            },
          ],
        },
      ],
    },
  ],
  {
    // '/admin' when served under the shared domain; nothing at the root.
    basename: import.meta.env.BASE_URL.replace(/\/+$/, '') || undefined,
  },
);

installReleaseRecovery();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <RouterProvider router={router} />
      </SessionProvider>
    </QueryClientProvider>
  </StrictMode>,
);
