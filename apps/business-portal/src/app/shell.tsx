import clsx from 'clsx';
import { Suspense, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import {
  BarChart3,
  CalendarDays,
  Check,
  Copy,
  CreditCard,
  LifeBuoy,
  LogOut,
  Scissors,
  Settings,
  Store,
  LayoutDashboard,
  Megaphone,
  Tag,
  Users,
  UserRound,
} from 'lucide-react';
import { can } from '@platform/contracts';
import { Avatar, InstallAppButton, Preloader, ThemeToggle, TopProgress } from '@platform/ui';
import { bookingLink } from '../lib/config';
import { NotificationsToggle } from '../features/notifications/notifications-toggle';
import { AccountBanners } from '../features/account/account-banners';
import { useBusiness } from './business';
import { ChangePasswordButton } from '../features/account/change-password';
import { roleInfo } from '../features/team/team-logins';
import { useSignedIn } from './session';

const navigation = [
  { to: '/', label: 'Today', icon: LayoutDashboard, end: true, show: () => true },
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
    to: '/profile',
    label: 'Profile',
    icon: Store,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageSettings'),
  },
  {
    to: '/campaigns',
    label: 'Campaigns',
    icon: Megaphone,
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
  {
    to: '/plan',
    label: 'Plan',
    icon: CreditCard,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageSettings'),
  },
  {
    to: '/help',
    label: 'Help',
    icon: LifeBuoy,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageStaff'),
  },
];

/** Copies the booking link and says so for a moment. */
const CopyLink = ({ slug }: { slug: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(bookingLink(slug));
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
      className="flex w-full items-center gap-2 rounded-lg bg-white px-3 py-2 text-[13px] font-semibold text-navy transition hover:bg-sky active:scale-[0.98]"
    >
      {copied ? <Check className="size-4 text-blue" /> : <Copy className="size-4 text-blue" />}
      {copied ? 'Link copied' : 'Copy booking link'}
    </button>
  );
};

/**
 * The Business Portal frame: a solid navy rail on desktop; top bar and bottom tabs on
 * phones. Only shows what the signed-in role can use. Each page fades in as it opens.
 */
export const Shell = () => {
  const { session, signOut } = useSignedIn();
  const business = useBusiness();
  const location = useLocation();
  const items = navigation.filter((item) => item.show(session.user.role));

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr] print:block">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-rail px-4 py-6 text-white lg:flex print:hidden">
        <div className="mb-9 flex items-center gap-3 px-2">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky font-display text-lg font-bold text-navy">
            {business.name.charAt(0)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-[17px] leading-tight font-semibold">
              {business.name}
            </p>
            <p className="text-xs text-sky/80">Business Portal</p>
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
                  'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors',
                  isActive
                    ? 'bg-white text-navy'
                    : 'text-white/70 hover:bg-white/10 hover:text-white',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={clsx('size-[18px]', isActive ? 'text-blue' : '')} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mb-4 rounded-2xl bg-white/8 p-3">
          <p className="text-[13px] font-semibold">Your booking page</p>
          <p className="mb-3 truncate text-xs text-sky/80">
            {bookingLink(business.slug).replace(/^https?:\/\//, '')}
          </p>
          <CopyLink slug={business.slug} />
        </div>
        <InstallAppButton
          label="Install the app on this device"
          className="mb-4 flex items-center gap-2 rounded-xl px-3 py-2.5 text-[13px] font-medium text-white/75 transition hover:bg-white/10 hover:text-white"
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/10 px-1 pt-4">
          <Avatar name={session.user.name} size="sm" className="ring-2 ring-white/20" />
          <div className="min-w-[8rem] flex-1">
            <p className="truncate text-sm font-semibold">{session.user.name}</p>
            <p className="text-xs text-sky/80">{roleInfo[session.user.role].label}</p>
          </div>
          <div className="-ml-1 flex w-full items-center justify-between [&_button]:text-white/70 [&_button:hover]:bg-white/10 [&_button:hover]:text-white">
            <NotificationsToggle />
            <ThemeToggle />
            <ChangePasswordButton />
            <button
              onClick={signOut}
              className="grid size-9 place-items-center rounded-xl"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center gap-3 bg-rail px-4 py-3 text-white lg:hidden print:hidden">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sky font-display text-base font-bold text-navy">
          {business.name.charAt(0)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[15px] font-semibold">{business.name}</p>
          <p className="text-[11px] text-sky/80">Business Portal</p>
        </div>
        <div className="flex items-center [&_button]:text-white/75 [&_button:hover]:bg-white/10 [&_button:hover]:text-white">
          {can(session.user.role, 'manageStaff') ? (
            <NavLink
              to="/help"
              className="grid size-9 place-items-center rounded-xl text-white/75 hover:bg-white/10"
              aria-label="Help"
            >
              <LifeBuoy className="size-4" />
            </NavLink>
          ) : null}
          <InstallAppButton
            label="App"
            className="flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-semibold"
          />
          <NotificationsToggle />
          <ThemeToggle />
          <ChangePasswordButton />
          <button
            onClick={signOut}
            className="grid size-9 place-items-center rounded-xl"
            aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </header>

      <main className="min-w-0 px-4 pt-6 pb-28 sm:px-8 lg:px-10 lg:pt-10 lg:pb-12">
        <div className="mx-auto max-w-7xl">
          <AccountBanners />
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

      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface px-2 pb-[env(safe-area-inset-bottom)] lg:hidden">
        {items
          .filter((item) => item.to !== '/promotions')
          .slice(0, 5)
          .map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-semibold',
                  isActive ? 'text-ink' : 'text-ink-faint',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={clsx(
                      'grid h-7 w-12 place-items-center rounded-full transition-colors',
                      isActive ? 'bg-sky text-navy' : '',
                    )}
                  >
                    <Icon className="size-[18px]" />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
      </nav>
    </div>
  );
};
