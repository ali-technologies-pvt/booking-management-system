import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  ArrowRight,
  BadgeCheck,
  Clock,
  CreditCard,
  Globe,
  AtSign,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  fromPrice,
  type PublicProfile,
  type PublicTenant,
  type Service,
} from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { CalendarArt, Card, EmptyState, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { mediaUrl } from '../../lib/config';
import { clock, durationRange, weekdayName } from './format';

export { formatDuration } from './format';

const groupByCategory = (services: Service[]) => {
  const groups = new Map<string, Service[]>();
  for (const service of services) {
    const key = service.category ?? 'Treatments';
    groups.set(key, [...(groups.get(key) ?? []), service]);
  }
  return [...groups.entries()];
};

const anchor = (category: string) => `c-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/** Weekday and minute of the day right now in the business's timezone. */
const nowAt = (timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { weekday, minute: Number(get('hour')) * 60 + Number(get('minute')) };
};

const openStatus = (hours: PublicProfile['hours'], tenant: PublicTenant) => {
  if (hours.length === 0) return null;
  const now = nowAt(tenant.timezone);
  const today = hours.find((h) => h.weekday === now.weekday);
  if (today && now.minute >= today.startMin && now.minute < today.endMin) {
    return { open: true, text: `Open now, until ${clock(today.endMin, tenant.country)}` };
  }
  if (today && now.minute < today.startMin) {
    return { open: false, text: `Opens today at ${clock(today.startMin, tenant.country)}` };
  }
  for (let i = 1; i <= 7; i += 1) {
    const next = hours.find((h) => h.weekday === (now.weekday + i) % 7);
    if (next) {
      const day = i === 1 ? 'tomorrow' : weekdayName(next.weekday);
      return { open: false, text: `Opens ${day} at ${clock(next.startMin, tenant.country)}` };
    }
  }
  return null;
};

const whatsappLink = (number: string) => `https://wa.me/${number.replace(/[^0-9]/g, '')}`;
const instagramLink = (handle: string) =>
  handle.startsWith('http') ? handle : `https://instagram.com/${handle.replace(/^@/, '')}`;

/** The business's public profile: who they are, what they offer, and how to book or visit. */
export const HomePage = () => {
  const { api, tenant } = useTenant();
  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile, staleTime: 60_000 });
  const groups = services.data ? groupByCategory(services.data) : [];
  const info = profile.data?.profile;
  const cover = profile.data?.gallery[0];
  const status = profile.data ? openStatus(profile.data.hours, tenant) : null;

  const promises = [
    { icon: Zap, text: 'Book in under a minute' },
    { icon: BadgeCheck, text: 'Instant confirmation' },
    {
      icon: CreditCard,
      text: tenant.onlinePayments ? 'Pay online or at the clinic' : 'Pay at the clinic',
    },
  ];

  return (
    <div className="flex flex-col gap-14">
      <section className="overflow-hidden rounded-[var(--radius-panel)] bg-brand-strong text-white">
        <div className={cover ? 'grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]' : ''}>
          {cover ? (
            <div className="relative aspect-[16/10] lg:order-2 lg:aspect-auto lg:min-h-[420px]">
              <img
                src={mediaUrl(cover.path)}
                alt={cover.alt ?? tenant.name}
                className="absolute inset-0 size-full animate-fade object-cover"
              />
            </div>
          ) : null}
          <div className="flex flex-col justify-center px-6 pt-10 pb-8 sm:px-10 sm:pt-14">
            {status ? (
              <span
                className={`mb-5 flex w-fit items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${
                  status.open ? 'bg-white text-navy' : 'bg-white/15 text-white'
                }`}
              >
                <span
                  className={`size-2 rounded-full ${status.open ? 'animate-pulse bg-[#1f9d55]' : 'bg-sky'}`}
                />
                {status.text}
              </span>
            ) : null}
            <h1 className="max-w-2xl text-[2.5rem] leading-[1] font-bold sm:text-[3.5rem]">
              {tenant.name}
            </h1>
            <p className="mt-4 max-w-lg text-[17px] text-white/85">
              {info?.headline ??
                tenant.branding.tagline ??
                'Pick a treatment and a time that suits you.'}
            </p>
            {info?.highlights.length ? (
              <ul className="mt-5 flex flex-wrap gap-2">
                {info.highlights.map((h) => (
                  <li
                    key={h}
                    className="flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-sm font-medium"
                  >
                    <Sparkles className="size-3.5 text-brand-accent" /> {h}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="#treatments"
                className="flex h-12 items-center gap-2 rounded-xl bg-white px-5 font-semibold text-navy transition hover:bg-sky"
              >
                Book now <ArrowRight className="size-4" />
              </a>
              {info?.whatsapp ? (
                <a
                  href={whatsappLink(info.whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-12 items-center gap-2 rounded-xl bg-white/12 px-5 font-semibold transition hover:bg-white/20"
                >
                  <MessageCircle className="size-4" /> WhatsApp
                </a>
              ) : info?.phone ? (
                <a
                  href={`tel:${info.phone}`}
                  className="flex h-12 items-center gap-2 rounded-xl bg-white/12 px-5 font-semibold transition hover:bg-white/20"
                >
                  <Phone className="size-4" /> Call
                </a>
              ) : null}
            </div>
          </div>
        </div>
        <ul className="grid gap-px bg-white/15 sm:grid-cols-3">
          {promises.map(({ icon: Icon, text }) => (
            <li
              key={text}
              className="flex items-center gap-3 bg-brand-strong px-6 py-4 text-sm font-medium sm:px-10"
            >
              <Icon className="size-4 shrink-0 text-brand-accent" /> {text}
            </li>
          ))}
        </ul>
      </section>

      <div id="treatments" className="flex scroll-mt-24 flex-col gap-8">
        {services.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-72" />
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
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-3xl font-bold text-ink">Treatments</h2>
              <p className="text-sm text-ink-muted">{services.data.length} to choose from</p>
            </div>
            {groups.length > 1 ? (
              <nav
                aria-label="Treatment types"
                className="sticky top-16 z-[5] -mx-4 -my-4 flex gap-2 overflow-x-auto bg-canvas px-4 py-3 sm:-mx-6 sm:px-6"
              >
                {groups.map(([category, items]) => (
                  <a
                    key={category}
                    href={`#${anchor(category)}`}
                    className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ink-faint"
                  >
                    {category}
                    <span className="num text-xs text-ink-faint">{items.length}</span>
                  </a>
                ))}
              </nav>
            ) : null}

            {groups.map(([category, items]) => (
              <section
                key={category}
                id={anchor(category)}
                className="flex scroll-mt-32 flex-col gap-4"
              >
                {groups.length > 1 ? (
                  <h3 className="text-xl font-bold text-ink">{category}</h3>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((service) => (
                    <ServiceCard key={service.id} service={service} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>

      {profile.data ? <ProfileSections data={profile.data} /> : null}
    </div>
  );
};

const ServiceCard = ({ service }: { service: Service }) => {
  const image = service.images[0];
  const packages = service.packages.filter((p) => p.active).length;
  return (
    <Link to={`/services/${service.id}`} className="group">
      <Card className="flex h-full flex-col overflow-hidden transition-[border-color,box-shadow,transform] group-hover:-translate-y-0.5 group-hover:border-brand group-hover:shadow-[var(--shadow-lift)]">
        {image ? (
          <div className="aspect-[16/10] overflow-hidden bg-surface-muted">
            <img
              src={mediaUrl(image.path)}
              alt={image.alt ?? service.name}
              loading="lazy"
              className="size-full object-cover transition duration-700 group-hover:scale-[1.04]"
            />
          </div>
        ) : (
          <div className="flex aspect-[16/10] items-end bg-navy p-5">
            <p className="font-display text-2xl leading-tight font-semibold text-white">
              {service.name}
            </p>
          </div>
        )}
        <div className="flex flex-1 flex-col p-5">
          <h4 className="font-display text-xl font-semibold text-ink">{service.name}</h4>
          <p className="mt-1.5 line-clamp-2 flex-1 text-sm text-ink-muted">
            {service.description ?? ' '}
          </p>
          <div className="mt-4 flex items-center gap-3 text-sm text-ink-faint">
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5" /> {durationRange(service)}
            </span>
            {packages > 1 ? (
              <span className="flex items-center gap-1.5 text-brand-ink">
                <Layers className="size-3.5" /> {packages} options
              </span>
            ) : null}
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
            <p className="num text-2xl font-bold text-ink">
              {packages ? (
                <span className="mr-1 text-sm font-medium text-ink-faint">from</span>
              ) : null}
              {formatMoney(fromPrice(service), service.currency)}
            </p>
            <span className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors group-hover:bg-brand-strong">
              Book
            </span>
          </div>
        </div>
      </Card>
    </Link>
  );
};

const ProfileSections = ({ data }: { data: PublicProfile }) => {
  const { tenant } = useTenant();
  const { profile, gallery, team, hours } = data;
  const today = nowAt(tenant.timezone).weekday;
  const photos = gallery.slice(1, 7);
  const contacts = [
    profile.phone && { icon: Phone, label: profile.phone, href: `tel:${profile.phone}` },
    profile.whatsapp && {
      icon: MessageCircle,
      label: 'WhatsApp us',
      href: whatsappLink(profile.whatsapp),
    },
    profile.email && { icon: Mail, label: profile.email, href: `mailto:${profile.email}` },
    profile.instagram && {
      icon: AtSign,
      label: profile.instagram,
      href: instagramLink(profile.instagram),
    },
    profile.website && {
      icon: Globe,
      label: profile.website.replace(/^https?:\/\//, ''),
      href: profile.website,
    },
  ].filter(Boolean) as { icon: typeof Phone; label: string; href: string }[];

  return (
    <>
      {profile.about ? (
        <section className="grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <h2 className="text-3xl font-bold text-ink">About {tenant.name}</h2>
          <p className="whitespace-pre-line text-[17px] leading-relaxed text-ink-muted">
            {profile.about}
          </p>
        </section>
      ) : null}

      {photos.length ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-3xl font-bold text-ink">Inside the clinic</h2>
          <div className="grid auto-rows-[160px] grid-cols-2 gap-3 sm:auto-rows-[200px] sm:grid-cols-4">
            {photos.map((photo, i) => (
              <div
                key={photo.id}
                className={`overflow-hidden rounded-[var(--radius-card)] bg-surface-muted ${
                  i === 0 ? 'col-span-2 row-span-2' : ''
                }`}
              >
                <img
                  src={mediaUrl(photo.path)}
                  alt={photo.alt ?? ''}
                  loading="lazy"
                  className="size-full object-cover transition duration-700 hover:scale-[1.04]"
                />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {team.length ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-3xl font-bold text-ink">Meet the team</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((person, i) => (
              <Card key={person.id} className="flex gap-4 p-5">
                <span
                  className={`grid size-14 shrink-0 place-items-center rounded-2xl font-display text-xl font-bold ${
                    ['bg-navy text-white', 'bg-brand text-white', 'bg-sky text-navy'][i % 3]
                  }`}
                >
                  {person.displayName
                    .replace(/^(dr\.?|mr\.?|ms\.?|mrs\.?)\s+/i, '')
                    .charAt(0)
                    .toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="font-display text-lg font-semibold text-ink">
                    {person.displayName}
                  </p>
                  {person.title ? (
                    <p className="text-sm font-medium text-brand-ink">{person.title}</p>
                  ) : null}
                  {person.bio ? (
                    <p className="mt-2 line-clamp-3 text-sm text-ink-muted">{person.bio}</p>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {hours.length || profile.address || contacts.length ? (
        <section className="grid gap-4 lg:grid-cols-2">
          {hours.length ? (
            <Card className="p-6">
              <h2 className="mb-4 text-2xl font-bold text-ink">Opening hours</h2>
              <dl className="flex flex-col">
                {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                  const h = hours.find((x) => x.weekday === day);
                  const isToday = day === today;
                  return (
                    <div
                      key={day}
                      className={`flex justify-between gap-3 rounded-lg px-3 py-2 text-[15px] ${
                        isToday ? 'bg-brand-soft font-semibold text-brand-ink' : 'text-ink'
                      }`}
                    >
                      <dt>{weekdayName(day)}</dt>
                      <dd className={`num ${h ? '' : 'text-ink-faint'}`}>
                        {h
                          ? `${clock(h.startMin, tenant.country)} to ${clock(h.endMin, tenant.country)}`
                          : 'Closed'}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </Card>
          ) : null}
          <div className="flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-navy p-6 text-white">
            <h2 className="text-2xl font-bold">Visit us</h2>
            {profile.address ? (
              <p className="mt-3 flex gap-2 text-[15px] text-white/85">
                <MapPin className="mt-0.5 size-4 shrink-0 text-sky" /> {profile.address}
              </p>
            ) : null}
            {profile.mapUrl ? (
              <a
                href={profile.mapUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-4 flex h-11 w-fit items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-navy transition hover:bg-sky"
              >
                <MapPin className="size-4" /> Get directions
              </a>
            ) : null}
            {contacts.length ? (
              <ul className="mt-6 flex flex-col gap-1 border-t border-white/15 pt-4">
                {contacts.map(({ icon: Icon, label, href }) => (
                  <li key={href}>
                    <a
                      href={href}
                      target={href.startsWith('http') ? '_blank' : undefined}
                      rel="noreferrer"
                      className="flex items-center gap-3 rounded-lg px-2 py-2 text-[15px] transition hover:bg-white/10"
                    >
                      <Icon className="size-4 text-sky" />
                      <span className="truncate">{label}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
            <a
              href="#treatments"
              className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl bg-brand font-semibold transition hover:bg-brand-strong"
            >
              Book an appointment <ArrowRight className="size-4" />
            </a>
          </div>
        </section>
      ) : null}
    </>
  );
};
