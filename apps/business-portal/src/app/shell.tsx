import clsx from 'clsx';
import { Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import {
  BarChart3,
  CalendarDays,
  Check,
  Copy,
  CreditCard,
  LifeBuoy,
  ListFilter,
  LogOut,
  Menu,
  X,
  Scissors,
  Stethoscope,
  FileSignature,
  Settings,
  Store,
  LayoutDashboard,
  Megaphone,
  MapPinned,
  Tag,
  Users,
  UserRound,
} from 'lucide-react';
import { can } from '@platform/contracts';
import { InstallAppButton, Preloader, ThemeToggle, TopProgress } from '@platform/ui';
import { bookingLink } from '../lib/config';
import { NotificationsToggle } from '../features/notifications/notifications-toggle';
import { AccountBanners } from '../features/account/account-banners';
import { useBusiness } from './business';
import { ChangePasswordButton } from '../features/account/change-password';
import { MyProfileButton } from '../features/account/my-profile';
import { useSignedIn } from './session';
import { BranchPills, BranchSwitcher } from '../components/branch-switcher';

const navigation = [
  { to: '/', label: 'Today', icon: LayoutDashboard, end: true, show: () => true },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays, end: false, show: () => true },
  { to: '/bookings', label: 'Bookings', icon: ListFilter, end: false, show: () => true },
  {
    to: '/clients',
    label: 'Clients',
    icon: UserRound,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageBookings'),
  },
  {
    to: '/patients',
    label: 'Patients',
    icon: Stethoscope,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'viewRecords'),
  },
  {
    to: '/forms',
    label: 'Forms',
    icon: FileSignature,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageForms'),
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
    to: '/branches',
    label: 'Branches',
    icon: MapPinned,
    end: false,
    show: (role: Parameters<typeof can>[0]) => can(role, 'manageBranches'),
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
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-3 py-2 text-[13px] font-semibold text-on-brand transition hover:opacity-90 active:scale-[0.98]"
    >
      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      {copied ? 'Link copied' : 'Copy booking link'}
    </button>
  );
};

/**
 * The Business Portal frame: a light rail on desktop with the brand colour on what is active; top bar and bottom tabs on
 * phones. Only shows what the signed-in role can use. Each page fades in as it opens.
 */
export const Shell = () => {
  const { session, signOut } = useSignedIn();
  const business = useBusiness();
  const location = useLocation();
  const items = navigation.filter((item) => item.show(session.user.role));
  const rail = useRef<HTMLElement>(null);
  const [more, setMore] = useState(false);

  // Keep the open page's menu item in view when the rail scrolls,
  useEffect(() => {
    rail.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr] print:block">
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-hidden border-r border-line bg-surface px-4 py-6 text-ink lg:flex print:hidden [@media(max-height:720px)]:py-4">
        <div className="mb-7 flex shrink-0 items-center gap-3 px-2 [@media(max-height:720px)]:mb-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand font-display text-lg font-bold text-on-brand">
            {business.name.charAt(0)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-[17px] leading-tight font-semibold">
              {business.name}
            </p>
            <p className="text-xs text-ink-faint">Seralia Business</p>
          </div>
        </div>
        <div className="mb-4 shrink-0 [@media(max-height:720px)]:mb-2">
          <BranchSwitcher />
        </div>
        <nav
          ref={rail}
          className="scrollbar-thin -mx-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2"
        >
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors',
                  isActive
                    ? 'bg-brand-soft font-semibold text-brand-ink'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={clsx(
                      'grid size-7 place-items-center rounded-lg transition',
                      isActive ? 'bg-brand text-on-brand' : 'text-ink-faint group-hover:text-ink',
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-3 mb-4 shrink-0 rounded-2xl bg-canvas p-3 ring-1 ring-line [@media(max-height:820px)]:hidden">
          <p className="text-[13px] font-semibold">Your booking page</p>
          <p className="mb-3 truncate text-xs text-ink-faint">
            {bookingLink(business.slug).replace(/^https?:\/\//, '')}
          </p>
          <CopyLink slug={business.slug} />
        </div>
        <InstallAppButton
          label="Install the app on this device"
          className="mb-4 flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-[13px] font-medium text-ink-muted transition hover:bg-surface-muted hover:text-ink [@media(max-height:720px)]:hidden"
        />
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-1 pt-4">
          <MyProfileButton />
          <div className="-ml-1 flex w-full items-center justify-between [&_button]:text-ink-muted [&_button:hover]:bg-surface-muted [&_button:hover]:text-ink">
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

      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-surface/95 px-4 py-3 text-ink backdrop-blur lg:hidden print:hidden">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand font-display text-base font-bold text-on-brand">
          {business.name.charAt(0)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[15px] font-semibold">{business.name}</p>
          <p className="text-[11px] text-ink-faint">Seralia Business</p>
        </div>
        <div className="flex items-center [&_button]:text-ink-muted [&_button:hover]:bg-surface-muted [&_button:hover]:text-ink">
          {can(session.user.role, 'manageStaff') ? (
            <NavLink
              to="/help"
              className="grid size-9 place-items-center rounded-xl text-ink-muted hover:bg-surface-muted"
              aria-label="Help"
            >
              <LifeBuoy className="size-4" />
            </NavLink>
          ) : null}
          <InstallAppButton
            label="App"
            className="flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-semibold"
          />
          <MyProfileButton compact />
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
          <div className="mb-4 lg:hidden">
            <BranchPills />
          </div>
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

      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface px-2 pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
        {items.slice(0, 4).map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              clsx(
                'flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-semibold',
                isActive ? 'text-brand-ink' : 'text-ink-faint',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={clsx(
                    'grid h-7 w-12 place-items-center rounded-full transition-all duration-300',
                    isActive ? 'scale-100 bg-brand text-on-brand' : 'scale-90',
                  )}
                >
                  <Icon className="size-[18px]" />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
        {items.length > 4 ? (
          <button
            type="button"
            onClick={() => setMore(true)}
            aria-expanded={more}
            className={clsx(
              'flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-semibold',
              items.slice(4).some((i) => location.pathname.startsWith(i.to))
                ? 'text-brand-ink'
                : 'text-ink-faint',
            )}
          >
            <span className="grid h-7 w-12 scale-90 place-items-center rounded-full">
              <Menu className="size-[18px]" />
            </span>
            More
          </button>
        ) : null}
      </nav>

      {more ? (
        <div
          className="fixed inset-0 z-40 lg:hidden print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMore(false)}
            className="absolute inset-0 animate-fade bg-navy-deep/60"
          />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] animate-rise flex-col rounded-t-3xl bg-surface text-ink shadow-[var(--shadow-pop)]">
            <div className="flex shrink-0 items-center justify-between px-5 pt-4 pb-2">
              <p className="font-display text-lg font-semibold">Menu</p>
              <button
                type="button"
                onClick={() => setMore(false)}
                aria-label="Close menu"
                className="grid size-9 place-items-center rounded-full bg-surface-muted"
              >
                <X className="size-4" />
              </button>
            </div>
            <nav className="scrollbar-thin grid min-h-0 grid-cols-3 gap-2 overflow-y-auto px-4 pb-4">
              {items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMore(false)}
                  className={({ isActive }) =>
                    clsx(
                      'flex flex-col items-center gap-2 rounded-2xl px-2 py-4 text-center text-[13px] font-semibold transition',
                      isActive
                        ? 'bg-brand text-on-brand'
                        : 'bg-canvas text-ink ring-1 ring-line active:bg-surface-muted',
                    )
                  }
                >
                  <Icon className="size-5" />
                  {label}
                </NavLink>
              ))}
            </nav>
            <div className="shrink-0 border-t border-line px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <CopyLink slug={business.slug} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
