import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Media } from '@platform/contracts';
import { mediaUrl } from '../../lib/config';

/**
 * Full-screen photo viewer. Arrow keys, swipe and the thumbnail rail all move between photos;
 * Escape or the close button returns to the page.
 */
export const Lightbox = ({
  photos,
  start,
  title,
  onClose,
}: {
  photos: Media[];
  start: number;
  title: string;
  onClose: () => void;
}) => {
  const [index, setIndex] = useState(start);
  const touchX = useRef<number | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const go = (by: number) => setIndex((i) => (i + by + photos.length) % photos.length);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % photos.length);
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + photos.length) % photos.length);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, photos.length]);

  useEffect(() => {
    rail.current
      ?.querySelector<HTMLElement>(`[data-i="${index}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [index]);

  const current = photos[index];
  if (!current) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${title} photos`}
      className="fixed inset-0 z-[60] flex animate-fade flex-col bg-navy-deep text-white"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <p className="min-w-0 truncate font-display text-lg font-semibold">{title}</p>
        <span className="num ml-auto rounded-lg bg-white/10 px-2.5 py-1 text-sm font-semibold">
          {index + 1} / {photos.length}
        </span>
        <button
          type="button"
          aria-label="Close photos"
          onClick={onClose}
          className="grid size-10 place-items-center rounded-full bg-white text-navy transition hover:bg-brand-accent hover:text-on-accent"
        >
          <X className="size-5" />
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-16"
        onTouchStart={(e) => {
          touchX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchX.current;
          const endX = e.changedTouches[0]?.clientX;
          touchX.current = null;
          if (startX === null || endX === undefined) return;
          if (Math.abs(endX - startX) > 40) go(endX < startX ? 1 : -1);
        }}
      >
        <img
          key={current.id}
          src={mediaUrl(current.path)}
          alt={current.alt ?? title}
          className="max-h-full max-w-full animate-pop rounded-2xl object-contain"
        />
        {photos.length > 1 ? (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => go(-1)}
              className="absolute left-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white text-navy transition hover:scale-105 hover:bg-brand-accent hover:text-on-accent sm:grid"
            >
              <ChevronLeft className="size-6" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => go(1)}
              className="absolute right-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white text-navy transition hover:scale-105 hover:bg-brand-accent hover:text-on-accent sm:grid"
            >
              <ChevronRight className="size-6" />
            </button>
          </>
        ) : null}
      </div>

      {photos.length > 1 ? (
        <div ref={rail} className="flex justify-center-safe gap-2 overflow-x-auto px-4 py-4">
          {photos.map((photo, i) => (
            <button
              key={photo.id}
              data-i={i}
              type="button"
              aria-label={`Photo ${i + 1}`}
              aria-current={i === index}
              onClick={() => setIndex(i)}
              className={`h-14 w-20 shrink-0 overflow-hidden rounded-xl ring-2 transition ${
                i === index ? 'ring-brand-accent' : 'opacity-50 ring-transparent hover:opacity-100'
              }`}
            >
              <img
                src={mediaUrl(photo.path)}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  );
};
