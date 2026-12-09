import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ArrowRight, Clock, Search, X, Zap } from 'lucide-react';
import { fromPrice, type Service } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { CalendarArt, EmptyState, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { mediaUrl } from '../../lib/config';
import { nextFreeLabel } from '../booking/slot-picker';
import { Reveal, useInView, useNextFree, useReached, useScrolledPast } from './engage';
import { durationRange } from './format';
import { Hero } from './home-hero';
import { LocationPicker, LocationsSection, taxNote } from './locations';
import {
  HoursAndVisit,
  InstallCard,
  PromiseTape,
  StickyBookBar,
  TeamSection,
  WhyBook,
} from './home-sections';

export { formatDuration } from './format';

const ALL = '__all';

/** The business's public page: a lively first screen, then treatments, team, hours and the way in. */
export const HomePage = () => {
  const { api } = useTenant();
  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile, staleTime: 60_000 });
  const { ref: heroEnd, past } = useScrolledPast<HTMLDivElement>();
  const { ref: pageEnd, reached: nearEnd } = useReached<HTMLDivElement>();

  const goToTreatments = () =>
    document.getElementById('treatments')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="flex flex-col gap-12 sm:gap-16">
      <div className="flex flex-col gap-8">
        <Hero data={profile.data} services={services.data} onBook={goToTreatments} />
        <div ref={heroEnd} aria-hidden />
        <PromiseTape data={profile.data} />
      </div>

      <div id="treatments" className="flex scroll-mt-20 flex-col gap-6">
        <LocationPicker className="self-start" />
        {services.isPending ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-80" />
            ))}
          </div>
        ) : services.isError ? (
          <EmptyState title="Services did not load" body="Please refresh the page in a moment." />
        ) : services.data.length === 0 ? (
          <EmptyState
            art={<CalendarArt />}
            title="No services yet"
            body="This business has not published its services. Please check back soon."
          />
        ) : (
          <Treatments services={services.data} />
        )}
      </div>

      <WhyBook data={profile.data} />

      {profile.data && services.data ? (
        <TeamSection team={profile.data.team} services={services.data} />
      ) : null}

      <LocationsSection onBook={goToTreatments} />

      <div ref={pageEnd} aria-hidden className="-mb-12 sm:-mb-16" />
      {profile.data ? <HoursAndVisit data={profile.data} /> : null}

      <InstallCard />

      <StickyBookBar show={past && !nearEnd} data={profile.data} onBook={goToTreatments} />
    </div>
  );
};

/** Category chips, a search box and the treatment cards they filter. */
const Treatments = ({ services }: { services: Service[] }) => {
  const { branch } = useTenant();
  const tax = taxNote(branch);
  const [category, setCategory] = useState(ALL);
  const [query, setQuery] = useState('');
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of services) {
      const key = s.category ?? 'Treatments';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [services]);

  const needle = query.trim().toLowerCase();
  const shown = services.filter(
    (s) =>
      (category === ALL || (s.category ?? 'Treatments') === category) &&
      (!needle ||
        s.name.toLowerCase().includes(needle) ||
        (s.description ?? '').toLowerCase().includes(needle) ||
        s.packages.some((p) => p.name.toLowerCase().includes(needle))),
  );

  return (
    <>
      <Reveal className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold text-ink sm:text-4xl">Treatments</h2>
          <p className="mt-1 text-ink-muted">
            {services.length} to choose from. Live free times shown on each.
            {tax ? ` ${tax}.` : ''}
          </p>
        </div>
      </Reveal>

      <div className="sticky top-16 z-[5] -mx-4 flex flex-col gap-3 bg-canvas px-4 py-3 sm:-mx-8 sm:px-8 xl:-mx-16 xl:px-16">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search treatments"
            aria-label="Search treatments"
            className="h-13 w-full rounded-2xl border-0 bg-surface pr-12 pl-12 text-[16px] text-ink ring-1 ring-line transition outline-none placeholder:text-ink-faint focus:ring-2 focus:ring-brand"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-surface-muted text-ink-muted hover:text-ink"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </label>
        {categories.length > 1 ? (
          <nav
            aria-label="Treatment types"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
          >
            {[[ALL, services.length] as const, ...categories].map(([key, count]) => {
              const on = key === category;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCategory(key)}
                  className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
                    on
                      ? 'bg-brand text-on-brand'
                      : 'bg-surface text-ink ring-1 ring-line hover:ring-ink-faint'
                  }`}
                >
                  {key === ALL ? 'All' : key}
                  <span
                    className={`num rounded-full px-1.5 text-xs ${on ? 'bg-brand-accent text-on-accent' : 'bg-surface-muted text-ink-faint'}`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </nav>
        ) : null}
      </div>

      {shown.length ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
          {shown.map((service, i) => (
            <ServiceCard key={service.id} service={service} index={i} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-[var(--radius-panel)] bg-surface px-6 py-12 text-center ring-1 ring-line">
          <Search className="size-8 text-ink-faint" />
          <p className="font-display text-xl font-semibold text-ink">Nothing matches "{query}"</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory(ALL);
            }}
            className="text-sm font-semibold text-brand-ink underline decoration-2 underline-offset-4"
          >
            Show all treatments
          </button>
        </div>
      )}
    </>
  );
};

/**
 * One treatment. On phones it is a compact tile (square photo, name, time, price, small Book)
 * so two fit side by side; from tablet up it grows into the full card with packages and text.
 */
const ServiceCard = ({ service, index }: { service: Service; index: number }) => {
  const { tenant } = useTenant();
  const { ref, inView } = useInView<HTMLAnchorElement>('200px 0px');
  const next = useNextFree(service.id, inView);
  const image = service.images[0];
  const packages = service.packages.filter((p) => p.active);
  const label = next.data
    ? nextFreeLabel(next.data.startsAt, tenant.timezone, tenant.country).replace(
        /^(Today|Tomorrow)/,
        (m) => m.toLowerCase(),
      )
    : null;

  return (
    <Link
      ref={ref}
      to={`/services/${service.id}`}
      style={inView ? { animationDelay: `${(index % 4) * 70}ms` } : { opacity: 0 }}
      className={`group flex min-w-0 flex-col overflow-hidden rounded-2xl bg-surface ring-1 ring-line transition-[box-shadow,transform] hover:-translate-y-1 hover:shadow-[var(--shadow-lift)] hover:ring-brand active:scale-[0.98] sm:rounded-[var(--radius-panel)] ${inView ? 'animate-rise' : ''}`}
    >
      <div className="relative aspect-square overflow-hidden bg-panel sm:aspect-[16/10]">
        {image ? (
          <img
            src={mediaUrl(image.path)}
            alt={image.alt ?? service.name}
            loading="lazy"
            className="size-full object-cover transition duration-700 group-hover:scale-[1.06]"
          />
        ) : (
          <div className="flex size-full items-end p-3 sm:p-5">
            <span
              aria-hidden
              className="absolute -top-4 -right-2 font-display text-[6rem] leading-none font-bold text-brand/15 sm:-top-10 sm:-right-4 sm:text-[10rem]"
            >
              {service.name.charAt(0)}
            </span>
            <span className="relative hidden font-display text-2xl leading-tight font-semibold text-ink sm:block">
              {service.name}
            </span>
          </div>
        )}
        <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink shadow-[var(--shadow-card)] sm:top-3 sm:left-3 sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-xs">
          <Clock className="size-3 text-brand sm:size-3.5" /> {durationRange(service)}
        </span>
        {service.images.length > 1 ? (
          <span className="num absolute top-3 right-3 hidden rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink shadow-[var(--shadow-card)] sm:block">
            {service.images.length} photos
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-3 sm:p-5">
        <h3 className="line-clamp-2 font-display text-[15px] leading-snug font-semibold text-ink sm:text-xl">
          {service.name}
        </h3>
        {service.description ? (
          <p className="mt-1.5 hidden text-sm text-ink-muted sm:line-clamp-2">
            {service.description}
          </p>
        ) : null}

        {packages.length > 1 ? (
          <>
            <p className="mt-1 text-xs font-medium text-brand-ink sm:hidden">
              {packages.length} options
            </p>
            <div className="mt-3 hidden flex-wrap gap-1.5 sm:flex">
              {packages.slice(0, 3).map((p) => (
                <span
                  key={p.id}
                  className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink"
                >
                  {p.name}
                </span>
              ))}
              {packages.length > 3 ? (
                <span className="rounded-full px-1.5 py-1 text-xs font-semibold text-ink-faint">
                  +{packages.length - 3}
                </span>
              ) : null}
            </div>
          </>
        ) : null}

        <div className="mt-auto pt-2 sm:pt-4">
          <p
            className={`flex min-h-5 items-center gap-1 text-[11px] font-semibold sm:h-8 sm:gap-1.5 sm:text-sm ${
              label ? 'text-good' : 'text-ink-faint'
            }`}
          >
            {next.isPending && inView ? (
              <span className="sheen h-3 w-24 rounded bg-surface-muted sm:h-4 sm:w-36" />
            ) : label ? (
              <>
                <Zap className="size-3 shrink-0 sm:size-4" />
                <span className="truncate">
                  <span className="hidden sm:inline">Next free </span>
                  {label}
                </span>
              </>
            ) : next.isSuccess ? (
              'No free times right now'
            ) : null}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2.5 sm:gap-3 sm:pt-4">
            <p className="num min-w-0 truncate text-[17px] font-bold text-ink sm:text-2xl">
              {packages.length > 1 ? (
                <span className="mr-1 text-[11px] font-medium text-ink-faint sm:text-sm">from</span>
              ) : null}
              {formatMoney(fromPrice(service), service.currency).replace(/\.00$/, '')}
            </p>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-on-brand transition-all group-hover:bg-brand-strong sm:flex sm:size-auto sm:gap-1.5 sm:rounded-xl sm:px-4 sm:py-2.5 sm:text-sm sm:font-semibold">
              <span className="hidden sm:inline">Book</span>
              <ArrowRight className="size-4" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
};
