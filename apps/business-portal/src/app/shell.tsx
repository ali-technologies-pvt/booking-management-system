import clsx from 'clsx';
import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router';
import {
  BarChart3,
  CalendarDays,
  LogOut,
  Scissors,
  Settings,
  Sun,
  Tag,
  Users,
  UserRound,
} from 'lucide-react';
import { can } from '@platform/contracts';
import { Avatar, Skeleton, ThemeToggle } from '@platform/ui';
import { NotificationsToggle } from '../features/notifications/notifications-toggle';
import { useBusiness } from './business';
import { useSignedIn } from './session';

const navigation = [
  { to: '/', label: 'Today', icon: Sun, end: true, show: () => true },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays, end: false, show: () => true },
  {
    to: '/clients',
    label: 'Clients',
    icon: UserRound,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageBookings'),
  },
  {
    to: '/services',
    label: 'Services',
    icon: Scissors,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageCatalog'),
  },
  {
    to: '/promotions',
    label: 'Promo codes',
    icon: Tag,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageCatalog'),
  },
  {
    to: '/reports',
    label: 'Reports',
    icon: BarChart3,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'viewReports'),
  },
  {
    to: '/team',
    label: 'Team',
    icon: Users,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageStaff'),
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageSettings'),
  },
];

/**
 * The Business Portal frame: sidebar on desktop; top bar and bottom tabs on phones.
 * Only shows what the signed-in role can use.
 */
export const Shell = () => {
  const { session, signOut } = useSignedIn();
  const business = useBusiness();
  const items = navigation.filter((item) => item.show(session.user.role));

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line/70 bg-surface px-4 py-6 lg:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-brand text-lg font-bold text-white shadow-card">
            {business.name.charAt(0)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{business.name}</p>
            <p className="text-xs text-ink-faint">Business Portal</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
                  isActive
                    ? 'bg-brand-soft text-brand-ink'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                )
              }
            >
              <Icon className="size-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3 rounded-xl px-2 pt-2">
          <Avatar name={session.user.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{session.user.name}</p>
            <p className="text-xs capitalize text-ink-faint">{session.user.role}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 px-1 pt-2">
          <NotificationsToggle />
          <ThemeToggle />
          <button
            onClick={signOut}
            className="rounded-lg p-2 text-ink-faint hover:bg-surface-muted hover:text-ink"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line/70 bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-brand text-sm font-bold text-white">
          {business.name.charAt(0)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{business.name}</p>
          <p className="text-[11px] text-ink-faint">Business Portal</p>
        </div>
        <NotificationsToggle />
        <ThemeToggle />
        <button
          onClick={signOut}
          className="grid size-9 place-items-center rounded-xl text-ink-faint hover:bg-surface-muted hover:text-ink"
          aria-label="Sign out"
        >
          <LogOut className="size-4" />
        </button>
      </header>

      <main className="px-4 pb-28 pt-6 sm:px-8 lg:pb-10 lg:pt-10">
        <div className="mx-auto max-w-6xl">
          <Suspense fallback={<Skeleton className="h-64" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line/70 bg-surface/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {items
          .filter((item) => item.to !== '/promotions')
          .map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'flex min-w-0 flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium',
                  isActive ? 'text-brand-ink' : 'text-ink-faint',
                )
              }
            >
              <Icon className="size-5" /> {label}
            </NavLink>
          ))}
      </nav>
    </div>
  );
};
