import { Link, NavLink, Outlet } from 'react-router';
import { CalendarDays } from 'lucide-react';
import { ThemeToggle } from '@platform/ui';
import { useTenant } from './tenant-context';

/** The Client Portal frame: the business's name, the theme switch, and a phone-first column. */
export const Layout = () => {
  const { tenant } = useTenant();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-line/60 bg-canvas/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            {tenant.branding.logoUrl ? (
              <img
                src={tenant.branding.logoUrl}
                alt=""
                className="size-9 rounded-xl object-cover"
              />
            ) : (
              <span className="grid size-9 place-items-center rounded-xl bg-gradient-brand font-bold text-white">
                {tenant.name.charAt(0)}
              </span>
            )}
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-semibold text-ink">{tenant.name}</span>
              <span className="text-xs text-ink-faint">Client Portal</span>
            </span>
          </Link>
          <NavLink
            to="/bookings"
            className={({ isActive }) =>
              `ml-auto flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-medium transition ${
                isActive
                  ? 'bg-brand-soft text-brand-ink'
                  : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`
            }
          >
            <CalendarDays className="size-4" />
            <span>My bookings</span>
          </NavLink>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-24 pt-6">
        <Outlet />
      </main>
    </div>
  );
};
