import clsx from 'clsx';
import { useRef, useState } from 'react';
import { Avatar } from './components';

const CameraIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    className="size-4"
    aria-hidden
  >
    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

/**
 * A round profile photo with a camera button. On phones the picker offers the camera as well
 * as the gallery. `onPick` uploads; errors show under the photo.
 */
export const PhotoPicker = ({
  name,
  src,
  onPick,
  onRemove,
  size = 'xl',
  label = 'Change photo',
  bare = false,
}: {
  name: string;
  src: string | null;
  onPick: (file: File) => Promise<unknown>;
  onRemove?: () => Promise<unknown>;
  size?: 'lg' | 'xl';
  label?: string;
  /** Only the photo and its camera button, without the text beside it. */
  bare?: boolean;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-4">
      <div className="relative">
        <Avatar name={name} src={src} size={size} className={clsx(busy && 'animate-pulse')} />
        <button
          type="button"
          aria-label={label}
          title={label}
          disabled={busy}
          onClick={() => input.current?.click()}
          className="absolute -right-1 -bottom-1 grid size-9 place-items-center rounded-full bg-brand text-on-brand shadow-[var(--shadow-lift)] ring-4 ring-surface transition hover:scale-105 disabled:opacity-60"
        >
          <CameraIcon />
        </button>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void run(() => onPick(file));
          }}
        />
      </div>
      {bare ? (
        error ? (
          <p className="text-xs font-medium text-bad">{error}</p>
        ) : null
      ) : (
        <div className="flex flex-col items-start gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="text-sm font-semibold text-brand-ink hover:underline"
          >
            {busy ? 'Saving…' : src ? label : 'Add a photo'}
          </button>
          {src && onRemove ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(onRemove)}
              className="flex items-center gap-1 text-xs font-medium text-ink-faint hover:text-bad"
            >
              Remove photo
            </button>
          ) : null}
          {error ? <p className="text-xs font-medium text-bad">{error}</p> : null}
          <p className="text-xs text-ink-faint">JPG, PNG or WebP, up to 5 MB.</p>
        </div>
      )}
    </div>
  );
};
