import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Check,
  Copy,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  Send,
  Sparkles,
  UserRoundCheck,
  UserRoundSearch,
  UsersRound,
} from 'lucide-react';
import {
  promotionProblem,
  type Campaign,
  type CampaignAudience,
  type CampaignAudienceCounts,
  type CampaignChannel,
  type Country,
  type Promotion,
} from '@platform/contracts';
import { campaignEmail, campaignSms, offerText, untilText } from '@platform/email';
import { ApiRequestError } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  Dialog,
  Field,
  Input,
  Notice,
  PageHeader,
  Segmented,
  Select,
  Skeleton,
  Textarea,
} from '@platform/ui';
import { useBranches } from '../../app/branches';
import { useBusiness } from '../../app/business';
import { BranchTag } from '../../components/branch-switcher';
import { useSignedIn } from '../../app/session';
import { bookingLink } from '../../lib/config';

const audiences: {
  value: CampaignAudience;
  title: string;
  note: string;
  icon: ReactNode;
}[] = [
  {
    value: 'all',
    title: 'Everyone',
    note: 'All clients who said yes to offers',
    icon: <UsersRound className="size-5" />,
  },
  {
    value: 'recent',
    title: 'Recent clients',
    note: 'Visited or booked in the last 90 days',
    icon: <UserRoundCheck className="size-5" />,
  },
  {
    value: 'lapsed',
    title: 'Haven’t been back',
    note: 'Came before, nothing in 90 days',
    icon: <UserRoundSearch className="size-5" />,
  },
];

const audienceLabel: Record<CampaignAudience, string> = {
  all: 'Everyone',
  recent: 'Recent clients',
  lapsed: 'Haven’t been back',
};

const ideas = [
  {
    subject: 'A little winter glow, on us',
    message:
      'Cold weather is hard on skin. Book any facial this month and we’ll take care of the rest.\n\nSpaces go quickly on weekends, so book early.',
  },
  {
    subject: 'We miss you',
    message:
      'It’s been a while since your last visit. Come back and see us, we’d love to look after you again.',
  },
  {
    subject: 'New at the clinic',
    message:
      'We’ve just added a new treatment to our menu. Be one of the first to try it, book online in a minute.',
  },
];

interface Draft {
  subject: string;
  message: string;
  promotionId: string | null;
  audience: CampaignAudience;
  channels: CampaignChannel[];
}

const emptyDraft: Draft = {
  subject: '',
  message: '',
  promotionId: null,
  audience: 'all',
  channels: ['email'],
};

/** Offers and news, sent to clients who agreed to hear from the business. */
export const CampaignsPage = () => {
  const { api } = useSignedIn();
  const counts = useQuery({ queryKey: ['campaigns', 'audience'], queryFn: api.campaignAudience });
  const history = useQuery({ queryKey: ['campaigns', 'list'], queryFn: api.campaigns });
  const promos = useQuery({ queryKey: ['promotions'], queryFn: () => api.promotions() });

  return (
    <>
      <PageHeader
        title="Campaigns"
        subtitle="Send an offer or news to clients who said yes to hearing from you."
      />
      {counts.data && promos.data ? (
        <Composer counts={counts.data} promotions={promos.data} />
      ) : (
        <Skeleton className="h-[560px]" />
      )}
      <History campaigns={history.data} />
    </>
  );
};

const Composer = ({
  counts,
  promotions,
}: {
  counts: CampaignAudienceCounts;
  promotions: Promotion[];
}) => {
  const { api, session } = useSignedIn();
  const business = useBusiness();
  const branchName = useBranches().current?.name ?? null;
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [confirming, setConfirming] = useState(false);
  const [nowMs] = useState(() => Date.now());

  const live = promotions.filter((p) => !promotionProblem(p, nowMs));
  const promotion = live.find((p) => p.id === draft.promotionId) ?? null;
  const reach = counts[draft.audience];
  const people = draft.channels.includes('sms') ? reach.sms : reach.email;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const toggleChannel = (channel: CampaignChannel, on: boolean) =>
    set(
      'channels',
      on ? [...new Set([...draft.channels, channel])] : draft.channels.filter((c) => c !== channel),
    );

  const send = useMutation({
    mutationFn: () => api.sendCampaign(draft),
    onSuccess: () => {
      setConfirming(false);
      setDraft(emptyDraft);
      void queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    },
  });
  const test = useMutation({
    mutationFn: () => api.testCampaign({ ...draft, to: session.user.email }),
  });
  const error = send.error instanceof ApiRequestError ? send.error : null;
  const testError = test.error instanceof ApiRequestError ? test.error : null;

  const ready = draft.subject.trim().length >= 3 && draft.message.trim().length >= 10;
  // Email alone cannot go out until the platform's email service is on.
  const nothingCanSend = !counts.emailReady && !draft.channels.includes('sms');
  const blocked =
    counts.remainingToday === 0 ||
    draft.channels.length === 0 ||
    people === 0 ||
    !ready ||
    nothingCanSend;

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Card className="flex flex-col gap-6 p-6">
        <section>
          <h2 className="font-semibold text-ink">Who gets it</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {audiences.map((a) => {
              const active = draft.audience === a.value;
              const n = draft.channels.includes('sms')
                ? counts[a.value].sms
                : counts[a.value].email;
              return (
                <button
                  key={a.value}
                  type="button"
                  onClick={() => set('audience', a.value)}
                  aria-pressed={active}
                  className={clsx(
                    'flex flex-col items-start gap-2 rounded-2xl p-4 text-left ring-1 transition',
                    active
                      ? 'bg-brand text-on-brand ring-brand'
                      : 'bg-surface text-ink ring-line hover:ring-brand',
                  )}
                >
                  <span
                    className={clsx(
                      'grid size-9 place-items-center rounded-xl',
                      active ? 'bg-brand-accent text-on-accent' : 'bg-brand-soft text-brand-ink',
                    )}
                  >
                    {a.icon}
                  </span>
                  <span className="font-semibold">{a.title}</span>
                  <span className={clsx('text-xs', active ? 'opacity-80' : 'text-ink-muted')}>
                    {a.note}
                  </span>
                  <span className="num font-display text-2xl font-bold">{n}</span>
                </button>
              );
            })}
          </div>
          {counts.notAgreed > 0 ? (
            <p className="mt-3 text-sm text-ink-muted">
              {counts.notAgreed} other {counts.notAgreed === 1 ? 'client has' : 'clients have'} not
              said yes to offers, so they won’t get this.
            </p>
          ) : null}
        </section>

        <section>
          <h2 className="font-semibold text-ink">Send by</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <ChannelOption
              icon={<Mail className="size-5" />}
              title="Email"
              note={
                counts.emailReady ? `${reach.email} with an email address` : 'Being switched on'
              }
              checked={draft.channels.includes('email')}
              onChange={(on) => toggleChannel('email', on)}
            />
            <ChannelOption
              icon={<MessageSquareText className="size-5" />}
              title="SMS"
              note={counts.smsReady ? `${reach.sms} clients, from your number` : 'Not set up yet'}
              checked={draft.channels.includes('sms')}
              disabled={!counts.smsReady}
              onChange={(on) => toggleChannel('sms', on)}
            />
          </div>
          {!counts.smsReady ? (
            <p className="mt-2 text-sm text-ink-muted">
              Want SMS too?{' '}
              <Link to="/settings" className="font-semibold text-brand hover:underline">
                Ask us to set it up
              </Link>
            </p>
          ) : null}
        </section>

        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-ink">Message</h2>
            <div className="flex flex-wrap gap-2">
              {ideas.map((idea) => (
                <button
                  key={idea.subject}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, ...idea }))}
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink transition hover:bg-brand hover:text-on-brand"
                >
                  <Sparkles className="size-3.5" />
                  {idea.subject}
                </button>
              ))}
            </div>
          </div>
          <Field label="Headline" error={error?.fieldError('subject')}>
            {(p) => (
              <Input
                {...p}
                maxLength={120}
                placeholder="e.g. 20% off facials this week"
                value={draft.subject}
                onChange={(e) => set('subject', e.target.value)}
              />
            )}
          </Field>
          <Field
            label="What you want to say"
            hint={`${draft.message.length} of 1500. Leave an empty line between paragraphs.`}
            error={error?.fieldError('message')}
          >
            {(p) => (
              <Textarea
                {...p}
                rows={5}
                maxLength={1500}
                value={draft.message}
                onChange={(e) => set('message', e.target.value)}
              />
            )}
          </Field>
          <Field
            label="Add a promo code"
            hint={live.length === 0 ? 'Make a code first on the Promo codes page.' : undefined}
          >
            {(p) => (
              <Select
                {...p}
                value={draft.promotionId ?? ''}
                onChange={(e) => set('promotionId', e.target.value || null)}
              >
                <option value="">No code</option>
                {live.map((promo) => (
                  <option key={promo.id} value={promo.id}>
                    {promo.code}, {offerText(promo, business.currency, business.country)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </section>

        {error && !error.fieldError('subject') && !error.fieldError('message') ? (
          <Notice>{error.message}</Notice>
        ) : null}
        {!counts.emailReady && draft.channels.includes('email') ? (
          <Notice tone="warn">
            Email sending is being switched on by our team. You can write your campaign now.
          </Notice>
        ) : null}
        {test.isSuccess ? <Notice tone="good">Test sent to {session.user.email}.</Notice> : null}
        {testError ? <Notice>{testError.message}</Notice> : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <p className="text-sm text-ink-muted">
            {counts.remainingToday > 0
              ? `${counts.remainingToday} of 3 campaigns left today`
              : 'You’ve sent 3 campaigns today. Try again tomorrow.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={!ready || !counts.emailReady}
              loading={test.isPending}
              onClick={() => test.mutate()}
            >
              Send me a test
            </Button>
            <Button
              icon={<Send className="size-4" />}
              disabled={blocked}
              onClick={() => setConfirming(true)}
            >
              Send to {people} {people === 1 ? 'client' : 'clients'}
            </Button>
          </div>
        </div>
      </Card>

      <Preview draft={draft} promotion={promotion} />

      <Dialog open={confirming} title="Send this campaign?" onClose={() => setConfirming(false)}>
        <div className="flex flex-col gap-4">
          <p className="text-ink">
            <strong>{draft.subject}</strong> goes to {people} {people === 1 ? 'client' : 'clients'}{' '}
            ({audienceLabel[draft.audience].toLowerCase()}
            {branchName ? ` who visit ${branchName}` : ''}) by{' '}
            {draft.channels.join(' and ').replace('sms', 'SMS').replace('email', 'email')}.
          </p>
          <p className="text-sm text-ink-muted">
            Messages can’t be taken back once sent. Each one has a link to stop offers.
          </p>
          {error ? <Notice>{error.message}</Notice> : null}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Not yet
            </Button>
            <Button loading={send.isPending} onClick={() => send.mutate()}>
              Send now
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};

const ChannelOption = ({
  icon,
  title,
  note,
  checked,
  disabled,
  onChange,
}: {
  icon: ReactNode;
  title: string;
  note: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) => (
  <label
    className={clsx(
      'flex items-center gap-3 rounded-2xl p-4 ring-1 transition',
      disabled
        ? 'cursor-not-allowed bg-surface-muted ring-line opacity-70'
        : 'cursor-pointer bg-surface',
      checked && !disabled ? 'ring-2 ring-brand' : 'ring-line',
    )}
  >
    <input
      type="checkbox"
      className="size-4 accent-[var(--brand)]"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
    <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand-ink">
      {icon}
    </span>
    <span className="min-w-0">
      <span className="block font-semibold text-ink">{title}</span>
      <span className="block truncate text-sm text-ink-muted">{note}</span>
    </span>
  </label>
);

type PreviewTab = 'email' | 'sms' | 'whatsapp';

const Preview = ({ draft, promotion }: { draft: Draft; promotion: Promotion | null }) => {
  const business = useBusiness();
  const [tab, setTab] = useState<PreviewTab>('email');
  const [copied, setCopied] = useState(false);
  const country = business.country as Country;
  const subject = draft.subject.trim() || 'Your headline';
  const message = draft.message.trim() || 'Your message to clients shows here.';
  const link = bookingLink(business.slug);
  const promo = promotion
    ? {
        code: promotion.code,
        offer: offerText(promotion, business.currency, country),
        until: promotion.endsAt
          ? untilText(Date.parse(promotion.endsAt), business.timezone, country)
          : null,
      }
    : null;

  const html = useMemo(
    () =>
      campaignEmail({
        brand: {
          name: business.name,
          color: business.branding.primaryColor,
          logoUrl: business.branding.logoUrl,
        },
        subject,
        message,
        clientName: 'Sara Khan',
        promo,
        bookUrl: link,
        unsubscribeUrl: link,
      }).html,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [business, subject, message, promotion?.id, link],
  );
  const sms = campaignSms({ businessName: business.name, subject, promo, bookUrl: link });
  const share = [
    `*${subject}*`,
    '',
    message,
    promo
      ? `\n${promo.offer} with code *${promo.code}*${promo.until ? `. ${promo.until}` : ''}`
      : '',
    '',
    `Book here: ${link}`,
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  const copy = async () => {
    await navigator.clipboard.writeText(share).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Card className="sticky top-6 flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-ink">Preview</h2>
        <Segmented<PreviewTab>
          label="Preview as"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'email', label: 'Email' },
            { value: 'sms', label: 'SMS' },
            { value: 'whatsapp', label: 'WhatsApp' },
          ]}
        />
      </div>
      {tab === 'email' ? (
        <div className="overflow-hidden rounded-2xl ring-1 ring-line">
          <div className="border-b border-line bg-surface px-4 py-3 text-sm">
            <p className="truncate font-semibold text-ink">{business.name}</p>
            <p className="truncate text-ink-muted">{subject}</p>
          </div>
          <iframe
            title="Email preview"
            srcDoc={html}
            sandbox=""
            className="h-[560px] w-full bg-white"
          />
        </div>
      ) : null}
      {tab === 'sms' ? (
        <div className="rounded-2xl bg-surface-muted p-5">
          <p className="mb-2 text-center text-xs text-ink-muted">Text message</p>
          <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-surface p-3 text-sm text-ink shadow-sm ring-1 ring-line">
            {sms}
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            {sms.length} characters. Over 160 is sent as {Math.ceil(sms.length / 153)} texts.
          </p>
        </div>
      ) : null}
      {tab === 'whatsapp' ? (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-surface-muted p-5">
            <div className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-accent-soft p-3 text-sm whitespace-pre-wrap text-ink">
              {share}
            </div>
          </div>
          <p className="text-sm text-ink-muted">
            Post it on your WhatsApp status or send it to a broadcast list. It opens WhatsApp with
            the text ready.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(share)}`}
              target="_blank"
              rel="noreferrer"
              className="contents"
            >
              <Button icon={<MessageCircle className="size-4" />} className="w-full">
                Open WhatsApp
              </Button>
            </a>
            <Button
              variant="secondary"
              icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              onClick={() => void copy()}
            >
              {copied ? 'Copied' : 'Copy text'}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
};

const History = ({ campaigns }: { campaigns: Campaign[] | undefined }) => {
  const { nameOf, multi } = useBranches();
  if (!campaigns || campaigns.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 font-display text-xl font-semibold text-ink">Sent</h2>
      <Card className="divide-y divide-line overflow-hidden">
        {campaigns.map((c) => {
          const done = c.sentCount + c.failedCount;
          const total = c.audienceSize * c.channels.length || 1;
          const pct = Math.min(100, Math.round((done / total) * 100));
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
                <Megaphone className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold text-ink">{c.subject}</span>
                  {multi ? (
                    <BranchTag name={c.branchId ? nameOf(c.branchId) : 'All branches'} />
                  ) : null}
                </p>
                <p className="text-sm text-ink-muted">
                  {new Date(c.createdAt).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                  , {audienceLabel[c.audience].toLowerCase()}
                  {c.promotionCode ? `, code ${c.promotionCode}` : ''}
                </p>
              </div>
              <div className="w-40">
                <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className={clsx(
                      'h-full rounded-full',
                      c.failedCount > 0 && c.status === 'sent' ? 'bg-warn' : 'bg-brand',
                    )}
                    style={{ width: `${c.status === 'sent' ? 100 : pct}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  <span className="num font-semibold text-ink">{c.sentCount}</span> delivered
                  {c.failedCount > 0 ? `, ${c.failedCount} failed` : ''}
                </p>
              </div>
              {c.status === 'sent' ? (
                <Badge tone="good">Sent</Badge>
              ) : c.status === 'failed' ? (
                <Badge tone="bad">Failed</Badge>
              ) : (
                <Badge tone="brand">Sending</Badge>
              )}
            </div>
          );
        })}
      </Card>
    </section>
  );
};
