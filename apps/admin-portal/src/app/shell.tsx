import clsx from 'clsx';
import { Suspense } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import {
  Building2,
  CreditCard,
  Layers,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  ScrollText,
  Settings,
} from 'lucide-react';
import { Avatar, BrandMark, Preloader, ThemeToggle, TopProgress } from '@platform/ui';
import { useSession } from './session';

const navigation = [
  { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/businesses', label: 'Businesses', icon: Building2, end: false },
  { to: '/plans', label: 'Plans', icon: Layers, end: false },
  { to: '/billing', label: 'Billing', icon: CreditCard, end: false },
  { to: '/support', label: 'Support', icon: LifeBuoy, end: false },
  { to: '/audit', label: 'Audit log', icon: ScrollText, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

/** The Super Admin Portal frame: a light frosted sidebar with the platform mark, in Seralia green. */
export const Shell = () => {
  const { session, signOut } = useSession();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface/80 px-4 py-6 text-ink backdrop-blur-xl lg:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <BrandMark size={40} tone="blue" />
          <div>
            <p className="font-display text-[17px] font-semibold">Seralia</p>
            <p className="text-xs text-brand-ink">Super Admin console</p>
          </div>
        </div>
        <nav className="scrollbar-thin -mx-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors',
                  isActive
                    ? 'bg-brand text-on-brand shadow-[0_10px_24px_-14px_var(--brand,#1f5a48)]'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                )
              }
            >
              <Icon className="size-[18px]" fill="currentColor" fillOpacity={0.14} /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2 rounded-xl px-2 py-2">
          <Avatar name={session.admin.name} size="sm" className="ring-2 ring-line" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">{session.admin.name}</p>
          <ThemeToggle className="text-ink-muted hover:bg-surface-muted hover:text-ink" />
          <button
            onClick={signOut}
            className="grid size-9 place-items-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      <div className="sticky top-0 z-20 border-b border-line bg-surface/85 text-ink backdrop-blur-xl lg:hidden">
        <header className="flex items-center gap-2 px-4 py-3">
          <BrandMark size={28} tone="blue" />
          <p className="flex-1 truncate font-semibold">Super Admin</p>
          <ThemeToggle className="text-ink-muted hover:bg-surface-muted hover:text-ink" />
          <button
            onClick={signOut}
            className="grid size-9 place-items-center rounded-xl text-ink-muted"
            aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </header>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3">
          {navigation.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'rounded-lg px-3 py-1.5 text-sm whitespace-nowrap',
                  isActive ? 'bg-brand text-on-brand' : 'text-ink-muted',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </div>

      <main className="min-w-0 px-4 pt-6 pb-16 sm:px-8 lg:px-10 lg:pt-10">
        <div className="mx-auto max-w-7xl">
          <Suspense
            fallback={
              <>
                <TopProgress />
                <Preloader />
              </>
            }
          >
            <div key={location.pathname} className="animate-rise">
              <Outlet />
            </div>
          </Suspense>
        </div>
      </main>
    </div>
  );
};
