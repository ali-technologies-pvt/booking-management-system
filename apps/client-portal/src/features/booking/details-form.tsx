import { Steps } from './steps';
import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  amountDueNow,
  type Hold,
  type PaymentMethod,
  type PromoCheck,
  type Service,
} from '@platform/contracts';
import {
  ApiRequestError,
  dialCode,
  formatDay,
  formatMoney,
  formatTime,
  toE164,
} from '@platform/sdk';
import { Button, Card, Field, Input, Notice, Textarea } from '@platform/ui';
import { ArrowLeft, Timer } from 'lucide-react';
import { useTenant } from '../../app/tenant-context';
import { useCustomerSession } from '../../lib/customer-session';

export interface DetailsValues {
  name: string;
  email: string;
  phone: string;
  notes: string;
  marketingConsent: boolean;
  paymentMethod: Extract<PaymentMethod, 'pay_at_clinic' | 'card'>;
  /** A promo code the server confirmed is valid, or null. */
  promoCode: string | null;
}

/** Counts down the 10-minute hold so the client knows how long the slot is kept. */
const useCountdown = (expiresAt: string) => {
  const [left, setLeft] = useState(() => Date.parse(expiresAt) - Date.now());
  useEffect(() => {
    const id = setInterval(() => setLeft(Date.parse(expiresAt) - Date.now()), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);
  const seconds = Math.max(0, Math.floor(left / 1000));
  return { seconds, label: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` };
};

export const DetailsForm = ({
  hold,
  service,
  packageId,
  packageName,
  staffName,
  submitting,
  error,
  onBack,
  onSubmit,
}: {
  hold: Hold;
  service: Service;
  /** The package being booked; its price is already in `service`. */
  packageId?: string;
  packageName?: string;
  staffName: string;
  submitting: boolean;
  error: unknown;
  onBack: () => void;
  onSubmit: (values: DetailsValues) => void;
}) => {
  const { api, tenant } = useTenant();
  const countdown = useCountdown(hold.expiresAt);
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile, staleTime: 60_000 });
  const cancellationHours = profile.data?.cancellationHours ?? 24;
  const account = useCustomerSession(tenant.slug)?.customer;
  const [values, setValues] = useState<DetailsValues>({
    // A signed-in client's details are filled in for them.
    name: account?.name ?? '',
    email: account?.email ?? '',
    phone: account?.phone ?? '',
    notes: '',
    marketingConsent: false,
    paymentMethod: 'pay_at_clinic',
    promoCode: null,
  });
  const [codeText, setCodeText] = useState('');
  const [promo, setPromo] = useState<PromoCheck | null>(null);
  const checkCode = useMutation({
    mutationFn: () => api.checkPromo(service.id, codeText.trim(), packageId),
    onSuccess: (result) => {
      setPromo(result);
      set('promoCode', result.valid ? codeText.trim().toUpperCase() : null);
    },
  });
  const price = promo?.valid ? promo.finalPriceMinor : service.priceMinor;
  const dueNowMinor = amountDueNow({ ...service, priceMinor: price });
  const apiError = error instanceof ApiRequestError ? error : null;
  const set = <K extends keyof DetailsValues>(key: K, value: DetailsValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // A code typed but not applied yet is checked first, so the client sees the new price (or
    // why the code did not work) before booking, instead of silently paying full price.
    if (codeText.trim().length > 0 && !promo) {
      checkCode.mutate();
      return;
    }
    onSubmit({ ...values, phone: toE164(values.phone, tenant.country) });
  };

  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-2xl flex-col gap-5 animate-rise">
      <button
        type="button"
        onClick={onBack}
        className="flex w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" /> Choose another time
      </button>
      <Steps current={2} />

      <Card className="flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center sm:gap-4">
        <div>
          <p className="font-semibold text-ink">
            {service.name}
            {packageName ? <span className="text-ink-muted">, {packageName}</span> : null}
          </p>
          <p className="text-sm text-ink-muted">
            {formatDay(hold.startsAt, tenant.timezone, tenant.country)} at{' '}
            {formatTime(hold.startsAt, tenant.timezone, tenant.country)} with {staffName}
          </p>
        </div>
        <span
          className="flex shrink-0 items-center gap-1 rounded-full bg-brand-soft px-3 py-1 text-sm font-semibold text-brand-ink"
          aria-live="polite"
          title="We are keeping this time for you"
        >
          <Timer className="size-4" /> Held for you, {countdown.label}
        </span>
      </Card>

      {countdown.seconds === 0 ? (
        <Notice tone="warn">Your 10 minutes are up. Please choose the time again.</Notice>
      ) : null}
      {apiError && apiError.fields.length === 0 ? <Notice>{apiError.message}</Notice> : null}

      <Field label="Full name" error={apiError?.fieldError('client.name')}>
        {(props) => (
          <Input
            {...props}
            required
            autoComplete="name"
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
          />
        )}
      </Field>
      <Field
        label="Mobile number"
        hint="We send your confirmation and reminders here."
        error={apiError?.fieldError('client.phone')}
      >
        {(props) => (
          <div className="flex gap-2">
            <span className="grid place-items-center rounded-xl bg-surface-muted px-3 text-sm font-medium text-ink-muted">
              {dialCode[tenant.country]}
            </span>
            <Input
              {...props}
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
            />
          </div>
        )}
      </Field>
      <Field label="Email" error={apiError?.fieldError('client.email')}>
        {(props) => (
          <Input
            {...props}
            required
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(e) => set('email', e.target.value)}
          />
        )}
      </Field>
      <Field label="Anything we should know?" hint="Optional: allergies, preferences, questions.">
        {(props) => (
          <Textarea
            {...props}
            maxLength={500}
            value={values.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        )}
      </Field>
      <label className="flex items-start gap-3 text-sm text-ink-muted">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--brand)]"
          checked={values.marketingConsent}
          onChange={(e) => set('marketingConsent', e.target.checked)}
        />
        Send me offers and news from {tenant.name}. You can stop these at any time.
      </label>

      <div className="flex flex-col gap-2">
        <label htmlFor="promo" className="text-sm font-medium text-ink">
          Promo code
        </label>
        <div className="flex gap-2">
          <Input
            id="promo"
            placeholder="Optional"
            autoCapitalize="characters"
            autoComplete="off"
            value={codeText}
            onChange={(e) => {
              setCodeText(e.target.value);
              setPromo(null);
              set('promoCode', null);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            loading={checkCode.isPending}
            disabled={codeText.trim().length < 3}
            onClick={() => checkCode.mutate()}
          >
            Apply
          </Button>
        </div>
        {promo?.valid ? (
          <p className="text-sm font-medium text-good" role="status">
            Code applied: {formatMoney(promo.discountMinor, tenant.currency)} off. You pay{' '}
            {formatMoney(promo.finalPriceMinor, tenant.currency)}.
          </p>
        ) : promo ? (
          <p className="text-sm text-bad" role="alert">
            This code is not valid. It may have ended or been used up.
          </p>
        ) : null}
      </div>

      {tenant.onlinePayments ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-ink">How would you like to pay?</legend>
          {(
            [
              [
                'card',
                `Pay ${dueNowMinor < price ? `a ${formatMoney(dueNowMinor, tenant.currency)} deposit` : formatMoney(dueNowMinor, tenant.currency)} now ${tenant.currency === 'PKR' ? 'online' : 'by card'}`,
                `${
                  tenant.currency === 'PKR'
                    ? 'Card, bank account, JazzCash or Easypaisa on PayFast.'
                    : 'Secure payment page.'
                }${
                  dueNowMinor < price
                    ? ` The rest, ${formatMoney(price - dueNowMinor, tenant.currency)}, is paid on the day.`
                    : ''
                } Your booking is confirmed as soon as it goes through.`,
              ],
              [
                'pay_at_clinic',
                'Pay on the day',
                `Pay at ${tenant.name} after your visit. No card needed today.`,
              ],
            ] as const
          ).map(([method, title, hint]) => (
            <label
              key={method}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl p-4 ring-1 transition ${
                values.paymentMethod === method
                  ? 'bg-brand-soft ring-brand'
                  : 'bg-surface ring-line'
              }`}
            >
              <input
                type="radio"
                name="paymentMethod"
                className="mt-1 size-4 accent-[var(--brand)]"
                checked={values.paymentMethod === method}
                onChange={() => set('paymentMethod', method)}
              />
              <span>
                <span className="block font-semibold text-ink">{title}</span>
                <span className="block text-sm text-ink-muted">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <div className="rounded-[var(--radius-card)] bg-surface-muted p-5 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="text-ink-muted">Total</span>
          <span className="num text-lg font-bold text-ink">
            {formatMoney(price, tenant.currency)}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-3">
          <span className="text-ink-muted">To pay now</span>
          <span className="num font-semibold text-ink">
            {values.paymentMethod === 'card'
              ? formatMoney(dueNowMinor, tenant.currency)
              : 'Nothing to pay now'}
          </span>
        </div>
        <p className="mt-3 border-t border-line pt-3 text-ink-muted">
          {cancellationHours === 0
            ? 'You can change or cancel online any time before your visit.'
            : `Free to change or cancel online up to ${cancellationHours === 24 ? '24 hours' : cancellationHours % 24 === 0 ? `${cancellationHours / 24} days` : `${cancellationHours} hours`} before your visit.`}
        </p>
      </div>

      <Button
        type="submit"
        size="lg"
        loading={submitting || checkCode.isPending}
        disabled={countdown.seconds === 0}
      >
        {values.paymentMethod === 'card' ? 'Continue to payment' : 'Confirm booking'}
      </Button>
      {values.paymentMethod === 'card' ? null : (
        <p className="text-center text-xs text-ink-faint">
          You pay at {tenant.name} on the day. No card needed today.
        </p>
      )}
    </form>
  );
};
