import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { Country } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Button, Card, Field, Input, Notice, Select } from '@platform/ui';
import { useSession } from '../../app/session';

const AuthFrame = ({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) => (
  <div className="grid min-h-dvh place-items-center px-4 py-10">
    <div className="w-full max-w-md animate-rise">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-brand text-white shadow-lift">
          ✦
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        <p className="mt-1 text-ink-muted">{subtitle}</p>
      </div>
      <Card className="p-6 sm:p-8">{children}</Card>
    </div>
  </div>
);

export const LoginPage = () => {
  const { api, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  // Back to the page they tried to open before signing in, if any.
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [form, setForm] = useState({ tenantSlug: '', email: '', password: '' });
  const login = useMutation({
    mutationFn: () => api.login(form),
    onSuccess: (session) => {
      signIn(session);
      void navigate(from, { replace: true });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate();
  };

  return (
    <AuthFrame title="Welcome back" subtitle="Sign in to run your day.">
      <form onSubmit={submit} className="flex flex-col gap-4">
        {login.error instanceof ApiRequestError ? <Notice>{login.error.message}</Notice> : null}
        <Field label="Business web address" hint="The name in your booking link, e.g. glow">
          {(p) => (
            <Input
              {...p}
              required
              value={form.tenantSlug}
              onChange={(e) => setForm({ ...form, tenantSlug: e.target.value })}
            />
          )}
        </Field>
        <Field label="Email">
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
        <Field label="Password">
          {(p) => (
            <Input
              {...p}
              required
              type="password"
              autoComplete="current-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          )}
        </Field>
        <Button type="submit" size="lg" loading={login.isPending}>
          Sign in
        </Button>
        <p className="text-center text-sm text-ink-muted">
          New here?{' '}
          <Link to="/signup" className="font-semibold text-brand">
            Create your business
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
};

const timezonesByCountry: Record<Country, { value: string; label: string }[]> = {
  PK: [{ value: 'Asia/Karachi', label: 'Pakistan (PKT)' }],
  GB: [{ value: 'Europe/London', label: 'United Kingdom (GMT/BST)' }],
  US: [
    { value: 'America/New_York', label: 'Eastern (New York)' },
    { value: 'America/Chicago', label: 'Central (Chicago)' },
    { value: 'America/Denver', label: 'Mountain (Denver)' },
    { value: 'America/Phoenix', label: 'Arizona (Phoenix)' },
    { value: 'America/Los_Angeles', label: 'Pacific (Los Angeles)' },
    { value: 'America/Anchorage', label: 'Alaska' },
    { value: 'Pacific/Honolulu', label: 'Hawaii' },
  ],
};

const toSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

export const SignupPage = () => {
  const { api, signIn } = useSession();
  const navigate = useNavigate();
  const [slugEdited, setSlugEdited] = useState(false);
  const [form, setForm] = useState({
    businessName: '',
    slug: '',
    country: 'PK' as Country,
    timezone: 'Asia/Karachi',
    ownerName: '',
    email: '',
    password: '',
  });
  const signup = useMutation({
    mutationFn: () => api.signup(form),
    onSuccess: (session) => {
      signIn(session);
      void navigate('/services?welcome=1', { replace: true });
    },
  });
  const error = signup.error instanceof ApiRequestError ? signup.error : null;

  return (
    <AuthFrame title="Start taking bookings" subtitle="Set up your business in under a minute.">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          signup.mutate();
        }}
        className="flex flex-col gap-4"
      >
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        <Field label="Business name" error={error?.fieldError('businessName')}>
          {(p) => (
            <Input
              {...p}
              required
              value={form.businessName}
              onChange={(e) =>
                setForm({
                  ...form,
                  businessName: e.target.value,
                  slug: slugEdited ? form.slug : toSlug(e.target.value),
                })
              }
            />
          )}
        </Field>
        <Field
          label="Booking link"
          hint={`Clients will book at ${form.slug || 'your-name'}.yourdomain`}
          error={error?.fieldError('slug')}
        >
          {(p) => (
            <Input
              {...p}
              required
              value={form.slug}
              onChange={(e) => {
                setSlugEdited(true);
                setForm({ ...form, slug: toSlug(e.target.value) });
              }}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Country">
            {(p) => (
              <Select
                {...p}
                value={form.country}
                onChange={(e) => {
                  const country = e.target.value as Country;
                  setForm({
                    ...form,
                    country,
                    timezone: timezonesByCountry[country][0]?.value ?? '',
                  });
                }}
              >
                <option value="PK">Pakistan</option>
                <option value="GB">United Kingdom</option>
                <option value="US">United States</option>
              </Select>
            )}
          </Field>
          <Field label="Time zone">
            {(p) => (
              <Select
                {...p}
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              >
                {timezonesByCountry[form.country].map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Your name" error={error?.fieldError('ownerName')}>
          {(p) => (
            <Input
              {...p}
              required
              autoComplete="name"
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
            />
          )}
        </Field>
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
        <Field label="Password" hint="At least 10 characters" error={error?.fieldError('password')}>
          {(p) => (
            <Input
              {...p}
              required
              minLength={10}
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          )}
        </Field>
        <Button type="submit" size="lg" loading={signup.isPending}>
          Create my business
        </Button>
        <p className="text-center text-sm text-ink-muted">
          Already set up?{' '}
          <Link to="/login" className="font-semibold text-brand">
            Sign in
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
};
