import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import { ApiRequestError } from '@platform/sdk';
import { Button, Card, Field, Input, Notice, ThemeToggle } from '@platform/ui';
import { useSession } from '../../app/session';

export const LoginPage = () => {
  const { api, session, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [signedInOnArrival] = useState(session !== null);
  const [form, setForm] = useState({ email: '', password: '' });
  const login = useMutation({
    mutationFn: () => api.login(form),
    onSuccess: (next) => {
      signIn(next);
      void navigate(from, { replace: true });
    },
  });

  if (signedInOnArrival) return <Navigate to="/" replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate();
  };

  return (
    <div className="relative grid min-h-dvh place-items-center bg-gradient-navy px-4 py-10">
      <ThemeToggle className="absolute right-4 top-4 text-white/70 hover:bg-white/10 hover:text-white" />
      <div className="w-full max-w-sm animate-rise">
        <div className="mb-6 text-center text-white">
          <span className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-gradient-brand shadow-lift">
            <ShieldCheck className="size-5" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Super Admin Portal</h1>
          <p className="mt-1 text-white/70">For the platform team only.</p>
        </div>
        <Card className="p-6 sm:p-8">
          <form onSubmit={submit} className="flex flex-col gap-4">
            {login.error instanceof ApiRequestError ? <Notice>{login.error.message}</Notice> : null}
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
          </form>
        </Card>
      </div>
    </div>
  );
};
