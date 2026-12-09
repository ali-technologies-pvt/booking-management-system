import { useEffect, useState } from 'react';

const Icon = ({ d, className }: { d: string; className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d={d} />
  </svg>
);
const Download = ({ className }: { className?: string }) => (
  <Icon
    className={className}
    d="M12 15V3m0 12-4-4m4 4 4-4M2 17l.6 2.4A2 2 0 0 0 4.5 21h15a2 2 0 0 0 1.9-1.6L22 17"
  />
);
const Share = ({ className }: { className?: string }) => (
  <Icon
    className={className}
    d="M12 2v13m0-13-4 4m4-4 4 4M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"
  />
);
const SquarePlus = ({ className }: { className?: string }) => (
  <Icon
    className={className}
    d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm7 5v8m-4-4h8"
  />
);
const X = ({ className }: { className?: string }) => (
  <Icon className={className} d="M18 6 6 18M6 6l12 12" />
);

/** Chrome and Edge fire this when the page can be installed as an app. */
interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

const isIos = () =>
  typeof navigator !== 'undefined' &&
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !/crios|fxios/i.test(navigator.userAgent);

/**
 * Whether this page can be added to the home screen, and how. iPhone Safari has no install
 * prompt, so there we show the two taps it takes instead.
 */
export const useInstallApp = () => {
  const [, rerender] = useState(0);
  useEffect(() => {
    const update = () => rerender((n) => n + 1);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  const installed = isStandalone();
  return {
    available: !installed && (deferred !== null || isIos()),
    ios: isIos(),
    install: async () => {
      if (!deferred) return false;
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      deferred = null;
      listeners.forEach((l) => l());
      return outcome === 'accepted';
    },
  };
};

/** "Install app" button, shown only where installing is possible. */
export const InstallAppButton = ({
  label = 'Install app',
  className,
}: {
  label?: string;
  className?: string;
}) => {
  const { available, ios, install } = useInstallApp();
  const [help, setHelp] = useState(false);
  if (!available) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => (ios ? setHelp(true) : void install())}
        className={
          className ??
          'flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-ink-muted transition hover:bg-surface-muted hover:text-ink'
        }
      >
        <Download className="size-4" />
        <span>{label}</span>
      </button>
      {help ? (
        <div
          role="dialog"
          aria-label="Add to Home Screen"
          className="fixed inset-x-3 bottom-3 z-50 rounded-2xl bg-surface p-5 text-ink ring-1 ring-line shadow-[var(--shadow-lift)] animate-rise"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={() => setHelp(false)}
            className="absolute right-3 top-3 grid size-8 place-items-center rounded-lg hover:bg-surface-muted"
          >
            <X className="size-4" />
          </button>
          <p className="font-semibold">Add this app to your iPhone</p>
          <ol className="mt-3 flex flex-col gap-2 text-sm text-ink-muted">
            <li className="flex items-center gap-2">
              <span className="num grid size-6 place-items-center rounded-full bg-brand-soft text-xs text-brand-ink">
                1
              </span>
              Tap <Share className="size-4 text-brand" /> Share at the bottom of Safari
            </li>
            <li className="flex items-center gap-2">
              <span className="num grid size-6 place-items-center rounded-full bg-brand-soft text-xs text-brand-ink">
                2
              </span>
              Choose <SquarePlus className="size-4 text-brand" /> Add to Home Screen
            </li>
          </ol>
        </div>
      ) : null}
    </>
  );
};
