import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { CalendarDays, UserRound } from 'lucide-react';
import { InstallAppButton, ThemeToggle } from '@platform/ui';
import { useCustomerSession } from '../lib/customer-session';
import { useTenant } from './tenant-context';
import { useLiveSlots } from '../features/booking/use-live-slots';
import { BottomNav } from './bottom-nav';

/** The Client Portal frame: the business's name, the theme switch, and a phone-first column. */
export const Layout = () => {
  const { tenant } = useTenant();
  const location = useLocation();
  const customer = useCustomerSession(tenant.slug);
  useLiveSlots();
  // The business page uses the full screen width; booking steps stay in a focused column.
  const wide = location.pathname === '/' || location.pathname === '';
  // The booking steps have their own bottom bar, so the tab bar steps aside there.
  const showNav = !location.pathname.startsWith('/book/');
  // The client's dashboard gets a little more room for its side column.
  const dashboard = ['/account', '/bookings'].includes(location.pathname);
  const frame = wide
    ? 'w-full px-4 sm:px-8 xl:px-16'
    : dashboard
      ? 'max-w-6xl px-4 sm:px-6'
      : 'max-w-5xl px-4 sm:px-6';
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-line bg-surface">
        <div className={`mx-auto flex h-16 items-center gap-3 ${frame}`}>
          <Link to="/" className="flex min-w-0 items-center gap-3">
            {tenant.branding.logoUrl ? (
              <img
                src={tenant.branding.logoUrl}
                alt=""
                className="size-10 rounded-xl bg-white object-contain p-0.5 ring-1 ring-line"
              />
            ) : (
              <span className="grid size-9 place-items-center rounded-xl bg-brand font-display text-lg font-bold text-on-brand">
                {tenant.name.charAt(0)}
              </span>
            )}
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-display text-[17px] font-semibold text-ink">
                {tenant.name}
              </span>
              <span className="text-xs text-ink-faint">Online booking</span>
            </span>
          </Link>
          <span className="flex-1" />
          <NavLink
            to="/bookings"
            className={({ isActive }) =>
              `hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-medium transition ${
                isActive
                  ? 'bg-brand-soft text-brand-ink'
                  : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
              } lg:flex`
            }
          >
            <CalendarDays className="size-4" />
            <span>My bookings</span>
          </NavLink>
          <NavLink
            to="/account"
            className={({ isActive }) =>
              `hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold lg:flex transition ${
                isActive
                  ? 'bg-brand text-on-brand'
                  : 'bg-brand-soft text-brand-ink hover:bg-brand hover:text-on-brand'
              }`
            }
          >
            <UserRound className="size-4" />
            <span>{customer ? customer.customer.name.split(' ')[0] : 'Sign in'}</span>
          </NavLink>
          <InstallAppButton
            label="App"
            className="hidden h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-ink-muted transition hover:bg-surface-muted hover:text-ink sm:flex"
          />
          <ThemeToggle />
        </div>
      </header>
      <main
        className={`mx-auto pt-6 ${showNav ? 'pb-[calc(var(--nav-h)+2.5rem)] lg:pb-24' : 'pb-24'} ${frame}`}
      >
        <div key={location.pathname} className="animate-rise">
          <Outlet />
        </div>
      </main>
      {showNav ? (
        <BottomNav
          signedInName={customer ? (customer.customer.name.split(' ')[0] ?? null) : null}
        />
      ) : null}
    </div>
  );
};
