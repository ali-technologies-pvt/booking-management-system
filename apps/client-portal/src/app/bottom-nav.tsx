import { NavLink, useLocation, useNavigate } from 'react-router';
import { CalendarDays, CalendarPlus, Home, Sparkles, UserRound } from 'lucide-react';

const scrollToTreatments = () =>
  document.getElementById('treatments')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/**
 * The app-style tab bar on phones and tablets: Home, Treatments, a raised Book button,
 * Bookings and Account. Sits above the home indicator and follows the business's colours.
 */
export const BottomNav = ({ signedInName }: { signedInName: string | null }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const atHome = location.pathname === '/' || location.pathname === '';

  const toTreatments = () => {
    if (atHome) scrollToTreatments();
    else {
      void navigate('/');
      window.setTimeout(scrollToTreatments, 350);
    }
  };

  const tab = (active: boolean) =>
    `group relative flex h-full flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
      active ? 'text-brand-ink' : 'text-ink-faint hover:text-ink'
    }`;
  const pill = (active: boolean) =>
    `grid h-8 w-14 place-items-center rounded-full transition-all duration-300 ease-[var(--ease-out-quint)] ${
      active ? 'scale-100 bg-brand-soft' : 'scale-90 bg-transparent group-active:scale-95'
    }`;

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_32px_-20px_rgb(27_26_31/0.35)] lg:hidden"
    >
      <div className="mx-auto flex h-[4.25rem] max-w-lg items-stretch px-2">
        <NavLink to="/" end className={({ isActive }) => tab(isActive)}>
          {({ isActive }) => (
            <>
              <span className={pill(isActive)}>
                <Home className="size-5" strokeWidth={isActive ? 2.4 : 2} />
              </span>
              Home
            </>
          )}
        </NavLink>
        <button type="button" onClick={toTreatments} className={tab(false)}>
          <span className={pill(false)}>
            <Sparkles className="size-5" />
          </span>
          Treatments
        </button>

        <div className="flex flex-1 items-start justify-center">
          <button
            type="button"
            onClick={toTreatments}
            aria-label="Book an appointment"
            className="-mt-5 grid size-[3.75rem] place-items-center rounded-[1.35rem] bg-brand text-on-brand shadow-[var(--shadow-lift)] ring-4 ring-surface transition active:scale-95"
          >
            <CalendarPlus className="size-6" />
          </button>
        </div>

        <NavLink to="/bookings" className={({ isActive }) => tab(isActive)}>
          {({ isActive }) => (
            <>
              <span className={pill(isActive)}>
                <CalendarDays className="size-5" strokeWidth={isActive ? 2.4 : 2} />
              </span>
              Bookings
            </>
          )}
        </NavLink>
        <NavLink to="/account" className={({ isActive }) => tab(isActive)}>
          {({ isActive }) => (
            <>
              <span className={pill(isActive)}>
                <UserRound className="size-5" strokeWidth={isActive ? 2.4 : 2} />
              </span>
              <span className="max-w-16 truncate">{signedInName ?? 'Account'}</span>
            </>
          )}
        </NavLink>
      </div>
    </nav>
  );
};
