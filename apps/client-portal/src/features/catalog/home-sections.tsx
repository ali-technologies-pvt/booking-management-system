import { Link } from 'react-router';
import { mediaUrl } from '../../lib/config';
import {
  ArrowRight,
  BellRing,
  CalendarCheck,
  CreditCard,
  Download,
  MapPin,
  Navigation,
  RefreshCcw,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  branchAddressLine,
  branchMapLink,
  type PublicProfile,
  type Service,
} from '@platform/contracts';
import { useInstallApp } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { WhatsAppGlyph } from './brand-icons';
import { Reveal } from './engage';
import { clock, weekdayName } from './format';
import { mapEmbed, mapLink, nowAt, whatsappLink } from './profile-links';

/** A slow, endless ribbon of what makes booking here easy. Stops for people who prefer less motion. */
export const PromiseTape = ({ data }: { data: PublicProfile | undefined }) => {
  const { tenant } = useTenant();
  const hours = data?.cancellationHours ?? 24;
  const items = [
    'Instant confirmation',
    hours > 0 ? `Free changes up to ${hours}h before` : 'Change your visit online',
    tenant.onlinePayments ? 'Pay online or at the clinic' : 'Pay at the clinic',
    'Reminder before your visit',
    ...(data?.profile.highlights ?? []),
  ];
  const run = [...items, ...items];
  return (
    <div className="-mx-4 overflow-hidden bg-brand py-4 text-on-brand sm:-mx-8 xl:-mx-16">
      <ul className="flex w-max animate-[tape_38s_linear_infinite] motion-reduce:animate-none">
        {run.map((text, i) => (
          <li
            key={`${text}-${i}`}
            aria-hidden={i >= items.length}
            className="flex shrink-0 items-center gap-3 pr-10 font-display text-[15px] font-semibold whitespace-nowrap"
          >
            <Sparkles className="size-4 opacity-70" /> {text}
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Four bold tiles that answer "why book online here?" with the business's real settings. */
export const WhyBook = ({ data }: { data: PublicProfile | undefined }) => {
  const { tenant } = useTenant();
  const hours = data?.cancellationHours ?? 24;
  const tiles = [
    {
      icon: Zap,
      title: 'Booked in a minute',
      body: 'Pick a treatment and a time. You get a confirmation straight away.',
      tone: 'bg-panel text-ink',
      iconTone: 'bg-brand-accent text-on-accent',
    },
    {
      icon: RefreshCcw,
      title: hours > 0 ? `Free changes up to ${hours}h` : 'Change it online',
      body: 'Move or cancel your visit yourself from your booking link.',
      tone: 'bg-brand text-on-brand',
      iconTone: 'bg-white text-brand',
    },
    {
      icon: CreditCard,
      title: tenant.onlinePayments ? 'Pay your way' : 'Pay on the day',
      body: tenant.onlinePayments
        ? 'Pay securely online now, or at the clinic when you arrive.'
        : 'No card needed to book. Pay at the clinic when you visit.',
      tone: 'bg-brand-accent text-on-accent',
      iconTone: 'bg-surface text-ink',
    },
    {
      icon: BellRing,
      title: 'We remind you',
      body: 'A reminder reaches you before your visit, so nothing slips.',
      tone: 'bg-surface text-ink ring-1 ring-line',
      iconTone: 'bg-brand text-on-brand',
    },
  ];
  return (
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(({ icon: Icon, title, body, tone, iconTone }, i) => (
        <Reveal
          key={title}
          delay={i * 80}
          className={`flex flex-col rounded-[var(--radius-panel)] p-5 transition hover:-translate-y-1 sm:p-6 ${tone}`}
        >
          <span className={`grid size-11 place-items-center rounded-2xl ${iconTone}`}>
            <Icon className="size-5" />
          </span>
          <h3 className="mt-5 font-display text-lg leading-tight font-bold sm:text-xl">{title}</h3>
          <p className="mt-1.5 text-sm opacity-85">{body}</p>
        </Reveal>
      ))}
    </section>
  );
};

const tones = ['bg-panel text-ink', 'bg-brand text-on-brand', 'bg-brand-accent text-on-accent'];

const initial = (name: string) =>
  name
    .replace(/^(dr\.?|mr\.?|ms\.?|mrs\.?)\s+/i, '')
    .charAt(0)
    .toUpperCase();

/** The team as a swipeable row; each card lists what that person does, one tap from booking with them. */
export const TeamSection = ({
  team,
  services,
}: {
  team: PublicProfile['team'];
  services: Service[];
}) => {
  if (team.length === 0) return null;
  return (
    <section id="team" className="flex scroll-mt-24 flex-col gap-5">
      <Reveal className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold text-ink">Meet the team</h2>
          <p className="mt-1 text-ink-muted">Choose who you would like to see.</p>
        </div>
      </Reveal>
      <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:-mx-8 sm:px-8 lg:mx-0 lg:grid lg:grid-cols-3 lg:px-0 2xl:grid-cols-4">
        {team.map((person, i) => {
          const theirs = services.filter((s) => s.staffIds.includes(person.id));
          const first = person.displayName
            .replace(/^(dr\.?|mr\.?|ms\.?|mrs\.?)\s+/i, '')
            .split(' ')[0];
          return (
            <Reveal
              as="li"
              key={person.id}
              delay={i * 90}
              className="flex w-[82%] shrink-0 snap-start flex-col overflow-hidden rounded-[var(--radius-panel)] bg-surface ring-1 ring-line sm:w-[46%] lg:w-auto"
            >
              <div className={`relative flex h-36 items-end p-5 ${tones[i % 3]}`}>
                <span
                  aria-hidden
                  className="absolute -right-3 -top-8 font-display text-[9rem] leading-none font-bold opacity-15"
                >
                  {initial(person.displayName)}
                </span>
                {person.photo ? (
                  <img
                    src={mediaUrl(person.photo)}
                    alt={person.displayName}
                    loading="lazy"
                    className="relative size-20 rounded-2xl object-cover ring-4 ring-white shadow-[var(--shadow-lift)]"
                  />
                ) : (
                  <span className="relative grid size-16 place-items-center rounded-2xl bg-white font-display text-2xl font-bold text-navy shadow-[var(--shadow-lift)]">
                    {initial(person.displayName)}
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col p-5">
                <p className="font-display text-xl font-semibold text-ink">{person.displayName}</p>
                {person.title ? (
                  <p className="text-sm font-semibold text-brand-ink">{person.title}</p>
                ) : null}
                {person.bio ? (
                  <p className="mt-2 line-clamp-3 text-sm text-ink-muted">{person.bio}</p>
                ) : null}
                {theirs.length ? (
                  <div className="mt-auto pt-4">
                    <p className="mb-2 text-xs font-semibold text-ink-faint">Book with {first}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {theirs.slice(0, 4).map((s) => (
                        <Link
                          key={s.id}
                          to={
                            s.packages.filter((p) => p.active).length > 1
                              ? `/services/${s.id}`
                              : `/book/${s.id}?staff=${person.id}`
                          }
                          className="rounded-full bg-brand-soft px-3 py-1.5 text-[13px] font-semibold text-brand-ink transition hover:bg-brand hover:text-on-brand"
                        >
                          {s.name}
                        </Link>
                      ))}
                      {theirs.length > 4 ? (
                        <a
                          href="#treatments"
                          className="rounded-full px-2 py-1.5 text-[13px] font-semibold text-ink-faint hover:text-ink"
                        >
                          +{theirs.length - 4} more
                        </a>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            </Reveal>
          );
        })}
      </ul>
    </section>
  );
};

const DAY_START = 6 * 60;
const DAY_END = 22 * 60;
const pct = (min: number) =>
  `${(Math.min(Math.max(min - DAY_START, 0), DAY_END - DAY_START) / (DAY_END - DAY_START)) * 100}%`;

/** Opening hours drawn as a week of bars, with a live marker for right now. Plus a map and directions. */
export const HoursAndVisit = ({ data }: { data: PublicProfile }) => {
  const { tenant, branch } = useTenant();
  // With several locations, this shows the one being booked; the main page's hours otherwise.
  const hours = branch?.openingHours.length ? branch.openingHours : data.hours;
  const address = branch ? branchAddressLine(branch) || null : data.profile.address;
  const profile = { ...data.profile, address };
  const now = nowAt(tenant.timezone);
  const directions = branch ? branchMapLink(branch) : mapLink(data.profile);
  if (!hours.length && !profile.address) return null;

  return (
    <section
      id="visit"
      className="grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
    >
      {hours.length ? (
        <Reveal className="rounded-[var(--radius-panel)] bg-surface p-5 ring-1 ring-line sm:p-7">
          <h2 className="text-2xl font-bold text-ink">Opening hours</h2>
          <div className="mt-1 mb-5 flex justify-between pl-14 text-[11px] font-medium text-ink-faint sm:pl-16">
            <span>{clock(DAY_START, tenant.country)}</span>
            <span>{clock(14 * 60, tenant.country)}</span>
            <span>{clock(DAY_END, tenant.country)}</span>
          </div>
          <ul className="flex flex-col gap-2.5">
            {[1, 2, 3, 4, 5, 6, 0].map((day, i) => {
              const h = hours.find((x) => x.weekday === day);
              const today = day === now.weekday;
              return (
                <li key={day} className="flex items-center gap-3">
                  <span
                    className={`w-11 shrink-0 text-sm sm:w-13 ${today ? 'font-bold text-brand-ink' : 'font-medium text-ink-muted'}`}
                  >
                    {weekdayName(day).slice(0, 3)}
                  </span>
                  <span className="relative h-9 flex-1 overflow-hidden rounded-xl bg-surface-muted">
                    {h ? (
                      <span
                        style={{
                          left: pct(h.startMin),
                          width: `calc(${pct(h.endMin)} - ${pct(h.startMin)})`,
                          animationDelay: `${i * 70}ms`,
                        }}
                        className={`absolute inset-y-0 flex origin-left animate-grow-x items-center justify-center rounded-xl px-2 text-xs font-semibold whitespace-nowrap ${
                          today ? 'bg-brand text-on-brand' : 'bg-brand-tint text-brand-ink'
                        }`}
                      >
                        <span className="truncate">
                          {clock(h.startMin, tenant.country)} to {clock(h.endMin, tenant.country)}
                        </span>
                      </span>
                    ) : (
                      <span className="absolute inset-0 grid place-items-center text-xs font-medium text-ink-faint">
                        Closed
                      </span>
                    )}
                    {today && now.minute > DAY_START && now.minute < DAY_END ? (
                      <span
                        style={{ left: pct(now.minute) }}
                        className="absolute inset-y-0 w-0.5 bg-brand-accent"
                        title="Now"
                      >
                        <span className="absolute -top-0.5 -left-[3px] size-2 rounded-full bg-brand-accent" />
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </Reveal>
      ) : null}

      <Reveal
        delay={100}
        className="flex flex-col overflow-hidden rounded-[var(--radius-panel)] bg-panel text-ink"
      >
        {profile.address ? (
          <iframe
            title={`Map of ${tenant.name}`}
            src={mapEmbed(profile.address)}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="h-52 w-full border-0 grayscale-[0.2] sm:h-60"
          />
        ) : null}
        <div className="flex flex-1 flex-col p-5 sm:p-7">
          <h2 className="text-2xl font-bold">{branch ? `Visit ${branch.name}` : 'Visit us'}</h2>
          {profile.address ? (
            <p className="mt-2 flex gap-2 text-[15px] text-ink-muted">
              <MapPin className="mt-0.5 size-4 shrink-0 text-brand" /> {profile.address}
            </p>
          ) : null}
          <div className="mt-auto flex flex-wrap gap-2 pt-6">
            {directions ? (
              <a
                href={directions}
                target="_blank"
                rel="noreferrer"
                className="flex h-11 items-center gap-2 rounded-xl bg-surface px-4 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-brand-accent hover:text-on-accent hover:ring-transparent"
              >
                <Navigation className="size-4" /> Get directions
              </a>
            ) : null}
            <a
              href="#treatments"
              className="flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-on-brand transition hover:bg-brand-strong"
            >
              <CalendarCheck className="size-4" /> Book a visit
            </a>
          </div>
        </div>
      </Reveal>
    </section>
  );
};

/** A nudge to keep the business one tap away on the phone's home screen. */
export const InstallCard = () => {
  const { tenant } = useTenant();
  const { available, ios, install } = useInstallApp();
  if (!available) return null;
  return (
    <Reveal className="flex flex-col gap-5 rounded-[var(--radius-panel)] bg-brand-accent p-6 text-on-accent sm:flex-row sm:items-center sm:p-8">
      <span className="grid size-16 shrink-0 place-items-center rounded-3xl bg-surface text-brand-ink shadow-[var(--shadow-card)]">
        <Smartphone className="size-7" />
      </span>
      <div className="flex-1">
        <h2 className="text-2xl font-bold">Keep {tenant.name} on your phone</h2>
        <p className="mt-1 text-[15px] opacity-80">
          {ios
            ? 'Tap Share, then "Add to Home Screen". Rebook in two taps next time.'
            : 'Add it to your home screen and rebook in two taps next time.'}
        </p>
      </div>
      {!ios ? (
        <button
          type="button"
          onClick={() => void install()}
          className="flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 font-semibold text-on-brand transition hover:bg-brand-strong"
        >
          <Download className="size-4" /> Add to home screen
        </button>
      ) : null}
    </Reveal>
  );
};

/**
 * Appears once the hero's Book button scrolls away and hides again near the end of the page,
 * so it never sits on top of the map or install card. Wide screens get a compact pill in the
 * corner; phones already have Book in the tab bar, so they only get a round WhatsApp button.
 */
export const StickyBookBar = ({
  show,
  data,
  onBook,
}: {
  show: boolean;
  data: PublicProfile | undefined;
  onBook: () => void;
}) => {
  const { tenant } = useTenant();
  const whatsapp = data?.profile.whatsapp;
  const chat = whatsapp
    ? whatsappLink(whatsapp, `Hi ${tenant.name}, I would like to ask about a booking.`)
    : null;
  const motion = `transition-all duration-500 ease-[var(--ease-out-quint)] ${
    show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0'
  }`;
  return (
    <>
      {chat ? (
        <a
          href={chat}
          target="_blank"
          rel="noreferrer"
          aria-hidden={!show}
          tabIndex={show ? 0 : -1}
          aria-label="Chat on WhatsApp"
          className={`fixed right-4 bottom-[calc(var(--nav-h)+1rem)] z-20 grid size-14 place-items-center rounded-full bg-brand-accent text-on-accent shadow-[var(--shadow-pop)] lg:hidden ${motion}`}
        >
          <WhatsAppGlyph className="size-6" />
        </a>
      ) : null}
      <div
        aria-hidden={!show}
        className={`fixed right-6 bottom-6 z-20 hidden items-center gap-2 rounded-2xl bg-surface p-2 ring-1 ring-line shadow-[var(--shadow-pop)] lg:flex ${motion}`}
      >
        {chat ? (
          <a
            href={chat}
            target="_blank"
            rel="noreferrer"
            tabIndex={show ? 0 : -1}
            aria-label="Chat on WhatsApp"
            className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-accent text-on-accent transition hover:opacity-90"
          >
            <WhatsAppGlyph className="size-5" />
          </a>
        ) : null}
        <button
          type="button"
          onClick={onBook}
          tabIndex={show ? 0 : -1}
          className="group flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 font-semibold text-on-brand transition hover:bg-brand-strong"
        >
          Book now
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
        </button>
      </div>
    </>
  );
};
