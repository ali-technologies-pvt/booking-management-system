import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button, Card, PageHeader } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { bookingLink } from '../../lib/config';
import { BookingRulesCard } from './booking-rules-card';
import { BrandingCard } from './branding-card';
import { MessagingCard } from './messaging-setup';
import { PaymentsCard } from './payments-card';

const ShareLinkCard = () => {
  const business = useBusiness();
  const link = bookingLink(business.slug);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is visible to copy by hand.
    }
  };

  return (
    <Card className="p-6">
      <h2 className="font-semibold text-ink">Your booking link</h2>
      <p className="mb-4 text-sm text-ink-muted">
        Put it in your Instagram bio, WhatsApp status and Google profile.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <code className="min-w-0 flex-1 truncate rounded-xl bg-surface-muted px-3.5 py-2.5 font-sans text-sm font-medium text-ink">
          {link}
        </code>
        <Button
          variant="secondary"
          icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          onClick={() => void copy()}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <a href={link} target="_blank" rel="noreferrer">
          <Button variant="ghost" icon={<ExternalLink className="size-4" />}>
            Open
          </Button>
        </a>
      </div>
    </Card>
  );
};

export const SettingsPage = () => (
  <>
    <PageHeader
      title="Settings"
      subtitle="Your booking page, rules and how clients hear from you."
    />
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <ShareLinkCard />
        <MessagingCard />
        <PaymentsCard />
      </div>
      <div className="flex flex-col gap-4">
        <BrandingCard />
        <BookingRulesCard />
      </div>
    </div>
  </>
);
