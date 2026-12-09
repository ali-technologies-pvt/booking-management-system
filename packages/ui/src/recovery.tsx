import { useEffect } from 'react';
import { Button } from './components';
import { BrandMark, Preloader } from './motion';

/**
 * Keeps people on a working page after a new release.
 *
 * Every deploy renames the page scripts. A tab (or an installed app) still running the old
 * release asks for a script that no longer exists. Instead of an error page, we reload once
 * to pick up the new release. A short guard stops a reload loop if the server is really down.
 */

const RELOAD_KEY = 'app:chunk-reload-at';
const GUARD_MS = 15_000;

const chunkErrorPattern =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed|is not a valid JavaScript MIME type/i;

export const isChunkLoadError = (error: unknown): boolean => {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return chunkErrorPattern.test(message);
};

/** Reloads the page unless we already did so in the last few seconds. Returns true if it reloads. */
export const reloadForNewRelease = (): boolean => {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Storage blocked: still reload once; the browser's own history stops a tight loop.
  }
  window.location.reload();
  return true;
};

/** Call once before rendering. Catches Vite's preload failures and old service workers. */
export const installReleaseRecovery = () => {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadForNewRelease()) event.preventDefault();
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) reloadForNewRelease();
  });
  // A new service worker took over: the scripts on screen are from the old release.
  if ('serviceWorker' in navigator) {
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) reloadForNewRelease();
      hadController = true;
    });
  }
};

/**
 * What a route shows when something breaks. Missing scripts after a release reload quietly;
 * anything else gets a calm message with a way out, never a stack trace.
 */
export const ErrorScreen = ({ error, homeHref = '/' }: { error: unknown; homeHref?: string }) => {
  const chunk = isChunkLoadError(error);
  useEffect(() => {
    if (chunk) reloadForNewRelease();
  }, [chunk]);

  if (chunk) return <Preloader label="Getting the latest version" />;

  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <div className="w-full max-w-md rounded-[var(--radius-panel)] border border-line bg-surface p-8 text-center animate-rise">
        <BrandMark size={44} className="mx-auto" />
        <h1 className="mt-5 text-2xl font-semibold text-ink">Something went wrong</h1>
        <p className="mt-2 text-ink-muted">
          This page did not load properly. Reloading usually fixes it. Your data is safe.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button onClick={() => window.location.reload()}>Reload page</Button>
          <Button variant="secondary" onClick={() => window.location.assign(homeHref)}>
            Go to start
          </Button>
        </div>
      </div>
    </div>
  );
};
