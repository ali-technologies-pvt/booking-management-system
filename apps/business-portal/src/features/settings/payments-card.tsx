import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, CreditCard } from 'lucide-react';
import { paymentProviderFor } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Badge, Button, Card, Field, Input, Notice, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { config } from '../../lib/config';

const CopyField = ({ label, value }: { label: string; value: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the value is visible to copy by hand.
    }
  };
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-ink">{label}</p>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl bg-surface-muted px-3.5 py-2.5 font-sans text-sm font-medium text-ink">
          {value}
        </code>
        <Button
          variant="secondary"
          icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          onClick={() => void copy()}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
};

const StripeForm = ({ onSaved }: { onSaved: () => void }) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ secretKey: '', webhookSecret: '' });
  const save = useMutation({
    mutationFn: () => api.connectStripe(form),
    onSuccess: async () => {
      // The Client Portal offers card payment once this is saved.
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
      onSaved();
    },
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted">
        <li>In your Stripe dashboard, open Developers, then Webhooks, and add an endpoint.</li>
        <li>
          Paste the address below. Choose the events checkout.session.completed and
          checkout.session.expired.
        </li>
        <li>
          Copy the signing secret Stripe shows (starts with whsec_) and your secret key (starts with
          sk_) into the boxes below.
        </li>
      </ol>
      <CopyField
        label="Webhook address"
        value={`${config.apiUrl}/v1/webhooks/stripe/${business.id}`}
      />
      <Field
        label="Secret key"
        hint="Stored encrypted. We never show it again. Use a test key first."
        error={error?.fieldError('secretKey')}
      >
        {(p) => (
          <Input
            {...p}
            required
            type="password"
            autoComplete="off"
            placeholder="sk_test_..."
            value={form.secretKey}
            onChange={(e) => setForm({ ...form, secretKey: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Webhook signing secret"
        hint="Stored encrypted."
        error={error?.fieldError('webhookSecret')}
      >
        {(p) => (
          <Input
            {...p}
            required
            type="password"
            autoComplete="off"
            placeholder="whsec_..."
            value={form.webhookSecret}
            onChange={(e) => setForm({ ...form, webhookSecret: e.target.value })}
          />
        )}
      </Field>
      <div>
        <Button type="submit" loading={save.isPending}>
          Connect Stripe
        </Button>
      </div>
    </form>
  );
};

const PayfastForm = ({ onSaved }: { onSaved: () => void }) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    merchantId: '',
    merchantName: business.name,
    securedKey: '',
    testMode: false,
  });
  const save = useMutation({
    mutationFn: () => api.connectPayfast(form),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
      onSaved();
    },
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <p className="text-sm text-ink-muted">
        From your PayFast merchant portal (gopayfast.com), copy your Merchant ID and Secured Key.
        Clients then pay on PayFast&apos;s own page by card, bank account, JazzCash or Easypaisa.
      </p>
      <Field label="Merchant ID" error={error?.fieldError('merchantId')}>
        {(p) => (
          <Input
            {...p}
            required
            inputMode="numeric"
            autoComplete="off"
            value={form.merchantId}
            onChange={(e) => setForm({ ...form, merchantId: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Merchant name"
        hint="As registered with PayFast. Clients see it on the payment page."
        error={error?.fieldError('merchantName')}
      >
        {(p) => (
          <Input
            {...p}
            required
            value={form.merchantName}
            onChange={(e) => setForm({ ...form, merchantName: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Secured key"
        hint="Stored encrypted. We never show it again."
        error={error?.fieldError('securedKey')}
      >
        {(p) => (
          <Input
            {...p}
            required
            type="password"
            autoComplete="off"
            value={form.securedKey}
            onChange={(e) => setForm({ ...form, securedKey: e.target.value })}
          />
        )}
      </Field>
      <label className="flex items-start gap-2 text-sm text-ink-muted">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--brand)]"
          checked={form.testMode}
          onChange={(e) => setForm({ ...form, testMode: e.target.checked })}
        />
        These are PayFast test (UAT) details. Leave unticked for live payments.
      </label>
      <div>
        <Button type="submit" loading={save.isPending}>
          Connect PayFast
        </Button>
      </div>
    </form>
  );
};

/**
 * Online payments. Clients pay on the gateway's own page, straight into the business's own
 * account: Stripe in the USA and UK, PayFast in Pakistan. Card details never reach this platform.
 * The deposit comes from each service's settings.
 */
export const PaymentsCard = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const integrations = useQuery({ queryKey: ['integrations'], queryFn: () => api.integrations() });
  const provider = paymentProviderFor(business.currency);
  const providerName = provider === 'payfast' ? 'PayFast' : 'Stripe';
  const disconnect = useMutation({
    mutationFn: () => api.disconnect(provider),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['integrations'] }),
  });
  const status = integrations.data?.find((s) => s.kind === provider);

  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
          <CreditCard className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-ink">Online payments</h2>
            {status?.connected ? (
              <Badge tone="good">Connected</Badge>
            ) : (
              <Badge>Not connected</Badge>
            )}
          </div>
          <p className="text-sm text-ink-muted">
            {status?.summary
              ? `${providerName}: ${status.summary}`
              : `Let clients pay a deposit or the full price online when they book. Money goes straight to your ${providerName} account.`}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          {status?.connected ? (
            <Button
              size="sm"
              variant="ghost"
              loading={disconnect.isPending}
              onClick={() => disconnect.mutate()}
            >
              Disconnect
            </Button>
          ) : null}
          <Button size="sm" variant="secondary" onClick={() => setEditing(!editing)}>
            {editing ? 'Close' : status?.connected ? 'Update' : 'Connect'}
          </Button>
        </div>
      </div>
      {integrations.isPending ? <Skeleton className="mt-4 h-16" /> : null}
      {editing ? (
        provider === 'payfast' ? (
          <PayfastForm onSaved={() => setEditing(false)} />
        ) : (
          <StripeForm onSaved={() => setEditing(false)} />
        )
      ) : null}
      {status?.connected ? (
        <p className="mt-3 text-sm text-ink-faint">
          Set a deposit for each service under Services. With no deposit, clients who pay online pay
          the full price. Clients can still choose to pay at the clinic.{' '}
          {provider === 'payfast'
            ? 'Refunds are made from your PayFast merchant portal.'
            : 'Refunds are made from your Stripe dashboard.'}
        </p>
      ) : null}
    </Card>
  );
};
