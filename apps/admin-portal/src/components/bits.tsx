import { useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import type { SubscriptionStatus } from '@platform/contracts';
import { Badge } from '@platform/ui';

const statusTone = {
  trialing: 'brand',
  active: 'good',
  past_due: 'warn',
  cancelled: 'bad',
} as const;

export const subscriptionLabels: Record<SubscriptionStatus, string> = {
  trialing: 'Trial',
  active: 'Paying',
  past_due: 'Payment due',
  cancelled: 'Cancelled',
};

export const PlanBadge = ({ name, status }: { name: string; status: SubscriptionStatus }) => (
  <Badge tone={statusTone[status]}>
    {name}, {subscriptionLabels[status].toLowerCase()}
  </Badge>
);

/** A password shown once, with a copy button. It is never shown again after closing. */
export const OneTimePassword = ({ password, who }: { password: string; who: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-2xl bg-panel p-5 text-ink animate-pop">
      <p className="flex items-center gap-2 text-sm text-brand-ink">
        <KeyRound className="size-4" /> One-time password for {who}
      </p>
      <div className="mt-3 flex items-center gap-3">
        <code className="num flex-1 text-2xl font-bold tracking-wide select-all">{password}</code>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(password).then(() => setCopied(true));
          }}
          className="grid size-10 place-items-center rounded-xl bg-surface ring-1 ring-line hover:bg-surface-muted"
          aria-label="Copy password"
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
      </div>
      <p className="mt-3 text-xs text-ink-muted">
        Send it to them privately. It is not stored anywhere and will not be shown again. They can
        sign in with it straight away.
      </p>
    </div>
  );
};

/** Underlined tabs for sections of one page. */
export const Tabs = <T extends string>({
  value,
  tabs,
  onChange,
}: {
  value: T;
  tabs: { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
}) => (
  <div role="tablist" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
    {tabs.map((tab) => (
      <button
        key={tab.value}
        role="tab"
        type="button"
        aria-selected={tab.value === value}
        onClick={() => onChange(tab.value)}
        className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold whitespace-nowrap transition-colors ${
          tab.value === value
            ? 'border-blue text-ink'
            : 'border-transparent text-ink-faint hover:text-ink'
        }`}
      >
        {tab.label}
        {tab.count ? (
          <span className="num rounded-full bg-blue px-2 py-0.5 text-[11px] text-white">
            {tab.count}
          </span>
        ) : null}
      </button>
    ))}
  </div>
);

/** A switch row for settings and plan features. */
export const Toggle = ({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
}) => (
  <label className="flex cursor-pointer items-start justify-between gap-4 py-2">
    <span>
      <span className="block text-sm font-semibold text-ink">{label}</span>
      {hint ? <span className="block text-sm text-ink-faint">{hint}</span> : null}
    </span>
    <span className="relative mt-0.5 inline-flex shrink-0">
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="h-6 w-11 rounded-full bg-line transition-colors peer-checked:bg-blue peer-focus-visible:ring-4 peer-focus-visible:ring-blue/20" />
      <span className="absolute top-1 left-1 size-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
    </span>
  </label>
);
