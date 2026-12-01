import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Mail,
  MessageCircle,
  MessageSquareText,
  Printer,
  Sparkles,
} from 'lucide-react';
import type { IntegrationStatus, NotificationOverview } from '@platform/contracts';
import { ApiRequestError, dialCode, toE164 } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  Dialog,
  Field,
  Input,
  Notice,
  PageHeader,
  Skeleton,
  Textarea,
} from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { AdvancedChannels } from './messaging-card';

/** What we need from the business, in plain words. Shared by the card, the form and the printout. */
export const setupChecklist: { title: string; body: string }[] = [
  {
    title: 'The WhatsApp number clients will get messages from',
    body: 'A mobile or landline number you own. If it is on the WhatsApp or WhatsApp Business app today, we will move it (the app chats on that phone are not kept), so many clinics use a new number.',
  },
  {
    title: 'Access to your Facebook (Meta) Business account',
    body: 'If you have one, add us as a partner when we send the request. If not, we create it with you in 10 minutes on a call.',
  },
  {
    title: 'Business documents for Meta verification',
    body: 'One of: business registration, NTN or tax certificate, utility bill or bank statement with the business name and address. Meta checks these within 1 to 5 working days.',
  },
  {
    title: 'The name clients will see, and your logo',
    body: 'Usually your clinic name, for example "Lumière Skin Clinic". A square logo at least 640 by 640 pixels.',
  },
  {
    title: 'Languages for your messages',
    body: 'English, Urdu or Roman Urdu. We write and submit the message wording to Meta for approval.',
  },
  {
    title: 'SMS sender (optional)',
    body: 'For clients not on WhatsApp. In the UK and Pakistan this can be your name (up to 11 letters); in the USA it is a number we register for you.',
  },
  {
    title: 'Someone we can call',
    body: 'A name and mobile number for the 10-minute call where you approve the Meta request on your phone.',
  },
];

type Lang = 'en' | 'ur' | 'roman_ur';

type ChannelState = 'live' | 'working' | 'requested' | 'off' | 'attention';

const channelState = (
  integration: IntegrationStatus,
  overview: NotificationOverview,
  requested = true,
): ChannelState => {
  if (integration.connected && integration.status === 'failed') return 'attention';
  if (integration.connected && overview.setup?.status !== 'in_progress') return 'live';
  if (!requested) return 'off';
  if (overview.setup?.status === 'in_progress') return 'working';
  if (overview.setup?.status === 'requested') return 'requested';
  return 'off';
};

const stateBadge: Record<ChannelState, ReactNode> = {
  live: <Badge tone="good">Live</Badge>,
  working: <Badge tone="brand">Being set up</Badge>,
  requested: <Badge tone="warn">Requested</Badge>,
  off: <Badge>Not set up</Badge>,
  attention: <Badge tone="bad">Needs attention</Badge>,
};

const ChannelLine = ({
  icon,
  title,
  note,
  badge,
}: {
  icon: ReactNode;
  title: string;
  note: string;
  badge: ReactNode;
}) => (
  <li className="flex items-center gap-3 py-3">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
      {icon}
    </span>
    <div className="min-w-0 flex-1">
      <p className="font-semibold text-ink">{title}</p>
      <p className="truncate text-sm text-ink-muted">{note}</p>
    </div>
    {badge}
  </li>
);

/** The business's own heads-up email when a client books or cancels online. */
const TeamEmailToggle = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const on = business.booking.emailNewBookings !== false;
  const save = useMutation({
    mutationFn: (next: boolean) => api.updateBookingRules({ emailNewBookings: next }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['business'] }),
  });
  const checked = save.isPending ? Boolean(save.variables) : on;
  return (
    <label className="mt-3 flex items-start gap-3 rounded-xl bg-surface-muted p-3 text-sm text-ink">
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-[var(--brand)]"
        checked={checked}
        disabled={save.isPending}
        onChange={(e) => save.mutate(e.target.checked)}
      />
      <span>
        <span className="block font-semibold">Email me when clients book or cancel online</span>
        <span className="block text-ink-muted">
          Sent to the email on your profile, or the owner’s sign-in email.
        </span>
      </span>
    </label>
  );
};

const dateOf = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Client messages: email always on, and WhatsApp and SMS that we set up for the business. */
export const MessagingCard = () => {
  const { api } = useSignedIn();
  const overview = useQuery({ queryKey: ['notification-setup'], queryFn: api.notificationSetup });
  const [asking, setAsking] = useState(false);
  const [advanced, setAdvanced] = useState(false);

  if (!overview.data) {
    return (
      <Card className="p-6">
        <Skeleton className="h-48" />
      </Card>
    );
  }
  const data = overview.data;
  const setup = data.setup;
  const whatsapp = channelState(data.whatsapp, data);
  const sms = channelState(data.sms, data, data.setup?.details.wantsSms !== false);
  const allLive = whatsapp === 'live';

  return (
    <Card className="overflow-hidden">
      <div className="p-6">
        <h2 className="font-semibold text-ink">Client messages</h2>
        <p className="text-sm text-ink-muted">
          Confirmations when clients book, and reminders 24 hours and 2 hours before.
        </p>
        <ul className="mt-2 divide-y divide-line/70">
          <ChannelLine
            icon={<Mail className="size-5" />}
            title="Email"
            note="Every booking, with a calendar invite."
            badge={<Badge tone="good">On</Badge>}
          />
          <ChannelLine
            icon={<MessageCircle className="size-5" />}
            title="WhatsApp"
            note={data.whatsapp.summary ?? 'From your own business number.'}
            badge={stateBadge[whatsapp]}
          />
          <ChannelLine
            icon={<MessageSquareText className="size-5" />}
            title="SMS"
            note={data.sms.summary ?? 'For clients not on WhatsApp.'}
            badge={stateBadge[sms]}
          />
        </ul>
        <TeamEmailToggle />
      </div>

      {allLive ? null : (
        <div className="bg-brand-soft p-6 text-ink">
          {!setup ? (
            <>
              <p className="flex items-center gap-2 text-sm text-brand-ink">
                <Sparkles className="size-4" /> Done for you
              </p>
              <p className="mt-1 font-display text-xl font-semibold">
                We set up WhatsApp and SMS for you
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                No technical work on your side. Tell us a few details and we handle Meta, message
                approval and testing. Most clinics are live in 2 to 5 working days.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => setAsking(true)}>
                  Request setup
                </Button>
                <Link to="/settings/messaging-checklist">
                  <Button
                    variant="ghost"
                    className="text-ink hover:bg-surface"
                    icon={<ClipboardList className="size-4" />}
                  >
                    See what we need
                  </Button>
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2 text-sm text-brand-ink">
                <Clock className="size-4" />
                {setup.status === 'requested'
                  ? `Requested on ${dateOf(setup.requestedAt)}`
                  : `Being set up, updated ${dateOf(setup.updatedAt)}`}
              </p>
              <p className="mt-1 font-display text-xl font-semibold">
                {setup.status === 'requested'
                  ? 'We have your request'
                  : 'We are setting up your messages'}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                {setup.adminNote ??
                  `We will contact ${setup.details.contactName} on ${setup.details.contactPhone} to finish it together.`}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/settings/messaging-checklist">
                  <Button variant="primary" icon={<ClipboardList className="size-4" />}>
                    What we need from you
                  </Button>
                </Link>
                <Button
                  variant="ghost"
                  className="text-ink hover:bg-surface"
                  onClick={() => setAsking(true)}
                >
                  Update details
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="border-t border-line px-6 py-3">
        <button
          type="button"
          onClick={() => setAdvanced(!advanced)}
          aria-expanded={advanced}
          className="flex w-full items-center justify-between gap-2 py-1 text-left text-sm font-medium text-ink-muted hover:text-ink"
        >
          Advanced: I will connect my own accounts
          <ChevronDown className={`size-4 transition ${advanced ? 'rotate-180' : ''}`} />
        </button>
        {advanced ? <AdvancedChannels /> : null}
      </div>

      <Dialog open={asking} title="Request messaging setup" onClose={() => setAsking(false)}>
        {asking ? (
          <RequestForm current={setup?.details ?? null} onDone={() => setAsking(false)} />
        ) : null}
      </Dialog>
    </Card>
  );
};

const RequestForm = ({
  current,
  onDone,
}: {
  current: NonNullable<NotificationOverview['setup']>['details'] | null;
  onDone: () => void;
}) => {
  const { api, session } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const local = (e164: string | null | undefined) =>
    e164 ? e164.replace(dialCode[business.country], '').replace(/^\+/, '') : '';
  const [form, setForm] = useState({
    contactName: current?.contactName ?? session.user.name,
    contactPhone: local(current?.contactPhone),
    whatsappNumber: local(current?.whatsappNumber),
    numberOnWhatsappApp: current?.numberOnWhatsappApp ?? false,
    hasMetaBusiness: current?.hasMetaBusiness ?? false,
    displayName: current?.displayName ?? business.name,
    languages:
      current?.languages ?? ((business.country === 'PK' ? ['en', 'roman_ur'] : ['en']) as Lang[]),
    wantsSms: current?.wantsSms ?? true,
    smsSender: current?.smsSender ?? '',
    notes: current?.notes ?? '',
  });
  const send = useMutation({
    mutationFn: () =>
      api.requestNotificationSetup({
        contactName: form.contactName.trim(),
        contactPhone: toE164(form.contactPhone, business.country),
        whatsappNumber: form.whatsappNumber.trim()
          ? toE164(form.whatsappNumber, business.country)
          : null,
        numberOnWhatsappApp: form.numberOnWhatsappApp,
        hasMetaBusiness: form.hasMetaBusiness,
        displayName: form.displayName.trim(),
        languages: form.languages,
        wantsSms: form.wantsSms,
        smsSender: form.smsSender.trim() || null,
        notes: form.notes.trim() || null,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['notification-setup'], data);
      onDone();
    },
  });
  const error = send.error instanceof ApiRequestError ? send.error : null;
  const toggleLanguage = (code: Lang) =>
    setForm({
      ...form,
      languages: form.languages.includes(code)
        ? form.languages.filter((l) => l !== code)
        : [...form.languages, code],
    });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send.mutate();
  };
  const phoneInput = (
    key: 'contactPhone' | 'whatsappNumber',
    required: boolean,
    props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string },
  ) => (
    <div className="flex gap-2">
      <span className="grid place-items-center rounded-xl bg-surface-muted px-3 text-sm font-medium text-ink-muted">
        {dialCode[business.country]}
      </span>
      <Input
        {...props}
        required={required}
        type="tel"
        inputMode="tel"
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        A few details so we can do the setup for you. We will call to finish it together.
      </p>
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <Field label="Who should we call?" error={error?.fieldError('contactName')}>
        {(p) => (
          <Input
            {...p}
            required
            value={form.contactName}
            onChange={(e) => setForm({ ...form, contactName: e.target.value })}
          />
        )}
      </Field>
      <Field label="Their mobile number" error={error?.fieldError('contactPhone')}>
        {(p) => phoneInput('contactPhone', true, p)}
      </Field>
      <Field
        label="WhatsApp number for client messages"
        hint="Leave empty if you want us to suggest one."
        error={error?.fieldError('whatsappNumber')}
      >
        {(p) => phoneInput('whatsappNumber', false, p)}
      </Field>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--brand)]"
          checked={form.numberOnWhatsappApp}
          onChange={(e) => setForm({ ...form, numberOnWhatsappApp: e.target.checked })}
        />
        This number is on the WhatsApp or WhatsApp Business app today
      </label>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--brand)]"
          checked={form.hasMetaBusiness}
          onChange={(e) => setForm({ ...form, hasMetaBusiness: e.target.checked })}
        />
        We already have a Facebook (Meta) Business account
      </label>
      <Field
        label="Name clients will see"
        hint="Usually your clinic name."
        error={error?.fieldError('displayName')}
      >
        {(p) => (
          <Input
            {...p}
            required
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          />
        )}
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Message languages</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['en', 'English'],
              ['ur', 'Urdu'],
              ['roman_ur', 'Roman Urdu'],
            ] as const
          ).map(([code, label]) => {
            const on = form.languages.includes(code);
            return (
              <button
                key={code}
                type="button"
                aria-pressed={on}
                onClick={() => toggleLanguage(code)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold ring-1 transition ${
                  on ? 'bg-brand text-on-brand ring-brand' : 'bg-surface text-ink ring-line'
                }`}
              >
                {on ? <Check className="size-3.5" /> : null}
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--brand)]"
          checked={form.wantsSms}
          onChange={(e) => setForm({ ...form, wantsSms: e.target.checked })}
        />
        Also send SMS to clients who are not on WhatsApp
      </label>
      {form.wantsSms ? (
        <Field
          label="SMS sender name (optional)"
          hint="Up to 11 letters, e.g. LUMIERE. Not used in the USA."
          error={error?.fieldError('smsSender')}
        >
          {(p) => (
            <Input
              {...p}
              maxLength={11}
              value={form.smsSender}
              onChange={(e) => setForm({ ...form, smsSender: e.target.value })}
            />
          )}
        </Field>
      ) : null}
      <Field label="Anything else?" hint="Best time to call, questions.">
        {(p) => (
          <Textarea
            {...p}
            maxLength={1000}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        )}
      </Field>
      <Button type="submit" size="lg" loading={send.isPending}>
        {current ? 'Update request' : 'Send request'}
      </Button>
    </form>
  );
};

/** The printable "what we need from you" page, to share with whoever handles it. */
export const MessagingChecklistPage = () => {
  const business = useBusiness();
  const [copied, setCopied] = useState(false);
  const text = `What we need to set up WhatsApp and SMS for ${business.name}\n\n${setupChecklist
    .map((item, i) => `${i + 1}. ${item.title}\n   ${item.body}`)
    .join('\n\n')}`;
  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="What we need from you"
          subtitle="Share this with whoever looks after your phone number and Facebook page."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                icon={<Printer className="size-4" />}
                onClick={() => window.print()}
              >
                Print or save PDF
              </Button>
              <Button
                variant="secondary"
                icon={copied ? <Check className="size-4" /> : <ClipboardList className="size-4" />}
                onClick={() => {
                  void navigator.clipboard?.writeText(text);
                  setCopied(true);
                }}
              >
                {copied ? 'Copied' : 'Copy as text'}
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(text)}`}
                target="_blank"
                rel="noreferrer"
              >
                <Button variant="secondary" icon={<MessageCircle className="size-4" />}>
                  WhatsApp
                </Button>
              </a>
            </div>
          }
        />
      </div>
      <Card className="mx-auto max-w-3xl p-8 print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <p className="text-sm font-semibold text-brand-ink">{business.name}</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-ink">
          Setting up WhatsApp and SMS messages
        </h1>
        <p className="mt-2 text-ink-muted">
          We do the technical setup for you. Please have these ready for a short call. Most clinics
          are live within 2 to 5 working days, depending on Meta's review.
        </p>
        <ol className="mt-6 flex flex-col gap-5">
          {setupChecklist.map((item, i) => (
            <li key={item.title} className="flex gap-4 break-inside-avoid">
              <span className="num grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-ink print:border print:border-navy print:bg-white print:text-navy">
                {i + 1}
              </span>
              <div>
                <p className="font-semibold text-ink">{item.title}</p>
                <p className="mt-0.5 text-sm text-ink-muted">{item.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-8 rounded-2xl bg-surface-muted p-5 text-sm text-ink-muted">
          <p className="font-semibold text-ink">What happens next</p>
          <p className="mt-1">
            1. You send the request from Settings. 2. We call and connect your number with you. 3.
            We submit your message wording to Meta. 4. We send a test message, then switch it on.
            Email confirmations work the whole time.
          </p>
        </div>
      </Card>
    </>
  );
};
