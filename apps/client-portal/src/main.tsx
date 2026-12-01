import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, RouterProvider, useParams } from 'react-router';
import { EmptyState, installReleaseRecovery } from '@platform/ui';
import { RouteError } from './app/route-error';
import { Layout } from './app/layout';
import { TenantProvider } from './app/tenant-context';
import {
  AccountPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './features/account/account-pages';
import { BookingPage } from './features/booking/booking-page';
import { HomePage } from './features/catalog/home-page';
import { ServicePage } from './features/catalog/service-page';
import { ManageBookingPage } from './features/my-bookings/manage-booking-page';
import { MyBookingsPage } from './features/my-bookings/my-bookings-page';
import { createApi } from './lib/api';
import { detectTenant, pathPrefix } from './lib/tenant';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 15_000 },
  },
});

/** Short shareable link for one service: /s/<serviceId>. */
const ServiceLink = () => {
  const { serviceId } = useParams();
  return <Navigate to={`/services/${serviceId}`} replace />;
};

const tenant = detectTenant();

const router = createBrowserRouter(
  [
    {
      errorElement: <RouteError />,
      children: [
        {
          element: <Layout />,
          children: [
            { index: true, element: <HomePage /> },
            { path: 'services/:serviceId', element: <ServicePage /> },
            { path: 'book/:serviceId', element: <BookingPage /> },
            { path: 's/:serviceId', element: <ServiceLink /> },
            { path: 'bookings', element: <MyBookingsPage /> },
            { path: 'account', element: <AccountPage /> },
            { path: 'account/forgot', element: <ForgotPasswordPage /> },
            { path: 'account/reset', element: <ResetPasswordPage /> },
            { path: 'account/verify', element: <VerifyEmailPage /> },
            { path: 'bookings/:id/:key', element: <ManageBookingPage /> },
            {
              path: '*',
              element: (
                <EmptyState title="Page not found" body="This link does not lead anywhere." />
              ),
            },
          ],
        },
      ],
    },
  ],
  {
    // Under a shared domain every link stays inside this business: /b/<slug>/...
    basename: pathPrefix && tenant ? `${pathPrefix}/${tenant}` : undefined,
  },
);

installReleaseRecovery();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    {tenant ? (
      <QueryClientProvider client={queryClient}>
        <TenantProvider api={createApi(tenant)}>
          <RouterProvider router={router} />
        </TenantProvider>
      </QueryClientProvider>
    ) : (
      <EmptyState
        title="Which business?"
        body="Open the booking link your clinic shared with you."
      />
    )}
  </StrictMode>,
);
