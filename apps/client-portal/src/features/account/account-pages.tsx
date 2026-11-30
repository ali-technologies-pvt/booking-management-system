import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  BadgeCheck,
  CalendarDays,
  ChevronRight,
  RotateCcw,
  KeyRound,
  LogOut,
  MailCheck,
  UserRound,
} from 'lucide-react';
import type { CustomerSession } from '@platform/contracts';
import { ApiRequestError, dialCode, formatDay, formatTime, toE164 } from '@platform/sdk';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Notice,
  PhotoPicker,
  Segmented,
  Skeleton,
} from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { mediaUrl } from '../../lib/config';
import { saveCustomerSession, useCustomerSession } from '../../lib/customer-session';
import { manageLink } from '../../lib/saved-bookings';
import { StatusBadge } from '../my-bookings/booking-summary';

const errorOf = (error: unknown) => (error instanceof ApiRequestError ? error : null);

/** A centred card used by every account screen. */
const Frame = ({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) => (
  <div className="mx-auto flex w-full max-w-md flex-col gap-6 py-4">
    <div className="text-center">
      <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-navy text-white">
        <UserRound className="size-6" />
      </span>
      <h1 className="text-[2rem] leading-tight font-bold text-ink">{title}</h1>
      <p className="mt-2 text-ink-muted">{subtitle}</p>
    </div>
    <Card className="p-6">{children}</Card>
  </div>
);

/** Sign in or create an account; once signed in, the client's details and visits. */
export const AccountPage = () => {
  const { tenant } = useTenant();
  const session = useCustomerSession(tenant.slug);
  return session ? <AccountHome session={session} /> : <SignInOrUp />;
};

const SignInOrUp = () => {
  const { api, tenant } = useTenant();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'in' | 'up'>(params.get('mode') === 'signup' ? 'up' : 'in');
  const [form, setForm] = useState({
    name: params.get('name') ?? '',
    email: params.get('email') ?? '',
    phone: params.get('phone') ?? '',
    password: '',
    marketingConsent: false,
  });
  const done = (session: CustomerSession) => {
    saveCustomerSession(tenant.slug, session);
    void queryClient.invalidateQueries({ queryKey: ['account'] });
    const next = params.get('next');
    if (next?.startsWith('/')) void navigate(next, { replace: true });
  };
  const submit = useMutation({
    mutationFn: () =>
      mode === 'in'
        ? api.logIn(form.email, form.password)
        : api.signUp({ ...form, phone: toE164(form.phone, tenant.country) }),
    onSuccess: done,
  });
  const error = errorOf(submit.error);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit.mutate();
  };

  return (
    <Frame
      title={mode === 'in' ? 'Welcome back' : 'Create your account'}
      subtitle={
        mode === 'in'
          ? `Sign in to see and manage your visits at ${tenant.name}.`
          : 'Book faster with your details saved, and see every visit in one place.'
      }
    >
      <div className="mb-5 flex justify-center">
        <Segmented
          label="Account"
          value={mode}
          onChange={(m) => {
            setMode(m);
            submit.reset();
          }}
          options={[
            { value: 'in', label: 'Sign in' },
            { value: 'up', label: 'Create account' },
          ]}
        />
      </div>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        {mode === 'up' ? (
          <Field label="Full name" error={error?.fieldError('name')}>
            {(p) => (
              <Input
                {...p}
                required
                autoComplete="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            )}
          </Field>
        ) : null}
        <Field label="Email" error={error?.fieldError('email')}>
          {(p) => (
            <Input
              {...p}
              required
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          )}
        </Field>
        {mode === 'up' ? (
          <Field
            label="Mobile number"
            hint={`Local numbers get ${dialCode[tenant.country]} added`}
            error={error?.fieldError('phone')}
          >
            {(p) => (
              <Input
                {...p}
                required
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            )}
          </Field>
        ) : null}
        <Field
          label="Password"
          hint={mode === 'up' ? 'At least 8 characters' : undefined}
          error={error?.fieldError('password')}
        >
          {(p) => (
            <Input
              {...p}
              required
              type="password"
              minLength={mode === 'up' ? 8 : undefined}
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          )}
        </Field>
        {mode === 'up' ? (
          <label className="flex items-start gap-3 text-sm text-ink-muted">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-brand"
              checked={form.marketingConsent}
              onChange={(e) => setForm({ ...form, marketingConsent: e.target.checked })}
            />
            Send me offers and news from {tenant.name}
          </label>
        ) : (
          <Link to="/account/forgot" className="-mt-1 w-fit text-sm font-medium text-brand-ink">
            Forgot your password?
          </Link>
        )}
        <Button type="submit" size="lg" loading={submit.isPending}>
          {mode === 'in' ? 'Sign in' : 'Create account'}
        </Button>
      </form>
    </Frame>
  );
};

const AccountHome = ({ session }: { session: CustomerSession }) => {
  const { api, tenant } = useTenant();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['account', 'me'], queryFn: api.account });
  const bookings = useQuery({ queryKey: ['account', 'bookings'], queryFn: api.accountBookings });
  const resend = useMutation({ mutationFn: api.resendVerification });
  const customer = me.data ?? session.customer;
  const [nowMs] = useState(() => Date.now());

  const signOut = () => {
    saveCustomerSession(tenant.slug, null);
    queryClient.removeQueries({ queryKey: ['account'] });
  };

  const list = bookings.data ?? [];
  const upcoming = list
    .filter((b) => Date.parse(b.endsAt) > nowMs && b.status !== 'cancelled')
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const past = list.filter((b) => !upcoming.includes(b));
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-6">
        <div>
          <p className="text-sm font-semibold text-brand-ink">Your account</p>
          <h1 className="mt-1 text-[2rem] leading-tight font-bold text-ink sm:text-[2.5rem]">
            Hi {customer.name.split(' ')[0]}
          </h1>
        </div>
        {!customer.emailVerified ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3 text-sm text-ink">
            <MailCheck className="size-4 shrink-0 text-brand" />
            <p className="min-w-0 flex-1">
              Please confirm your email. We sent a link to <strong>{customer.email}</strong>.
            </p>
            <Button
              size="sm"
              variant="secondary"
              loading={resend.isPending}
              disabled={resend.isSuccess}
              onClick={() => resend.mutate()}
            >
              {resend.isSuccess ? 'Sent' : 'Send again'}
            </Button>
          </div>
        ) : null}

        {bookings.isPending ? (
          <Skeleton className="h-40" />
        ) : list.length === 0 ? (
          <Card>
            <EmptyState
              icon={<CalendarDays className="size-5" />}
              title="No visits yet"
              body="Your bookings will show up here."
              action={
                <Link to="/">
                  <Button>Book a visit</Button>
                </Link>
              }
            />
          </Card>
        ) : (
          <section className="flex flex-col gap-3">
            <Segmented
              label="Visits"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'upcoming', label: `Upcoming (${upcoming.length})` },
                { value: 'past', label: `Past (${past.length})` },
              ]}
            />
            <VisitList items={tab === 'upcoming' ? upcoming : past} past={tab === 'past'} />
          </section>
        )}
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <ProfileCard
          key={customer.id + customer.phone}
          name={customer.name}
          phone={customer.phone}
          photo={customer.photo}
        />
        <Card className="flex flex-col gap-1 p-2">
          <p className="flex items-center gap-2 px-3 pt-2 pb-1 text-sm text-ink-muted">
            {customer.emailVerified ? <BadgeCheck className="size-4 text-brand" /> : null}
            {customer.email}
          </p>
          <Link
            to="/account/forgot"
            className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted"
          >
            <KeyRound className="size-4 text-ink-faint" /> Change password
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-surface-muted"
          >
            <LogOut className="size-4 text-ink-faint" /> Sign out
          </button>
        </Card>
      </aside>
    </div>
  );

  function VisitList({ items, past }: { items: typeof list; past: boolean }) {
    if (items.length === 0) {
      return (
        <Card>
          <EmptyState
            icon={<CalendarDays className="size-5" />}
            title={past ? 'No past visits yet' : 'Nothing booked right now'}
            body={
              past ? 'Visits you have had show up here.' : 'Your next visit is a few taps away.'
            }
            action={
              past ? undefined : (
                <Link to="/">
                  <Button>Book a visit</Button>
                </Link>
              )
            }
          />
        </Card>
      );
    }
    return (
      <Card className="divide-y divide-line overflow-hidden">
        {items.map((booking) => (
          <div key={booking.id} className="flex items-center gap-3 px-4 py-4">
            <Link to={manageLink(booking)} className="group flex min-w-0 flex-1 items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink group-hover:text-brand-ink">
                  {booking.service.name}
                  {booking.service.packageName ? `, ${booking.service.packageName}` : ''}
                </p>
                <p className="text-sm text-ink-muted">
                  {formatDay(booking.startsAt, tenant.timezone, tenant.country)},{' '}
                  {formatTime(booking.startsAt, tenant.timezone, tenant.country)} with{' '}
                  {booking.staff.displayName}
                </p>
              </div>
              <StatusBadge status={booking.status} />
            </Link>
            {past ? (
              <Link to={`/book/${booking.service.id}`}>
                <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />}>
                  Book again
                </Button>
              </Link>
            ) : (
              <ChevronRight className="size-4 shrink-0 text-ink-faint" />
            )}
          </div>
        ))}
      </Card>
    );
  }
};

const ProfileCard = ({
  name,
  phone,
  photo,
}: {
  name: string;
  phone: string;
  photo: string | null;
}) => {
  const { api, tenant } = useTenant();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name, phone });
  const save = useMutation({
    mutationFn: () =>
      api.updateAccount({ name: form.name, phone: toE164(form.phone, tenant.country) }),
    onSuccess: (customer) => queryClient.setQueryData(['account', 'me'], customer),
  });
  const error = errorOf(save.error);
  return (
    <Card className="p-5">
      <h2 className="mb-4 font-semibold text-ink">Your details</h2>
      <div className="mb-5">
        <PhotoPicker
          name={name}
          src={photo ? mediaUrl(photo) : null}
          onPick={async (file) =>
            queryClient.setQueryData(['account', 'me'], await api.uploadAccountPhoto(file))
          }
          onRemove={async () =>
            queryClient.setQueryData(['account', 'me'], await api.removeAccountPhoto())
          }
        />
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        {save.isSuccess ? <Notice tone="good">Saved.</Notice> : null}
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        <Field label="Name" error={error?.fieldError('name')}>
          {(p) => (
            <Input
              {...p}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Mobile number" error={error?.fieldError('phone')}>
          {(p) => (
            <Input
              {...p}
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          )}
        </Field>
        <Button type="submit" variant="secondary" loading={save.isPending}>
          Save details
        </Button>
      </form>
    </Card>
  );
};

export const ForgotPasswordPage = () => {
  const { api, tenant } = useTenant();
  const session = useCustomerSession(tenant.slug);
  const [email, setEmail] = useState(session?.customer.email ?? '');
  const send = useMutation({ mutationFn: () => api.forgotPassword(email) });
  const error = errorOf(send.error);
  return (
    <Frame
      title="Reset your password"
      subtitle="Enter your email and we will send you a link to choose a new password."
    >
      {send.isSuccess ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <MailCheck className="size-8 text-brand" />
          <p className="text-ink">
            If there is an account for <strong>{email}</strong>, a reset link is on its way. It
            works for one hour.
          </p>
          <Link to="/account" className="font-medium text-brand-ink">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
          <Field label="Email" error={error?.fieldError('email')}>
            {(p) => (
              <Input
                {...p}
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" size="lg" loading={send.isPending}>
            Send reset link
          </Button>
        </form>
      )}
    </Frame>
  );
};

export const ResetPasswordPage = () => {
  const { api, tenant } = useTenant();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const reset = useMutation({
    mutationFn: () => api.resetPassword(token, password),
    onSuccess: (session) => {
      saveCustomerSession(tenant.slug, session);
      void navigate('/account', { replace: true });
    },
  });
  const error = errorOf(reset.error);
  return (
    <Frame title="Choose a new password" subtitle="You will be signed in straight after.">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          reset.mutate();
        }}
      >
        {!token ? <Notice>This link is incomplete. Ask for a new one.</Notice> : null}
        {error && error.fields.length === 0 ? (
          <Notice>
            {error.message}{' '}
            <Link to="/account/forgot" className="underline">
              Get a new link
            </Link>
          </Notice>
        ) : null}
        <Field
          label="New password"
          hint="At least 8 characters"
          error={error?.fieldError('password')}
        >
          {(p) => (
            <Input
              {...p}
              required
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" size="lg" loading={reset.isPending} disabled={!token}>
          Save new password
        </Button>
      </form>
    </Frame>
  );
};

export const VerifyEmailPage = () => {
  const { api, tenant } = useTenant();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const token = params.get('token') ?? '';
  const verify = useMutation({
    mutationFn: () => api.verifyEmail(token),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['account'] });
    },
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !token) return;
    started.current = true;
    verify.mutate();
  }, [token, verify]);
  const error = errorOf(verify.error);

  return (
    <Frame title="Confirm your email" subtitle={`Your account at ${tenant.name}`}>
      <div className="flex flex-col items-center gap-3 text-center">
        {verify.isSuccess ? (
          <>
            <BadgeCheck className="size-10 text-brand" />
            <p className="text-ink">Your email is confirmed. Thank you.</p>
            <Link to="/account">
              <Button>Go to my account</Button>
            </Link>
          </>
        ) : error || !token ? (
          <>
            <Notice>{error?.message ?? 'This link is incomplete.'}</Notice>
            <Link to="/account" className="font-medium text-brand-ink">
              Sign in to send a new link
            </Link>
          </>
        ) : (
          <Skeleton className="h-10 w-48" />
        )}
      </div>
    </Frame>
  );
};
