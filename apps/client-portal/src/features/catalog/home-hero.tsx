import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Images,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Share2,
  Sparkle,
  Users,
  Zap,
  CalendarCheck,
  HeartHandshake,
} from 'lucide-react';
import { fromPrice, type PublicProfile, type Service } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { CountUp, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { mediaUrl } from '../../lib/config';
import { nextFreeLabel } from '../booking/slot-picker';
import { InstagramGlyph, WhatsAppGlyph } from './brand-icons';
import { Lightbox } from './lightbox';
import { instagramLink, mapLink, openStatus, whatsappLink } from './profile-links';

type Props = {
  data: PublicProfile | undefined;
  services: Service[] | undefined;
  onBook: () => void;
};

/** The first screen: photos, who the business is, live status, real numbers and every way to reach them. */
export const Hero = ({ data, services, onBook }: Props) => {
  const { tenant } = useTenant();
  const [viewer, setViewer] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const info = data?.profile;
  const photos = data?.gallery ?? [];
  const status = data ? openStatus(data.hours, tenant) : null;
  const soonest = useSoonest(services);
  const about = info?.about ?? info?.headline ?? tenant.branding.tagline ?? null;
  const prices = (services ?? []).map((s) => fromPrice(s)).filter((p) => p > 0);
  const cheapest = prices.length ? Math.min(...prices) : null;

  const stats = [
    services?.length
      ? { icon: Sparkle, value: services.length, label: 'Treatments', href: '#treatments' }
      : null,
    data?.team.length
      ? { icon: Users, value: data.team.length, label: 'Specialists', href: '#team' }
      : null,
    data?.stats.visits
      ? { icon: HeartHandshake, value: data.stats.visits, label: 'Visits booked', href: null }
      : null,
  ].filter(Boolean) as {
    icon: typeof Sparkle;
    value: number;
    label: string;
    href: string | null;
  }[];

  return (
    <section className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)] lg:gap-10 xl:grid-cols-[minmax(0,0.75fr)_minmax(0,1.35fr)] xl:gap-14">
      <div className="lg:order-2">
        {data ? (
          <PhotoMosaic photos={photos} name={tenant.name} onOpen={setViewer} />
        ) : (
          <Skeleton className="aspect-[4/3] w-full lg:aspect-[16/11]" />
        )}
      </div>

      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          {status ? (
            <span
              className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${
                status.open ? 'bg-good-soft text-good' : 'bg-surface-muted text-ink-muted'
              }`}
            >
              <span
                className={`size-2 rounded-full ${status.open ? 'animate-[pulse-dot_1.6s_ease-out_infinite] bg-good' : 'bg-ink-faint'}`}
              />
              {status.text}
            </span>
          ) : null}
          {soonest ? (
            <button
              type="button"
              onClick={onBook}
              className="flex items-center gap-1.5 rounded-full bg-brand-accent px-3 py-1.5 text-sm font-semibold text-on-accent transition hover:bg-brand-strong hover:text-on-brand"
            >
              <Zap className="size-3.5" />
              Next free{' '}
              {nextFreeLabel(soonest, tenant.timezone, tenant.country).replace(
                /^(Today|Tomorrow)/,
                (m) => m.toLowerCase(),
              )}
            </button>
          ) : null}
        </div>

        <h1 className="mt-4 flex flex-wrap items-center gap-x-3 text-[2.6rem] leading-[1.02] font-bold text-ink sm:text-[3.4rem] xl:text-[4rem]">
          <span className="animate-reveal">{tenant.name}</span>
          <span
            title="Verified business"
            className="grid size-8 animate-pop place-items-center rounded-full bg-brand text-on-brand [animation-delay:500ms] sm:size-9"
          >
            <BadgeCheck className="size-5 sm:size-6" />
            <span className="sr-only">Verified business</span>
          </span>
        </h1>

        {info?.address ? (
          <p className="mt-3 flex items-center gap-1.5 text-[15px] text-ink-muted">
            <MapPin className="size-4 shrink-0 text-brand" />
            <span className="truncate">{info.address}</span>
          </p>
        ) : null}

        {about ? (
          <div className="mt-4">
            <p
              className={`whitespace-pre-line text-[16px] leading-relaxed text-ink-muted ${more ? '' : 'line-clamp-3'}`}
            >
              {about}
            </p>
            {about.length > 180 ? (
              <button
                type="button"
                onClick={() => setMore((m) => !m)}
                className="mt-1 text-sm font-semibold text-brand-ink underline decoration-2 underline-offset-4 hover:text-brand"
              >
                {more ? 'Read less' : 'Read more'}
              </button>
            ) : null}
          </div>
        ) : null}

        {stats.length || cheapest !== null ? (
          <dl className="mt-6 grid grid-cols-3 gap-2">
            {stats
              .slice(0, cheapest !== null ? 2 : 3)
              .map(({ icon: Icon, value, label, href }, i) => (
                <StatTile key={label} delay={i * 90} href={href}>
                  <Icon className="size-4 text-brand" />
                  <dd className="mt-2 font-display text-[1.75rem] leading-none font-bold text-ink">
                    <CountUp value={value} />
                  </dd>
                  <dt className="mt-1 text-[13px] font-medium text-ink-muted">{label}</dt>
                </StatTile>
              ))}
            {cheapest !== null && services?.[0] ? (
              <StatTile delay={200} href="#treatments" tone="accent">
                <CalendarCheck className="size-4" />
                <dd className="num mt-2 truncate text-[1.75rem] leading-none font-bold">
                  {formatMoney(cheapest, services[0].currency).replace(/\.00$/, '')}
                </dd>
                <dt className="mt-1 text-[13px] font-medium opacity-80">Prices from</dt>
              </StatTile>
            ) : null}
          </dl>
        ) : null}

        <button
          type="button"
          onClick={onBook}
          className="group mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-[17px] font-semibold text-on-brand shadow-[var(--shadow-lift)] transition hover:bg-brand-strong active:scale-[0.99]"
        >
          Book now
          <ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
        </button>

        {info ? <ActionRow profile={info} /> : null}
      </div>

      {viewer !== null ? (
        <Lightbox
          photos={photos}
          start={viewer}
          title={tenant.name}
          onClose={() => setViewer(null)}
        />
      ) : null}
    </section>
  );
};

const StatTile = ({
  children,
  href,
  delay,
  tone = 'plain',
}: {
  children: React.ReactNode;
  href: string | null;
  delay: number;
  tone?: 'plain' | 'accent';
}) => {
  const className = `flex min-w-0 animate-rise flex-col rounded-2xl p-3.5 transition sm:p-4 ${
    tone === 'accent' ? 'bg-brand-accent text-on-accent' : 'bg-surface ring-1 ring-line'
  } ${href ? 'hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]' : ''}`;
  const style = { animationDelay: `${delay + 150}ms` };
  return href ? (
    <a href={href} className={className} style={style}>
      {children}
    </a>
  ) : (
    <div className={className} style={style}>
      {children}
    </div>
  );
};

/** Big photo with two beside it on wide screens; a swipeable strip on phones. */
const PhotoMosaic = ({
  photos,
  name,
  onOpen,
}: {
  photos: PublicProfile['gallery'];
  name: string;
  onOpen: (index: number) => void;
}) => {
  const [slide, setSlide] = useState(0);
  if (photos.length === 0) return <NoPhotoArt name={name} />;
  const [first, second, third] = photos;
  const extra = photos.length - 3;

  return (
    <>
      {/* Phones: swipe through every photo. */}
      <div className="relative -mx-4 sm:mx-0 lg:hidden">
        <div
          className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] sm:rounded-[var(--radius-panel)]"
          onScroll={(e) => {
            const el = e.currentTarget;
            setSlide(Math.round(el.scrollLeft / el.clientWidth));
          }}
        >
          {photos.map((photo, i) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => onOpen(i)}
              aria-label={`Open photo ${i + 1}`}
              className="aspect-[4/3] w-full shrink-0 snap-center overflow-hidden bg-surface-muted"
            >
              <img
                src={mediaUrl(photo.path)}
                alt={photo.alt ?? name}
                loading={i === 0 ? 'eager' : 'lazy'}
                className="size-full animate-fade object-cover"
              />
            </button>
          ))}
        </div>
        {photos.length > 1 ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {photos.map((photo, i) => (
              <span
                key={photo.id}
                className={`h-1.5 rounded-full transition-all ${i === slide ? 'w-6 bg-white' : 'w-1.5 bg-white/60'}`}
              />
            ))}
          </div>
        ) : null}
        <span className="num pointer-events-none absolute right-6 top-3 flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink shadow-[var(--shadow-card)] sm:right-3">
          <Images className="size-3.5" /> {photos.length}
        </span>
      </div>

      {/* Wide screens: a mosaic like a magazine spread. */}
      <div
        className={`hidden h-[460px] gap-3 lg:grid xl:h-[560px] ${second ? 'grid-cols-[minmax(0,2fr)_minmax(0,1fr)] grid-rows-2' : ''}`}
      >
        {first ? (
          <MosaicTile photo={first} name={name} className="row-span-2" onClick={() => onOpen(0)} />
        ) : null}
        {second ? (
          <MosaicTile
            photo={second}
            name={name}
            className={third ? '' : 'row-span-2'}
            delay={120}
            onClick={() => onOpen(1)}
          />
        ) : null}
        {third ? (
          <MosaicTile photo={third} name={name} delay={240} onClick={() => onOpen(2)}>
            {extra > 0 ? (
              <span className="absolute inset-0 grid place-items-center bg-navy/80 font-display text-2xl font-bold text-white transition group-hover:bg-navy/70">
                +{extra} photos
              </span>
            ) : null}
          </MosaicTile>
        ) : null}
      </div>
    </>
  );
};

const MosaicTile = ({
  photo,
  name,
  className = '',
  delay = 0,
  onClick,
  children,
}: {
  photo: PublicProfile['gallery'][number];
  name: string;
  className?: string;
  delay?: number;
  onClick: () => void;
  children?: React.ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label="Open photos"
    style={{ animationDelay: `${delay}ms` }}
    className={`group relative animate-pop overflow-hidden rounded-[var(--radius-panel)] bg-surface-muted ${className}`}
  >
    <img
      src={mediaUrl(photo.path)}
      alt={photo.alt ?? name}
      className="size-full object-cover transition duration-700 group-hover:scale-[1.05]"
    />
    {children}
  </button>
);

/** Shown until the business adds photos: a bold block built from booking-slot shapes. */
const NoPhotoArt = ({ name }: { name: string }) => (
  <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-[var(--radius-panel)] bg-panel lg:aspect-auto lg:h-[460px] xl:h-[560px]">
    <div aria-hidden className="absolute inset-0 grid grid-cols-6 gap-3 p-6 opacity-90">
      {Array.from({ length: 24 }, (_, i) => (
        <span
          key={i}
          style={{ animationDelay: `${(i % 6) * 70 + Math.floor(i / 6) * 120}ms` }}
          className={`animate-pop rounded-xl ${
            [3, 8, 14, 19].includes(i)
              ? 'bg-brand-accent'
              : [5, 10, 16].includes(i)
                ? 'bg-brand'
                : 'bg-surface/70'
          }`}
        />
      ))}
    </div>
    <span className="relative grid size-28 place-items-center rounded-[2rem] bg-surface font-display text-6xl font-bold text-brand-ink shadow-[var(--shadow-pop)]">
      {name.charAt(0).toUpperCase()}
    </span>
  </div>
);

/** Share, call, WhatsApp, Instagram, email and directions, as big tappable tiles. */
const ActionRow = ({ profile }: { profile: PublicProfile['profile'] }) => {
  const { tenant } = useTenant();
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: tenant.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The visitor closed the share sheet.
    }
  };
  const directions = mapLink(profile);
  const actions = [
    {
      key: 'share',
      label: copied ? 'Copied' : 'Share',
      icon: copied ? <Check className="size-5" /> : <Share2 className="size-5" />,
      onClick: () => void share(),
      tone: 'bg-panel text-ink hover:bg-surface-muted',
    },
    profile.phone && {
      key: 'call',
      label: 'Call',
      icon: <Phone className="size-5" />,
      href: `tel:${profile.phone}`,
      tone: 'bg-brand text-on-brand hover:bg-brand-strong',
    },
    profile.whatsapp && {
      key: 'whatsapp',
      label: 'WhatsApp',
      icon: <WhatsAppGlyph className="size-5" />,
      href: whatsappLink(profile.whatsapp),
      tone: 'bg-brand-accent text-on-accent hover:brightness-95',
    },
    profile.instagram && {
      key: 'instagram',
      label: 'Instagram',
      icon: <InstagramGlyph className="size-5" />,
      href: instagramLink(profile.instagram),
      tone: 'bg-surface text-ink ring-1 ring-line hover:ring-brand',
    },
    profile.email && {
      key: 'email',
      label: 'Email',
      icon: <Mail className="size-5" />,
      href: `mailto:${profile.email}`,
      tone: 'bg-surface text-ink ring-1 ring-line hover:ring-brand',
    },
    directions && {
      key: 'map',
      label: 'Directions',
      icon: <Navigation className="size-5" />,
      href: directions,
      tone: 'bg-surface text-ink ring-1 ring-line hover:ring-brand',
    },
  ].filter(Boolean) as {
    key: string;
    label: string;
    icon: React.ReactNode;
    href?: string;
    onClick?: () => void;
    tone: string;
  }[];

  return (
    <ul className="mt-4 grid grid-cols-6 gap-1">
      {actions.map((a, i) => {
        const inner = (
          <>
            <span
              className={`grid size-11 place-items-center rounded-2xl sm:size-12 transition group-hover:-translate-y-0.5 group-active:scale-95 ${a.tone}`}
            >
              {a.icon}
            </span>
            <span className="max-w-full truncate text-[11px] font-medium text-ink-muted sm:text-xs">
              {a.label}
            </span>
          </>
        );
        return (
          <li key={a.key} className="animate-rise" style={{ animationDelay: `${300 + i * 60}ms` }}>
            {a.href ? (
              <a
                href={a.href}
                target={a.href.startsWith('http') ? '_blank' : undefined}
                rel="noreferrer"
                className="group flex w-full flex-col items-center gap-1.5"
              >
                {inner}
              </a>
            ) : (
              <button
                type="button"
                onClick={a.onClick}
                className="group flex w-full flex-col items-center gap-1.5"
              >
                {inner}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/** The soonest free time across the first few treatments, so the hero can say "Next free today at 3pm". */
const useSoonest = (services: Service[] | undefined) => {
  const { api } = useTenant();
  const ids = (services ?? []).slice(0, 4).map((s) => s.id);
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['availability', 'next', id],
      queryFn: () => api.availabilityDays(id),
      staleTime: 60_000,
    })),
  });
  const times = results
    .map((r) => r.data?.nextFree?.startsAt)
    .filter((t): t is string => Boolean(t))
    .sort();
  return times[0] ?? null;
};
