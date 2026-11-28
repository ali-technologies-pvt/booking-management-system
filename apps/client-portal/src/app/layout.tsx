import { Link, Outlet } from 'react-router';
import { ThemeToggle } from '@platform/ui';
import { useTenant } from './tenant-context';

/** The Client Portal frame: the business's name, the theme switch, and a phone-first column. */
export const Layout = () => {
  const { tenant } = useTenant();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-line/60 bg-canvas/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4">
          <Link to="/" className="flex items-center gap-3">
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
            <span className="flex flex-col leading-tight">
              <span className="font-semibold text-ink">{tenant.name}</span>
              <span className="text-xs text-ink-faint">Client Portal</span>
            </span>
          </Link>
          <ThemeToggle className="ml-auto" />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-24 pt-6">
        <Outlet />
      </main>
    </div>
  );
};
