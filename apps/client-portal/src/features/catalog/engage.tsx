import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTenant } from '../../app/tenant-context';

/** True once the element has scrolled into view. Used to start animations and lazy fetches. */
export const useInView = <T extends Element>(rootMargin = '0px 0px -8% 0px') => {
  const ref = useRef<T | null>(null);
  // Without IntersectionObserver (very old browsers) everything counts as visible.
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const node = ref.current;
    if (!node || inView) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [inView, rootMargin]);
  return { ref, inView };
};

/** Rises into place the first time it scrolls into view. */
export const Reveal = ({
  children,
  className = '',
  delay = 0,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: 'div' | 'section' | 'li';
}) => {
  const { ref, inView } = useInView<HTMLDivElement>();
  const style: CSSProperties = inView ? { animationDelay: `${delay}ms` } : { opacity: 0 };
  return (
    <Tag
      ref={ref as never}
      style={style}
      className={`${inView ? 'animate-rise' : ''} ${className}`}
    >
      {children}
    </Tag>
  );
};

/**
 * The soonest free time for a service with anyone on the team. Shares the "availability"
 * key prefix, so live slot events refresh it like every other free-time view.
 */
export const useNextFree = (serviceId: string, enabled = true) => {
  const { api } = useTenant();
  return useQuery({
    queryKey: ['availability', 'next', serviceId],
    queryFn: () => api.availabilityDays(serviceId),
    enabled,
    staleTime: 60_000,
    select: (data) => data.nextFree,
  });
};

/** Whether the visitor has scrolled past an element (it is above the top of the screen). */
export const useScrolledPast = <T extends Element>() => {
  const ref = useRef<T | null>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setPast(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, past };
};

/** Whether the element has come up into the screen (or is already above it). */
export const useReached = <T extends Element>() => {
  const ref = useRef<T | null>(null);
  const [reached, setReached] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setReached(entry.isIntersecting || entry.boundingClientRect.top < 0);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, reached };
};
