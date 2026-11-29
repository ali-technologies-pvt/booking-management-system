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
