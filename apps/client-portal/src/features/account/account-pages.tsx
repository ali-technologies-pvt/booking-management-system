import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { BadgeCheck, MailCheck, UserRound } from 'lucide-react';
import type { CustomerSession } from '@platform/contracts';
import { ApiRequestError, dialCode, toE164 } from '@platform/sdk';
import { Button, Card, Field, Input, Notice, Segmented, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { saveCustomerSession, useCustomerSession } from '../../lib/customer-session';
import { ClientDashboard } from '../dashboard/client-dashboard';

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
      <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-brand text-on-brand">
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
  return session ? <ClientDashboard session={session} /> : <SignInOrUp />;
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
