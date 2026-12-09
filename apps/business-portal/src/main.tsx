import { lazy, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { EmptyState, installReleaseRecovery } from '@platform/ui';
import { RouteError } from './app/route-error';
import { RedirectIfSignedIn, RequirePermission, RequireSession } from './app/guards';
import { SessionProvider } from './app/session';
import { Shell } from './app/shell';
import { LoginPage, SignupPage } from './features/auth/auth-pages';
import { TodayPage } from './features/today/today-page';
import './index.css';

// Pages after the first screen load on demand, so the app opens fast on a phone.
const CalendarPage = lazy(() =>
  import('./features/calendar/calendar-page').then((m) => ({ default: m.CalendarPage })),
);
const BookingsPage = lazy(() =>
  import('./features/bookings/bookings-page').then((m) => ({ default: m.BookingsPage })),
);
const ClientsPage = lazy(() =>
  import('./features/clients/clients-page').then((m) => ({ default: m.ClientsPage })),
);
const PatientsPage = lazy(() =>
  import('./features/patients/patients-page').then((m) => ({ default: m.PatientsPage })),
);
const PatientRecordPage = lazy(() =>
  import('./features/patients/patients-page').then((m) => ({ default: m.PatientRecordPage })),
);
const FormsPage = lazy(() =>
  import('./features/forms/forms-page').then((m) => ({ default: m.FormsPage })),
);
const FormEditorPage = lazy(() =>
  import('./features/forms/form-editor').then((m) => ({ default: m.FormEditorPage })),
);
const ServicesPage = lazy(() =>
  import('./features/services/services-page').then((m) => ({ default: m.ServicesPage })),
);
const PromotionsPage = lazy(() =>
  import('./features/promotions/promotions-page').then((m) => ({ default: m.PromotionsPage })),
);
const CampaignsPage = lazy(() =>
  import('./features/campaigns/campaigns-page').then((m) => ({ default: m.CampaignsPage })),
);
const ReportsPage = lazy(() =>
  import('./features/reports/reports-page').then((m) => ({ default: m.ReportsPage })),
);
const MessagingChecklistPage = lazy(() =>
  import('./features/settings/messaging-setup').then((m) => ({
    default: m.MessagingChecklistPage,
  })),
);
const SettingsPage = lazy(() =>
  import('./features/settings/settings-page').then((m) => ({ default: m.SettingsPage })),
);
const ProfilePage = lazy(() =>
  import('./features/profile/profile-page').then((m) => ({ default: m.ProfilePage })),
);
const BranchesPage = lazy(() =>
  import('./features/branches/branches-page').then((m) => ({ default: m.BranchesPage })),
);
const TeamPage = lazy(() =>
  import('./features/team/team-page').then((m) => ({ default: m.TeamPage })),
);

const PlanPage = lazy(() =>
  import('./features/account/plan-page').then((m) => ({ default: m.PlanPage })),
);
const HelpPage = lazy(() =>
  import('./features/help/help-page').then((m) => ({ default: m.HelpPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 15_000 },
  },
});

const router = createBrowserRouter(
  [
    {
      errorElement: <RouteError />,
      children: [
        {
          path: '/login',
          element: (
            <RedirectIfSignedIn>
              <LoginPage />
            </RedirectIfSignedIn>
          ),
        },
        {
          path: '/signup',
          element: (
            <RedirectIfSignedIn>
              <SignupPage />
            </RedirectIfSignedIn>
          ),
        },
        {
          element: <RequireSession />,
          children: [
            {
              element: <Shell />,
              children: [
                { index: true, element: <TodayPage /> },
                { path: 'calendar', element: <CalendarPage /> },
                { path: 'bookings', element: <BookingsPage /> },
                {
                  path: 'clients',
                  element: (
                    <RequirePermission permission="manageBookings">
                      <ClientsPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'patients',
                  element: (
                    <RequirePermission permission="viewRecords">
                      <PatientsPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'patients/:id',
                  element: (
                    <RequirePermission permission="viewRecords">
                      <PatientRecordPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'forms',
                  element: (
                    <RequirePermission permission="manageForms">
                      <FormsPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'forms/:id',
                  element: (
                    <RequirePermission permission="manageForms">
                      <FormEditorPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'services',
                  element: (
                    <RequirePermission permission="manageCatalog">
                      <ServicesPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'campaigns',
                  element: (
                    <RequirePermission permission="manageCatalog">
                      <CampaignsPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'promotions',
                  element: (
                    <RequirePermission permission="manageCatalog">
                      <PromotionsPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'reports',
                  element: (
                    <RequirePermission permission="viewReports">
                      <ReportsPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'branches',
                  element: (
                    <RequirePermission permission="manageBranches">
                      <BranchesPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'team',
                  element: (
                    <RequirePermission permission="manageStaff">
                      <TeamPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'profile',
                  element: (
                    <RequirePermission permission="manageSettings">
                      <ProfilePage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'settings',
                  element: (
                    <RequirePermission permission="manageSettings">
                      <SettingsPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'settings/messaging-checklist',
                  element: (
                    <RequirePermission permission="manageSettings">
                      <MessagingChecklistPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'plan',
                  element: (
                    <RequirePermission permission="manageSettings">
                      <PlanPage />
                    </RequirePermission>
                  ),
                },
                {
                  path: 'help',
                  element: (
                    <RequirePermission permission="manageStaff">
                      <HelpPage />
                    </RequirePermission>
                  ),
                },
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
