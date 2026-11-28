import clsx from 'clsx';
import { Suspense } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { Building2, LayoutGrid, LogOut, ShieldCheck } from 'lucide-react';
import { Avatar, Skeleton, ThemeToggle } from '@platform/ui';
import { useSession } from './session';

const navigation = [
  { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/businesses', label: 'Businesses', icon: Building2, end: false },
];

/** The Super Admin Portal frame: a navy sidebar so it never looks like a business's portal. */
export const Shell = () => {
  const { session, signOut } = useSession();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-gradient-navy px-4 py-6 text-white lg:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <span className="grid size-10 place-items-center rounded-xl bg-gradient-brand shadow-card">
            <ShieldCheck className="size-5" />
          </span>
          <div>
            <p className="font-semibold">Super Admin</p>
            <p className="text-xs text-white/60">Platform portal</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'text-white/70 hover:bg-white/10 hover:text-white',
                )
              }
            >
              <Icon className="size-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2 rounded-xl px-2 py-2">
          <span className="rounded-full bg-white">
            <Avatar name={session.admin.name} size="sm" />
          </span>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">{session.admin.name}</p>
          <ThemeToggle className="text-white/70 hover:bg-white/10 hover:text-white" />
          <button
            onClick={signOut}
            className="grid size-9 place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center gap-2 bg-gradient-navy px-4 py-3 text-white lg:hidden">
        <ShieldCheck className="size-5" />
        <p className="flex-1 truncate font-semibold">Admin</p>
        {navigation.map(({ to, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              clsx('rounded-lg px-2.5 py-1.5 text-sm', isActive ? 'bg-white/15' : 'text-white/70')
            }
          >
            {label}
          </NavLink>
        ))}
        <ThemeToggle className="text-white/70 hover:bg-white/10 hover:text-white" />
        <button
          onClick={signOut}
          className="grid size-9 place-items-center rounded-xl text-white/70"
          aria-label="Sign out"
        >
          <LogOut className="size-4" />
        </button>
      </header>

      <main className="px-4 pb-16 pt-6 sm:px-8 lg:pt-10">
        <div className="mx-auto max-w-6xl">
          <Suspense fallback={<Skeleton className="h-64" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
};
