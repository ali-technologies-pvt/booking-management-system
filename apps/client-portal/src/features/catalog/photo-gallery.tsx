import { useState } from 'react';
import { ChevronLeft, ChevronRight, Expand } from 'lucide-react';
import type { Media } from '@platform/contracts';
import { mediaUrl } from '../../lib/config';
import { Lightbox } from './lightbox';

/** One large photo with thumbnails; arrows and swipe-free buttons work on phones too. */
export const PhotoGallery = ({ photos, title }: { photos: Media[]; title: string }) => {
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const current = photos[index] ?? photos[0];
  if (!current) return null;
  const go = (by: number) => setIndex((i) => (i + by + photos.length) % photos.length);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-[4/3] overflow-hidden rounded-[var(--radius-panel)] bg-surface-muted sm:aspect-[16/10]">
        <button
          type="button"
          aria-label="Open full screen"
          onClick={() => setFull(true)}
          className="group block size-full cursor-zoom-in"
        >
          <img
            key={current.id}
            src={mediaUrl(current.path)}
            alt={current.alt ?? title}
            className="size-full animate-fade object-cover transition duration-700 group-hover:scale-[1.03]"
          />
          <span className="absolute left-3 top-3 grid size-9 place-items-center rounded-full bg-surface text-ink opacity-0 shadow-[var(--shadow-lift)] transition group-hover:opacity-100">
            <Expand className="size-4" />
          </span>
        </button>
        {photos.length > 1 ? (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => go(-1)}
              className="absolute left-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-surface text-ink shadow-[var(--shadow-lift)] transition hover:scale-105"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => go(1)}
              className="absolute right-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-surface text-ink shadow-[var(--shadow-lift)] transition hover:scale-105"
            >
              <ChevronRight className="size-5" />
            </button>
            <span className="num absolute bottom-3 right-3 rounded-lg bg-surface px-2 py-1 text-xs font-semibold text-ink shadow-[var(--shadow-card)]">
              {index + 1} / {photos.length}
            </span>
          </>
        ) : null}
      </div>
      {photos.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, i) => (
            <button
              key={photo.id}
              type="button"
              aria-label={`Photo ${i + 1}`}
              aria-current={i === index}
              onClick={() => setIndex(i)}
              className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl ring-2 transition ${
                i === index ? 'ring-brand' : 'ring-transparent opacity-70 hover:opacity-100'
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
      {full ? (
        <Lightbox photos={photos} start={index} title={title} onClose={() => setFull(false)} />
      ) : null}
    </div>
  );
};
